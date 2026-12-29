import { BUILDING_ORDER, getFactionUnitForDwelling, UNITS } from '../data';
import type { ChapterRuntimeState, HeroState, Point2D, TownState } from '../types/game';
import { findAdventurePath } from './adventureMap';
import { buildBuilding, computeDailyIncome, processWeeklyGrowth, recruitCreature } from './townLogic';

export interface AiTurnEncounter {
  aiHeroId: string;
  targetType: 'hero' | 'town';
  targetId: string;
  x: number;
  y: number;
}

export interface AiCampaignTurnResult {
  state: ChapterRuntimeState;
  encounter: AiTurnEncounter | null;
}

function manhattan(a: Point2D, b: Point2D): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function pickAiTarget(
  state: ChapterRuntimeState,
  aiHero: HeroState,
): { point: Point2D; kind: 'hero' | 'town' | 'mine'; id: string } | null {
  const playerHeroes = state.heroes.filter((h) => h.owner === 'player' && !h.defeated);
  const playerTowns = state.towns.filter((t) => t.owner === 'player');
  const capturableMines = state.objects.filter(
    (o) => o.type === 'mine' && o.owner !== 'enemy',
  );

  const role = aiHero.aiRole ?? 'raider';
  const aggressionRadius = role === 'boss' ? 4 : role === 'rival' ? 6 : 5;

  // Intercept nearby player hero
  let nearestHero: { hero: HeroState; dist: number } | null = null;
  for (const ph of playerHeroes) {
    const d = manhattan(aiHero, ph);
    if (!nearestHero || d < nearestHero.dist) {
      nearestHero = { hero: ph, dist: d };
    }
  }
  if (nearestHero && nearestHero.dist <= aggressionRadius) {
    return {
      point: { x: nearestHero.hero.x, y: nearestHero.hero.y },
      kind: 'hero',
      id: nearestHero.hero.id,
    };
  }

  // Boss guards home town closely unless provoked
  if (role === 'boss') {
    const home = state.towns.find((t) => t.id === aiHero.aiHomeTownId);
    if (home && manhattan(aiHero, home) > 1) {
      return { point: { x: home.x, y: home.y }, kind: 'town', id: home.id };
    }
    return null;
  }

  // Rival targets player towns or mines aggressively
  if (role === 'rival' && playerTowns.length > 0 && state.day >= 4) {
    const closestTown = [...playerTowns].sort((a, b) => manhattan(aiHero, a) - manhattan(aiHero, b))[0];
    return { point: { x: closestTown.x, y: closestTown.y }, kind: 'town', id: closestTown.id };
  }

  // Raiders seize unowned/player mines, then march on towns
  if (capturableMines.length > 0) {
    const closestMine = [...capturableMines].sort(
      (a, b) => manhattan(aiHero, a) - manhattan(aiHero, b),
    )[0];
    return { point: { x: closestMine.x, y: closestMine.y }, kind: 'mine', id: closestMine.id };
  }

  if (playerTowns.length > 0) {
    const closestTown = [...playerTowns].sort((a, b) => manhattan(aiHero, a) - manhattan(aiHero, b))[0];
    return { point: { x: closestTown.x, y: closestTown.y }, kind: 'town', id: closestTown.id };
  }

  return null;
}

