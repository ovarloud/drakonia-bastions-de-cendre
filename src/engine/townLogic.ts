import {
  BUILDINGS,
  getFactionBuildingMeta,
  getFactionUnitForDwelling,
  SPELLS,
  UNITS,
} from '../data';
import type {
  BuildingId,
  HeroState,
  MapObject,
  Resources,
  SpellId,
  TownState,
} from '../types/game';
import { computeEffectiveStats, mergeOrAddStack } from './heroLogic';

export const BASE_TOWN_GOLD_INCOME = 250;

export function hasResources(pool: Resources, cost: Partial<Resources>): boolean {
  return (
    pool.gold >= (cost.gold ?? 0) &&
    pool.wood >= (cost.wood ?? 0) &&
    pool.ore >= (cost.ore ?? 0) &&
    pool.crystals >= (cost.crystals ?? 0)
  );
}

export function spendResources(pool: Resources, cost: Partial<Resources>): Resources {
  return {
    gold: pool.gold - (cost.gold ?? 0),
    wood: pool.wood - (cost.wood ?? 0),
    ore: pool.ore - (cost.ore ?? 0),
    crystals: pool.crystals - (cost.crystals ?? 0),
  };
}

export function addResources(pool: Resources, gain: Partial<Resources>): Resources {
  return {
    gold: pool.gold + (gain.gold ?? 0),
    wood: pool.wood + (gain.wood ?? 0),
    ore: pool.ore + (gain.ore ?? 0),
    crystals: pool.crystals + (gain.crystals ?? 0),
  };
}

export function getTownWallLevel(town: TownState): 0 | 1 | 2 | 3 {
  let maxLevel: 0 | 1 | 2 | 3 = 0;
  for (const buildingId of town.buildings) {
    const def = BUILDINGS[buildingId];
    if (def?.defenseWallLevel && def.defenseWallLevel > maxLevel) {
      maxLevel = def.defenseWallLevel;
    }
  }
  return maxLevel;
}

export function getTownMageGuildLevel(town: TownState): 0 | 1 | 2 | 3 {
  let maxLevel: 0 | 1 | 2 | 3 = 0;
  for (const buildingId of town.buildings) {
    const def = BUILDINGS[buildingId];
    if (def?.mageGuildLevel && def.mageGuildLevel > maxLevel) {
      maxLevel = def.mageGuildLevel;
    }
  }
  return maxLevel;
}

export function getSpellIdsForGuildLevel(level: 0 | 1 | 2 | 3): SpellId[] {
  if (level <= 0) return [];
  const spells: SpellId[] = [];
  for (const def of Object.values(SPELLS)) {
    if (def.level <= level) {
      spells.push(def.id);
    }
  }
  return spells;
}

export function teachGuildSpellsToHero(hero: HeroState, town: TownState): {
  hero: HeroState;
  learned: SpellId[];
} {
  const guildLevel = getTownMageGuildLevel(town);
  if (guildLevel <= 0) {
    return { hero, learned: [] };
  }

  const available = getSpellIdsForGuildLevel(guildLevel);
  const existing = new Set<SpellId>(hero.spells);
  const learned: SpellId[] = [];

  for (const spellId of available) {
    if (!existing.has(spellId)) {
      existing.add(spellId);
      learned.push(spellId);
    }
  }

  if (learned.length === 0) {
    return { hero, learned: [] };
  }

  return {
    hero: {
      ...hero,
      spells: [...hero.spells, ...learned],
    },
    learned,
  };
}

export function canBuildBuilding(
  town: TownState,
  buildingId: BuildingId,
  resources: Resources,
): { ok: boolean; reason?: string } {
  if (!BUILDINGS[buildingId]) return { ok: false, reason: 'Bâtiment inconnu.' };
  const def = getFactionBuildingMeta(town.factionId, buildingId);
  if (!def) return { ok: false, reason: 'Bâtiment inconnu.' };
  if (town.buildings.includes(buildingId)) {
    return { ok: false, reason: 'Déjà construit.' };
  }
  if (town.builtToday) {
    return { ok: false, reason: 'Un seul bâtiment par jour et par bastion.' };
  }
  for (const req of def.requires) {
    if (!town.buildings.includes(req)) {
      const reqName = getFactionBuildingMeta(town.factionId, req)?.name ?? BUILDINGS[req]?.name ?? req;
      return { ok: false, reason: `Requiert : ${reqName}.` };
    }
  }
  if (!hasResources(resources, def.cost)) {
    return { ok: false, reason: 'Ressources insuffisantes.' };
  }
  return { ok: true };
}

export function buildBuilding(
  town: TownState,
  buildingId: BuildingId,
  resources: Resources,
): { ok: boolean; town: TownState; resources: Resources; reason?: string } {
  const check = canBuildBuilding(town, buildingId, resources);
  if (!check.ok) {
    return { ok: false, town, resources, reason: check.reason };
  }

  const def = getFactionBuildingMeta(town.factionId, buildingId);
  const nextAvailable = { ...town.availableUnits };
  const dwellingUnitId = getFactionUnitForDwelling(town.factionId, buildingId);
  if (dwellingUnitId) {
    const unitDef = UNITS[dwellingUnitId];
    const initial = def.initialGrowth ?? unitDef?.growth ?? 0;
    nextAvailable[dwellingUnitId] = (nextAvailable[dwellingUnitId] ?? 0) + initial;
  }

  const nextTown: TownState = {
    ...town,
    buildings: [...town.buildings, buildingId],
    builtToday: true,
    availableUnits: nextAvailable,
  };

  return {
    ok: true,
    town: nextTown,
    resources: spendResources(resources, def.cost),
  };
}

