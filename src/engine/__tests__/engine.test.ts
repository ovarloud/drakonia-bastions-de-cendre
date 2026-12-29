import { beforeEach, describe, expect, it } from 'vitest';
import {
  ARTIFACTS,
  BUILDINGS,
  CHAPTERS,
  FACTIONS,
  getFaction,
  getFactionBuildingMeta,
  getFactionUnitForDwelling,
  getFactionUnitOrder,
  getUnit,
  HERO_DEFINITIONS,
  PLAYABLE_FACTIONS,
  SPELLS,
  UNITS,
} from '../../data';
import type { BuildingId, FactionId } from '../../types/game';
import {
  findAdventurePath,
  isTerrainWalkable,
  revealFog,
} from '../adventureMap';
import {
  castSpellOnHex,
  checkCombatEnd,
  combatDefendTurn,
  combatWaitTurn,
  createCombatState,
  executeCombatAction,
  getEnemyReachableHexes,
  getReachableMoveHexes,
  moveDeploymentUnit,
  startCombatBattle,
  stepCombatAi,
  swapDeploymentUnits,
} from '../combatEngine';
import {
  applyHeroSnapshot,
  awardHeroXp,
  computeEffectiveStats,
  createHeroFromDefinition,
  mergeOrAddStack,
  snapshotHero,
  splitStack,
} from '../heroLogic';
import {
  findHexPath,
  getBreathSecondHex,
  getHexNeighbors,
  getReachableHexes,
  hexDistance,
  hexKey,
} from '../hexGrid';
import {
  deleteSaveSlot,
  exportPayloadToJson,
  listSaveSlots,
  loadAutosave,
  loadGameSlot,
  loadSettings,
  parseImportedJson,
  saveAutosave,
  saveGameSlot,
  saveSettings,
} from '../saveSystem';
import {
  buildBuilding,
  canBuildBuilding,
  computeDailyIncome,
  processWeeklyGrowth,
  recruitCreature,
} from '../townLogic';
import { useGameStore } from '../../store/gameStore';

describe('hexGrid', () => {
  it('computes accurate odd-r distances and neighbors', () => {
    expect(hexDistance({ col: 0, row: 0 }, { col: 0, row: 0 })).toBe(0);
    expect(hexDistance({ col: 0, row: 0 }, { col: 1, row: 0 })).toBe(1);
    expect(hexDistance({ col: 0, row: 0 }, { col: 0, row: 1 })).toBe(1);
    expect(hexDistance({ col: 0, row: 0 }, { col: 1, row: 1 })).toBe(2);
    expect(hexDistance({ col: 2, row: 2 }, { col: 5, row: 2 })).toBe(3);

    expect(getHexNeighbors({ col: 0, row: 0 })).toHaveLength(2);
    expect(getHexNeighbors({ col: 5, row: 3 })).toHaveLength(6);
  });

  it('computes breath second hex along odd-r cube direction', () => {
    expect(getBreathSecondHex({ col: 2, row: 2 }, { col: 3, row: 2 })).toEqual({ col: 4, row: 2 });
    expect(getBreathSecondHex({ col: 0, row: 0 }, { col: 0, row: 1 })).toEqual({ col: 1, row: 2 });
    expect(getBreathSecondHex({ col: 1, row: 0 }, { col: 0, row: 0 })).toBeNull(); // off board
    expect(getBreathSecondHex({ col: 0, row: 0 }, { col: 2, row: 0 })).toBeNull(); // non-adjacent
  });

  it('distinguishes ground blocking vs flying bypass', () => {
    const wall = new Set<string>();
    for (let r = 0; r < 7; r++) {
      wall.add(hexKey({ col: 4, row: r }));
    }
    const groundReach = getReachableHexes({ col: 2, row: 3 }, 5, wall, false);
    expect(groundReach.has(hexKey({ col: 5, row: 3 }))).toBe(false);
    expect(findHexPath({ col: 2, row: 3 }, { col: 5, row: 3 }, wall, false)).toBeNull();

    const flyingReach = getReachableHexes({ col: 2, row: 3 }, 5, wall, true);
    expect(flyingReach.has(hexKey({ col: 5, row: 3 }))).toBe(true);
    expect(flyingReach.has(hexKey({ col: 4, row: 3 }))).toBe(false); // cannot land on wall
    expect(findHexPath({ col: 2, row: 3 }, { col: 5, row: 3 }, wall, true)).toEqual([{ col: 5, row: 3 }]);
  });
});

