import { SPELLS, UNITS } from '../data';
import type {
  ArenaTheme,
  CombatActionPreview,
  CombatResult,
  CombatSiegeState,
  CombatSiegeWall,
  CombatState,
  CombatUnit,
  CombatVfxEvent,
  EffectiveHeroStats,
  HeroState,
  HexCoord,
  Resources,
  SpellId,
  UnitStack,
} from '../types/game';
import { computeEffectiveStats } from './heroLogic';
import {
  findHexPath,
  getBreathSecondHex,
  getHexNeighbors,
  getReachableHexes,
  HEX_ROWS,
  hexDistance,
  hexKey,
  isValidHex,
} from './hexGrid';

const SIEGE_WALL_COL = 7;
const SIEGE_GATE_ROW = 3;

let vfxCounter = 0;

function nextVfxId(prefix: string): string {
  vfxCounter += 1;
  return `${prefix}_${Date.now()}_${vfxCounter}`;
}

function makeVfx(
  partial: Omit<CombatVfxEvent, 'id' | 'createdAt'>,
): CombatVfxEvent {
  return {
    id: nextVfxId(partial.type),
    createdAt: Date.now(),
    ...partial,
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generateObstacles(seed: string, isSiege: boolean): HexCoord[] {
  const obstacles: HexCoord[] = [];
  const used = new Set<string>();
  let rng = hashString(seed || 'drakonia');

  const minCol = 3;
  const maxCol = isSiege ? 5 : 7;
  const targetCount = isSiege ? 3 : 4;

  let attempts = 0;
  while (obstacles.length < targetCount && attempts < 40) {
    attempts += 1;
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const col = minCol + (rng % (maxCol - minCol + 1));
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const row = rng % HEX_ROWS;
    // Always preserve central gate/charge corridor row 3.
    if (row === SIEGE_GATE_ROW) continue;
    const key = hexKey({ col, row });
    if (used.has(key)) continue;
    used.add(key);
    obstacles.push({ col, row });
  }

  return obstacles;
}

function createSiegeState(wallLevel: 1 | 2 | 3): CombatSiegeState {
  const gateHp = wallLevel === 3 ? 360 : wallLevel === 2 ? 260 : 180;
  const walls: CombatSiegeWall[] = [];
  for (let row = 0; row < HEX_ROWS; row++) {
    const isGate = row === SIEGE_GATE_ROW;
    walls.push({
      col: SIEGE_WALL_COL,
      row,
      isGate,
      hp: isGate ? gateHp : 9999,
      maxHp: isGate ? gateHp : 9999,
      destroyed: false,
    });
  }

  return {
    wallLevel,
    walls,
    towerCount: wallLevel === 3 ? 2 : wallLevel === 2 ? 1 : 0,
    towerDamage: wallLevel === 3 ? 65 : wallLevel === 2 ? 45 : 0,
  };
}

function buildCombatUnitFromStack(
  stack: UnitStack,
  owner: 'attacker' | 'defender',
  side: 'player' | 'enemy',
  col: number,
  row: number,
  sourceSlotIndex: number,
  heroStats: EffectiveHeroStats | null,
  uidSuffix: string,
  fromGarrison = false,
): CombatUnit | null {
  const def = UNITS[stack.unitId];
  if (!def || stack.count <= 0) return null;

  const isDragon = Boolean(def.isDragon);
  const hpMult = 1 + (isDragon && heroStats ? heroStats.dragonHpPct / 100 : 0);
  const maxHp = Math.max(1, Math.round(def.hp * hpMult));
  const attack =
    def.attack +
    (heroStats ? heroStats.attack + heroStats.allUnitAttack + (isDragon ? heroStats.dragonAttack : 0) : 0);
  const defense =
    def.defense +
    (heroStats ? heroStats.defense + heroStats.allUnitDefense + (isDragon ? heroStats.dragonDefense : 0) : 0);
  const speed = Math.max(1, def.speed + (heroStats ? heroStats.armySpeedBonus : 0));

  const maxRetaliations = heroStats?.unlimitedRetaliation
    ? 99
    : 1 +
      (def.abilities.includes('heavy_retaliation') ? 1 : 0) +
      (heroStats ? heroStats.extraRetaliation : 0);

  return {
    uid: `${owner}_${stack.unitId}_${uidSuffix}`,
    unitId: stack.unitId,
    owner,
    side,
    col,
    row,
    count: stack.count,
    initialCount: stack.count,
    currentHp: maxHp,
    maxHp,
    attack,
    defense,
    damageMin: def.damageMin,
    damageMax: def.damageMax,
    speed,
    range: def.range,
    ammo: def.ammo,
    flying: def.flying,
    abilities: [...def.abilities],
    retaliationsLeft: maxRetaliations,
    maxRetaliations,
    defending: false,
    waitedThisRound: false,
    actedThisRound: false,
    buffs: {
      scaleArmorRounds: 0,
      hasteRounds: 0,
      furyRounds: 0,
      iceShackleRounds: 0,
    },
    healCharges: def.abilities.includes('battle_heal') ? 2 : 0,
    fireballCharges: def.abilities.includes('fireball_cast') ? 2 : 0,
    isBossUnit: def.isBossUnit,
    sourceSlotIndex,
    fromGarrison,
  };
}

function getEffectiveSpeed(unit: CombatUnit): number {
  let spd = unit.speed;
  if (unit.buffs.hasteRounds > 0) spd += 2;
  if (unit.buffs.iceShackleRounds > 0) spd = Math.max(1, spd - 2);
  return spd;
}

function buildTurnOrder(units: CombatUnit[]): string[] {
  return units
    .filter((u) => u.count > 0 && !u.actedThisRound)
    .sort((a, b) => {
      if (a.waitedThisRound !== b.waitedThisRound) {
        return a.waitedThisRound ? 1 : -1;
      }
      const speedDiff = getEffectiveSpeed(b) - getEffectiveSpeed(a);
      if (speedDiff !== 0) return speedDiff;
      if (a.side !== b.side) return a.side === 'player' ? -1 : 1;
      if (a.owner !== b.owner) return a.owner === 'attacker' ? -1 : 1;
      if (a.row !== b.row) return a.row - b.row;
      return a.uid.localeCompare(b.uid);
    })
    .map((u) => u.uid);
}

function getBlockedHexesForUnit(state: CombatState, unit: CombatUnit): Set<string> {
  const blocked = new Set<string>();
  for (const obs of state.obstacles) {
    blocked.add(hexKey(obs));
  }
  if (state.isSiege && state.siege) {
    for (const wall of state.siege.walls) {
      if (!wall.destroyed) {
        blocked.add(hexKey({ col: wall.col, row: wall.row }));
      }
    }
  }
  for (const other of state.units) {
    if (other.count <= 0 || other.uid === unit.uid) continue;
    blocked.add(hexKey({ col: other.col, row: other.row }));
  }
  return blocked;
}

function getUnitAt(state: CombatState, coord: HexCoord): CombatUnit | undefined {
  return state.units.find(
    (u) => u.count > 0 && u.col === coord.col && u.row === coord.row,
  );
}

function getGateWall(state: CombatState): CombatSiegeWall | undefined {
  if (!state.isSiege || !state.siege) return undefined;
  return state.siege.walls.find((w) => w.isGate && !w.destroyed);
}

function isEnemyAdjacent(unit: CombatUnit, allUnits: CombatUnit[]): boolean {
  return allUnits.some(
    (other) =>
      other.count > 0 &&
      other.side !== unit.side &&
      hexDistance({ col: unit.col, row: unit.row }, { col: other.col, row: other.row }) === 1,
  );
}

function canUnitShoot(unit: CombatUnit, allUnits: CombatUnit[]): boolean {
  return unit.range > 1 && unit.ammo > 0 && !isEnemyAdjacent(unit, allUnits);
}

function getTotalHp(unit: CombatUnit): number {
  if (unit.count <= 0) return 0;
  return (unit.count - 1) * unit.maxHp + unit.currentHp;
}

function applyDamageToUnit(
  unit: CombatUnit,
  damage: number,
): { unit: CombatUnit; kills: number; actualDamage: number } {
  const prevTotal = getTotalHp(unit);
  const actualDamage = Math.min(prevTotal, Math.max(0, Math.round(damage)));
  const remaining = Math.max(0, prevTotal - actualDamage);

  if (remaining <= 0) {
    return {
      unit: { ...unit, count: 0, currentHp: 0 },
      kills: unit.count,
      actualDamage,
    };
  }

  const newCount = Math.ceil(remaining / unit.maxHp);
  const newCurrentHp = remaining - (newCount - 1) * unit.maxHp;
  return {
    unit: { ...unit, count: newCount, currentHp: newCurrentHp },
    kills: unit.count - newCount,
    actualDamage,
  };
}

function applyHealingToUnit(
  unit: CombatUnit,
  healAmount: number,
): { unit: CombatUnit; actualHeal: number; revived: number } {
  const maxTotal = unit.initialCount * unit.maxHp;
  const prevTotal = getTotalHp(unit);
  const nextTotal = Math.min(maxTotal, prevTotal + Math.max(0, Math.round(healAmount)));
  const actualHeal = nextTotal - prevTotal;

  const newCount = Math.ceil(nextTotal / unit.maxHp);
  const newCurrentHp = nextTotal - (newCount - 1) * unit.maxHp;
  return {
    unit: { ...unit, count: newCount, currentHp: newCurrentHp },
    actualHeal,
    revived: Math.max(0, newCount - unit.count),
  };
}

function estimateKillsRange(target: CombatUnit, minDmg: number, maxDmg: number): { min: number; max: number } {
  return {
    min: applyDamageToUnit(target, minDmg).kills,
    max: applyDamageToUnit(target, maxDmg).kills,
  };
}

function hasAdjacentAlly(
  state: CombatState,
  unit: CombatUnit,
  targetCoord: HexCoord,
): boolean {
  return state.units.some(
    (other) =>
      other.count > 0 &&
      other.uid !== unit.uid &&
      other.side === unit.side &&
      hexDistance({ col: other.col, row: other.row }, targetCoord) === 1,
  );
}

export function calculateDamageRange(
  state: CombatState,
  attacker: CombatUnit,
  defender: CombatUnit,
  isMelee: boolean,
  isFireBreathSecondary = false,
  freeDragonBreath = false,
): { min: number; max: number } {
  if (isFireBreathSecondary && defender.abilities.includes('fire_immune')) {
    return { min: 0, max: 0 };
  }

  let effectiveAtt = attacker.attack + (attacker.buffs.furyRounds > 0 ? 4 : 0);
  let effectiveDef = defender.defense + (defender.buffs.scaleArmorRounds > 0 ? 5 : 0);
  if (defender.defending) {
    effectiveDef = Math.ceil(effectiveDef * 1.25);
  }
  if (attacker.abilities.includes('armor_pierce')) {
    effectiveDef = Math.floor(effectiveDef * 0.6);
  }

  const diff = effectiveAtt - effectiveDef;
  const statMod =
    diff >= 0 ? Math.min(3.0, 1 + diff * 0.05) : Math.max(0.3, 1 + diff * 0.025);

  let abilityMod = 1.0;
  if (attacker.abilities.includes('pack_tactics')) {
    if (hasAdjacentAlly(state, attacker, { col: defender.col, row: defender.row })) {
      abilityMod *= 1.15;
    }
  }
  if (attacker.abilities.includes('poison_strike')) {
    abilityMod *= 1.15;
  }
  if (isMelee && attacker.range > 1) {
    abilityMod *= 0.5;
  }
  if (defender.abilities.includes('stone_skin') && !isFireBreathSecondary) {
    abilityMod *= 0.8;
  }
  if (isFireBreathSecondary && !freeDragonBreath) {
    abilityMod *= 0.85;
  }

  const min = Math.max(1, Math.round(attacker.damageMin * attacker.count * statMod * abilityMod));
  const max = Math.max(min, Math.round(attacker.damageMax * attacker.count * statMod * abilityMod));
  return { min, max };
}

function rollDamage(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(Math.random() * (max - min + 1));
}

export interface CreateCombatOptions {
  arenaTheme: ArenaTheme;
  title: string;
  attackerHero?: HeroState | null;
  defenderHero?: HeroState | null;
  attackerArmy?: (UnitStack | null)[];
  defenderArmy?: (UnitStack | null)[];
  garrisonArmy?: (UnitStack | null)[];
  siegeBossUnit?: UnitStack;
  playerIsAttacker: boolean;
  sourceObjectId?: string;
  targetTownId?: string;
  isBoss?: boolean;
  isSiege?: boolean;
  wallLevel?: 1 | 2 | 3;
  obstaclesSeed?: string;
}

const ROW_SLOTS_MELEE = [3, 5, 1, 4, 2, 0, 6];
const ROW_SLOTS_RANGED = [1, 5, 3, 0, 6, 2, 4];

export function createCombatState(options: CreateCombatOptions): CombatState {
  const isSiege = Boolean(options.isSiege);
  const attackerHeroStats = options.attackerHero ? computeEffectiveStats(options.attackerHero) : null;
  const defenderHeroStats = options.defenderHero ? computeEffectiveStats(options.defenderHero) : null;

  const units: CombatUnit[] = [];
  const usedCoords = new Set<string>();

  const pickSlot = (preferredCols: number[], preferredRows: number[]): HexCoord => {
    for (const col of preferredCols) {
      for (const row of preferredRows) {
        const key = hexKey({ col, row });
        if (!usedCoords.has(key)) {
          usedCoords.add(key);
          return { col, row };
        }
      }
    }
    return { col: preferredCols[0], row: 3 };
  };

  const attackerSource = options.attackerArmy ?? options.attackerHero?.army ?? [];
  attackerSource.forEach((stack, slotIdx) => {
    if (!stack || stack.count <= 0) return;
    const def = UNITS[stack.unitId];
    if (!def) return;
    const isRanged = def.range > 1;
    const pos = pickSlot(isRanged ? [0, 1] : [1, 0], isRanged ? ROW_SLOTS_RANGED : ROW_SLOTS_MELEE);
    const side: 'player' | 'enemy' = options.playerIsAttacker ? 'player' : 'enemy';
    const unit = buildCombatUnitFromStack(
      stack,
      'attacker',
      side,
      pos.col,
      pos.row,
      slotIdx,
      attackerHeroStats,
      `${slotIdx}`,
      false,
    );
    if (unit) units.push(unit);
  });

  const defenderPrimary = options.defenderArmy ?? options.defenderHero?.army ?? [];
  const defenderSide: 'player' | 'enemy' = options.playerIsAttacker ? 'enemy' : 'player';

  const placeDefenderStack = (stack: UnitStack, slotIdx: number, fromGarrison: boolean, suffix: string) => {
    const def = UNITS[stack.unitId];
    if (!def || stack.count <= 0) return;
    const isRanged = def.range > 1;
    const cols = isSiege
      ? isRanged
        ? [10, 9, 8]
        : [9, 8, 10]
      : isRanged
        ? [10, 9]
        : [9, 10];
    const pos = pickSlot(cols, isRanged ? ROW_SLOTS_RANGED : ROW_SLOTS_MELEE);
    const unit = buildCombatUnitFromStack(
      stack,
      'defender',
      defenderSide,
      pos.col,
      pos.row,
      slotIdx,
      defenderHeroStats,
      suffix,
      fromGarrison,
    );
    if (unit) units.push(unit);
  };

  if (options.siegeBossUnit) {
    placeDefenderStack(options.siegeBossUnit, -1, true, 'boss');
  }

  defenderPrimary.forEach((stack, slotIdx) => {
    if (!stack || stack.count <= 0) return;
    placeDefenderStack(stack, slotIdx, false, `d${slotIdx}`);
  });

  (options.garrisonArmy ?? []).forEach((stack, slotIdx) => {
    if (!stack || stack.count <= 0) return;
    placeDefenderStack(stack, slotIdx, true, `g${slotIdx}`);
  });

  const siege = isSiege ? createSiegeState(options.wallLevel ?? 1) : undefined;
  const obstacles = generateObstacles(options.obstaclesSeed ?? options.title, isSiege);

  const state: CombatState = {
    phase: 'deployment',
    arenaTheme: isSiege ? 'volcanic_siege' : options.arenaTheme,
    title: options.title,
    attackerHeroId: options.attackerHero?.id ?? 'neutral_attacker',
    defenderHeroId: options.defenderHero?.id,
    playerIsAttacker: options.playerIsAttacker,
    sourceObjectId: options.sourceObjectId,
    targetTownId: options.targetTownId,
    isBoss: Boolean(options.isBoss || options.siegeBossUnit),
    isSiege,
    siege,
    obstacles,
    units,
    turnOrder: [],
    activeUnitId: null,
    round: 1,
    spellCastThisRound: false,
    selectedSpellId: null,
    autoCombat: false,
    log: [
      isSiege
        ? `Siège engagé : ${options.title}. Déployez vos troupes.`
        : `Bataille engagée : ${options.title}. Déployez vos troupes.`,
    ],
    vfxQueue: [],
  };

  return state;
}

export function swapDeploymentUnits(
  state: CombatState,
  uidA: string,
  uidB: string,
): CombatState {
  if (state.phase !== 'deployment') return state;
  const unitA = state.units.find((u) => u.uid === uidA && u.side === 'player');
  const unitB = state.units.find((u) => u.uid === uidB && u.side === 'player');
  if (!unitA || !unitB || uidA === uidB) return state;

  return {
    ...state,
    units: state.units.map((u) => {
      if (u.uid === uidA) return { ...u, col: unitB.col, row: unitB.row };
      if (u.uid === uidB) return { ...u, col: unitA.col, row: unitA.row };
      return u;
    }),
  };
}

export function moveDeploymentUnit(
  state: CombatState,
  uid: string,
  target: HexCoord,
): CombatState {
  if (state.phase !== 'deployment' || !isValidHex(target)) return state;
  const unit = state.units.find((u) => u.uid === uid && u.side === 'player');
  if (!unit) return state;

  const allowedCols = state.playerIsAttacker ? [0, 1] : state.isSiege ? [8, 9, 10] : [9, 10];
  if (!allowedCols.includes(target.col)) return state;

  const occupant = getUnitAt(state, target);
  if (occupant) {
    if (occupant.side === 'player') {
      return swapDeploymentUnits(state, uid, occupant.uid);
    }
    return state;
  }

  return {
    ...state,
    units: state.units.map((u) =>
      u.uid === uid ? { ...u, col: target.col, row: target.row } : u,
    ),
  };
}

export function startCombatBattle(state: CombatState): CombatState {
  if (state.phase !== 'deployment') return state;
  const turnOrder = buildTurnOrder(state.units);
  const started: CombatState = {
    ...state,
    phase: 'active',
    round: 1,
    turnOrder,
    activeUnitId: turnOrder[0] ?? null,
    log: [...state.log, 'Round 1 — La bataille commence !'],
  };
  return runSiegeTowersIfRoundStart(started);
}

export function getReachableMoveHexes(
  state: CombatState,
  unit: CombatUnit,
): Map<string, number> {
  const blocked = getBlockedHexesForUnit(state, unit);
  return getReachableHexes(
    { col: unit.col, row: unit.row },
    getEffectiveSpeed(unit),
    blocked,
    unit.flying,
  );
}

/**
 * Returns reachable movement hexes for an enemy unit (respecting speed, obstacles,
 * intact siege walls/gate for ground units, and flying bypass).
 */
export function getEnemyReachableHexes(
  state: CombatState,
  enemyUnit: CombatUnit,
): Map<string, number> {
  if (enemyUnit.count <= 0) {
    return new Map<string, number>();
  }
  return getReachableMoveHexes(state, enemyUnit);
}

function getAttackPositionsForTarget(
  state: CombatState,
  attacker: CombatUnit,
  targetCoord: HexCoord,
): { coord: HexCoord; dist: number; breathBonus: number }[] {
  const reachable = getReachableMoveHexes(state, attacker);
  const candidates: { coord: HexCoord; dist: number; breathBonus: number }[] = [];

  for (const adj of getHexNeighbors(targetCoord)) {
    const isCurrent = adj.col === attacker.col && adj.row === attacker.row;
    const key = hexKey(adj);
    let dist: number | undefined;
    if (isCurrent) {
      dist = 0;
    } else {
      dist = reachable.get(key);
    }
    if (dist === undefined) continue;

    let breathBonus = 0;
    if (attacker.abilities.includes('flame_breath')) {
      const behind = getBreathSecondHex(adj, targetCoord);
      if (behind) {
        const behindUnit = getUnitAt(state, behind);
        if (behindUnit && behindUnit.side !== attacker.side && !behindUnit.abilities.includes('fire_immune')) {
          breathBonus = 100;
        }
      }
    }

    candidates.push({ coord: adj, dist, breathBonus });
  }

  candidates.sort((a, b) => {
    if (b.breathBonus !== a.breathBonus) return b.breathBonus - a.breathBonus;
    return a.dist - b.dist;
  });

  return candidates;
}

export function getValidTargetHexes(
  state: CombatState,
  unit: CombatUnit,
): HexCoord[] {
  if (state.phase !== 'active' || unit.count <= 0) return [];
  const targets: HexCoord[] = [];
  const shooting = canUnitShoot(unit, state.units);

  for (const other of state.units) {
    if (other.count <= 0) continue;
    if (other.side === unit.side) {
      // Flame Priestess / battle_heal can click wounded allies when healCharges > 0.
      if (
        unit.healCharges > 0 &&
        other.uid !== unit.uid &&
        getTotalHp(other) < other.initialCount * other.maxHp
      ) {
        targets.push({ col: other.col, row: other.row });
      }
      continue;
    }

    if (shooting) {
      targets.push({ col: other.col, row: other.row });
    } else {
      const positions = getAttackPositionsForTarget(state, unit, { col: other.col, row: other.row });
      if (positions.length > 0) {
        targets.push({ col: other.col, row: other.row });
      }
    }
  }

  const gate = getGateWall(state);
  if (gate && unit.owner === 'attacker' && !shooting) {
    const positions = getAttackPositionsForTarget(state, unit, { col: gate.col, row: gate.row });
    if (positions.length > 0) {
      targets.push({ col: gate.col, row: gate.row });
    }
  }

  return targets;
}

export function getActionPreview(
  state: CombatState,
  targetHex: HexCoord,
  casterHero?: HeroState | null,
): CombatActionPreview {
  if (state.phase !== 'active' || !isValidHex(targetHex)) {
    return { kind: 'blocked', targetHex, label: 'Hors plateau' };
  }

  const active = state.units.find((u) => u.uid === state.activeUnitId && u.count > 0);
  if (!active) {
    return { kind: 'blocked', targetHex, label: 'Aucune unité active' };
  }

  if (state.selectedSpellId && casterHero && !state.spellCastThisRound) {
    const spell = SPELLS[state.selectedSpellId];
    if (spell) {
      const stats = computeEffectiveStats(casterHero);
      const fireMult = spell.element === 'fire' ? 1 + stats.fireDamagePct / 100 : 1;
      const rawPower = Math.round((spell.basePower + stats.spellPower * spell.powerMultiplier) * fireMult);
      const targetUnit = getUnitAt(state, targetHex);
      if (spell.targetType === 'ally' && targetUnit && targetUnit.side === active.side) {
        return {
          kind: 'spell',
          targetHex,
          healAmount: spell.id === 'minor_resurrection' ? rawPower : undefined,
          label: `${spell.name} sur ${UNITS[targetUnit.unitId]?.name ?? targetUnit.unitId}`,
        };
      }
      if (spell.targetType === 'all_allies') {
        return { kind: 'spell', targetHex, label: `${spell.name} (Tous les alliés)` };
      }
      if (spell.targetType === 'hex_aoe') {
        return {
          kind: 'spell',
          targetHex,
          estimatedMinDamage: rawPower,
          estimatedMaxDamage: rawPower,
          label: `${spell.name} (~${rawPower} dégâts AoE)`,
        };
      }
      if (spell.targetType === 'enemy' && targetUnit && targetUnit.side !== active.side) {
        const dmg =
          spell.element === 'fire' && targetUnit.abilities.includes('fire_immune') ? 0 : rawPower;
        const kills = estimateKillsRange(targetUnit, dmg, dmg);
        return {
          kind: 'spell',
          targetHex,
          estimatedMinDamage: dmg,
          estimatedMaxDamage: dmg,
          estimatedMinKills: kills.min,
          estimatedMaxKills: kills.max,
          label: dmg === 0 ? 'Immunisé au feu' : `${spell.name} (${dmg} dégâts)`,
        };
      }
      return { kind: 'blocked', targetHex, label: 'Cible invalide pour ce sort' };
    }
  }

  const targetUnit = getUnitAt(state, targetHex);
  const gate = getGateWall(state);

  if (gate && gate.col === targetHex.col && gate.row === targetHex.row && active.owner === 'attacker') {
    const positions = getAttackPositionsForTarget(state, active, targetHex);
    if (positions.length > 0) {
      const mult = active.abilities.includes('siege_breaker') ? 2 : 1;
      const min = Math.max(1, Math.round(active.damageMin * active.count * mult));
      const max = Math.max(min, Math.round(active.damageMax * active.count * mult));
      return {
        kind: 'gate',
        targetHex,
        estimatedMinDamage: min,
        estimatedMaxDamage: max,
        label: `Frapper la Porte (${min}-${max})`,
      };
    }
    return { kind: 'blocked', targetHex, label: 'Porte hors de portée' };
  }

  if (targetUnit) {
    if (targetUnit.side === active.side) {
      if (
        active.healCharges > 0 &&
        targetUnit.uid !== active.uid &&
        getTotalHp(targetUnit) < targetUnit.initialCount * targetUnit.maxHp
      ) {
        const healAmount = 20 + active.count * 12;
        return {
          kind: 'spell',
          targetHex,
          healAmount,
          label: `Soin de Braise (+${healAmount} PV)`,
        };
      }
      return { kind: 'blocked', targetHex, label: 'Allié' };
    }

    const shooting = canUnitShoot(active, state.units);
    if (shooting) {
      const range = calculateDamageRange(state, active, targetUnit, false);
      const kills = estimateKillsRange(targetUnit, range.min, range.max);
      return {
        kind: 'ranged',
        targetHex,
        estimatedMinDamage: range.min,
        estimatedMaxDamage: range.max,
        estimatedMinKills: kills.min,
        estimatedMaxKills: kills.max,
        willRetaliate: false,
        label: `Tir : ${range.min}-${range.max} (${kills.min}-${kills.max} morts)`,
      };
    }

    const positions = getAttackPositionsForTarget(state, active, targetHex);
    if (positions.length > 0) {
      const attackPos = positions[0].coord;
      const range = calculateDamageRange(state, active, targetUnit, true);
      const kills = estimateKillsRange(targetUnit, range.min, range.max);
      const secondaryHex = active.abilities.includes('flame_breath')
        ? getBreathSecondHex(attackPos, targetHex) ?? undefined
        : undefined;
      return {
        kind: 'melee',
        targetHex,
        estimatedMinDamage: range.min,
        estimatedMaxDamage: range.max,
        estimatedMinKills: kills.min,
        estimatedMaxKills: kills.max,
        willRetaliate: targetUnit.retaliationsLeft > 0,
        secondaryHex,
        label: `Attaque : ${range.min}-${range.max} (${kills.min}-${kills.max} morts)`,
      };
    }
    return { kind: 'blocked', targetHex, label: 'Cible hors de portée' };
  }

  const reachable = getReachableMoveHexes(state, active);
  if (reachable.has(hexKey(targetHex))) {
    return { kind: 'move', targetHex, label: 'Déplacer' };
  }

  return { kind: 'blocked', targetHex, label: 'Case inaccessible' };
}

function advanceTurn(state: CombatState): CombatState {
  const endCheck = checkCombatOutcomeQuick(state);
  if (endCheck) {
    return {
      ...state,
      phase: endCheck,
      activeUnitId: null,
      turnOrder: [],
    };
  }

  let nextUnits = state.units;
  let remaining = buildTurnOrder(nextUnits);

  if (remaining.length > 0) {
    return {
      ...state,
      units: nextUnits,
      turnOrder: remaining,
      activeUnitId: remaining[0],
    };
  }

  // New round!
  const nextRound = state.round + 1;
  nextUnits = state.units.map((u) => {
    if (u.count <= 0) return u;
    return {
      ...u,
      actedThisRound: false,
      waitedThisRound: false,
      defending: false,
      retaliationsLeft: u.maxRetaliations,
      buffs: {
        scaleArmorRounds: Math.max(0, u.buffs.scaleArmorRounds - 1),
        hasteRounds: Math.max(0, u.buffs.hasteRounds - 1),
        furyRounds: Math.max(0, u.buffs.furyRounds - 1),
        iceShackleRounds: Math.max(0, u.buffs.iceShackleRounds - 1),
      },
    };
  });

  remaining = buildTurnOrder(nextUnits);
  const rolled: CombatState = {
    ...state,
    units: nextUnits,
    round: nextRound,
    spellCastThisRound: false,
    selectedSpellId: null,
    turnOrder: remaining,
    activeUnitId: remaining[0] ?? null,
    log: [...state.log, `— Round ${nextRound} —`],
  };

  return runSiegeTowersIfRoundStart(rolled);
}

function checkCombatOutcomeQuick(state: CombatState): 'victory' | 'defeat' | null {
  const playerAlive = state.units.some((u) => u.side === 'player' && u.count > 0);
  const enemyAlive = state.units.some((u) => u.side === 'enemy' && u.count > 0);
  if (!enemyAlive) return 'victory';
  if (!playerAlive) return 'defeat';
  return null;
}

export function runSiegeTowersIfRoundStart(state: CombatState): CombatState {
  if (state.phase !== 'active' || !state.isSiege || !state.siege || state.siege.towerCount <= 0) {
    return state;
  }

  let units = state.units.map((u) => ({ ...u }));
  const vfx = [...state.vfxQueue];
  const log = [...state.log];

  for (let i = 0; i < state.siege.towerCount; i++) {
    const attackers = units.filter((u) => u.owner === 'attacker' && u.count > 0);
    if (attackers.length === 0) break;

    attackers.sort((a, b) => {
      const scoreA = (a.range > 1 ? 50 : 0) + (a.flying ? 30 : 0) + getTotalHp(a) * 0.05;
      const scoreB = (b.range > 1 ? 50 : 0) + (b.flying ? 30 : 0) + getTotalHp(b) * 0.05;
      return scoreB - scoreA;
    });

    const target = attackers[0];
    const dmg = Math.max(10, Math.round(state.siege.towerDamage * (0.85 + Math.random() * 0.3)));
    const applied = applyDamageToUnit(target, dmg);
    units = units.map((u) => (u.uid === target.uid ? applied.unit : u));

    const towerOrigin: HexCoord = { col: SIEGE_WALL_COL, row: i === 0 ? 1 : 5 };
    vfx.push(
      makeVfx({
        type: 'tower_shot',
        from: towerOrigin,
        to: { col: target.col, row: target.row },
        color: '#f97316',
      }),
    );
    vfx.push(
      makeVfx({
        type: 'damage_text',
        to: { col: target.col, row: target.row },
        text: `-${applied.actualDamage}`,
        color: '#fb923c',
        isKill: applied.unit.count === 0,
      }),
    );

    const tName = UNITS[target.unitId]?.name ?? target.unitId;
    log.push(
      `Tour d'obsidienne : ${applied.actualDamage} dégâts sur ${tName}${applied.kills > 0 ? ` (${applied.kills} mort${applied.kills > 1 ? 's' : ''})` : ''}.`,
    );
  }

  const nextState: CombatState = {
    ...state,
    units,
    vfxQueue: vfx,
    log,
  };

  const quick = checkCombatOutcomeQuick(nextState);
  if (quick) {
    return { ...nextState, phase: quick, activeUnitId: null, turnOrder: [] };
  }
  const order = buildTurnOrder(nextState.units);
  return {
    ...nextState,
    turnOrder: order,
    activeUnitId: order[0] ?? null,
  };
}

export function combatWaitTurn(state: CombatState): CombatState {
  if (state.phase !== 'active' || !state.activeUnitId) return state;
  const active = state.units.find((u) => u.uid === state.activeUnitId && u.count > 0);
  if (!active || active.waitedThisRound) return state;

  const uName = UNITS[active.unitId]?.name ?? active.unitId;
  const units = state.units.map((u) =>
    u.uid === active.uid ? { ...u, waitedThisRound: true } : u,
  );
  const turnOrder = buildTurnOrder(units);
  return {
    ...state,
    units,
    turnOrder,
    activeUnitId: turnOrder[0] ?? null,
    log: [...state.log, `${uName} attend son tour.`],
  };
}

export function combatDefendTurn(state: CombatState): CombatState {
  if (state.phase !== 'active' || !state.activeUnitId) return state;
  const active = state.units.find((u) => u.uid === state.activeUnitId && u.count > 0);
  if (!active) return state;

  const uName = UNITS[active.unitId]?.name ?? active.unitId;
  const next: CombatState = {
    ...state,
    units: state.units.map((u) =>
      u.uid === active.uid
        ? { ...u, defending: true, actedThisRound: true }
        : u,
    ),
    vfxQueue: [
      ...state.vfxQueue,
      makeVfx({
        type: 'buff',
        to: { col: active.col, row: active.row },
        color: '#93c5fd',
        text: 'DÉFENSE',
      }),
    ],
    log: [...state.log, `${uName} adopte une posture défensive (+25% Défense).`],
  };

  return advanceTurn(next);
}

export function executeCombatAction(
  state: CombatState,
  targetHex: HexCoord,
  freeDragonBreath = false,
): CombatState {
  if (state.phase !== 'active' || !isValidHex(targetHex) || !state.activeUnitId) return state;
  const active = state.units.find((u) => u.uid === state.activeUnitId && u.count > 0);
  if (!active) return state;

  let units = state.units.map((u) => ({ ...u }));
  const vfx = [...state.vfxQueue];
  const log = [...state.log];
  let siege = state.siege
    ? { ...state.siege, walls: state.siege.walls.map((w) => ({ ...w })) }
    : undefined;

  const aName = UNITS[active.unitId]?.name ?? active.unitId;
  const startCoord: HexCoord = { col: active.col, row: active.row };
  const targetUnit = getUnitAt(state, targetHex);
  const gate = getGateWall(state);

  const pushMoveVfxIfMoved = (dest: HexCoord) => {
    if (dest.col === startCoord.col && dest.row === startCoord.row) return;
    const blocked = getBlockedHexesForUnit(state, active);
    const rawPath = findHexPath(startCoord, dest, blocked, active.flying, false);
    const movePath =
      rawPath && rawPath.length > 0
        ? rawPath[0].col === startCoord.col && rawPath[0].row === startCoord.row
          ? rawPath
          : [startCoord, ...rawPath]
        : [startCoord, dest];
    vfx.push(
      makeVfx({
        type: 'move',
        from: startCoord,
        to: dest,
        attackerUid: active.uid,
        movePath,
      }),
    );
  };

  // 1) Attack Siege Gate
  if (gate && gate.col === targetHex.col && gate.row === targetHex.row && active.owner === 'attacker') {
    const positions = getAttackPositionsForTarget(state, active, targetHex);
    if (positions.length === 0) return state;
    const attackPos = positions[0].coord;
    pushMoveVfxIfMoved(attackPos);
    const mult = active.abilities.includes('siege_breaker') ? 2 : 1;
    const rawMin = Math.max(1, Math.round(active.damageMin * active.count * mult));
    const rawMax = Math.max(rawMin, Math.round(active.damageMax * active.count * mult));
    const dmg = rollDamage(rawMin, rawMax);

    if (siege) {
      siege.walls = siege.walls.map((w) => {
        if (!w.isGate) return w;
        const nextHp = Math.max(0, w.hp - dmg);
        return { ...w, hp: nextHp, destroyed: nextHp === 0 };
      });
    }

    const brokeGate = siege?.walls.some((w) => w.isGate && w.destroyed) ?? false;
    units = units.map((u) =>
      u.uid === active.uid
        ? { ...u, col: attackPos.col, row: attackPos.row, actedThisRound: true }
        : u,
    );

    vfx.push(
      makeVfx({
        type: 'slash',
        from: attackPos,
        to: targetHex,
        color: '#f59e0b',
        attackerUid: active.uid,
      }),
    );
    vfx.push(
      makeVfx({
        type: 'damage_text',
        to: targetHex,
        text: brokeGate ? `-${dmg} BRISÉE!` : `-${dmg}`,
        color: '#facc15',
      }),
    );
    log.push(
      brokeGate
        ? `${aName} pulvérise la Porte d'Obsidienne (${dmg} dégâts) !`
        : `${aName} frappe la Porte d'Obsidienne (${dmg} dégâts).`,
    );

    return advanceTurn({ ...state, units, siege, vfxQueue: vfx, log });
  }

  // 2) Heal Ally (Flame Priestess)
  if (
    targetUnit &&
    targetUnit.side === active.side &&
    targetUnit.uid !== active.uid &&
    active.healCharges > 0 &&
    getTotalHp(targetUnit) < targetUnit.initialCount * targetUnit.maxHp
  ) {
    const healPower = 20 + active.count * 12;
    const healed = applyHealingToUnit(targetUnit, healPower);
    units = units.map((u) => {
      if (u.uid === targetUnit.uid) return healed.unit;
      if (u.uid === active.uid) return { ...u, healCharges: u.healCharges - 1, actedThisRound: true };
      return u;
    });
    const tName = UNITS[targetUnit.unitId]?.name ?? targetUnit.unitId;
    vfx.push(
      makeVfx({
        type: 'heal',
        from: startCoord,
        to: targetHex,
        color: '#34d399',
        attackerUid: active.uid,
        defenderUid: targetUnit.uid,
      }),
    );
    vfx.push(
      makeVfx({
        type: 'heal_text',
        to: targetHex,
        text: `+${healed.actualHeal}`,
        color: '#4ade80',
        defenderUid: targetUnit.uid,
      }),
    );
    log.push(
      `${aName} soigne ${tName} (+${healed.actualHeal} PV${healed.revived > 0 ? `, ${healed.revived} relevé${healed.revived > 1 ? 's' : ''}` : ''}).`,
    );
    return advanceTurn({ ...state, units, vfxQueue: vfx, log });
  }

  // 3) Attack Enemy Unit (Ranged or Melee)
  if (targetUnit && targetUnit.side !== active.side) {
    const shooting = canUnitShoot(active, state.units);
    const tName = UNITS[targetUnit.unitId]?.name ?? targetUnit.unitId;

    if (shooting) {
      const range = calculateDamageRange(state, active, targetUnit, false);
      const dmg = rollDamage(range.min, range.max);
      const applied = applyDamageToUnit(targetUnit, dmg);
      units = units.map((u) => {
        if (u.uid === targetUnit.uid) return applied.unit;
        if (u.uid === active.uid) {
          return {
            ...u,
            ammo: Math.max(0, u.ammo - 1),
            actedThisRound: true,
          };
        }
        return u;
      });

      const isFireShot =
        active.abilities.includes('incendiary_arrows') ||
        active.abilities.includes('fireball_cast');

      vfx.push(
        makeVfx({
          type: isFireShot ? 'fire_spell' : 'arrow',
          from: startCoord,
          to: targetHex,
          color: isFireShot ? '#fb923c' : '#fde68a',
          attackerUid: active.uid,
          defenderUid: targetUnit.uid,
        }),
      );
      vfx.push(
        makeVfx({
          type: 'damage_text',
          to: targetHex,
          text: `-${applied.actualDamage}`,
          color: isFireShot ? '#fb923c' : '#f8fafc',
          isKill: applied.unit.count === 0,
          defenderUid: targetUnit.uid,
        }),
      );
      log.push(
        `${aName} tire sur ${tName} : ${applied.actualDamage} dégâts${applied.kills > 0 ? ` (${applied.kills} mort${applied.kills > 1 ? 's' : ''})` : ''}.`,
      );

      // Bonus splash from fireball_cast units
      if (active.abilities.includes('fireball_cast')) {
        for (const adj of getHexNeighbors(targetHex)) {
          const splashTarget = units.find(
            (u) => u.count > 0 && u.side !== active.side && u.col === adj.col && u.row === adj.row,
          );
          if (!splashTarget) continue;
          if (splashTarget.abilities.includes('fire_immune')) {
            vfx.push(
              makeVfx({
                type: 'damage_text',
                to: adj,
                text: 'IMMUNISÉ',
                color: '#94a3b8',
                defenderUid: splashTarget.uid,
              }),
            );
            continue;
          }
          const splashDmg = Math.max(1, Math.round(applied.actualDamage * 0.35));
          const splashApplied = applyDamageToUnit(splashTarget, splashDmg);
          units = units.map((u) => (u.uid === splashTarget.uid ? splashApplied.unit : u));
          vfx.push(
            makeVfx({
              type: 'damage_text',
              to: adj,
              text: `-${splashApplied.actualDamage}`,
              color: '#f97316',
              isKill: splashApplied.unit.count === 0,
              defenderUid: splashTarget.uid,
            }),
          );
        }
      }

      return advanceTurn({ ...state, units, vfxQueue: vfx, log });
    }

    // Melee Attack (move first if needed)
    const positions = getAttackPositionsForTarget(state, active, targetHex);
    if (positions.length === 0) return state;
    const attackPos = positions[0].coord;
    pushMoveVfxIfMoved(attackPos);
    let movedActive: CombatUnit = {
      ...active,
      col: attackPos.col,
      row: attackPos.row,
      actedThisRound: true,
    };

    const tempState: CombatState = {
      ...state,
      units: units.map((u) => (u.uid === active.uid ? movedActive : u)),
    };
    const range = calculateDamageRange(tempState, movedActive, targetUnit, true);
    const dmg = rollDamage(range.min, range.max);
    const applied = applyDamageToUnit(targetUnit, dmg);

    let updatedTarget = applied.unit;

    // Undead drain
    if (movedActive.abilities.includes('undead_drain') && applied.actualDamage > 0) {
      const drained = applyHealingToUnit(movedActive, Math.round(applied.actualDamage * 0.25));
      movedActive = drained.unit;
      if (drained.actualHeal > 0) {
        vfx.push(
          makeVfx({
            type: 'heal_text',
            to: attackPos,
            text: `+${drained.actualHeal}`,
            color: '#a78bfa',
            defenderUid: active.uid,
          }),
        );
      }
    }

    units = units.map((u) => {
      if (u.uid === active.uid) return movedActive;
      if (u.uid === targetUnit.uid) return updatedTarget;
      return u;
    });

    const isBreath = movedActive.abilities.includes('flame_breath');
    const secondHex = isBreath ? getBreathSecondHex(attackPos, targetHex) : null;

    vfx.push(
      makeVfx({
        type: isBreath ? 'dragon_breath' : 'slash',
        from: attackPos,
        to: targetHex,
        secondary: secondHex ?? undefined,
        color: isBreath ? '#f97316' : '#ef4444',
        attackerUid: active.uid,
        defenderUid: targetUnit.uid,
      }),
    );
    vfx.push(
      makeVfx({
        type: 'damage_text',
        to: targetHex,
        text: `-${applied.actualDamage}`,
        color: '#ef4444',
        isKill: updatedTarget.count === 0,
        defenderUid: targetUnit.uid,
      }),
    );
    log.push(
      `${aName} frappe ${tName} : ${applied.actualDamage} dégâts${applied.kills > 0 ? ` (${applied.kills} mort${applied.kills > 1 ? 's' : ''})` : ''}.`,
    );

    // Flame breath secondary hex!
    if (secondHex) {
      const secondUnit = units.find(
        (u) => u.count > 0 && u.side !== active.side && u.col === secondHex.col && u.row === secondHex.row,
      );
      if (secondUnit) {
        const sName = UNITS[secondUnit.unitId]?.name ?? secondUnit.unitId;
        if (secondUnit.abilities.includes('fire_immune')) {
          vfx.push(
            makeVfx({
              type: 'damage_text',
              to: secondHex,
              text: 'IMMUNISÉ',
              color: '#94a3b8',
              defenderUid: secondUnit.uid,
            }),
          );
          log.push(`Le souffle traverse ${sName}, mais il est immunisé au feu !`);
        } else {
          const breathRange = calculateDamageRange(
            tempState,
            movedActive,
            secondUnit,
            true,
            true,
            freeDragonBreath,
          );
          const breathDmg = rollDamage(breathRange.min, breathRange.max);
          const breathApplied = applyDamageToUnit(secondUnit, breathDmg);
          units = units.map((u) => (u.uid === secondUnit.uid ? breathApplied.unit : u));
          vfx.push(
            makeVfx({
              type: 'damage_text',
              to: secondHex,
              text: `-${breathApplied.actualDamage}`,
              color: '#fb923c',
              isKill: breathApplied.unit.count === 0,
              defenderUid: secondUnit.uid,
            }),
          );
          log.push(
            `Souffle draconique sur ${sName} : ${breathApplied.actualDamage} dégâts${breathApplied.kills > 0 ? ` (${breathApplied.kills} mort${breathApplied.kills > 1 ? 's' : ''})` : ''} !`,
          );
        }
      }
    }

    // Boss cleave hits adjacent enemies
    if (movedActive.abilities.includes('boss_cleave')) {
      for (const adj of getHexNeighbors(attackPos)) {
        if (adj.col === targetHex.col && adj.row === targetHex.row) continue;
        const cleaveTarget = units.find(
          (u) => u.count > 0 && u.side !== active.side && u.col === adj.col && u.row === adj.row,
        );
        if (!cleaveTarget) continue;
        const cleaveDmg = Math.max(1, Math.round(applied.actualDamage * 0.5));
        const cleaveApplied = applyDamageToUnit(cleaveTarget, cleaveDmg);
        units = units.map((u) => (u.uid === cleaveTarget.uid ? cleaveApplied.unit : u));
        vfx.push(
          makeVfx({
            type: 'damage_text',
            to: adj,
            text: `-${cleaveApplied.actualDamage}`,
            color: '#f87171',
            isKill: cleaveApplied.unit.count === 0,
            defenderUid: cleaveTarget.uid,
          }),
        );
      }
    }

    // Retaliation (only if defender survived and has retaliationsLeft)
    if (updatedTarget.count > 0 && updatedTarget.retaliationsLeft > 0) {
      const retTemp: CombatState = { ...state, units };
      const retRange = calculateDamageRange(retTemp, updatedTarget, movedActive, true);
      const retDmg = rollDamage(retRange.min, retRange.max);
      const retApplied = applyDamageToUnit(movedActive, retDmg);
      movedActive = retApplied.unit;
      updatedTarget = {
        ...updatedTarget,
        retaliationsLeft: Math.max(0, updatedTarget.retaliationsLeft - 1),
      };

      units = units.map((u) => {
        if (u.uid === active.uid) return movedActive;
        if (u.uid === targetUnit.uid) return updatedTarget;
        return u;
      });

      vfx.push(
        makeVfx({
          type: 'slash',
          from: targetHex,
          to: attackPos,
          color: '#fca5a5',
          attackerUid: targetUnit.uid,
          defenderUid: active.uid,
        }),
      );
      vfx.push(
        makeVfx({
          type: 'damage_text',
          to: attackPos,
          text: `-${retApplied.actualDamage}`,
          color: '#fca5a5',
          isKill: movedActive.count === 0,
          defenderUid: active.uid,
        }),
      );
      log.push(
        `${tName} riposte contre ${aName} : ${retApplied.actualDamage} dégâts${retApplied.kills > 0 ? ` (${retApplied.kills} mort${retApplied.kills > 1 ? 's' : ''})` : ''}.`,
      );
    }

    return advanceTurn({ ...state, units, vfxQueue: vfx, log });
  }

  // 4) Move to empty reachable hex
  const reachable = getReachableMoveHexes(state, active);
  if (!reachable.has(hexKey(targetHex))) return state;

  pushMoveVfxIfMoved(targetHex);
  units = units.map((u) =>
    u.uid === active.uid
      ? { ...u, col: targetHex.col, row: targetHex.row, actedThisRound: true }
      : u,
  );
  log.push(`${aName} se déplace en (${targetHex.col}, ${targetHex.row}).`);

  return advanceTurn({ ...state, units, vfxQueue: vfx, log });
}

export function castSpellOnHex(
  state: CombatState,
  spellId: SpellId,
  targetHex: HexCoord,
  casterHero: HeroState,
): { ok: boolean; state: CombatState; hero: HeroState; reason?: string } {
  if (state.phase !== 'active') {
    return { ok: false, state, hero: casterHero, reason: 'Le combat n’est pas actif.' };
  }
  if (state.spellCastThisRound) {
    return { ok: false, state, hero: casterHero, reason: 'Un seul sort par round.' };
  }
  const spell = SPELLS[spellId];
  if (!spell) {
    return { ok: false, state, hero: casterHero, reason: 'Sort inconnu.' };
  }
  if (!casterHero.spells.includes(spellId)) {
    return { ok: false, state, hero: casterHero, reason: 'Sort non maîtrisé.' };
  }

  const stats = computeEffectiveStats(casterHero);
  const cost = Math.max(1, spell.manaCost - stats.spellCostReduction);
  if (casterHero.mana < cost) {
    return { ok: false, state, hero: casterHero, reason: 'Mana insuffisant.' };
  }

  const casterSide: 'player' | 'enemy' = casterHero.owner === 'player' ? 'player' : 'enemy';
  const fireMult = spell.element === 'fire' ? 1 + stats.fireDamagePct / 100 : 1;
  const power = Math.round((spell.basePower + stats.spellPower * spell.powerMultiplier) * fireMult);

  let units = state.units.map((u) => ({ ...u }));
  const vfx = [...state.vfxQueue];
  const log = [...state.log];
  const targetUnit = getUnitAt(state, targetHex);
  let validCast = false;

  switch (spell.id) {
    case 'fire_bolt': {
      if (!targetUnit || targetUnit.side === casterSide) break;
      validCast = true;
      if (targetUnit.abilities.includes('fire_immune')) {
        vfx.push(makeVfx({ type: 'fire_spell', to: targetHex, color: '#fb923c' }));
        vfx.push(makeVfx({ type: 'damage_text', to: targetHex, text: 'IMMUNISÉ', color: '#94a3b8' }));
        log.push(`${spell.name} : cible immunisée au feu.`);
      } else {
        const applied = applyDamageToUnit(targetUnit, power);
        units = units.map((u) => (u.uid === targetUnit.uid ? applied.unit : u));
        vfx.push(makeVfx({ type: 'fire_spell', to: targetHex, color: '#f97316' }));
        vfx.push(
          makeVfx({
            type: 'damage_text',
            to: targetHex,
            text: `-${applied.actualDamage}`,
            color: '#fb923c',
            isKill: applied.unit.count === 0,
          }),
        );
        log.push(`${spell.name} inflige ${applied.actualDamage} dégâts (${applied.kills} mort${applied.kills > 1 ? 's' : ''}).`);
      }
      break;
    }
    case 'cinder_breath':
    case 'meteor_shower': {
      if (!isValidHex(targetHex)) break;
      validCast = true;
      const aoeCoords = [targetHex, ...getHexNeighbors(targetHex)];
      vfx.push(
        makeVfx({
          type: spell.id === 'meteor_shower' ? 'meteor' : 'dragon_breath',
          to: targetHex,
          color: '#f97316',
        }),
      );
      let hits = 0;
      for (const coord of aoeCoords) {
        const victim = units.find(
          (u) => u.count > 0 && u.side !== casterSide && u.col === coord.col && u.row === coord.row,
        );
        if (!victim) continue;
        hits += 1;
        if (victim.abilities.includes('fire_immune')) {
          vfx.push(makeVfx({ type: 'damage_text', to: coord, text: 'IMMUNISÉ', color: '#94a3b8' }));
        } else {
          const isCenter = coord.col === targetHex.col && coord.row === targetHex.row;
          const dmg = isCenter ? power : Math.round(power * (spell.id === 'meteor_shower' ? 0.85 : 0.7));
          const applied = applyDamageToUnit(victim, dmg);
          units = units.map((u) => (u.uid === victim.uid ? applied.unit : u));
          vfx.push(
            makeVfx({
              type: 'damage_text',
              to: coord,
              text: `-${applied.actualDamage}`,
              color: '#f97316',
              isKill: applied.unit.count === 0,
            }),
          );
        }
      }
      log.push(`${spell.name} embrase la zone (${hits} cible${hits > 1 ? 's' : ''}).`);
      break;
    }
    case 'scale_armor': {
      if (!targetUnit || targetUnit.side !== casterSide) break;
      validCast = true;
      const rounds = spell.durationRounds ?? 3;
      units = units.map((u) =>
        u.uid === targetUnit.uid
          ? { ...u, buffs: { ...u.buffs, scaleArmorRounds: rounds } }
          : u,
      );
      vfx.push(makeVfx({ type: 'buff', to: targetHex, color: '#fbbf24', text: 'ARMURE' }));
      log.push(`${spell.name} renforce ${UNITS[targetUnit.unitId]?.name ?? targetUnit.unitId} (${rounds} tours).`);
      break;
    }
    case 'haste': {
      if (!targetUnit || targetUnit.side !== casterSide) break;
      validCast = true;
      const rounds = spell.durationRounds ?? 3;
      units = units.map((u) =>
        u.uid === targetUnit.uid
          ? { ...u, buffs: { ...u.buffs, hasteRounds: rounds } }
          : u,
      );
      vfx.push(makeVfx({ type: 'buff', to: targetHex, color: '#38bdf8', text: 'HÂTE' }));
      log.push(`${spell.name} accélère ${UNITS[targetUnit.unitId]?.name ?? targetUnit.unitId} (${rounds} tours).`);
      break;
    }
    case 'dragon_fury': {
      const rounds = spell.durationRounds ?? 2;
      validCast = true;
      if (spell.targetType === 'all_allies') {
        units = units.map((u) => {
          if (u.count > 0 && u.side === casterSide) {
            vfx.push(makeVfx({ type: 'buff', to: { col: u.col, row: u.row }, color: '#f43f5e', text: 'FURIE' }));
            return { ...u, buffs: { ...u.buffs, furyRounds: rounds } };
          }
          return u;
        });
        log.push(`${spell.name} galvanise toute l’armée (+4 Attaque, ${rounds} tours).`);
      } else if (targetUnit && targetUnit.side === casterSide) {
        units = units.map((u) =>
          u.uid === targetUnit.uid ? { ...u, buffs: { ...u.buffs, furyRounds: rounds } } : u,
        );
        vfx.push(makeVfx({ type: 'buff', to: targetHex, color: '#f43f5e', text: 'FURIE' }));
        log.push(`${spell.name} galvanise ${UNITS[targetUnit.unitId]?.name ?? targetUnit.unitId}.`);
      } else {
        validCast = false;
      }
      break;
    }
    case 'minor_resurrection': {
      if (!targetUnit || targetUnit.side !== casterSide) break;
      validCast = true;
      const healed = applyHealingToUnit(targetUnit, power);
      units = units.map((u) => (u.uid === targetUnit.uid ? healed.unit : u));
      vfx.push(makeVfx({ type: 'heal', to: targetHex, color: '#34d399' }));
      vfx.push(
        makeVfx({
          type: 'heal_text',
          to: targetHex,
          text: `+${healed.actualHeal}`,
          color: '#4ade80',
        }),
      );
      log.push(
        `${spell.name} restaure ${healed.actualHeal} PV${healed.revived > 0 ? ` (${healed.revived} relevé${healed.revived > 1 ? 's' : ''})` : ''}.`,
      );
      break;
    }
    case 'ice_shackle': {
      if (!targetUnit || targetUnit.side === casterSide) break;
      validCast = true;
      const rounds = spell.durationRounds ?? 2;
      const applied = applyDamageToUnit(targetUnit, power);
      units = units.map((u) =>
        u.uid === targetUnit.uid
          ? {
              ...applied.unit,
              buffs: { ...applied.unit.buffs, iceShackleRounds: rounds },
            }
          : u,
      );
      vfx.push(makeVfx({ type: 'frost', to: targetHex, color: '#67e8f9' }));
      vfx.push(
        makeVfx({
          type: 'damage_text',
          to: targetHex,
          text: `-${applied.actualDamage}`,
          color: '#67e8f9',
          isKill: applied.unit.count === 0,
        }),
      );
      log.push(`${spell.name} inflige ${applied.actualDamage} dégâts de givre et ralentit la cible.`);
      break;
    }
  }

  if (!validCast) {
    return { ok: false, state, hero: casterHero, reason: 'Cible invalide pour ce sort.' };
  }

  const nextHero: HeroState = {
    ...casterHero,
    mana: Math.max(0, casterHero.mana - cost),
  };

  let nextState: CombatState = {
    ...state,
    units,
    vfxQueue: vfx,
    log,
    spellCastThisRound: true,
    selectedSpellId: null,
  };

  const quick = checkCombatOutcomeQuick(nextState);
  if (quick) {
    nextState = {
      ...nextState,
      phase: quick,
      activeUnitId: null,
      turnOrder: [],
    };
  } else {
    const order = buildTurnOrder(nextState.units);
    nextState = {
      ...nextState,
      turnOrder: order,
      activeUnitId: order.includes(nextState.activeUnitId ?? '') ? nextState.activeUnitId : order[0] ?? null,
    };
  }

  return { ok: true, state: nextState, hero: nextHero };
}

export type AiCombatDecision =
  | { type: 'attack'; targetHex: HexCoord }
  | { type: 'heal'; targetHex: HexCoord }
  | { type: 'gate'; targetHex: HexCoord }
  | { type: 'move'; targetHex: HexCoord }
  | { type: 'defend' };

export function computeAiCombatAction(
  state: CombatState,
  activeUnit: CombatUnit,
): AiCombatDecision {
  const enemies = state.units.filter((u) => u.count > 0 && u.side !== activeUnit.side);
  if (enemies.length === 0) {
    return { type: 'defend' };
  }

  // 1) Heal wounded ally if flame priestess has charges
  if (activeUnit.healCharges > 0) {
    const wounded = state.units
      .filter(
        (u) =>
          u.count > 0 &&
          u.side === activeUnit.side &&
          u.uid !== activeUnit.uid &&
          getTotalHp(u) < u.initialCount * u.maxHp * 0.65,
      )
      .sort((a, b) => getTotalHp(a) / (a.initialCount * a.maxHp) - getTotalHp(b) / (b.initialCount * b.maxHp));
    if (wounded.length > 0) {
      return { type: 'heal', targetHex: { col: wounded[0].col, row: wounded[0].row } };
    }
  }

  // 2) Ranged shot if free to shoot
  if (canUnitShoot(activeUnit, state.units)) {
    const ranked = [...enemies].sort((a, b) => {
      const scoreA = (a.range > 1 ? 80 : 0) + (a.healCharges > 0 ? 60 : 0) + 1000 / Math.max(1, getTotalHp(a));
      const scoreB = (b.range > 1 ? 80 : 0) + (b.healCharges > 0 ? 60 : 0) + 1000 / Math.max(1, getTotalHp(b));
      return scoreB - scoreA;
    });
    return { type: 'attack', targetHex: { col: ranked[0].col, row: ranked[0].row } };
  }

  // 3) Attackable melee enemies
  let bestTarget: { enemy: CombatUnit; score: number } | null = null;
  for (const enemy of enemies) {
    const positions = getAttackPositionsForTarget(state, activeUnit, { col: enemy.col, row: enemy.row });
    if (positions.length === 0) continue;
    const range = calculateDamageRange(state, activeUnit, enemy, true);
    const avgDmg = (range.min + range.max) / 2;
    const kills = avgDmg >= getTotalHp(enemy) ? 150 : 0;
    const score =
      avgDmg +
      kills +
      (enemy.range > 1 ? 65 : 0) +
      (enemy.healCharges > 0 ? 50 : 0) +
      positions[0].breathBonus -
      (enemy.retaliationsLeft > 0 ? 15 : 0);
    if (!bestTarget || score > bestTarget.score) {
      bestTarget = { enemy, score };
    }
  }
  if (bestTarget) {
    return { type: 'attack', targetHex: { col: bestTarget.enemy.col, row: bestTarget.enemy.row } };
  }

  // 4) Siege gate attack if reachable
  const gate = getGateWall(state);
  if (gate && activeUnit.owner === 'attacker') {
    const gatePositions = getAttackPositionsForTarget(state, activeUnit, { col: gate.col, row: gate.row });
    if (gatePositions.length > 0) {
      return { type: 'gate', targetHex: { col: gate.col, row: gate.row } };
    }
  }

  // 5) Move toward nearest enemy (or gate if ground attacker blocked by wall)
  const reachable = getReachableMoveHexes(state, activeUnit);
  if (reachable.size === 0) {
    return { type: 'defend' };
  }

  const blocked = getBlockedHexesForUnit(state, activeUnit);
  let targetGoal: HexCoord | null = null;
  let bestPathLen = Infinity;

  for (const enemy of enemies) {
    const path = findHexPath(
      { col: activeUnit.col, row: activeUnit.row },
      { col: enemy.col, row: enemy.row },
      blocked,
      activeUnit.flying,
      true,
    );
    if (path && path.length < bestPathLen) {
      bestPathLen = path.length;
      targetGoal = { col: enemy.col, row: enemy.row };
    }
  }

  if (!targetGoal && gate && activeUnit.owner === 'attacker') {
    targetGoal = { col: gate.col, row: gate.row };
  }

  if (!targetGoal) {
    return { type: 'defend' };
  }

  let bestStep: HexCoord | null = null;
  let bestDist = hexDistance({ col: activeUnit.col, row: activeUnit.row }, targetGoal);

  for (const key of reachable.keys()) {
    const [colStr, rowStr] = key.split(',');
    const coord = { col: Number(colStr), row: Number(rowStr) };
    const d = hexDistance(coord, targetGoal);
    if (d < bestDist) {
      bestDist = d;
      bestStep = coord;
    }
  }

  if (bestStep) {
    return { type: 'move', targetHex: bestStep };
  }

  return { type: 'defend' };
}

export function stepCombatAi(
  state: CombatState,
  aiHero?: HeroState | null,
): { state: CombatState; hero: HeroState | null } {
  if (state.phase !== 'active' || !state.activeUnitId) {
    return { state, hero: aiHero ?? null };
  }

  const active = state.units.find((u) => u.uid === state.activeUnitId && u.count > 0);
  if (!active) {
    return { state: advanceTurn(state), hero: aiHero ?? null };
  }

  let workingState = state;
  let workingHero = aiHero ?? null;

  // Optional AI spellcast once per round
  if (workingHero && !workingState.spellCastThisRound && workingHero.owner === (active.side === 'player' ? 'player' : 'enemy')) {
    const attackSpell = (['meteor_shower', 'cinder_breath', 'fire_bolt', 'ice_shackle'] as SpellId[]).find(
      (id) => workingHero!.spells.includes(id) && workingHero!.mana >= SPELLS[id].manaCost,
    );
    if (attackSpell) {
      const target = workingState.units
        .filter((u) => u.count > 0 && u.side !== active.side)
        .sort((a, b) => getTotalHp(b) - getTotalHp(a))[0];
      if (target) {
        const castRes = castSpellOnHex(workingState, attackSpell, { col: target.col, row: target.row }, workingHero);
        if (castRes.ok) {
          workingState = castRes.state;
          workingHero = castRes.hero;
          if (workingState.phase !== 'active') {
            return { state: workingState, hero: workingHero };
          }
        }
      }
    }
  }

  const currentActive = workingState.units.find((u) => u.uid === workingState.activeUnitId && u.count > 0);
  if (!currentActive) {
    return { state: advanceTurn(workingState), hero: workingHero };
  }

  const decision = computeAiCombatAction(workingState, currentActive);
  if (decision.type === 'defend') {
    return { state: combatDefendTurn(workingState), hero: workingHero };
  }
  const isFreeBreath =
    workingHero && currentActive.side === 'player'
      ? computeEffectiveStats(workingHero).freeDragonBreath
      : false;
  return {
    state: executeCombatAction(workingState, decision.targetHex, isFreeBreath),
    hero: workingHero,
  };
}

export interface CombatRewardContext {
  baseXp?: number;
  baseGold?: number;
  resourcesEarned?: Partial<Resources>;
  lootedArtifactId?: string;
  unlockedHeroId?: string;
  capturedTownName?: string;
}

export function checkCombatEnd(
  state: CombatState,
  rewards: CombatRewardContext = {},
): CombatResult | null {
  const outcome = state.phase === 'victory' || state.phase === 'defeat'
    ? state.phase
    : checkCombatOutcomeQuick(state);
  if (!outcome) return null;

  const lossMapPlayer = new Map<string, number>();
  const lossMapEnemy = new Map<string, number>();
  let defeatedPowerXp = 0;

  for (const unit of state.units) {
    const lost = Math.max(0, unit.initialCount - unit.count);
    if (unit.side === 'player') {
      if (lost > 0) lossMapPlayer.set(unit.unitId, (lossMapPlayer.get(unit.unitId) ?? 0) + lost);
    } else {
      if (lost > 0) lossMapEnemy.set(unit.unitId, (lossMapEnemy.get(unit.unitId) ?? 0) + lost);
      const def = UNITS[unit.unitId];
      defeatedPowerXp += lost * (def ? Math.round(def.hp * 1.4 + (def.isBossUnit ? 600 : 0)) : 25);
    }
  }

  const playerLosses = Array.from(lossMapPlayer.entries()).map(([unitId, lost]) => ({ unitId, lost }));
  const enemyLosses = Array.from(lossMapEnemy.entries()).map(([unitId, lost]) => ({ unitId, lost }));

  const xpEarned =
    outcome === 'victory'
      ? (rewards.baseXp ?? 120) + Math.round(defeatedPowerXp)
      : Math.round(defeatedPowerXp * 0.25);

  const goldEarned =
    outcome === 'victory'
      ? (rewards.baseGold ?? 250) + Math.round(defeatedPowerXp * 1.2)
      : 0;

  return {
    outcome,
    xpEarned,
    goldEarned,
    resourcesEarned: outcome === 'victory' ? { ...(rewards.resourcesEarned ?? {}) } : {},
    lootedArtifactId: outcome === 'victory' ? rewards.lootedArtifactId : undefined,
    unlockedHeroId: outcome === 'victory' ? rewards.unlockedHeroId : undefined,
    capturedTownName: outcome === 'victory' ? rewards.capturedTownName : undefined,
    playerLosses,
    enemyLosses,
    summary:
      outcome === 'victory'
        ? 'Victoire éclatante sur le champ de cendres !'
        : 'Votre armée a été brisée sur le champ de bataille.',
  };
}
