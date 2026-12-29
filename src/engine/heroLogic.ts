import { ARTIFACT_SETS, ARTIFACTS, HERO_DEFINITIONS, TALENTS, UNITS } from '../data';
import type {
  ActiveSetBonusInfo,
  ArtifactBonuses,
  ArtifactSetId,
  ArtifactSlot,
  EffectiveHeroStats,
  HeroCarryoverSnapshot,
  HeroState,
  HeroTalentId,
  OwnerId,
  UnitStack,
} from '../types/game';

export const ARMY_SLOT_COUNT = 6;
export const BASE_MOVEMENT = 1000;

const ALL_TALENT_IDS: readonly HeroTalentId[] = [
  'tactician',
  'dragon_lord',
  'pyromancer',
  'iron_bastion',
  'treasure_hunter',
  'logistics',
  'archmage',
  'blood_retaliation',
];

const STAT_CYCLE: readonly {
  key: 'attack' | 'defense' | 'spellPower' | 'knowledge';
  label: string;
}[] = [
  { key: 'attack', label: 'Attaque' },
  { key: 'defense', label: 'Défense' },
  { key: 'spellPower', label: 'Puissance' },
  { key: 'knowledge', label: 'Savoir' },
];

interface BonusAccumulator {
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  fireDamagePct: number;
  allUnitAttack: number;
  allUnitDefense: number;
  dragonAttack: number;
  dragonDefense: number;
  dragonHpPct: number;
  dailyGold: number;
  movementBonus: number;
  extraRetaliation: number;
  spellCostReduction: number;
  armySpeedBonus: number;
  xpBonusPct: number;
}

function emptyAccumulator(): BonusAccumulator {
  return {
    attack: 0,
    defense: 0,
    spellPower: 0,
    knowledge: 0,
    fireDamagePct: 0,
    allUnitAttack: 0,
    allUnitDefense: 0,
    dragonAttack: 0,
    dragonDefense: 0,
    dragonHpPct: 0,
    dailyGold: 0,
    movementBonus: 0,
    extraRetaliation: 0,
    spellCostReduction: 0,
    armySpeedBonus: 0,
    xpBonusPct: 0,
  };
}

function addBonuses(acc: BonusAccumulator, bonuses?: ArtifactBonuses): void {
  if (!bonuses) return;
  acc.attack += bonuses.attack ?? 0;
  acc.defense += bonuses.defense ?? 0;
  acc.spellPower += bonuses.spellPower ?? 0;
  acc.knowledge += bonuses.knowledge ?? 0;
  acc.fireDamagePct += bonuses.fireDamagePct ?? 0;
  acc.allUnitAttack += bonuses.allUnitAttack ?? 0;
  acc.allUnitDefense += bonuses.allUnitDefense ?? 0;
  acc.dragonAttack += bonuses.dragonAttack ?? 0;
  acc.dragonDefense += bonuses.dragonDefense ?? 0;
  acc.dragonHpPct += bonuses.dragonHpPct ?? 0;
  acc.dailyGold += bonuses.dailyGold ?? 0;
  acc.movementBonus += bonuses.movementBonus ?? 0;
  acc.extraRetaliation += bonuses.extraRetaliation ?? 0;
  acc.spellCostReduction += bonuses.spellCostReduction ?? 0;
  acc.armySpeedBonus += bonuses.armySpeedBonus ?? 0;
  acc.xpBonusPct += bonuses.xpBonusPct ?? 0;
}

function applyTalentBonuses(acc: BonusAccumulator, talentId: HeroTalentId, rank: number): void {
  if (rank <= 0) return;
  switch (talentId) {
    case 'tactician':
      acc.allUnitAttack += rank;
      acc.allUnitDefense += rank;
      break;
    case 'dragon_lord':
      acc.dragonAttack += 2 * rank;
      acc.dragonDefense += 2 * rank;
      acc.dragonHpPct += 10 * rank;
      break;
    case 'pyromancer':
      acc.fireDamagePct += 20 * rank;
      break;
    case 'iron_bastion':
      acc.defense += 2 * rank;
      acc.allUnitDefense += rank;
      break;
    case 'treasure_hunter':
      acc.dailyGold += 200 * rank;
      acc.xpBonusPct += 15 * rank;
      break;
    case 'logistics':
      acc.movementBonus += 300 * rank;
      break;
    case 'archmage':
      acc.knowledge += 2 * rank;
      acc.spellPower += rank;
      acc.spellCostReduction += rank;
      break;
    case 'blood_retaliation':
      acc.extraRetaliation += rank;
      break;
  }
}

