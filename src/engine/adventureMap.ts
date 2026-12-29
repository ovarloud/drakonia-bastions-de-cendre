import {
  FACTIONS,
  getChapter,
  getFactionUnitOrder,
  getUnit,
  HERO_DEFINITIONS,
  UNITS,
} from '../data';
import type {
  CampaignProgress,
  ChapterRuntimeState,
  FactionId,
  HeroState,
  MapObject,
  Point2D,
  QuestState,
  TerrainType,
  TownState,
} from '../types/game';
import { createHeroFromDefinition } from './heroLogic';

const TERRAIN_COSTS: Record<TerrainType, number> = {
  obsidian_road: 75,
  ash_plain: 100,
  ruins_ground: 100,
  scorched_forest: 135,
  lava: Infinity,
  mountain: Infinity,
  volcanic_ridge: Infinity,
};

export function isTerrainWalkable(terrain: TerrainType): boolean {
  return Number.isFinite(TERRAIN_COSTS[terrain]);
}

export function getTerrainCost(terrain: TerrainType): number {
  return TERRAIN_COSTS[terrain];
}

function pointKey(x: number, y: number): string {
  return `${x},${y}`;
}

export interface AdventurePathResult {
  steps: Point2D[];
  costs: number[];
  totalCost: number;
}

/**
 * 8-directional A* pathfinding on the adventure map.
 * Diagonal steps cost `terrainCost * 1.35` and cannot cut corners past impassable tiles.
 */
export function findAdventurePath(
  terrain: TerrainType[][],
  start: Point2D,
  goal: Point2D,
  blockedKeys?: Set<string>,
): AdventurePathResult | null {
  const height = terrain.length;
  const width = terrain[0]?.length ?? 0;

  if (
    start.x < 0 ||
    start.y < 0 ||
    start.x >= width ||
    start.y >= height ||
    goal.x < 0 ||
    goal.y < 0 ||
    goal.x >= width ||
    goal.y >= height
  ) {
    return null;
  }

  if (!isTerrainWalkable(terrain[goal.y][goal.x])) {
    return null;
  }

  if (start.x === goal.x && start.y === goal.y) {
    return { steps: [], costs: [], totalCost: 0 };
  }

  const startKey = pointKey(start.x, start.y);
  const goalKey = pointKey(goal.x, goal.y);

  const open: { x: number; y: number; key: string; g: number; f: number }[] = [
    {
      x: start.x,
      y: start.y,
      key: startKey,
      g: 0,
      f: Math.hypot(goal.x - start.x, goal.y - start.y) * 75,
    },
  ];
  const gScore = new Map<string, number>([[startKey, 0]]);
  const cameFrom = new Map<string, { x: number; y: number; stepCost: number }>();
  const closed = new Set<string>();

  const dirs = [
    { dx: 1, dy: 0, diag: false },
    { dx: -1, dy: 0, diag: false },
    { dx: 0, dy: 1, diag: false },
    { dx: 0, dy: -1, diag: false },
    { dx: 1, dy: 1, diag: true },
    { dx: 1, dy: -1, diag: true },
    { dx: -1, dy: 1, diag: true },
    { dx: -1, dy: -1, diag: true },
  ];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) {
        bestIdx = i;
      }
    }
    const current = open.splice(bestIdx, 1)[0];

    if (current.key === goalKey) {
      const steps: Point2D[] = [];
      const costs: number[] = [];
      let cx = current.x;
      let cy = current.y;
      let totalCost = 0;
      while (!(cx === start.x && cy === start.y)) {
        const info = cameFrom.get(pointKey(cx, cy));
        if (!info) break;
        steps.push({ x: cx, y: cy });
        costs.push(info.stepCost);
        totalCost += info.stepCost;
        cx = info.x;
        cy = info.y;
      }
      steps.reverse();
      costs.reverse();
      return { steps, costs, totalCost };
    }

    closed.add(current.key);

    for (const d of dirs) {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

      const nKey = pointKey(nx, ny);
      if (closed.has(nKey)) continue;

      const destTerrain = terrain[ny][nx];
      if (!isTerrainWalkable(destTerrain)) continue;

      if (blockedKeys && blockedKeys.has(nKey) && nKey !== goalKey) continue;

      if (d.diag) {
        // Prevent diagonal corner cutting through impassable terrain.
        if (
          !isTerrainWalkable(terrain[current.y][nx]) ||
          !isTerrainWalkable(terrain[ny][current.x])
        ) {
          continue;
        }
      }

      const baseCost = getTerrainCost(destTerrain);
      const stepCost = Math.round(d.diag ? baseCost * 1.35 : baseCost);
      const tentativeG = current.g + stepCost;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        gScore.set(nKey, tentativeG);
        cameFrom.set(nKey, { x: current.x, y: current.y, stepCost });
        const h = Math.hypot(goal.x - nx, goal.y - ny) * 75;
        const f = tentativeG + h;
        const existing = open.find((item) => item.key === nKey);
        if (existing) {
          existing.g = tentativeG;
          existing.f = f;
        } else {
          open.push({ x: nx, y: ny, key: nKey, g: tentativeG, f });
        }
      }
    }
  }

  return null;
}