describe('campaign map integrity & 100% reachability', () => {
  it('registers all 6 campaign chapters and 4 playable factions', () => {
    expect(CHAPTERS.map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(PLAYABLE_FACTIONS.map((f) => f.id)).toEqual(
      expect.arrayContaining(['draconic', 'obsidian_legion', 'goblinoid', 'infernal']),
    );
    expect(PLAYABLE_FACTIONS.length).toBe(4);
  });

  for (const chapter of CHAPTERS) {
    it(`Chapter ${chapter.id} (${chapter.title}) has valid references and full reachability`, () => {
      if (chapter.playerFactionId) {
        expect(FACTIONS[chapter.playerFactionId], `Unknown playerFactionId ${chapter.playerFactionId}`).toBeDefined();
      }
      // Check dimensions
      expect(chapter.terrain.length).toBe(chapter.height);
      for (const row of chapter.terrain) {
        expect(row.length).toBe(chapter.width);
      }

      // Check playerStart walkability
      expect(
        isTerrainWalkable(chapter.terrain[chapter.playerStart.y][chapter.playerStart.x]),
      ).toBe(true);

      // BFS flood-fill from playerStart respecting findAdventurePath rules (no corner cut)
      const reachable = new Set<string>([`${chapter.playerStart.x},${chapter.playerStart.y}`]);
      const queue = [{ ...chapter.playerStart }];
      const dirs = [
        [1, 0, false],
        [-1, 0, false],
        [0, 1, false],
        [0, -1, false],
        [1, 1, true],
        [1, -1, true],
        [-1, 1, true],
        [-1, -1, true],
      ] as const;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const [dx, dy, diag] of dirs) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= chapter.width || ny >= chapter.height) continue;
          const key = `${nx},${ny}`;
          if (reachable.has(key)) continue;
          if (!isTerrainWalkable(chapter.terrain[ny][nx])) continue;
          if (diag) {
            if (
              !isTerrainWalkable(chapter.terrain[cur.y][nx]) ||
              !isTerrainWalkable(chapter.terrain[ny][cur.x])
            ) {
              continue;
            }
          }
          reachable.add(key);
          queue.push({ x: nx, y: ny });
        }
      }

      // Check towns
      for (const town of chapter.towns) {
        expect(FACTIONS[town.factionId], `Unknown factionId ${town.factionId} in ${town.id}`).toBeDefined();
        expect(
          isTerrainWalkable(chapter.terrain[town.y][town.x]),
          `Town ${town.id} not walkable`,
        ).toBe(true);
        expect(
          reachable.has(`${town.x},${town.y}`),
          `Town ${town.id} unreachable at (${town.x},${town.y})`,
        ).toBe(true);
        for (const bId of town.buildings) {
          expect(BUILDINGS[bId], `Unknown building ${bId} in ${town.id}`).toBeDefined();
          expect(getFactionBuildingMeta(town.factionId, bId).id).toBe(bId);
        }
        for (const unitId of Object.keys(town.availableUnits)) {
          expect(UNITS[unitId], `Unknown available unit ${unitId} in town ${town.id}`).toBeDefined();
        }
        for (const stack of town.garrison) {
          if (stack) {
            expect(UNITS[stack.unitId], `Unknown unit ${stack.unitId} in town ${town.id}`).toBeDefined();
          }
        }
        if (town.siegeBossUnit) {
          expect(UNITS[town.siegeBossUnit.unitId], `Unknown siegeBossUnit ${town.siegeBossUnit.unitId}`).toBeDefined();
        }
      }

      // Check enemy heroes
      for (const hero of chapter.enemyHeroes) {
        expect(HERO_DEFINITIONS[hero.definitionId], `Unknown heroDef ${hero.definitionId}`).toBeDefined();
        expect(isTerrainWalkable(chapter.terrain[hero.y][hero.x]), `Hero ${hero.id} not walkable`).toBe(true);
        expect(
          reachable.has(`${hero.x},${hero.y}`),
          `Hero ${hero.id} unreachable at (${hero.x},${hero.y})`,
        ).toBe(true);
        for (const stack of hero.army) {
          if (stack) expect(UNITS[stack.unitId], `Unknown unit ${stack.unitId}`).toBeDefined();
        }
        for (const sp of hero.spells) {
          expect(SPELLS[sp], `Unknown spell ${sp}`).toBeDefined();
        }
      }

      // Check objects
      for (const obj of chapter.objects) {
        expect(isTerrainWalkable(chapter.terrain[obj.y][obj.x]), `Object ${obj.id} not walkable`).toBe(true);
        expect(
          reachable.has(`${obj.x},${obj.y}`),
          `Object ${obj.id} unreachable at (${obj.x},${obj.y})`,
        ).toBe(true);
        if (obj.guardArmy) {
          for (const stack of obj.guardArmy) {
            expect(UNITS[stack.unitId], `Unknown guard unit ${stack.unitId} in ${obj.id}`).toBeDefined();
          }
        }
        if (obj.rewardArtifactId) {
          expect(ARTIFACTS[obj.rewardArtifactId], `Unknown artifact ${obj.rewardArtifactId}`).toBeDefined();
        }
        if (obj.shrineBonus?.spellId) {
          expect(SPELLS[obj.shrineBonus.spellId], `Unknown shrine spell ${obj.shrineBonus.spellId}`).toBeDefined();
        }
        if (obj.unlocksHeroId) {
          expect(HERO_DEFINITIONS[obj.unlocksHeroId], `Unknown unlocksHeroId ${obj.unlocksHeroId}`).toBeDefined();
        }
      }

      // Check quests
      for (const q of chapter.quests) {
        if (q.rewardArtifactId) {
          expect(ARTIFACTS[q.rewardArtifactId], `Unknown quest artifact ${q.rewardArtifactId}`).toBeDefined();
        }
        if (q.unlocksHeroId) {
          expect(HERO_DEFINITIONS[q.unlocksHeroId], `Unknown quest unlocksHeroId ${q.unlocksHeroId}`).toBeDefined();
        }
      }

      // Check pathfinding sanity on sample object
      const firstObj = chapter.objects[0];
      if (firstObj) {
        const path = findAdventurePath(chapter.terrain, chapter.playerStart, { x: firstObj.x, y: firstObj.y });
        expect(path).not.toBeNull();
      }

      // Fog reveal sanity
      const emptyFog = Array.from({ length: chapter.height }, () =>
        Array.from({ length: chapter.width }, () => false),
      );
      const lit = revealFog(emptyFog, chapter.playerStart.x, chapter.playerStart.y, 3);
      expect(lit[chapter.playerStart.y][chapter.playerStart.x]).toBe(true);
    });
  }
});

