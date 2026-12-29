import type { HexCoord } from '../types/game';

export const HEX_COLS = 11;
export const HEX_ROWS = 7;

interface CubeCoord {
  q: number;
  r: number;
  s: number;
}

const CUBE_DIRECTIONS: readonly CubeCoord[] = [
  { q: 1, r: 0, s: -1 },
  { q: 1, r: -1, s: 0 },
  { q: 0, r: -1, s: 1 },
  { q: -1, r: 0, s: 1 },
  { q: -1, r: 1, s: 0 },
  { q: 0, r: 1, s: -1 },
];

export function hexKey(coord: HexCoord): string {
  return `${coord.col},${coord.row}`;
}

export function parseHexKey(key: string): HexCoord {
  const [colStr, rowStr] = key.split(',');
  return { col: Number(colStr), row: Number(rowStr) };
}

export function isValidHex(coord: HexCoord): boolean {
  return (
    Number.isInteger(coord.col) &&
    Number.isInteger(coord.row) &&
    coord.col >= 0 &&
    coord.col < HEX_COLS &&
    coord.row >= 0 &&
    coord.row < HEX_ROWS
  );
}

/** Odd-r offset (pointy-top, odd rows shifted +0.5 col) to cube coordinates. */
export function oddRToCube(coord: HexCoord): CubeCoord {
  const q = coord.col - ((coord.row - (coord.row & 1)) >> 1);
  const r = coord.row;
  const s = -q - r;
  return { q, r, s };
}

export function cubeToOddR(cube: CubeCoord): HexCoord {
  const col = cube.q + ((cube.r - (cube.r & 1)) >> 1);
  const row = cube.r;
  return { col, row };
}

export function hexDistance(a: HexCoord, b: HexCoord): number {
  const ca = oddRToCube(a);
  const cb = oddRToCube(b);
  return Math.max(Math.abs(ca.q - cb.q), Math.abs(ca.r - cb.r), Math.abs(ca.s - cb.s));
}

export function getHexNeighbors(coord: HexCoord): HexCoord[] {
  const c = oddRToCube(coord);
  const result: HexCoord[] = [];
  for (const d of CUBE_DIRECTIONS) {
    const next = cubeToOddR({ q: c.q + d.q, r: c.r + d.r, s: c.s + d.s });
    if (isValidHex(next)) {
      result.push(next);
    }
  }
  return result;
}

/**
 * Returns reachable hex keys mapped to step distance (excluding `start`).
 * For ground units, `blocked` hexes cannot be entered or crossed.
 * For flying units, `blocked` hexes cannot be landed on, but can be flown over.
 */
export function getReachableHexes(
  start: HexCoord,
  maxSteps: number,
  blocked: Set<string>,
  flying = false,
): Map<string, number> {
  const reachable = new Map<string, number>();
  if (maxSteps <= 0 || !isValidHex(start)) {
    return reachable;
  }

  if (flying) {
    for (let row = 0; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        const coord = { col, row };
        if (col === start.col && row === start.row) continue;
        const dist = hexDistance(start, coord);
        if (dist <= maxSteps) {
          const key = hexKey(coord);
          if (!blocked.has(key)) {
            reachable.set(key, dist);
          }
        }
      }
    }
    return reachable;
  }

  const startKey = hexKey(start);
  const visited = new Set<string>([startKey]);
  const queue: { coord: HexCoord; dist: number }[] = [{ coord: start, dist: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.dist >= maxSteps) continue;

    for (const neighbor of getHexNeighbors(current.coord)) {
      const key = hexKey(neighbor);
      if (visited.has(key) || blocked.has(key)) continue;
      visited.add(key);
      const nextDist = current.dist + 1;
      reachable.set(key, nextDist);
      queue.push({ coord: neighbor, dist: nextDist });
    }
  }

  return reachable;
}

/**
 * Finds the shortest path from `start` to `goal`, returning the sequence of hexes
 * after `start` (ending with `goal`), or `null` if no path exists.
 * If `allowGoalBlocked` is true, stops as if `goal` itself is walkable (useful for
 * computing distance/path toward an adjacent enemy).
 */
export function findHexPath(
  start: HexCoord,
  goal: HexCoord,
  blocked: Set<string>,
  flying = false,
  allowGoalBlocked = false,
): HexCoord[] | null {
  if (!isValidHex(start) || !isValidHex(goal)) return null;
  if (start.col === goal.col && start.row === goal.row) return [];

  const goalKey = hexKey(goal);
  if (!allowGoalBlocked && blocked.has(goalKey)) return null;

  if (flying) {
    return [goal];
  }

  const startKey = hexKey(start);
  const open: { coord: HexCoord; key: string; g: number; f: number }[] = [
    { coord: start, key: startKey, g: 0, f: hexDistance(start, goal) },
  ];
  const gScore = new Map<string, number>([[startKey, 0]]);
  const cameFrom = new Map<string, HexCoord>();
  const closed = new Set<string>();

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) {
        bestIdx = i;
      }
    }
    const current = open.splice(bestIdx, 1)[0];
    if (current.key === goalKey) {
      const path: HexCoord[] = [];
      let trace: HexCoord | undefined = current.coord;
      while (trace && !(trace.col === start.col && trace.row === start.row)) {
        path.push(trace);
        trace = cameFrom.get(hexKey(trace));
      }
      path.reverse();
      return path;
    }

    closed.add(current.key);
    for (const neighbor of getHexNeighbors(current.coord)) {
      const nKey = hexKey(neighbor);
      if (closed.has(nKey)) continue;
      if (blocked.has(nKey) && !(allowGoalBlocked && nKey === goalKey)) continue;

      const tentativeG = current.g + 1;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        gScore.set(nKey, tentativeG);
        cameFrom.set(nKey, current.coord);
        const f = tentativeG + hexDistance(neighbor, goal);
        const existing = open.find((n) => n.key === nKey);
        if (existing) {
          existing.g = tentativeG;
          existing.f = f;
        } else {
          open.push({ coord: neighbor, key: nKey, g: tentativeG, f });
        }
      }
    }
  }

  return null;
}

/**
 * Returns the hex directly behind `target` along the direction from `attacker` to `target`
 * (used for Dragon Flame Breath 2-hex cleave). Returns null if non-adjacent or off-board.
 */
export function getBreathSecondHex(attacker: HexCoord, target: HexCoord): HexCoord | null {
  if (!isValidHex(attacker) || !isValidHex(target)) return null;
  if (hexDistance(attacker, target) !== 1) return null;

  const ca = oddRToCube(attacker);
  const ct = oddRToCube(target);
  const behindCube: CubeCoord = {
    q: ct.q + (ct.q - ca.q),
    r: ct.r + (ct.r - ca.r),
    s: ct.s + (ct.s - ca.s),
  };
  const behind = cubeToOddR(behindCube);
  return isValidHex(behind) ? behind : null;
}