export function revealFog(
  revealed: boolean[][],
  centerX: number,
  centerY: number,
  radius = 3,
): boolean[][] {
  const height = revealed.length;
  const width = revealed[0]?.length ?? 0;
  const next = revealed.map((row) => [...row]);

  const rSq = radius * radius + 1;
  for (let y = Math.max(0, centerY - radius); y <= Math.min(height - 1, centerY + radius); y++) {
    for (let x = Math.max(0, centerX - radius); x <= Math.min(width - 1, centerX + radius); x++) {
      const dx = x - centerX;
      const dy = y - centerY;
      if (dx * dx + dy * dy <= rSq) {
        next[y][x] = true;
      }
    }
  }
  return next;
}

export function revealAllPlayerVision(state: ChapterRuntimeState): boolean[][] {
  let fog = state.revealed;
  for (const hero of state.heroes) {
    if (hero.owner === 'player' && !hero.defeated) {
      fog = revealFog(fog, hero.x, hero.y, 3);
    }
  }
  for (const town of state.towns) {
    if (town.owner === 'player') {
      fog = revealFog(fog, town.x, town.y, 3);
    }
  }
  return fog;
}

export function countActivatedSteles(state: ChapterRuntimeState, steleGroup?: string): number {
  return state.objects.filter(
    (obj) =>
      obj.type === 'runic_stele' &&
      obj.visited &&
      (!steleGroup || obj.steleGroup === steleGroup),
  ).length;
}

export function hasVisitedAnyForgeAltar(state: ChapterRuntimeState): boolean {
  return (
    state.objects.some((obj) => obj.type === 'forge_altar' && obj.visited) ||
    state.heroes.some((h) => h.owner === 'player' && h.visitedForgeAltars.length > 0)
  );
}

export function evaluateQuests(
  state: ChapterRuntimeState,
  campaign: CampaignProgress,
): { quests: QuestState[]; newlyCompleted: QuestState[] } {
  const newlyCompleted: QuestState[] = [];
  const nextQuests = state.quests.map((q) => {
    let progress = q.progress;
    let completed = q.completed;

    switch (q.conditionType) {
      case 'capture_town': {
        const town = state.towns.find((t) => t.id === q.targetId);
        progress = town?.owner === 'player' ? 1 : 0;
        break;
      }
      case 'clear_object': {
        const obj = state.objects.find((o) => o.id === q.targetId);
        progress = obj?.cleared || obj?.visited ? 1 : 0;
        break;
      }
      case 'defeat_hero': {
        const enemy = state.heroes.find(
          (h) => h.id === q.targetId || h.definitionId === q.targetId,
        );
        progress = enemy?.defeated ? 1 : 0;
        break;
      }
      case 'unlock_hero': {
        const unlocked =
          (q.targetId ? campaign.unlockedLegendaryHeroIds.includes(q.targetId) : false) ||
          state.heroes.some((h) => h.owner === 'player' && h.definitionId === q.targetId);
        progress = unlocked ? 1 : 0;
        break;
      }
      case 'activate_steles': {
        progress = countActivatedSteles(state, q.targetId);
        break;
      }
      case 'build_building': {
        const built = state.towns.some(
          (t) =>
            t.owner === 'player' &&
            (q.targetId ? t.buildings.includes(q.targetId as never) : false),
        );
        progress = built ? 1 : 0;
        break;
      }
      case 'own_mines': {
        progress = state.objects.filter(
          (o) => o.type === 'mine' && o.owner === 'player',
        ).length;
        break;
      }
    }

    const nowDone = progress >= q.targetCount;
    if (nowDone && !completed) {
      completed = true;
      newlyCompleted.push({
        ...q,
        progress: Math.min(progress, q.targetCount),
        completed: true,
      });
    }

    return {
      ...q,
      progress: Math.min(progress, q.targetCount),
      completed,
    };
  });

  return { quests: nextQuests, newlyCompleted };
}