describe('heroLogic', () => {
  it('computes effective stats, 2pc/3pc artifact sets, and talents accurately', () => {
    const hero = createHeroFromDefinition('aldric', 'player', 2, 2);
    const baseStats = computeEffectiveStats(hero);
    // Aldric specialty: +1 allUnitAttack, +1 allUnitDefense
    expect(baseStats.allUnitAttack).toBe(1);
    expect(baseStats.allUnitDefense).toBe(1);

    // Equip 2pc then 3pc First Wyrm set
    const twoPiece = {
      ...hero,
      equipped: {
        helm: 'crown_first_wyrm',
        weapon: 'blade_sol_drakon',
      },
    };
    const stats2 = computeEffectiveStats(twoPiece);
    const fw2 = stats2.activeSets.find((s) => s.setId === 'first_wyrm');
    expect(fw2?.active2).toBe(true);
    expect(fw2?.active3).toBe(false);

    const threePiece = {
      ...hero,
      equipped: {
        helm: 'crown_first_wyrm',
        weapon: 'blade_sol_drakon',
        relic: 'heart_eternal_magma',
      },
      talents: {
        pyromancer: 2,
        logistics: 1,
        archmage: 1,
        treasure_hunter: 1,
        dragon_lord: 1,
      },
    };
    const stats3 = computeEffectiveStats(threePiece);
    const fw3 = stats3.activeSets.find((s) => s.setId === 'first_wyrm');
    expect(fw3?.active2).toBe(true);
    expect(fw3?.active3).toBe(true);
    expect(stats3.maxMovement).toBeGreaterThanOrEqual(1300); // logistics rank 1 = +300
    expect(stats3.fireDamagePct).toBeGreaterThanOrEqual(40); // pyromancer rank 2 = +40%
    expect(stats3.dragonHpPct).toBeGreaterThanOrEqual(10);
    expect(stats3.dailyGold).toBeGreaterThanOrEqual(200);

    // Check Obsidian Warden set
    const warden = {
      ...hero,
      equipped: {
        armor: 'cuirass_runic_basalt',
        ring: 'ring_ramparts',
        amulet: 'amulet_retaliation',
      },
    };
    const wardenStats = computeEffectiveStats(warden);
    const ow = wardenStats.activeSets.find((s) => s.setId === 'obsidian_warden');
    expect(ow?.active2).toBe(true);
    expect(ow?.active3).toBe(true);
  });

  it('handles multi-level XP awards, stack merging/splitting, and snapshots', () => {
    const hero = createHeroFromDefinition('aldric', 'player', 0, 0);
    const xpRes = awardHeroXp({ ...hero, talents: { treasure_hunter: 1 } }, 2500);
    expect(xpRes.xpGained).toBe(Math.round(2500 * 1.15));
    expect(xpRes.levelsGained).toBeGreaterThanOrEqual(2);
    expect(xpRes.hero.pendingLevelUps).toBe(xpRes.levelsGained);
    expect(xpRes.talentChoices.length).toBeGreaterThan(0);

    const merged = mergeOrAddStack(hero.army, 'kobold_lancer', 10);
    expect(merged.added).toBe(true);
    expect(merged.army[0]?.count).toBe(hero.army[0]!.count + 10);

    const split = splitStack(merged.army, 0);
    const total = split
      .filter((s) => s?.unitId === 'kobold_lancer')
      .reduce((sum, s) => sum + (s?.count ?? 0), 0);
    expect(total).toBe(merged.army[0]!.count);

    const snap = snapshotHero(xpRes.hero);
    const restored = applyHeroSnapshot(createHeroFromDefinition('aldric', 'player', 5, 5), snap);
    expect(restored.level).toBe(xpRes.hero.level);
    expect(restored.xp).toBe(xpRes.hero.xp);
  });
});