export function computeEffectiveStats(hero: HeroState): EffectiveHeroStats {
  const acc = emptyAccumulator();
  let unlimitedRetaliation = false;
  let freeDragonBreath = false;

  const setCounts: Partial<Record<ArtifactSetId, number>> = {};

  for (const artifactId of Object.values(hero.equipped)) {
    if (!artifactId) continue;
    const artifact = ARTIFACTS[artifactId];
    if (!artifact) continue;
    addBonuses(acc, artifact.bonuses);
    if (artifact.setId) {
      setCounts[artifact.setId] = (setCounts[artifact.setId] ?? 0) + 1;
    }
  }

  const activeSets: ActiveSetBonusInfo[] = [];
  for (const setId of Object.keys(ARTIFACT_SETS) as ArtifactSetId[]) {
    const setDef = ARTIFACT_SETS[setId];
    const count = setCounts[setId] ?? 0;
    const active2 = count >= 2;
    const active3 = count >= 3;
    if (active2) addBonuses(acc, setDef.bonus2);
    if (active3) addBonuses(acc, setDef.bonus3);
    if (count > 0) {
      activeSets.push({
        setId,
        name: setDef.name,
        equippedCount: count,
        totalPieces: setDef.pieces.length,
        active2,
        active3,
      });
    }
  }

  for (const [talentKey, rank] of Object.entries(hero.talents)) {
    if (typeof rank === 'number' && rank > 0) {
      applyTalentBonuses(acc, talentKey as HeroTalentId, rank);
    }
  }

  const heroDef = HERO_DEFINITIONS[hero.definitionId];
  if (heroDef?.specialty) {
    addBonuses(acc, heroDef.specialty.bonuses);
    if (heroDef.specialty.unlimitedRetaliation) unlimitedRetaliation = true;
    if (heroDef.specialty.freeDragonBreath) freeDragonBreath = true;
  }

  const attack = hero.attack + acc.attack;
  const defense = hero.defense + acc.defense;
  const spellPower = hero.spellPower + acc.spellPower;
  const knowledge = hero.knowledge + acc.knowledge;

  return {
    attack,
    defense,
    spellPower,
    knowledge,
    maxMana: Math.max(10, knowledge * 10),
    maxMovement: BASE_MOVEMENT + acc.movementBonus,
    bonusAttack: acc.attack,
    bonusDefense: acc.defense,
    bonusSpellPower: acc.spellPower,
    bonusKnowledge: acc.knowledge,
    fireDamagePct: acc.fireDamagePct,
    allUnitAttack: acc.allUnitAttack,
    allUnitDefense: acc.allUnitDefense,
    dragonAttack: acc.dragonAttack,
    dragonDefense: acc.dragonDefense,
    dragonHpPct: acc.dragonHpPct,
    dailyGold: acc.dailyGold,
    extraRetaliation: acc.extraRetaliation,
    unlimitedRetaliation,
    spellCostReduction: acc.spellCostReduction,
    armySpeedBonus: acc.armySpeedBonus,
    xpBonusPct: acc.xpBonusPct,
    freeDragonBreath,
    activeSets,
  };
}

export function countTotalArmyPower(army: (UnitStack | null)[]): number {
  let total = 0;
  for (const stack of army) {
    if (!stack || stack.count <= 0) continue;
    const def = UNITS[stack.unitId];
    if (!def) continue;
    const avgDmg = (def.damageMin + def.damageMax) / 2;
    const unitScore =
      def.hp * 0.45 +
      avgDmg * 3.4 +
      (def.attack + def.defense) * 2.2 +
      def.speed * 3 +
      (def.flying ? 10 : 0) +
      (def.range > 1 ? 12 : 0) +
      (def.isDragon ? 40 : 0) +
      (def.isBossUnit ? 80 : 0);
    total += unitScore * stack.count;
  }
  return Math.round(total);
}