export function checkChapterOutcome(
  state: ChapterRuntimeState,
): 'ongoing' | 'victory' | 'defeat' {
  const def = getChapter(state.chapterId);

  let victoryMet = false;
  const hasTownGoal = Boolean(def.victoryTownId);
  const hasHeroGoal = Boolean(def.victoryHeroId);
  const hasObjectGoal = Boolean(def.victoryObjectId);

  if (hasTownGoal || hasHeroGoal || hasObjectGoal) {
    const townOk = !hasTownGoal || state.towns.some((t) => t.id === def.victoryTownId && t.owner === 'player');
    const heroOk = !hasHeroGoal || state.heroes.some(
      (h) => (h.id === def.victoryHeroId || h.definitionId === def.victoryHeroId) && Boolean(h.defeated),
    );
    const objOk = !hasObjectGoal || state.objects.some((o) => o.id === def.victoryObjectId && o.cleared);
    if (townOk && heroOk && objOk) {
      victoryMet = true;
    }
  } else {
    const mainQuests = state.quests.filter((q) => q.category === 'main');
    if (mainQuests.length > 0 && mainQuests.every((q) => q.completed)) {
      victoryMet = true;
    }
  }

  if (victoryMet) return 'victory';

  const alivePlayerHeroes = state.heroes.filter((h) => h.owner === 'player' && !h.defeated);
  const playerTowns = state.towns.filter((t) => t.owner === 'player');
  if (alivePlayerHeroes.length === 0 && playerTowns.length === 0) {
    return 'defeat';
  }
  if (alivePlayerHeroes.length === 0) {
    return 'defeat';
  }

  return 'ongoing';
}

export function findOpenSpawnTile(
  terrain: TerrainType[][],
  centerX: number,
  centerY: number,
  occupiedKeys: Set<string>,
): Point2D {
  const height = terrain.length;
  const width = terrain[0]?.length ?? 0;

  if (
    centerX >= 0 &&
    centerY >= 0 &&
    centerX < width &&
    centerY < height &&
    isTerrainWalkable(terrain[centerY][centerX]) &&
    !occupiedKeys.has(pointKey(centerX, centerY))
  ) {
    return { x: centerX, y: centerY };
  }

  for (let radius = 1; radius <= 5; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = centerX + dx;
        const y = centerY + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if (!isTerrainWalkable(terrain[y][x])) continue;
        if (!occupiedKeys.has(pointKey(x, y))) {
          return { x, y };
        }
      }
    }
  }

  return { x: centerX, y: centerY };
}

function pickPrimaryHeroDefId(): string {
  if (HERO_DEFINITIONS['aldric']) return 'aldric';
  const nonLegendary = Object.values(HERO_DEFINITIONS).find(
    (h) => !h.isLegendary && !h.isEnemyBoss && h.factionId === 'draconic',
  );
  if (nonLegendary) return nonLegendary.id;
  const first = Object.values(HERO_DEFINITIONS).find((h) => !h.isEnemyBoss);
  return first?.id ?? Object.keys(HERO_DEFINITIONS)[0];
}

function cloneTown(t: TownState): TownState {
  return {
    ...t,
    buildings: [...t.buildings],
    garrison: t.garrison.map((s) => (s ? { ...s } : null)),
    availableUnits: { ...t.availableUnits },
    tavernRumors: [...t.tavernRumors],
    siegeBossUnit: t.siegeBossUnit ? { ...t.siegeBossUnit } : undefined,
  };
}

function cloneObject(o: MapObject): MapObject {
  return {
    ...o,
    shrineBonus: o.shrineBonus ? { ...o.shrineBonus } : undefined,
    guardArmy: o.guardArmy ? o.guardArmy.map((s) => ({ ...s })) : undefined,
    rewardResources: o.rewardResources ? { ...o.rewardResources } : undefined,
  };
}

function cloneHero(h: HeroState): HeroState {
  return {
    ...h,
    army: h.army.map((s) => (s ? { ...s } : null)),
    equipped: { ...h.equipped },
    inventory: [...h.inventory],
    spells: [...h.spells],
    talents: { ...h.talents },
    visitedShrines: [...h.visitedShrines],
    visitedSteles: [...h.visitedSteles],
    visitedForgeAltars: [...h.visitedForgeAltars],
  };
}

function remapUnitIdToFaction(oldUnitId: string, newOrder: string[]): string {
  if (!UNITS[oldUnitId] || newOrder.length === 0) return oldUnitId;
  const tier = getUnit(oldUnitId).tier;
  return newOrder[tier - 1] ?? newOrder[newOrder.length - 1] ?? oldUnitId;
}