describe('townLogic', () => {
  it('enforces prerequisites, 1 building/day limit, weekly growth, and daily income', () => {
    const ch1 = CHAPTERS[0];
    const town = {
      ...ch1.towns[0],
      buildings: ['kobold_warren'] as typeof ch1.towns[0]['buildings'],
      builtToday: false,
      availableUnits: { kobold_lancer: 10 },
      garrison: [null, null, null, null, null, null],
    };
    const rich = { gold: 20000, wood: 50, ore: 50, crystals: 30 };

    // Capitol requires council_hall
    expect(canBuildBuilding(town, 'capitol', rich).ok).toBe(false);
    // Citadel requires obsidian_walls
    expect(canBuildBuilding(town, 'citadel', rich).ok).toBe(false);

    const built = buildBuilding(town, 'council_hall', rich);
    expect(built.ok).toBe(true);
    expect(built.town.builtToday).toBe(true);
    // 1/day limit blocks second build
    expect(canBuildBuilding(built.town, 'obsidian_walls', built.resources).ok).toBe(false);

    // Recruitment
    const rec = recruitCreature(built.town, 'kobold_lancer', 5, built.resources, null);
    expect(rec.ok).toBe(true);
    expect(rec.town.availableUnits.kobold_lancer).toBe(5);
    expect(rec.town.garrison[0]).toEqual({ unitId: 'kobold_lancer', count: 5 });

    // Weekly growth scales with citadel (+50%) and draconic_keep (+100%)
    const baseGrowth = processWeeklyGrowth({ ...rec.town, buildings: ['kobold_warren'] });
    const citadelGrowth = processWeeklyGrowth({ ...rec.town, buildings: ['kobold_warren', 'obsidian_walls', 'citadel'] });
    const keepGrowth = processWeeklyGrowth({
      ...rec.town,
      buildings: ['kobold_warren', 'obsidian_walls', 'citadel', 'draconic_keep'],
    });
    expect(citadelGrowth.availableUnits.kobold_lancer).toBeGreaterThan(baseGrowth.availableUnits.kobold_lancer);
    expect(keepGrowth.availableUnits.kobold_lancer).toBeGreaterThan(citadelGrowth.availableUnits.kobold_lancer);

    // Daily income includes town base, council_hall, owned mines, hero artifact gold
    const hero = {
      ...createHeroFromDefinition('aldric', 'player', 0, 0),
      talents: { treasure_hunter: 1 as const },
    };
    const income = computeDailyIncome(
      [{ ...built.town, owner: 'player' }],
      [hero],
      [{ id: 'm1', type: 'mine', name: 'Mine', description: '', x: 0, y: 0, owner: 'player', visited: true, cleared: false, mineResource: 'gold', mineIncome: 500 }],
    );
    expect(income.gold).toBe(250 + 500 + 500 + 200);
  });

  it('supports building, recruitment, and weekly growth across all 4 playable factions', () => {
    const rich = { gold: 50000, wood: 100, ore: 100, crystals: 60 };
    const dwellingIds: BuildingId[] = [
      'kobold_warren',
      'ember_archery',
      'ash_roost',
      'draconid_barracks',
      'flame_sanctum',
      'dragon_eyrie',
    ];
    const factionIds: FactionId[] = ['draconic', 'obsidian_legion', 'goblinoid', 'infernal'];

    for (const factionId of factionIds) {
      const unitOrder = getFactionUnitOrder(factionId);
      expect(unitOrder.length).toBeGreaterThanOrEqual(6);

      // Verify all 6 dwellings map to faction-specific tier units
      dwellingIds.forEach((bId, idx) => {
        expect(getFactionUnitForDwelling(factionId, bId)).toBe(unitOrder[idx]);
      });

      const baseTown = {
        ...CHAPTERS[0].towns[0],
        id: `test_${factionId}`,
        name: getFaction(factionId).name,
        factionId,
        owner: 'player' as const,
        buildings: [] as BuildingId[],
        builtToday: false,
        availableUnits: {},
        garrison: [null, null, null, null, null, null],
      };

      // Prerequisite error uses faction-aware building name
      const councilName = getFactionBuildingMeta(factionId, 'council_hall').name;
      const capCheck = canBuildBuilding(baseTown, 'capitol', rich);
      expect(capCheck.ok).toBe(false);
      expect(capCheck.reason).toContain(councilName);

      // Build tier-1 dwelling -> populates faction tier-1 unit
      const built = buildBuilding(baseTown, 'kobold_warren', rich);
      expect(built.ok).toBe(true);
      const t1Unit = unitOrder[0];
      expect(built.town.availableUnits[t1Unit]).toBeGreaterThan(0);

      // Recruit 1 unit of tier-1
      const rec = recruitCreature(built.town, t1Unit, 1, built.resources, null);
      expect(rec.ok).toBe(true);
      expect(rec.town.garrison[0]).toEqual({ unitId: t1Unit, count: 1 });

      // Weekly growth increments faction unit stock
      const before = rec.town.availableUnits[t1Unit] ?? 0;
      const grown = processWeeklyGrowth({ ...rec.town, builtToday: false });
      expect(grown.availableUnits[t1Unit]).toBeGreaterThan(before);
    }

    // Draconic keeps V1 identity intact
    expect(getFactionUnitForDwelling('draconic', 'kobold_warren')).toBe('kobold_lancer');
  });
});

