import { HEX_COLS, HEX_ROWS, isValidHex } from '../../engine/hexGrid';
import type { HexCoord } from '../../types/game';

/**
 * Shared immutable 3D geometry contract for the 11x7 odd-r hexagonal combat arena.
 * Convention:
 * - X axis: left (-X, player attacker) -> right (+X, enemy defender)
 * - Z axis: back/north (-Z, row 0) -> front/south (+Z, row 6)
 * - Y axis: up (+Y), battlefield ground plane at Y = 0
 * - Figurine local forward axis: +Z (rotate Y by Math.atan2(dx, dz) to face any target hex)
 */
export const HEX_RADIUS_3D = 1.0;
export const HEX_W_3D = Math.sqrt(3) * HEX_RADIUS_3D;
export const HEX_VERT_STEP_3D = 1.5 * HEX_RADIUS_3D;

// Full grid bounding spans in world units
export const BOARD_WIDTH_3D = (HEX_COLS - 1) * HEX_W_3D + HEX_W_3D / 2 + HEX_W_3D;
export const BOARD_DEPTH_3D = (HEX_ROWS - 1) * HEX_VERT_STEP_3D + HEX_RADIUS_3D * 2;

export const BOARD_CENTER_X = ((HEX_COLS - 1) * HEX_W_3D + HEX_W_3D / 2) / 2;
export const BOARD_CENTER_Z = ((HEX_ROWS - 1) * HEX_VERT_STEP_3D) / 2;

export function hexToWorld3D(coord: HexCoord): { x: number; z: number } {
  const oddOffset = (coord.row & 1) === 1 ? HEX_W_3D / 2 : 0;
  return {
    x: coord.col * HEX_W_3D + oddOffset - BOARD_CENTER_X,
    z: coord.row * HEX_VERT_STEP_3D - BOARD_CENTER_Z,
  };
}

export function world3DToHex(x: number, z: number): HexCoord | null {
  const rawZ = z + BOARD_CENTER_Z;
  const approxRow = Math.round(rawZ / HEX_VERT_STEP_3D);

  let best: HexCoord | null = null;
  let bestDistSq = Infinity;

  for (let dr = -1; dr <= 1; dr++) {
    const row = approxRow + dr;
    if (row < 0 || row >= HEX_ROWS) continue;
    const oddOffset = (row & 1) === 1 ? HEX_W_3D / 2 : 0;
    const approxCol = Math.round((x + BOARD_CENTER_X - oddOffset) / HEX_W_3D);

    for (let dc = -1; dc <= 1; dc++) {
      const col = approxCol + dc;
      if (!isValidHex({ col, row })) continue;
      const center = hexToWorld3D({ col, row });
      const dx = x - center.x;
      const dz = z - center.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = { col, row };
      }
    }
  }

  if (!best) return null;
  // Reject clicks noticeably outside the outer hex boundary
  if (bestDistSq > (HEX_RADIUS_3D * 1.06) ** 2) return null;
  return best;
}

/**
 * Dramatic miniature stature scaling by unit tier so Tier 5/6 giants & bosses tower over infantry.
 */
export function getTierScale(tier: number, isBossUnit?: boolean): number {
  if (isBossUnit) return 1.88;
  switch (tier) {
    case 1:
      return 0.78;
    case 2:
      return 0.92;
    case 3:
      return 1.08;
    case 4:
      return 1.28;
    case 5:
      return 1.46;
    case 6:
      return 1.74;
    default:
      return 1.0;
  }
}

/**
 * Returns the 6 vertices of a pointy-top hexagon in the XZ plane ([x, z]).
 */
export function getHexFlatPoints2D(radius: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    pts.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
  }
  return pts;
}

/**
 * Deterministic Mulberry32 PRNG for reproducible rocks, terrain relief, and foliage per hex/arena.
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