export function pickTalentChoices(hero: HeroState, count = 3): HeroTalentId[] {
  const eligible = ALL_TALENT_IDS.filter((id) => {
    const def = TALENTS[id];
    const currentRank = hero.talents[id] ?? 0;
    return def ? currentRank < def.maxRank : currentRank < 3;
  });

  if (eligible.length <= count) {
    return [...eligible];
  }

  // Deterministic rotation seeded by hero id and level so choices are varied and reproducible.
  let seed = hero.level * 31 + hero.pendingLevelUps * 17;
  for (let i = 0; i < hero.id.length; i++) {
    seed = (seed * 31 + hero.id.charCodeAt(i)) >>> 0;
  }

  const pool = [...eligible];
  const picked: HeroTalentId[] = [];
  while (picked.length < count && pool.length > 0) {
    const idx = seed % pool.length;
    picked.push(pool.splice(idx, 1)[0]);
    seed = (seed * 1103515245 + 12345) >>> 0;
  }
  return picked;
}

export interface AwardXpResult {
  hero: HeroState;
  xpGained: number;
  levelsGained: number;
  statGainedList: string[];
  talentChoices: HeroTalentId[];
}

export function awardHeroXp(hero: HeroState, rawXp: number): AwardXpResult {
  const prevStats = computeEffectiveStats(hero);
  const adjustedXp = Math.max(0, Math.round(rawXp * (1 + prevStats.xpBonusPct / 100)));

  const next: HeroState = {
    ...hero,
    army: hero.army.map((s) => (s ? { ...s } : null)),
    equipped: { ...hero.equipped },
    inventory: [...hero.inventory],
    spells: [...hero.spells],
    talents: { ...hero.talents },
    visitedShrines: [...hero.visitedShrines],
    visitedSteles: [...hero.visitedSteles],
    visitedForgeAltars: [...hero.visitedForgeAltars],
    xp: hero.xp + adjustedXp,
  };

  let levelsGained = 0;
  const statGainedList: string[] = [];

  while (next.xp >= next.nextLevelXp) {
    next.level += 1;
    levelsGained += 1;
    next.pendingLevelUps += 1;

    const cycleEntry = STAT_CYCLE[(next.level - 2) % STAT_CYCLE.length];
    next[cycleEntry.key] += 1;
    statGainedList.push(cycleEntry.label);

    next.nextLevelXp += 1000 + (next.level - 1) * 350;
  }

  const updatedStats = computeEffectiveStats(next);
  const manaDelta = Math.max(0, updatedStats.maxMana - prevStats.maxMana);
  next.maxMana = updatedStats.maxMana;
  next.mana = Math.min(next.maxMana, next.mana + manaDelta);
  next.maxMovement = updatedStats.maxMovement;

  return {
    hero: next,
    xpGained: adjustedXp,
    levelsGained,
    statGainedList,
    talentChoices: levelsGained > 0 ? pickTalentChoices(next, 3) : [],
  };
}