describe('combatEngine', () => {
  it('supports deployment swap, ranged fire, flame breath 2-hex hit, fire_immune, spells, and siege gate destruction', () => {
    const hero = createHeroFromDefinition('aldric', 'player', 0, 0);
    hero.spells = ['fire_bolt', 'scale_armor', 'meteor_shower', 'ice_shackle'];
    hero.mana = 100;

    // 1) Flame breath hitting 2 targets (second fire_immune!)
    let breathState = createCombatState({
      arenaTheme: 'ash_plains',
      title: 'Test Breath',
      attackerHero: hero,
      attackerArmy: [{ unitId: 'ancient_crimson_dragon', count: 2 }],
      defenderArmy: [
        { unitId: 'goblin_raider', count: 5 },
        { unitId: 'ancient_crimson_dragon', count: 1 }, // fire_immune!
      ],
      playerIsAttacker: true,
    });
    // Place enemies inline along row 3 at cols 5 & 6
    breathState = {
      ...breathState,
      units: breathState.units.map((u) => {
        if (u.side === 'player') return { ...u, col: 3, row: 3 };
        if (u.unitId === 'goblin_raider') return { ...u, col: 5, row: 3 };
        return { ...u, col: 6, row: 3 };
      }),
      obstacles: [],
    };
    breathState = startCombatBattle(breathState);
    const afterBreath = executeCombatAction(breathState, { col: 5, row: 3 });
    const dragonTarget = afterBreath.units.find((u) => u.side === 'enemy' && u.unitId === 'ancient_crimson_dragon')!;
    expect(dragonTarget.currentHp).toBe(dragonTarget.maxHp); // fire_immune resisted breath!
    expect(afterBreath.vfxQueue.some((e) => e.type === 'dragon_breath')).toBe(true);
    expect(afterBreath.vfxQueue.some((e) => e.text === 'IMMUNISÉ')).toBe(true);

    // 2) Fire spell immunity & 1 spell/round limit
    const spellRes = castSpellOnHex(breathState, 'fire_bolt', { col: 5, row: 3 }, hero);
    expect(spellRes.ok).toBe(true);
    expect(spellRes.state.spellCastThisRound).toBe(true);
    expect(spellRes.hero.mana).toBeLessThan(hero.mana);
    const secondSpell = castSpellOnHex(spellRes.state, 'scale_armor', { col: 3, row: 3 }, spellRes.hero);
    expect(secondSpell.ok).toBe(false);

    // 3) Deployment swap & move + wait/defend
    let siegeState = createCombatState({
      arenaTheme: 'volcanic_siege',
      title: 'Test Siege',
      attackerHero: hero,
      attackerArmy: [
        { unitId: 'kobold_lancer', count: 15 },
        { unitId: 'ancient_crimson_dragon', count: 1 },
      ],
      defenderArmy: [{ unitId: 'goblin_raider', count: 3 }],
      playerIsAttacker: true,
      isSiege: true,
      wallLevel: 2,
    });
    const pUnits = siegeState.units.filter((u) => u.side === 'player');
    const origPos = { col: pUnits[0].col, row: pUnits[0].row };
    siegeState = swapDeploymentUnits(siegeState, pUnits[0].uid, pUnits[1].uid);
    expect(siegeState.units.find((u) => u.uid === pUnits[1].uid)?.col).toBe(origPos.col);
    siegeState = moveDeploymentUnit(siegeState, pUnits[0].uid, { col: 0, row: 6 });
    expect(siegeState.units.find((u) => u.uid === pUnits[0].uid)?.row).toBe(6);

    siegeState = startCombatBattle(siegeState);
    expect(siegeState.siege?.towerCount).toBe(1);
    expect(siegeState.vfxQueue.some((e) => e.type === 'tower_shot')).toBe(true);

    // Ground unit cannot pass intact wall col 7; flying dragon can!
    const groundUnit = siegeState.units.find((u) => u.unitId === 'kobold_lancer')!;
    const flyingUnit = siegeState.units.find((u) => u.unitId === 'ancient_crimson_dragon')!;
    const groundMoves = getReachableMoveHexes(siegeState, { ...groundUnit, col: 6, row: 3, speed: 4 });
    expect(groundMoves.has(hexKey({ col: 8, row: 3 }))).toBe(false);
    const flyMoves = getReachableMoveHexes(siegeState, { ...flyingUnit, col: 6, row: 3, speed: 4 });
    expect(flyMoves.has(hexKey({ col: 8, row: 3 }))).toBe(true);

    // Break gate via melee attack
    const gateAttackReady = {
      ...siegeState,
      activeUnitId: groundUnit.uid,
      units: siegeState.units.map((u) =>
        u.uid === groundUnit.uid ? { ...u, col: 6, row: 3, count: 80 } : u,
      ),
    };
    const afterGate = executeCombatAction(gateAttackReady, { col: 7, row: 3 });
    const gate = afterGate.siege?.walls.find((w) => w.isGate)!;
    expect(gate.hp).toBeLessThan(gate.maxHp);

    // Wait & defend
    const waited = combatWaitTurn(siegeState);
    expect(waited.units.some((u) => u.waitedThisRound)).toBe(true);
    const defended = combatDefendTurn(waited);
    expect(defended.units.some((u) => u.defending)).toBe(true);

    // AI step & victory check
    let sim = siegeState;
    for (let i = 0; i < 40 && sim.phase === 'active'; i++) {
      sim = stepCombatAi(sim).state;
    }
    const end = checkCombatEnd(
      { ...sim, units: sim.units.map((u) => (u.side === 'enemy' ? { ...u, count: 0 } : u)), phase: 'victory' },
      { baseXp: 500, baseGold: 800, unlockedHeroId: 'kaelen' },
    );
    expect(end?.outcome).toBe('victory');
    expect(end?.unlockedHeroId).toBe('kaelen');
    expect(end?.xpEarned).toBeGreaterThanOrEqual(500);
  });

  it('computes getEnemyReachableHexes respecting speed, obstacles, siege wall blocking, and flying bypass', () => {
    const baseState = createCombatState({
      arenaTheme: 'volcanic_siege',
      title: 'Test Enemy Reach',
      attackerArmy: [{ unitId: 'kobold_lancer', count: 5 }],
      defenderArmy: [
        { unitId: 'goblin_raider', count: 6 },
        { unitId: 'ancient_crimson_dragon', count: 1 },
      ],
      playerIsAttacker: true,
      isSiege: true,
      wallLevel: 2,
    });
    const obstacle = { col: 8, row: 2 };
    const state = {
      ...baseState,
      obstacles: [obstacle],
    };

    const groundEnemy = {
      ...state.units.find((u) => u.side === 'enemy' && u.unitId === 'goblin_raider')!,
      col: 9,
      row: 3,
      speed: 4,
      flying: false,
    };
    const flyingEnemy = {
      ...state.units.find((u) => u.side === 'enemy' && u.unitId === 'ancient_crimson_dragon')!,
      col: 9,
      row: 4,
      speed: 4,
      flying: true,
    };
    const hydrated = {
      ...state,
      units: state.units.map((u) => {
        if (u.uid === groundEnemy.uid) return groundEnemy;
        if (u.uid === flyingEnemy.uid) return flyingEnemy;
        return u;
      }),
    };

    const groundReach = getEnemyReachableHexes(hydrated, groundEnemy);
    expect(groundReach.size).toBeGreaterThan(0);
    expect(groundReach.has(hexKey({ col: groundEnemy.col, row: groundEnemy.row }))).toBe(false);
    expect(groundReach.has(hexKey(obstacle))).toBe(false);
    expect(groundReach.has(hexKey({ col: 7, row: 3 }))).toBe(false);
    expect(groundReach.has(hexKey({ col: 6, row: 3 }))).toBe(false);
    for (const dist of groundReach.values()) {
      expect(dist).toBeLessThanOrEqual(4);
    }

    const flyingReach = getEnemyReachableHexes(hydrated, flyingEnemy);
    expect(flyingReach.has(hexKey(obstacle))).toBe(false);
    expect(flyingReach.has(hexKey({ col: 7, row: 3 }))).toBe(false);
    expect(flyingReach.has(hexKey({ col: 6, row: 3 }))).toBe(true);

    // Dead enemy stack has no reachable hexes
    expect(getEnemyReachableHexes(hydrated, { ...groundEnemy, count: 0 }).size).toBe(0);
  });
});