export function recruitCreature(
  town: TownState,
  unitId: string,
  quantity: number,
  resources: Resources,
  targetHero?: HeroState | null,
): {
  ok: boolean;
  town: TownState;
  resources: Resources;
  hero: HeroState | null;
  recruited: number;
  reason?: string;
} {
  const unit = UNITS[unitId];
  if (!unit) {
    return { ok: false, town, resources, hero: targetHero ?? null, recruited: 0, reason: 'Unité inconnue.' };
  }
  if (quantity <= 0) {
    return { ok: false, town, resources, hero: targetHero ?? null, recruited: 0, reason: 'Quantité invalide.' };
  }
  const available = town.availableUnits[unitId] ?? 0;
  if (available < quantity) {
    return {
      ok: false,
      town,
      resources,
      hero: targetHero ?? null,
      recruited: 0,
      reason: 'Stock insuffisant dans ce bastion.',
    };
  }

  const totalCost: Partial<Resources> = {
    gold: (unit.cost.gold ?? 0) * quantity,
    wood: (unit.cost.wood ?? 0) * quantity,
    ore: (unit.cost.ore ?? 0) * quantity,
    crystals: (unit.cost.crystals ?? 0) * quantity,
  };

  if (!hasResources(resources, totalCost)) {
    return {
      ok: false,
      town,
      resources,
      hero: targetHero ?? null,
      recruited: 0,
      reason: 'Ressources insuffisantes.',
    };
  }

  let nextGarrison = town.garrison.map((s) => (s ? { ...s } : null));
  let nextHero: HeroState | null = targetHero ? { ...targetHero } : null;

  if (nextHero) {
    const mergeHero = mergeOrAddStack(nextHero.army, unitId, quantity);
    if (mergeHero.added) {
      nextHero = { ...nextHero, army: mergeHero.army };
    } else {
      const mergeTown = mergeOrAddStack(nextGarrison, unitId, quantity);
      if (!mergeTown.added) {
        return {
          ok: false,
          town,
          resources,
          hero: targetHero ?? null,
          recruited: 0,
          reason: "Armée du héros et garnison complètes.",
        };
      }
      nextGarrison = mergeTown.army;
    }
  } else {
    const mergeTown = mergeOrAddStack(nextGarrison, unitId, quantity);
    if (!mergeTown.added) {
      return {
        ok: false,
        town,
        resources,
        hero: null,
        recruited: 0,
        reason: 'Garnison complète.',
      };
    }
    nextGarrison = mergeTown.army;
  }

  const nextTown: TownState = {
    ...town,
    garrison: nextGarrison,
    availableUnits: {
      ...town.availableUnits,
      [unitId]: available - quantity,
    },
  };

  return {
    ok: true,
    town: nextTown,
    resources: spendResources(resources, totalCost),
    hero: nextHero,
    recruited: quantity,
  };
}

export function getTownGrowthMultiplier(town: TownState): number {
  if (town.buildings.includes('draconic_keep')) return 2.0;
  if (town.buildings.includes('citadel')) return 1.5;
  return 1.0;
}

export function processWeeklyGrowth(town: TownState): TownState {
  const multiplier = getTownGrowthMultiplier(town);
  const nextAvailable = { ...town.availableUnits };

  for (const buildingId of town.buildings) {
    const dwellingUnitId = getFactionUnitForDwelling(town.factionId, buildingId);
    if (!dwellingUnitId) continue;
    const unit = UNITS[dwellingUnitId];
    if (!unit) continue;
    const growth = Math.max(1, Math.round(unit.growth * multiplier));
    nextAvailable[dwellingUnitId] = (nextAvailable[dwellingUnitId] ?? 0) + growth;
  }

  return {
    ...town,
    availableUnits: nextAvailable,
  };
}

export function computeDailyIncome(
  towns: TownState[],
  heroes: HeroState[],
  objects: MapObject[] = [],
  owner: 'player' | 'enemy' = 'player',
): Resources {
  const income: Resources = { gold: 0, wood: 0, ore: 0, crystals: 0 };

  for (const town of towns) {
    if (town.owner !== owner) continue;
    income.gold += BASE_TOWN_GOLD_INCOME;
    for (const bId of town.buildings) {
      const def = BUILDINGS[bId];
      if (def?.goldIncomeBonus) {
        income.gold += def.goldIncomeBonus;
      }
    }
  }

  for (const obj of objects) {
    if (obj.type === 'mine' && obj.owner === owner && obj.mineResource) {
      income[obj.mineResource] += obj.mineIncome ?? (obj.mineResource === 'gold' ? 500 : obj.mineResource === 'crystals' ? 1 : 2);
    }
  }

  for (const hero of heroes) {
    if (hero.owner !== owner || hero.defeated) continue;
    const stats = computeEffectiveStats(hero);
    income.gold += stats.dailyGold;
  }

  return income;
}