export function createHeroFromDefinition(
  defId: string,
  owner: OwnerId,
  x: number,
  y: number,
  snapshot?: HeroCarryoverSnapshot | null,
): HeroState {
  const def = HERO_DEFINITIONS[defId];
  if (!def) {
    throw new Error(`Définition de héros introuvable : ${defId}`);
  }

  const slotCount = Math.max(ARMY_SLOT_COUNT, def.startingArmy.length);
  const army: (UnitStack | null)[] = Array.from({ length: slotCount }, (_, i) => {
    const stack = def.startingArmy[i];
    return stack ? { unitId: stack.unitId, count: stack.count } : null;
  });

  const equipped: Partial<Record<ArtifactSlot, string>> = {};
  const inventory: string[] = [];

  for (const artifactId of def.startingArtifacts ?? []) {
    const art = ARTIFACTS[artifactId];
    if (!art) continue;
    if (!equipped[art.slot]) {
      equipped[art.slot] = artifactId;
    } else {
      inventory.push(artifactId);
    }
  }

  const baseHero: HeroState = {
    id: owner === 'player' ? def.id : `${def.id}_${x}_${y}`,
    definitionId: def.id,
    owner,
    x,
    y,
    level: 1,
    xp: 0,
    nextLevelXp: 1000,
    attack: def.baseStats.attack,
    defense: def.baseStats.defense,
    spellPower: def.baseStats.spellPower,
    knowledge: def.baseStats.knowledge,
    mana: def.baseStats.knowledge * 10,
    maxMana: def.baseStats.knowledge * 10,
    movement: BASE_MOVEMENT,
    maxMovement: BASE_MOVEMENT,
    army,
    equipped,
    inventory,
    spells: [...def.startingSpells],
    talents: {},
    pendingLevelUps: 0,
    visitedShrines: [],
    visitedSteles: [],
    visitedForgeAltars: [],
  };

  const merged = snapshot ? applyHeroSnapshot(baseHero, snapshot) : baseHero;
  const stats = computeEffectiveStats(merged);
  return {
    ...merged,
    maxMana: stats.maxMana,
    mana: stats.maxMana,
    maxMovement: stats.maxMovement,
    movement: stats.maxMovement,
  };
}

export function mergeOrAddStack(
  army: (UnitStack | null)[],
  unitId: string,
  count: number,
): { army: (UnitStack | null)[]; added: boolean } {
  const copy = army.map((s) => (s ? { ...s } : null));
  if (count <= 0) {
    return { army: copy, added: false };
  }

  const existingIdx = copy.findIndex((s) => s !== null && s.unitId === unitId);
  if (existingIdx !== -1 && copy[existingIdx]) {
    copy[existingIdx] = {
      unitId,
      count: copy[existingIdx]!.count + count,
    };
    return { army: copy, added: true };
  }

  const emptyIdx = copy.findIndex((s) => s === null);
  if (emptyIdx !== -1) {
    copy[emptyIdx] = { unitId, count };
    return { army: copy, added: true };
  }

  return { army: copy, added: false };
}

export function splitStack(army: (UnitStack | null)[], slotIndex: number): (UnitStack | null)[] {
  const copy = army.map((s) => (s ? { ...s } : null));
  const stack = copy[slotIndex];
  if (!stack || stack.count < 2) return copy;

  const emptyIdx = copy.findIndex((s) => s === null);
  if (emptyIdx === -1) return copy;

  const moved = Math.floor(stack.count / 2);
  const kept = stack.count - moved;
  copy[slotIndex] = { unitId: stack.unitId, count: kept };
  copy[emptyIdx] = { unitId: stack.unitId, count: moved };
  return copy;
}

export function snapshotHero(hero: HeroState): HeroCarryoverSnapshot {
  return {
    definitionId: hero.definitionId,
    level: hero.level,
    xp: hero.xp,
    nextLevelXp: hero.nextLevelXp,
    attack: hero.attack,
    defense: hero.defense,
    spellPower: hero.spellPower,
    knowledge: hero.knowledge,
    equipped: { ...hero.equipped },
    inventory: [...hero.inventory],
    spells: [...hero.spells],
    talents: { ...hero.talents },
  };
}

export function applyHeroSnapshot(
  hero: HeroState,
  snapshot: HeroCarryoverSnapshot,
): HeroState {
  const merged: HeroState = {
    ...hero,
    level: snapshot.level,
    xp: snapshot.xp,
    nextLevelXp: snapshot.nextLevelXp,
    attack: snapshot.attack,
    defense: snapshot.defense,
    spellPower: snapshot.spellPower,
    knowledge: snapshot.knowledge,
    equipped: { ...snapshot.equipped },
    inventory: [...snapshot.inventory],
    spells: [...snapshot.spells],
    talents: { ...snapshot.talents },
  };
  const stats = computeEffectiveStats(merged);
  merged.maxMana = stats.maxMana;
  merged.mana = Math.min(merged.mana, merged.maxMana);
  merged.maxMovement = stats.maxMovement;
  merged.movement = Math.min(merged.movement, merged.maxMovement);
  return merged;
}