function adaptTownToFaction(town: TownState, targetFaction: FactionId): TownState {
  const newOrder = getFactionUnitOrder(targetFaction);
  if (newOrder.length === 0) {
    return { ...town, factionId: targetFaction };
  }

  const availableUnits: Record<string, number> = {};
  for (const [oldUnitId, qty] of Object.entries(town.availableUnits)) {
    const newUnitId = remapUnitIdToFaction(oldUnitId, newOrder);
    availableUnits[newUnitId] = (availableUnits[newUnitId] ?? 0) + qty;
  }

  const garrison = town.garrison.map((stack) =>
    stack
      ? {
          unitId: remapUnitIdToFaction(stack.unitId, newOrder),
          count: stack.count,
        }
      : null,
  );

  return {
    ...town,
    factionId: targetFaction,
    availableUnits,
    garrison,
  };
}

export function createChapterRuntime(
  chapterId: number,
  campaign: CampaignProgress,
  factionOverride?: FactionId,
): ChapterRuntimeState {
  const def = getChapter(chapterId);
  const effectiveFaction: FactionId = factionOverride ?? def.playerFactionId ?? 'draconic';
  const terrain = def.terrain.map((row) => [...row]);
  const revealed: boolean[][] = Array.from({ length: def.height }, () =>
    Array.from({ length: def.width }, () => false),
  );

  const towns = def.towns.map(cloneTown);
  if (factionOverride && factionOverride !== 'neutral') {
    const startTownIdx = towns.findIndex((t) => t.owner === 'player');
    if (startTownIdx !== -1 && towns[startTownIdx].factionId !== effectiveFaction) {
      towns[startTownIdx] = adaptTownToFaction(towns[startTownIdx], effectiveFaction);
    }
  }

  const objects = def.objects.map(cloneObject);
  const enemyHeroes = def.enemyHeroes.map(cloneHero);

  const occupied = new Set<string>();
  for (const h of enemyHeroes) occupied.add(pointKey(h.x, h.y));

  const preferredHeroId = FACTIONS[effectiveFaction]?.startingHeroId ?? 'aldric';
  const mainDefId = HERO_DEFINITIONS[preferredHeroId]
    ? preferredHeroId
    : pickPrimaryHeroDefId();
  const mainSnapshot =
    campaign.mainHeroSnapshot && campaign.mainHeroSnapshot.definitionId === mainDefId
      ? campaign.mainHeroSnapshot
      : null;

  const mainStart = findOpenSpawnTile(terrain, def.playerStart.x, def.playerStart.y, occupied);
  const mainHero = createHeroFromDefinition(
    mainDefId,
    'player',
    mainStart.x,
    mainStart.y,
    mainSnapshot,
  );
  occupied.add(pointKey(mainHero.x, mainHero.y));

  const playerHeroes: HeroState[] = [mainHero];

  // Restore any already-unlocked legendary heroes so they accompany the player into chapters 2 & 3.
  for (const legendaryId of campaign.unlockedLegendaryHeroIds) {
    if (legendaryId === mainDefId) continue;
    if (!HERO_DEFINITIONS[legendaryId]) continue;
    const spawn = findOpenSpawnTile(terrain, mainHero.x, mainHero.y, occupied);
    const legendaryHero = createHeroFromDefinition(
      legendaryId,
      'player',
      spawn.x,
      spawn.y,
      campaign.legendarySnapshots[legendaryId] ?? null,
    );
    occupied.add(pointKey(spawn.x, spawn.y));
    playerHeroes.push(legendaryHero);
  }

  const quests: QuestState[] = def.quests.map((q) => ({
    ...q,
    progress: 0,
    completed: false,
    claimed: false,
  }));

  const runtime: ChapterRuntimeState = {
    chapterId: def.id,
    playerFactionId: effectiveFaction,
    day: 1,
    week: 1,
    resources: { ...def.startingResources },
    width: def.width,
    height: def.height,
    terrain,
    revealed,
    towns,
    heroes: [...playerHeroes, ...enemyHeroes],
    objects,
    quests,
    activeHeroId: mainHero.id,
    activeTownId: null,
    pendingPath: null,
    notifications: [
      {
        id: `intro_${def.id}`,
        text: `${def.title} — Jour 1`,
        tone: 'ember',
        day: 1,
      },
    ],
    chapterCompleted: false,
    chapterFailed: false,
  };

  runtime.revealed = revealAllPlayerVision(runtime);
  return runtime;
}