describe('gameStore unlocks & saveSystem', () => {
  beforeEach(() => {
    useGameStore.getState().startNewCampaign();
  });

  it('unlocks Kaelen after Chapter 1 prison victory', () => {
    const store = useGameStore.getState();
    const ch = store.chapter!;
    const prison = ch.objects.find((o) => o.type === 'prison')!;
    expect(prison).toBeDefined();

    // Teleport hero onto prison to trigger combat directly
    useGameStore.setState({
      chapter: {
        ...ch,
        heroes: ch.heroes.map((h) =>
          h.id === ch.activeHeroId ? { ...h, x: prison.x - 1, y: prison.y, movement: 2000 } : h,
        ),
      },
    });
    useGameStore.getState().moveSelectedHeroTo(prison.x, prison.y);
    const combat = useGameStore.getState().combat!;
    expect(combat).not.toBeNull();
    expect(combat.sourceObjectId).toBe(prison.id);

    // Force victory state and close result
    const victoryCombat = {
      ...combat,
      phase: 'victory' as const,
      units: combat.units.map((u) => (u.side === 'enemy' ? { ...u, count: 0 } : u)),
      result: checkCombatEnd(
        {
          ...combat,
          phase: 'victory' as const,
          units: combat.units.map((u) => (u.side === 'enemy' ? { ...u, count: 0 } : u)),
        },
        { unlockedHeroId: prison.unlocksHeroId, baseXp: 500, baseGold: 400 },
      )!,
    };
    useGameStore.setState({ combat: victoryCombat });
    useGameStore.getState().combatCloseResult();

    expect(useGameStore.getState().canReplayCombat).toBe(false);
    expect(useGameStore.getState().campaign.unlockedLegendaryHeroIds).toContain('kaelen');
    expect(useGameStore.getState().chapter!.heroes.some((h) => h.definitionId === 'kaelen')).toBe(true);
    expect(useGameStore.getState().modals.some((m) => m.type === 'legendary_unlock' && m.heroId === 'kaelen')).toBe(true);
  });

  it('unlocks Vaelora after activating 3 runic steles in Chapter 2', () => {
    useGameStore.getState().startChapter(2);
    const steles = useGameStore.getState().chapter!.objects.filter((o) => o.type === 'runic_stele');
    expect(steles.length).toBe(3);

    for (const stele of steles) {
      const ch = useGameStore.getState().chapter!;
      useGameStore.setState({
        chapter: {
          ...ch,
          heroes: ch.heroes.map((h) =>
            h.id === ch.activeHeroId ? { ...h, x: stele.x, y: stele.y, movement: 2000 } : h,
          ),
        },
      });
      useGameStore.getState().moveSelectedHeroTo(stele.x, stele.y);
    }

    expect(useGameStore.getState().campaign.unlockedLegendaryHeroIds).toContain('vaelora');
    expect(useGameStore.getState().chapter!.heroes.some((h) => h.definitionId === 'vaelora')).toBe(true);
  });

  it('gates Ignis-Rex guardian behind Forge Altar in Chapter 3', () => {
    useGameStore.getState().startChapter(3);
    const ch0 = useGameStore.getState().chapter!;
    const guardian = ch0.objects.find((o) => o.id === 'ch3_volcano_guardian')!;
    const altar = ch0.objects.find((o) => o.type === 'forge_altar')!;
    expect(guardian.requiredForgeBefore).toBe(true);

    // Attempt before forge altar -> blocked with narrative modal, no combat started
    useGameStore.setState({
      chapter: {
        ...ch0,
        heroes: ch0.heroes.map((h) =>
          h.id === ch0.activeHeroId ? { ...h, x: guardian.x, y: guardian.y } : h,
        ),
      },
      modals: [],
    });
    useGameStore.getState().moveSelectedHeroTo(guardian.x, guardian.y);
    expect(useGameStore.getState().combat).toBeNull();

    // Visit forge altar first
    const ch1 = useGameStore.getState().chapter!;
    useGameStore.setState({
      chapter: {
        ...ch1,
        heroes: ch1.heroes.map((h) =>
          h.id === ch1.activeHeroId ? { ...h, x: altar.x, y: altar.y } : h,
        ),
      },
    });
    useGameStore.getState().moveSelectedHeroTo(altar.x, altar.y);

    // Now guardian opens combat
    const ch2 = useGameStore.getState().chapter!;
    useGameStore.setState({
      chapter: {
        ...ch2,
        heroes: ch2.heroes.map((h) =>
          h.id === ch2.activeHeroId ? { ...h, x: guardian.x, y: guardian.y } : h,
        ),
      },
    });
    useGameStore.getState().moveSelectedHeroTo(guardian.x, guardian.y);
    const combat = useGameStore.getState().combat!;
    expect(combat).not.toBeNull();

    const victoryCombat = {
      ...combat,
      phase: 'victory' as const,
      units: combat.units.map((u) => (u.side === 'enemy' ? { ...u, count: 0 } : u)),
      result: checkCombatEnd(
        {
          ...combat,
          phase: 'victory' as const,
          units: combat.units.map((u) => (u.side === 'enemy' ? { ...u, count: 0 } : u)),
        },
        { unlockedHeroId: guardian.unlocksHeroId, lootedArtifactId: guardian.rewardArtifactId },
      )!,
    };
    useGameStore.setState({ combat: victoryCombat });
    useGameStore.getState().combatCloseResult();

    expect(useGameStore.getState().campaign.unlockedLegendaryHeroIds).toContain('ignis_rex');
    expect(useGameStore.getState().chapter!.heroes.some((h) => h.definitionId === 'ignis_rex')).toBe(true);
  });

  it('persists slots, autosave, settings, and JSON export/import round-trip', () => {
    const state = useGameStore.getState();
    saveSettings({ ...state.settings, masterVolume: 0.42, combatSpeed: 'fast' });
    expect(loadSettings().masterVolume).toBe(0.42);
    expect(loadSettings().combatSpeed).toBe('fast');

    saveGameSlot('slot_test', 'Test Slot', state.campaign, state.chapter!, state.settings, 'Ch1', 'Aldric');
    expect(listSaveSlots().some((s) => s.slotId === 'slot_test')).toBe(true);
    expect(loadGameSlot('slot_test')?.meta.label).toBe('Test Slot');

    const payload = saveAutosave(state.campaign, state.chapter!, state.settings, 'Ch1', 'Aldric');
    expect(loadAutosave()?.chapterState.chapterId).toBe(1);

    const exported = exportPayloadToJson(payload);
    const imported = parseImportedJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.payload.chapterState.chapterId).toBe(1);
    }

    expect(parseImportedJson('{bad json').ok).toBe(false);
    expect(parseImportedJson('{"version":99}').ok).toBe(false);

    deleteSaveSlot('slot_test');
    expect(listSaveSlots().some((s) => s.slotId === 'slot_test')).toBe(false);
  });

  it('launches faction chapters 4, 5, and 6 cleanly from start without inheriting Aldric snapshot', () => {
    const baseCampaign = useGameStore.getState().campaign;
    useGameStore.setState({
      campaign: {
        ...baseCampaign,
        highestUnlockedChapter: 1,
        mainHeroSnapshot: snapshotHero({
          ...createHeroFromDefinition('aldric', 'player', 0, 0),
          level: 6,
          attack: 12,
        }),
      },
    });

    const cases: { chapterId: number; expectedFaction: FactionId }[] = [
      { chapterId: 4, expectedFaction: 'obsidian_legion' },
      { chapterId: 5, expectedFaction: 'goblinoid' },
      { chapterId: 6, expectedFaction: 'infernal' },
    ];

    for (const { chapterId, expectedFaction } of cases) {
      useGameStore.getState().startChapter(chapterId);
      const ch = useGameStore.getState().chapter!;
      expect(ch.chapterId).toBe(chapterId);
      expect(ch.playerFactionId).toBe(expectedFaction);
      const mainHero = ch.heroes.find((h) => h.id === ch.activeHeroId)!;
      expect(mainHero.definitionId).toBe(FACTIONS[expectedFaction].startingHeroId);
      expect(mainHero.level).toBe(1);
    }
  });

  it('keeps Draconic carryover intact and remaps town, hero, and army on startChapter(1, "infernal")', () => {
    const aldricLv5 = {
      ...createHeroFromDefinition('aldric', 'player', 0, 0),
      level: 5,
      attack: 10,
    };
    const baseCh1Town = CHAPTERS[0].towns.find((t) => t.owner === 'player')!;
    const baseAvailableByTier: Record<number, number> = {};
    for (const [uId, qty] of Object.entries(baseCh1Town.availableUnits)) {
      const tier = getUnit(uId).tier;
      baseAvailableByTier[tier] = (baseAvailableByTier[tier] ?? 0) + qty;
    }
    const baseGarrisonCount = baseCh1Town.garrison.reduce((sum, s) => sum + (s?.count ?? 0), 0);

    // Draconic Ch2 still preserves Aldric carryover snapshot
    useGameStore.setState({
      campaign: {
        ...useGameStore.getState().campaign,
        mainHeroSnapshot: snapshotHero(aldricLv5),
      },
    });
    useGameStore.getState().startChapter(2);
    const ch2Hero = useGameStore.getState().chapter!.heroes.find(
      (h) => h.id === useGameStore.getState().chapter!.activeHeroId,
    )!;
    expect(ch2Hero.definitionId).toBe('aldric');
    expect(ch2Hero.level).toBe(5);

    // Infernal override on Chapter 1 switches hero, town faction, availableUnits, and garrison
    useGameStore.getState().startChapter(1, 'infernal');
    const state = useGameStore.getState();
    const ch = state.chapter!;
    const infernalOrder = getFactionUnitOrder('infernal');

    expect(state.campaign.preferredFactionId).toBe('infernal');
    expect(ch.playerFactionId).toBe('infernal');

    const mainHero = ch.heroes.find((h) => h.id === ch.activeHeroId)!;
    expect(mainHero.definitionId).toBe(FACTIONS.infernal.startingHeroId);
    expect(mainHero.level).toBe(1);

    const startTown = ch.towns.find((t) => t.owner === 'player')!;
    expect(startTown.factionId).toBe('infernal');

    const remappedAvailableByTier: Record<number, number> = {};
    for (const [uId, qty] of Object.entries(startTown.availableUnits)) {
      expect(infernalOrder).toContain(uId);
      const tier = getUnit(uId).tier;
      remappedAvailableByTier[tier] = (remappedAvailableByTier[tier] ?? 0) + qty;
    }
    expect(remappedAvailableByTier).toEqual(baseAvailableByTier);

    let remappedGarrisonCount = 0;
    for (const stack of startTown.garrison) {
      if (!stack) continue;
      expect(infernalOrder).toContain(stack.unitId);
      remappedGarrisonCount += stack.count;
    }
    expect(remappedGarrisonCount).toBe(baseGarrisonCount);
  });

  it('supports combatReplayManual() after running auto-combat to Victory/Defeat', () => {
    const ch = useGameStore.getState().chapter!;
    const guard = ch.objects.find((o) => o.type === 'guard') ?? ch.objects.find((o) => o.type === 'prison')!;
    expect(guard).toBeDefined();

    // Place hero on guard tile and launch combat via store
    useGameStore.setState({
      chapter: {
        ...ch,
        heroes: ch.heroes.map((h) =>
          h.id === ch.activeHeroId ? { ...h, x: guard.x, y: guard.y, movement: 2000 } : h,
        ),
      },
    });
    useGameStore.getState().moveSelectedHeroTo(guard.x, guard.y);

    const initialState = useGameStore.getState();
    const initialCombat = initialState.combat!;
    expect(initialCombat).not.toBeNull();
    expect(initialState.canReplayCombat).toBe(true);
    expect(initialCombat.phase).toBe('deployment');

    const actingHeroId = initialCombat.playerIsAttacker
      ? initialCombat.attackerHeroId
      : initialCombat.defenderHeroId!;
    const initialMana = initialState.chapter!.heroes.find((h) => h.id === actingHeroId)!.mana;
    const initialUnitsSnapshot = initialCombat.units.map((u) => ({
      uid: u.uid,
      unitId: u.unitId,
      count: u.count,
      currentHp: u.currentHp,
      col: u.col,
      row: u.row,
    }));

    // Start combat, enable auto-combat, and run until combat finishes
    useGameStore.getState().combatStartBattle();
    useGameStore.getState().combatToggleAuto();
    expect(useGameStore.getState().combat!.autoCombat).toBe(true);
    expect(useGameStore.getState().combat!.usedAutoCombat).toBe(true);

    // Also simulate mana spent during battle
    useGameStore.setState((s) => ({
      chapter: s.chapter
        ? {
            ...s.chapter,
            heroes: s.chapter.heroes.map((h) =>
              h.id === actingHeroId ? { ...h, mana: Math.max(0, initialMana - 10) } : h,
            ),
          }
        : null,
    }));

    for (let i = 0; i < 300; i++) {
      const c = useGameStore.getState().combat;
      if (!c || c.phase === 'victory' || c.phase === 'defeat') break;
      useGameStore.getState().combatStepAuto();
    }

    const finished = useGameStore.getState().combat!;
    expect(['victory', 'defeat']).toContain(finished.phase);
    expect(finished.usedAutoCombat).toBe(true);
    expect(finished.result).toBeDefined();

    // Replay manually!
    useGameStore.getState().combatReplayManual();
    const replayedState = useGameStore.getState();
    const replayed = replayedState.combat!;
    expect(replayedState.canReplayCombat).toBe(true);
    expect(replayed.phase).toBe('deployment');
    expect(replayed.autoCombat).toBe(false);
    expect(replayed.usedAutoCombat).toBe(false);
    expect(replayed.result).toBeUndefined();
    expect(replayed.vfxQueue).toEqual([]);
    expect(replayed.selectedSpellId).toBeNull();
    expect(
      replayed.units.map((u) => ({
        uid: u.uid,
        unitId: u.unitId,
        count: u.count,
        currentHp: u.currentHp,
        col: u.col,
        row: u.row,
      })),
    ).toEqual(initialUnitsSnapshot);

    const restoredMana = replayedState.chapter!.heroes.find((h) => h.id === actingHeroId)!.mana;
    expect(restoredMana).toBe(initialMana);

    // Fleeing clears replay snapshot
    useGameStore.getState().combatFlee();
    expect(useGameStore.getState().canReplayCombat).toBe(false);
    expect(useGameStore.getState().combat).toBeNull();
  });

  it('emits move VFX with movePath and populates attackerUid/defenderUid on combat actions', () => {
    const hero = createHeroFromDefinition('aldric', 'player', 0, 0);
    let state = startCombatBattle(
      createCombatState({
        arenaTheme: 'ash_plains',
        title: 'Test 3D VFX',
        attackerHero: hero,
        attackerArmy: [{ unitId: 'ancient_crimson_dragon', count: 1 }],
        defenderArmy: [{ unitId: 'goblin_raider', count: 12 }],
        playerIsAttacker: true,
      }),
    );

    const dragon = state.units.find((u) => u.side === 'player')!;
    const goblin = state.units.find((u) => u.side === 'enemy')!;
    state = { ...state, activeUnitId: dragon.uid };

    // Move dragon to empty hex (3, 3)
    const afterMove = executeCombatAction(state, { col: 3, row: 3 });
    const moveEv = afterMove.vfxQueue.find((e) => e.type === 'move');
    expect(moveEv).toBeDefined();
    expect(moveEv!.attackerUid).toBe(dragon.uid);
    expect(moveEv!.movePath && moveEv!.movePath.length).toBeGreaterThanOrEqual(2);

    // Move-and-attack goblin directly with flame breath
    const attackState = {
      ...afterMove,
      activeUnitId: dragon.uid,
      vfxQueue: [],
    };
    const afterAttack = executeCombatAction(attackState, { col: goblin.col, row: goblin.row });
    const moveAttackEv = afterAttack.vfxQueue.find((e) => e.type === 'move');
    const breathEv = afterAttack.vfxQueue.find((e) => e.type === 'dragon_breath');
    expect(moveAttackEv?.attackerUid).toBe(dragon.uid);
    expect(breathEv?.attackerUid).toBe(dragon.uid);
    expect(breathEv?.defenderUid).toBe(goblin.uid);
  });
});