export function runAiCampaignTurn(
  inputState: ChapterRuntimeState,
  isNewWeek: boolean,
): AiCampaignTurnResult {
  const aiIncome = computeDailyIncome(inputState.towns, inputState.heroes, inputState.objects, 'enemy');
  // Modest AI treasury pool scaled by day & towns so AI grows sensibly without snowballing unfairly.
  let aiResources = {
    gold: Math.max(1200, aiIncome.gold + inputState.day * 250),
    wood: 10 + aiIncome.wood,
    ore: 10 + aiIncome.ore,
    crystals: 4 + aiIncome.crystals,
  };

  let towns: TownState[] = inputState.towns.map((t) =>
    t.owner === 'enemy' ? { ...t, builtToday: false } : t,
  );
  let heroes: HeroState[] = inputState.heroes.map((h) =>
    h.owner === 'enemy' ? { ...h, movement: h.maxMovement, mana: h.maxMana } : h,
  );
  const objects = inputState.objects.map((o) => ({ ...o }));
  const notifications = [...inputState.notifications];

  // 1) AI Town construction & weekly growth/recruitment
  towns = towns.map((town) => {
    if (town.owner !== 'enemy') return town;
    let working = isNewWeek ? processWeeklyGrowth(town) : town;

    // Build at most 1 affordable building per day
    for (const bId of BUILDING_ORDER) {
      if (working.buildings.includes(bId)) continue;
      const attempt = buildBuilding(working, bId, aiResources);
      if (attempt.ok) {
        working = attempt.town;
        aiResources = attempt.resources;
        break;
      }
    }

    // Recruit on day 1 of a new week or when garrison is small
    const totalGarrison = working.garrison.reduce((acc, s) => acc + (s?.count ?? 0), 0);
    if (isNewWeek || totalGarrison < 8) {
      const unitIdSet = new Set<string>(Object.keys(working.availableUnits));
      for (const bId of working.buildings) {
        const dwellingUnitId = getFactionUnitForDwelling(working.factionId, bId);
        if (dwellingUnitId) {
          unitIdSet.add(dwellingUnitId);
        }
      }
      const unitIds = Array.from(unitIdSet).sort((a, b) => {
        const tierA = UNITS[a]?.tier ?? 0;
        const tierB = UNITS[b]?.tier ?? 0;
        return tierB - tierA;
      });
      for (const unitId of unitIds) {
        const qty = working.availableUnits[unitId] ?? 0;
        if (qty <= 0) continue;
        const rec = recruitCreature(working, unitId, Math.min(qty, 4), aiResources, null);
        if (rec.ok) {
          working = rec.town;
          aiResources = rec.resources;
        }
      }
    }

    return working;
  });

  // 2) AI Hero Movement
  let encounter: AiTurnEncounter | null = null;
  const blocked = new Set<string>();
  for (const h of heroes) {
    if (h.owner === 'enemy' && !h.defeated) blocked.add(`${h.x},${h.y}`);
  }

  for (let i = 0; i < heroes.length; i++) {
    const hero = heroes[i];
    if (hero.owner !== 'enemy' || hero.defeated) continue;
    // Let enemy heroes wait on Day 1 so the player gets a clean opening turn.
    if (inputState.day <= 1) continue;

    const target = pickAiTarget({ ...inputState, towns, heroes, objects }, hero);
    if (!target) continue;

    const selfKey = `${hero.x},${hero.y}`;
    blocked.delete(selfKey);
    const path = findAdventurePath(inputState.terrain, { x: hero.x, y: hero.y }, target.point, blocked);
    if (!path || path.steps.length === 0) {
      blocked.add(selfKey);
      continue;
    }

    let pm = hero.movement;
    let curX = hero.x;
    let curY = hero.y;

    for (let s = 0; s < path.steps.length; s++) {
      const cost = path.costs[s];
      if (pm < cost) break;
      pm -= cost;
      curX = path.steps[s].x;
      curY = path.steps[s].y;

      // Check collision with player hero
      const hitHero = heroes.find(
        (ph) => ph.owner === 'player' && !ph.defeated && ph.x === curX && ph.y === curY,
      );
      if (hitHero) {
        heroes[i] = { ...hero, x: curX, y: curY, movement: pm };
        encounter = {
          aiHeroId: hero.id,
          targetType: 'hero',
          targetId: hitHero.id,
          x: curX,
          y: curY,
        };
        break;
      }

      // Check collision with player town
      const hitTown = towns.find(
        (pt) => pt.owner === 'player' && pt.x === curX && pt.y === curY,
      );
      if (hitTown) {
        heroes[i] = { ...hero, x: curX, y: curY, movement: pm };
        encounter = {
          aiHeroId: hero.id,
          targetType: 'town',
          targetId: hitTown.id,
          x: curX,
          y: curY,
        };
        break;
      }

      // Capture mine if passing over it
      const mineIdx = objects.findIndex(
        (o) => o.type === 'mine' && o.x === curX && o.y === curY && o.owner !== 'enemy',
      );
      if (mineIdx !== -1) {
        const prevOwner = objects[mineIdx].owner;
        objects[mineIdx] = { ...objects[mineIdx], owner: 'enemy' };
        if (prevOwner === 'player') {
          notifications.push({
            id: `ai_mine_${inputState.day}_${objects[mineIdx].id}`,
            text: `L’ennemi s’est emparé de : ${objects[mineIdx].name} !`,
            tone: 'danger',
            day: inputState.day,
          });
        }
      }
    }

    if (!encounter) {
      heroes[i] = { ...hero, x: curX, y: curY, movement: pm };
      blocked.add(`${curX},${curY}`);
    } else {
      break;
    }
  }

  return {
    state: {
      ...inputState,
      towns,
      heroes,
      objects,
      notifications: notifications.slice(-25),
    },
    encounter,
  };
}
