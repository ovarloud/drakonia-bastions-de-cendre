import * as THREE from 'three';
import { HEX_COLS, HEX_ROWS, hexKey } from '../../engine/hexGrid';
import type { ArenaTheme, CombatSiegeState, CombatSiegeWall, HexCoord } from '../../types/game';
import {
  BOARD_DEPTH_3D,
  BOARD_WIDTH_3D,
  HEX_RADIUS_3D,
  getHexFlatPoints2D,
  hexToWorld3D,
  seededRandom,
} from './hex3dMath';

export interface HexHighlightSets {
  deploy: Set<string>;
  reachable: Set<string>;
  target: Set<string>;
  enemyReach: Set<string>;
  spell?: HexCoord | null;
  hover?: HexCoord | null;
  mobileConfirm?: HexCoord | null;
}

export interface BattlefieldEnvironment {
  group: THREE.Group;
  updateHexHighlights(sets: HexHighlightSets, elapsed: number): void;
  updateSiegeVisuals(siege?: CombatSiegeState): void;
  flareTower(index?: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

// ============================================================================
// Seamless Periodic Noise Helpers (for crisp tileable 512x512 CanvasTextures)
// ============================================================================

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function periodicNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const a = hash2Periodic(ix, iy, freq, seed);
  const b = hash2Periodic(ix + 1, iy, freq, seed);
  const c = hash2Periodic(ix, iy + 1, freq, seed);
  const d = hash2Periodic(ix + 1, iy + 1, freq, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fy;
}

function periodicFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let value = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    value += amp * periodicNoise(u, v, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return value / norm;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function configureTexture(tex: THREE.CanvasTexture, repeatX: number, repeatY: number, isColor: boolean): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGroundTextures(theme: ArenaTheme): TexturePair {
  const size = 512;
  const cDiff = document.createElement('canvas');
  cDiff.width = size;
  cDiff.height = size;
  const dCtx = cDiff.getContext('2d')!;
  const dImg = dCtx.createImageData(size, size);

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const isSiege = theme === 'volcanic_siege';
  const seed = isSiege ? 409 : 113;

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const idx = (py * size + px) * 4;

      const macro = periodicFbm(u, v, 4, 4, seed);
      const mid = periodicFbm(u, v, 10, 3, seed + 77);
      const grit = periodicNoise(u, v, 48, seed + 199);

      // Sharp mineral fracture ridges
      const warpU = u + (macro - 0.5) * 0.08;
      const warpV = v + (mid - 0.5) * 0.08;
      const r1 = Math.abs(periodicNoise(warpU, warpV, 6, seed + 301) * 2 - 1);
      const r2 = Math.abs(periodicNoise(warpV, warpU, 8, seed + 509) * 2 - 1);
      const crackMask = Math.max(0, 1 - Math.min(r1, r2) * 14);
      const crack = crackMask * crackMask;

      // Subtle courtyard flagstone seams for siege fortress stone
      let flagJoint = 0;
      let slabShade = 0;
      if (isSiege) {
        const rows = 8;
        const cols = 4;
        const rowF = v * rows;
        const ri = Math.floor(rowF);
        const rf = rowF - ri;
        const colF = u * cols + (ri % 2) * 0.5;
        const ci = Math.floor(colF);
        const cf = colF - ci;
        const edge = Math.min(rf, 1 - rf, cf, 1 - cf);
        flagJoint = edge < 0.032 ? 1 - edge / 0.032 : 0;
        slabShade = (hash2Periodic(ci, ri, rows, 881) - 0.5) * 18;
      }

      // Ash drift pockets
      const ashMask = smoothstep(Math.max(0, Math.min(1, (macro - 0.53) * 3.1)));
      // Warm scorched sulfur-iron patches
      const scorchMask = smoothstep(Math.max(0, Math.min(1, (periodicFbm(u, v, 5, 3, seed + 701) - 0.56) * 2.8)));

      let r: number;
      let g: number;
      let b: number;
      let h: number;

      if (isSiege) {
        // Dark obsidian basalt flagstones + warm ember ash trapped in joints/cracks
        r = 44 + mid * 24 + grit * 9 + slabShade;
        g = 40 + mid * 22 + grit * 8 + slabShade;
        b = 46 + mid * 24 + grit * 10 + slabShade;

        r += ashMask * 26 + scorchMask * 28;
        g += ashMask * 20 + scorchMask * 12;
        b += ashMask * 16 + scorchMask * 4;

        const jointDarken = Math.max(crack * 0.85, flagJoint * 0.72);
        r = r * (1 - jointDarken) + (crack > 0.55 ? 46 : 16) * jointDarken;
        g = g * (1 - jointDarken) + (crack > 0.55 ? 20 : 12) * jointDarken;
        b = b * (1 - jointDarken) + 12 * jointDarken;

        // Occasional warm sulfur/ember dust inside deep siege cracks
        if (crack > 0.62 && scorchMask > 0.45) {
          const glow = (crack - 0.62) * 2.1 * (scorchMask - 0.35);
          r += glow * 95;
          g += glow * 34;
          b += glow * 8;
        }

        h = 148 + mid * 60 + grit * 26 + slabShade * 0.8 - crack * 115 - flagJoint * 92;
      } else {
        // Dusty charcoal volcanic basalt with faint warm scorched earth & pale ash drifts
        r = 58 + mid * 34 + grit * 11;
        g = 54 + mid * 29 + grit * 10;
        b = 55 + mid * 28 + grit * 10;

        r += ashMask * 38 + scorchMask * 26;
        g += ashMask * 34 + scorchMask * 13;
        b += ashMask * 30 + scorchMask * 4;

        const crackDark = crack * 0.78;
        r = r * (1 - crackDark) + 22 * crackDark;
        g = g * (1 - crackDark) + 18 * crackDark;
        b = b * (1 - crackDark) + 17 * crackDark;

        h = 140 + macro * 35 + mid * 52 + grit * 30 - crack * 110;
      }

      dImg.data[idx] = clampByte(r);
      dImg.data[idx + 1] = clampByte(g);
      dImg.data[idx + 2] = clampByte(b);
      dImg.data[idx + 3] = 255;

      const hb = clampByte(h);
      bImg.data[idx] = hb;
      bImg.data[idx + 1] = hb;
      bImg.data[idx + 2] = hb;
      bImg.data[idx + 3] = 255;
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(cDiff), 4.4, 2.7, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBump), 4.4, 2.7, false),
  };
}

function createRockTextures(): TexturePair {
  const size = 512;
  const cDiff = document.createElement('canvas');
  cDiff.width = size;
  cDiff.height = size;
  const dCtx = cDiff.getContext('2d')!;
  const dImg = dCtx.createImageData(size, size);

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const idx = (py * size + px) * 4;

      const macro = periodicFbm(u, v, 4, 4, 223);
      const detail = periodicFbm(u, v, 12, 3, 613);
      const grit = periodicNoise(u, v, 48, 911);

      // Stratified basalt sedimentary banding
      const strataWave = Math.sin((v * 11 + macro * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const strataStep = Math.floor((v * 9 + macro * 1.4) * 2) % 2 === 0 ? 1 : -1;

      // Angular deep fractures
      const f1 = Math.abs(periodicNoise(u + macro * 0.09, v + detail * 0.06, 7, 347) * 2 - 1);
      const f2 = Math.abs(periodicNoise(u - detail * 0.07, v + macro * 0.08, 9, 733) * 2 - 1);
      const fissure = Math.pow(Math.max(0, 1 - Math.min(f1, f2) * 12), 2.0);

      // Faint pale ash / lichen dusting on raised strata ridges
      const dustMask = smoothstep(Math.max(0, Math.min(1, (strataWave * 0.7 + detail * 0.5 - 0.68) * 3.0)));
      // Subtle iron-rust stain near fissures
      const rustMask = Math.max(0, Math.min(1, (fissure * 1.4 - 0.25) * macro));

      let r = 68 + strataWave * 24 + detail * 28 + grit * 14 + strataStep * 4;
      let g = 63 + strataWave * 21 + detail * 25 + grit * 12 + strataStep * 3;
      let b = 62 + strataWave * 20 + detail * 23 + grit * 11 + strataStep * 3;

      r += dustMask * 42 + rustMask * 22;
      g += dustMask * 40 + rustMask * 8;
      b += dustMask * 34 - rustMask * 6;

      r = r * (1 - fissure * 0.8) + 18 * (fissure * 0.8);
      g = g * (1 - fissure * 0.8) + 15 * (fissure * 0.8);
      b = b * (1 - fissure * 0.8) + 16 * (fissure * 0.8);

      const h = 128 + strataWave * 55 + detail * 42 + grit * 26 - fissure * 130;

      dImg.data[idx] = clampByte(r);
      dImg.data[idx + 1] = clampByte(g);
      dImg.data[idx + 2] = clampByte(b);
      dImg.data[idx + 3] = 255;

      const hb = clampByte(h);
      bImg.data[idx] = hb;
      bImg.data[idx + 1] = hb;
      bImg.data[idx + 2] = hb;
      bImg.data[idx + 3] = 255;
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(cDiff), 1.6, 1.6, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBump), 1.6, 1.6, false),
  };
}

function createMasonryTextures(): TexturePair {
  const size = 512;
  const cDiff = document.createElement('canvas');
  cDiff.width = size;
  cDiff.height = size;
  const dCtx = cDiff.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d')!;

  // Mortar base
  dCtx.fillStyle = '#181418';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, size, size);

  const rng = seededRandom(202607);
  const courses = 8;
  const courseH = size / courses;
  const blocksPerRow = 4;
  const blockW = size / blocksPerRow;

  for (let row = 0; row < courses; row++) {
    const offset = (row % 2) * (blockW * 0.5);
    for (let col = -1; col <= blocksPerRow; col++) {
      const x = col * blockW + offset;
      const y = row * courseH;
      const pad = 4;

      const tone = 42 + Math.floor(rng() * 24);
      const warmShift = Math.floor(rng() * 8) - 2;

      dCtx.fillStyle = `rgb(${tone + warmShift}, ${tone - 1}, ${tone + 6})`;
      dCtx.fillRect(x + pad, y + pad, blockW - pad * 2, courseH - pad * 2);

      // Highlight top chisel edge
      dCtx.fillStyle = `rgba(145, 138, 148, 0.24)`;
      dCtx.fillRect(x + pad, y + pad, blockW - pad * 2, 4);

      // Dark bottom shadow lip
      dCtx.fillStyle = `rgba(12, 10, 14, 0.45)`;
      dCtx.fillRect(x + pad, y + courseH - pad - 4, blockW - pad * 2, 4);

      // Subtle mineral speckles
      for (let s = 0; s < 18; s++) {
        const sx = x + pad + rng() * (blockW - pad * 2);
        const sy = y + pad + rng() * (courseH - pad * 2);
        const alpha = 0.08 + rng() * 0.14;
        dCtx.fillStyle = rng() > 0.5 ? `rgba(180,170,165,${alpha})` : `rgba(10,8,12,${alpha})`;
        dCtx.fillRect(sx, sy, 2 + rng() * 4, 2 + rng() * 3);
      }

      // Bump block face
      const bVal = 175 + Math.floor(rng() * 42);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(x + pad + 2, y + pad + 2, blockW - pad * 2 - 4, courseH - pad * 2 - 4);
      bCtx.strokeStyle = 'rgb(96,96,96)';
      bCtx.lineWidth = 4;
      bCtx.strokeRect(x + pad + 1, y + pad + 1, blockW - pad * 2 - 2, courseH - pad * 2 - 2);
    }

    // Etched gold/bronze rune filigree band on course 2 and 6
    if (row === 2 || row === 6) {
      const bandY = row * courseH + courseH * 0.5;
      dCtx.strokeStyle = 'rgba(196, 148, 72, 0.42)';
      dCtx.lineWidth = 2;
      dCtx.beginPath();
      dCtx.moveTo(0, bandY - 5);
      dCtx.lineTo(size, bandY - 5);
      dCtx.moveTo(0, bandY + 5);
      dCtx.lineTo(size, bandY + 5);
      dCtx.stroke();

      for (let gx = 16; gx < size; gx += 32) {
        dCtx.beginPath();
        dCtx.moveTo(gx - 6, bandY);
        dCtx.lineTo(gx, bandY - 4);
        dCtx.lineTo(gx + 6, bandY);
        dCtx.lineTo(gx, bandY + 4);
        dCtx.closePath();
        dCtx.stroke();
      }
      bCtx.strokeStyle = 'rgb(112,112,112)';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(0, bandY - 5);
      bCtx.lineTo(size, bandY - 5);
      bCtx.moveTo(0, bandY + 5);
      bCtx.lineTo(size, bandY + 5);
      bCtx.stroke();
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(cDiff), 1.4, 1.4, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBump), 1.4, 1.4, false),
  };
}

function createLavaTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const idx = (py * size + px) * 4;

      const warp = periodicFbm(u, v, 3, 3, 51) * 0.22;
      const n1 = periodicFbm(u + warp, v - warp * 0.7, 5, 4, 137);
      const n2 = Math.abs(periodicNoise(u + n1 * 0.2, v - n1 * 0.14, 6, 419) * 2 - 1);
      const veins = 1 - Math.min(1, n2 * 2.2);
      const heat = Math.max(0, Math.min(1, n1 * 0.62 + veins * 0.65 - 0.12));

      let r: number;
      let g: number;
      let b: number;

      if (heat > 0.74) {
        // White-yellow incandescent magma core
        const t = (heat - 0.74) / 0.26;
        r = 255;
        g = 175 + t * 72;
        b = 45 + t * 110;
      } else if (heat > 0.45) {
        // Blazing fiery orange
        const t = (heat - 0.45) / 0.29;
        r = 225 + t * 30;
        g = 62 + t * 113;
        b = 10 + t * 35;
      } else if (heat > 0.24) {
        // Cooling deep crimson veins
        const t = (heat - 0.24) / 0.21;
        r = 58 + t * 167;
        g = 16 + t * 46;
        b = 12 - t * 2;
      } else {
        // Dark cooled basalt crust islands floating atop lava
        const t = heat / 0.24;
        r = 20 + t * 38;
        g = 14 + t * 12;
        b = 16 + t * 6;
      }

      img.data[idx] = clampByte(r);
      img.data[idx + 1] = clampByte(g);
      img.data[idx + 2] = clampByte(b);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), 4.0, 3.0, true);
}

function createSoftGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 232, 175, 0.85)');
  grad.addColorStop(0.6, 'rgba(255, 128, 32, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Procedural Geological Rock Geometry Builder (crisp non-indexed facets + vertex color grading)
// ============================================================================

function createSculptedRockGeometry(
  radius: number,
  heightScale: number,
  detail: number,
  seed: number,
  useDodecahedron = false,
): THREE.BufferGeometry {
  const rng = seededRandom(seed);
  const baseGeo = useDodecahedron
    ? new THREE.DodecahedronGeometry(radius, detail)
    : new THREE.IcosahedronGeometry(radius, detail);

  const ox = rng() * 19.3;
  const oy = rng() * 13.7;
  const oz = rng() * 23.1;
  const strataFreq = 3.2 + rng() * 2.4;
  const stretchX = 0.84 + rng() * 0.42;
  const stretchZ = 0.82 + rng() * 0.44;
  const ridgeLeanX = (rng() - 0.5) * 0.28;
  const ridgeLeanZ = (rng() - 0.5) * 0.28;

  const pos = baseGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    // Angular ridge folding (crisp cliff planes instead of blobby spheres)
    const rNoise1 = 1 - Math.abs(Math.sin(nx * 2.7 + ox) * Math.cos(nz * 2.9 + oz));
    const rNoise2 = Math.abs(Math.sin(ny * 3.8 + nx * 1.9 + oy));
    const strata = Math.sin((ny * strataFreq + rNoise1 * 0.65) * Math.PI) * 0.085;
    const chip = Math.cos(nx * 5.2 - nz * 4.7 + oy) * 0.06;

    const disp = 0.72 + rNoise1 * 0.34 + rNoise2 * 0.14 + strata + chip;
    x = nx * radius * disp * stretchX;
    z = nz * radius * disp * stretchZ;
    y = ny * radius * disp * heightScale;

    // Taper upward slightly & lean crag silhouette for natural cliff profile
    const hNorm = Math.max(0, (y + radius * 0.35) / (radius * (heightScale + 0.35)));
    const taper = 1 - hNorm * 0.28;
    x = x * taper + ridgeLeanX * hNorm * radius;
    z = z * taper + ridgeLeanZ * hNorm * radius;

    // Flatten bottom so rocks embed firmly into Y = 0 with zero floating
    if (y < -radius * 0.16) {
      y = -radius * 0.16;
    }

    pos.setXYZ(i, x, y, z);
  }

  // Convert to non-indexed AFTER displacing shared vertices -> crisp rock facets, ZERO cracks!
  const faceted = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo.clone();
  baseGeo.dispose();
  faceted.computeVertexNormals();
  faceted.computeBoundingBox();

  const fPos = faceted.attributes.position as THREE.BufferAttribute;
  const fNorm = faceted.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(fPos.count * 3);
  const minY = faceted.boundingBox?.min.y ?? 0;
  const maxY = faceted.boundingBox?.max.y ?? 1;
  const spanY = Math.max(0.01, maxY - minY);

  const baseTint = new THREE.Color(0x63595e);
  const midTint = new THREE.Color(0xb8aba1);
  const topAshTint = new THREE.Color(0xf2e9de);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < fPos.count; i++) {
    const vy = fPos.getY(i);
    const vny = fNorm.getY(i);
    const hFrac = Math.max(0, Math.min(1, (vy - minY) / spanY));
    const upward = Math.max(0, vny);

    tmpColor.copy(baseTint).lerp(midTint, smoothstep(Math.min(1, hFrac * 1.15)));
    tmpColor.lerp(topAshTint, upward * upward * (0.28 + hFrac * 0.42));

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  faceted.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return faceted;
}

// ============================================================================
// Hex Shape Geometry Helpers
// ============================================================================

function createHexFillGeometry(radius: number): THREE.ShapeGeometry {
  const pts = getHexFlatPoints2D(radius);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createHexRingGeometry(outerRadius: number, innerRadius: number): THREE.ShapeGeometry {
  const outer = getHexFlatPoints2D(outerRadius);
  const inner = getHexFlatPoints2D(innerRadius);

  const shape = new THREE.Shape();
  shape.moveTo(outer[0][0], -outer[0][1]);
  for (let i = 1; i < outer.length; i++) {
    shape.lineTo(outer[i][0], -outer[i][1]);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(inner[0][0], -inner[0][1]);
  for (let i = inner.length - 1; i >= 1; i--) {
    hole.lineTo(inner[i][0], -inner[i][1]);
  }
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// ============================================================================
// Sculpted Battlefield Plateau & Cliffs
// ============================================================================

function buildPlateauAndCliffs(
  groundMat: THREE.MeshStandardMaterial,
  cliffMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'battlefield_plateau';

  const halfW = BOARD_WIDTH_3D / 2 + 0.72; // ~10.68
  const halfD = BOARD_DEPTH_3D / 2 + 0.72; // ~6.22

  // 1. Flat playable plateau top strictly at Y = 0 (cleanly encompasses all 77 hexes!)
  const rng = seededRandom(7731);
  const perimeterPts: [number, number][] = [];
  const segPerSideX = 14;
  const segPerSideZ = 9;

  const pushEdge = (ax: number, az: number, bx: number, bz: number, steps: number, outX: number, outZ: number) => {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const cornerKeep = Math.sin(t * Math.PI);
      const bulge = (0.18 + rng() * 0.56) * cornerKeep;
      perimeterPts.push([
        ax + (bx - ax) * t + outX * bulge,
        az + (bz - az) * t + outZ * bulge,
      ]);
    }
  };

  // Clockwise perimeter outsideplayable grid
  pushEdge(-halfW, -halfD, halfW, -halfD, segPerSideX, 0, -1); // North
  pushEdge(halfW, -halfD, halfW, halfD, segPerSideZ, 1, 0); // East
  pushEdge(halfW, halfD, -halfW, halfD, segPerSideX, 0, 1); // South
  pushEdge(-halfW, halfD, -halfW, -halfD, segPerSideZ, -1, 0); // West

  const topShape = new THREE.Shape();
  topShape.moveTo(perimeterPts[0][0], -perimeterPts[0][1]);
  for (let i = 1; i < perimeterPts.length; i++) {
    topShape.lineTo(perimeterPts[i][0], -perimeterPts[i][1]);
  }
  topShape.closePath();

  const topGeo = new THREE.ShapeGeometry(topShape);
  topGeo.rotateX(-Math.PI / 2);
  // Normalize UVs smoothly across world bounds so textures tile cleanly
  const tPos = topGeo.attributes.position as THREE.BufferAttribute;
  const tUv = new Float32Array(tPos.count * 2);
  for (let i = 0; i < tPos.count; i++) {
    tUv[i * 2] = (tPos.getX(i) + halfW) / (halfW * 2);
    tUv[i * 2 + 1] = (tPos.getZ(i) + halfD) / (halfD * 2);
  }
  topGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));

  const topMesh = new THREE.Mesh(topGeo, groundMat);
  topMesh.receiveShadow = true;
  topMesh.castShadow = false;
  group.add(topMesh);

  // 2. Organic beveled rocky basalt cliff skirt plunging Y=0 -> Y=-3.6 into magma chasm
  const ringLevels = [
    { y: 0.0, scale: 1.0, jitter: 0.0 },
    { y: -0.22, scale: 1.028, jitter: 0.14 },
    { y: -1.15, scale: 1.085, jitter: 0.28 },
    { y: -2.35, scale: 1.15, jitter: 0.36 },
    { y: -3.6, scale: 1.24, jitter: 0.42 },
  ];

  const n = perimeterPts.length;
  const rCount = ringLevels.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCoords: [number, number, number][][] = [];

  for (let r = 0; r < rCount; r++) {
    const lvl = ringLevels[r];
    const row: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const [px, pz] = perimeterPts[i];
      const d = Math.hypot(px, pz) || 1;
      const out = (rng() - 0.35) * lvl.jitter;
      row.push([
        px * lvl.scale + (px / d) * out,
        lvl.y + (r > 0 && r < rCount - 1 ? (rng() - 0.5) * 0.2 : 0),
        pz * lvl.scale + (pz / d) * out,
      ]);
    }
    ringCoords.push(row);
  }

  let accumU = 0;
  for (let r = 0; r < rCount - 1; r++) {
    accumU = 0;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const p00 = ringCoords[r][i];
      const p10 = ringCoords[r][next];
      const p01 = ringCoords[r + 1][i];
      const p11 = ringCoords[r + 1][next];

      const segLen = Math.hypot(p10[0] - p00[0], p10[2] - p00[2]);
      const u0 = accumU;
      const u1 = accumU + segLen * 0.22;
      accumU = u1;
      const v0 = r / (rCount - 1);
      const v1 = (r + 1) / (rCount - 1);

      const baseIdx = positions.length / 3;
      positions.push(
        p00[0], p00[1], p00[2],
        p10[0], p10[1], p10[2],
        p01[0], p01[1], p01[2],
        p11[0], p11[1], p11[2],
      );
      uvs.push(u0, v0, u1, v0, u0, v1, u1, v1);
      // Outward facing winding pointing away from plateau center
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx + 1, baseIdx + 3, baseIdx + 2);
    }
  }

  const cliffGeo = new THREE.BufferGeometry();
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  cliffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  cliffGeo.setIndex(indices);
  cliffGeo.computeVertexNormals();

  // Add subtle vertex color darkening toward the molten chasm bottom
  const cPos = cliffGeo.attributes.position as THREE.BufferAttribute;
  const cCols = new Float32Array(cPos.count * 3);
  const topLip = new THREE.Color(0xe0d5ca);
  const midBasalt = new THREE.Color(0x9a8c86);
  const glowUnder = new THREE.Color(0xc4603a);
  const tmpC = new THREE.Color();
  for (let i = 0; i < cPos.count; i++) {
    const vy = cPos.getY(i);
    if (vy > -1.2) {
      tmpC.copy(topLip).lerp(midBasalt, Math.min(1, -vy / 1.2));
    } else {
      tmpC.copy(midBasalt).lerp(glowUnder, Math.min(1, (-vy - 1.2) / 2.2));
    }
    cCols[i * 3] = tmpC.r;
    cCols[i * 3 + 1] = tmpC.g;
    cCols[i * 3 + 2] = tmpC.b;
  }
  cliffGeo.setAttribute('color', new THREE.BufferAttribute(cCols, 3));

  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
  cliffMesh.receiveShadow = true;
  cliffMesh.castShadow = true;
  group.add(cliffMesh);

  return group;
}

// ============================================================================
// Main Battlefield Environment Factory
// ============================================================================

interface FlameRig {
  group: THREE.Group;
  inner: THREE.Mesh;
  mid: THREE.Mesh;
  outer: THREE.Mesh;
  phase: number;
  baseScale: number;
}

interface TowerRig {
  group: THREE.Group;
  flame: FlameRig;
  halo: THREE.Mesh;
  flareTimer: number;
}

interface EmberGlowRef {
  mat: THREE.MeshStandardMaterial;
  baseIntensity: number;
  phase: number;
}

interface HighlightCell {
  key: string;
  col: number;
  row: number;
  fillMesh: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  borderMesh: THREE.Mesh;
  borderMat: THREE.MeshBasicMaterial;
  innerRingMesh: THREE.Mesh;
  innerRingMat: THREE.MeshBasicMaterial;
}

export function buildBattlefieldEnvironment(
  scene: THREE.Scene,
  arenaTheme: ArenaTheme,
  obstacles: HexCoord[],
  siege?: CombatSiegeState,
): BattlefieldEnvironment {
  const root = new THREE.Group();
  root.name = 'drakonia_battlefield';
  scene.add(root);

  // Track all disposable resources cleanly
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Procedural PBR CanvasTextures ---
  const groundTex = createGroundTextures(arenaTheme);
  trackTex(groundTex.map);
  trackTex(groundTex.bumpMap);

  const rockTex = createRockTextures();
  trackTex(rockTex.map);
  trackTex(rockTex.bumpMap);

  const masonryTex = createMasonryTextures();
  trackTex(masonryTex.map);
  trackTex(masonryTex.bumpMap);

  const lavaTex = trackTex(createLavaTexture());
  const glowSpriteTex = trackTex(createSoftGlowSpriteTexture());

  // --- Shared PBR Materials ---
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundTex.map,
      bumpMap: groundTex.bumpMap,
      bumpScale: 0.09,
      roughness: arenaTheme === 'volcanic_siege' ? 0.72 : 0.9,
      metalness: arenaTheme === 'volcanic_siege' ? 0.16 : 0.06,
    }),
  );

  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rockTex.map,
      bumpMap: rockTex.bumpMap,
      bumpScale: 0.14,
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.06,
    }),
  );

  const cliffMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rockTex.map,
      bumpMap: rockTex.bumpMap,
      bumpScale: 0.18,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.05,
    }),
  );

  const masonryMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: masonryTex.map,
      bumpMap: masonryTex.bumpMap,
      bumpScale: 0.11,
      roughness: 0.74,
      metalness: 0.18,
    }),
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262229,
      roughness: 0.56,
      metalness: 0.48,
    }),
  );

  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9e7139,
      roughness: 0.38,
      metalness: 0.78,
    }),
  );

  const obsidianCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1326,
      emissive: 0x5c2378,
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.65,
      flatShading: true,
    }),
  );

  const lavaMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lavaTex,
      color: 0xffd2a8,
    }),
  );

  const flameInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const flameMidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc9250b,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const flames: FlameRig[] = [];
  const emberGlows: EmberGlowRef[] = [];
  const towers: TowerRig[] = [];

  const spawnFlameRig = (parent: THREE.Object3D, x: number, y: number, z: number, scale: number, phase: number): FlameRig => {
    const fGroup = new THREE.Group();
    fGroup.position.set(x, y, z);

    const innerGeo = trackGeo(new THREE.ConeGeometry(0.16 * scale, 0.52 * scale, 6));
    innerGeo.translate(0, 0.24 * scale, 0);
    const midGeo = trackGeo(new THREE.ConeGeometry(0.25 * scale, 0.78 * scale, 7));
    midGeo.translate(0, 0.36 * scale, 0);
    const outerGeo = trackGeo(new THREE.ConeGeometry(0.32 * scale, 0.95 * scale, 7));
    outerGeo.translate(0, 0.42 * scale, 0);

    const inner = new THREE.Mesh(innerGeo, flameInnerMat);
    const mid = new THREE.Mesh(midGeo, flameMidMat);
    const outer = new THREE.Mesh(outerGeo, flameOuterMat);

    fGroup.add(outer, mid, inner);
    parent.add(fGroup);

    const rig: FlameRig = { group: fGroup, inner, mid, outer, phase, baseScale: 1 };
    flames.push(rig);
    return rig;
  };

  // --- 1. Sculpted Plateau & Cliffs ---
  const plateau = buildPlateauAndCliffs(groundMat, cliffMat);
  plateau.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
      trackGeo(obj.geometry);
    }
  });
  root.add(plateau);

  // --- 2. Animated Molten Lava Chasm Sea below plateau ---
  const lavaGeo = trackGeo(new THREE.PlaneGeometry(110, 86, 1, 1));
  lavaGeo.rotateX(-Math.PI / 2);
  const lavaSea = new THREE.Mesh(lavaGeo, lavaMat);
  lavaSea.position.set(0, -2.9, -4);
  root.add(lavaSea);

  // --- 3. Subtle Ground Rim Pebbles & Relief Flagstones (strictly off playable centers, y <= 0.02) ---
  const rimRng = seededRandom(55123);
  const pebbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.14, 0));
  const pebbleCount = 72;
  const pebbles = new THREE.InstancedMesh(pebbleGeo, cliffMat, pebbleCount);
  pebbles.castShadow = true;
  pebbles.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pebbleCount; i++) {
    const side = i % 4;
    let px = 0;
    let pz = 0;
    if (side === 0) {
      // North rim
      px = (rimRng() - 0.5) * 21.8;
      pz = -5.75 - rimRng() * 0.85;
    } else if (side === 1) {
      // South rim (very low so sightlines stay wide open!)
      px = (rimRng() - 0.5) * 21.6;
      pz = 5.75 + rimRng() * 0.65;
    } else if (side === 2) {
      // West rim
      px = -10.18 - rimRng() * 0.72;
      pz = (rimRng() - 0.5) * 11.4;
    } else {
      // East rim
      px = 10.18 + rimRng() * 0.72;
      pz = (rimRng() - 0.5) * 11.4;
    }
    const sx = 0.7 + rimRng() * 1.45;
    const sy = 0.16 + rimRng() * 0.28;
    const sz = 0.7 + rimRng() * 1.45;
    dummy.position.set(px, -0.02, pz);
    dummy.rotation.set(rimRng() * 0.3, rimRng() * Math.PI * 2, rimRng() * 0.3);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  root.add(pebbles);

  // Subtle flat cracked stone relief slabs along north/west/east outer margins
  const slabGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.52, 0.036, 6));
  const slabPositions: [number, number][] = [
    [-10.35, -4.6], [-10.4, -1.2], [-10.38, 2.4],
    [10.35, -4.2], [10.4, 0.4], [10.36, 3.8],
    [-7.2, -5.92], [-2.5, -5.95], [2.8, -5.92], [7.1, -5.88],
  ];
  for (let i = 0; i < slabPositions.length; i++) {
    const slab = new THREE.Mesh(slabGeo, groundMat);
    slab.position.set(slabPositions[i][0], 0.0, slabPositions[i][1]);
    slab.rotation.y = rimRng() * Math.PI;
    slab.scale.set(0.9 + rimRng() * 0.5, 1, 0.8 + rimRng() * 0.5);
    slab.receiveShadow = true;
    root.add(slab);
  }

  // --- 4. Surrounding 3D Volcanic Diorama Scenery (NORTH -Z, EAST +X, WEST -X; SOUTH +Z open!) ---
  const sceneryRng = seededRandom(arenaTheme === 'volcanic_siege' ? 99401 : 33817);
  const sceneryGroup = new THREE.Group();
  sceneryGroup.name = 'surrounding_diorama';
  root.add(sceneryGroup);

  // Dramatic jagged volcanic basalt spires & cliff ridges behind row 0 (z < -7.2)
  const cragSpecs: [number, number, number, number, number][] = [
    [-15.8, -1.8, -9.2, 2.8, 2.4],
    [-12.2, -2.0, -10.8, 3.3, 2.9],
    [-8.4, -2.2, -12.6, 3.8, 3.4],
    [-4.2, -2.1, -11.4, 2.9, 2.8],
    [0.4, -2.3, -14.2, 4.4, 3.7],
    [4.9, -2.1, -11.9, 3.2, 3.1],
    [9.1, -2.2, -12.8, 3.9, 3.4],
    [13.4, -2.0, -10.4, 3.4, 2.9],
    [16.8, -1.9, -8.5, 2.8, 2.3],
    // Far west flank
    [-15.2, -2.2, -4.2, 2.6, 2.2],
    [-16.4, -2.3, 0.8, 2.4, 1.9],
    [-15.0, -2.4, 4.4, 2.1, 1.3],
    // Far east flank
    [15.4, -2.2, -3.5, 2.7, 2.4],
    [16.6, -2.3, 1.6, 2.5, 2.0],
    [15.6, -2.4, 4.6, 2.0, 1.3],
  ];

  for (let i = 0; i < cragSpecs.length; i++) {
    const [cx, cy, cz, rad, hScale] = cragSpecs[i];
    const cragGeo = trackGeo(createSculptedRockGeometry(rad, hScale, 1, 900 + i * 73, i % 3 === 0));
    const crag = new THREE.Mesh(cragGeo, rockMat);
    crag.position.set(cx, cy, cz);
    crag.rotation.y = sceneryRng() * Math.PI * 2;
    crag.castShadow = false;
    crag.receiveShadow = true;
    sceneryGroup.add(crag);
  }

  // Glowing molten lava falls pouring down between northern basalt cliffs
  const fallPositions: [number, number, number, number][] = [
    [-6.2, -0.5, -10.6, 1.35],
    [2.6, -0.3, -11.4, 1.65],
    [11.3, -0.8, -9.8, 1.1],
  ];
  const lavaFallTex = lavaTex; // shares animated offset!
  const lavaFallMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lavaFallTex,
      color: 0xffd088,
      side: THREE.DoubleSide,
    }),
  );
  for (let i = 0; i < fallPositions.length; i++) {
    const [fx, fy, fz, fw] = fallPositions[i];
    const fallGeo = trackGeo(new THREE.PlaneGeometry(fw, 4.8, 3, 6));
    const fp = fallGeo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < fp.count; v++) {
      const py = fp.getY(v);
      const bend = Math.pow((2.4 - py) / 4.8, 1.7) * 1.15;
      fp.setZ(v, bend);
    }
    fallGeo.computeVertexNormals();
    const fall = new THREE.Mesh(fallGeo, lavaFallMat);
    fall.position.set(fx, fy, fz);
    fall.rotation.y = (sceneryRng() - 0.5) * 0.25;
    sceneryGroup.add(fall);
  }

  // Broken gothic stone arches / pillars on ash_plains (north backdrop & back corners)
  if (arenaTheme === 'ash_plains') {
    const addRuinedArch = (ax: number, az: number, rotY: number, scale: number) => {
      const archG = new THREE.Group();
      archG.position.set(ax, -0.25, az);
      archG.rotation.y = rotY;
      archG.scale.setScalar(scale);

      const pillarGeo = trackGeo(new THREE.BoxGeometry(0.65, 3.2, 0.65));
      const plinthGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.35, 0.95));
      const leftPillar = new THREE.Mesh(pillarGeo, masonryMat);
      leftPillar.position.set(-1.35, 1.6, 0);
      leftPillar.castShadow = true;
      leftPillar.receiveShadow = true;
      const rightPillar = new THREE.Mesh(pillarGeo, masonryMat);
      rightPillar.position.set(1.35, 1.15, 0);
      rightPillar.scale.y = 0.72;
      rightPillar.castShadow = true;
      rightPillar.receiveShadow = true;

      const lBase = new THREE.Mesh(plinthGeo, masonryMat);
      lBase.position.set(-1.35, 0.17, 0);
      const rBase = new THREE.Mesh(plinthGeo, masonryMat);
      rBase.position.set(1.35, 0.17, 0);

      // Broken pointed arch lintel curving from left pillar across halfway
      const archGeo = trackGeo(new THREE.TorusGeometry(1.35, 0.28, 6, 12, Math.PI * 0.68));
      const archSeg = new THREE.Mesh(archGeo, masonryMat);
      archSeg.position.set(0, 3.05, 0);
      archSeg.rotation.z = Math.PI * 0.32;
      archSeg.castShadow = true;

      // Scattered fallen voussoir block beside right pillar
      const fallenGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.42, 0.56));
      const fallen = new THREE.Mesh(fallenGeo, masonryMat);
      fallen.position.set(0.55, 0.2, 0.72);
      fallen.rotation.set(0.18, 0.6, 0.35);
      fallen.receiveShadow = true;

      archG.add(lBase, rBase, leftPillar, rightPillar, archSeg, fallen);
      sceneryGroup.add(archG);
    };

    addRuinedArch(-6.6, -7.25, 0.18, 1.05);
    addRuinedArch(6.4, -7.35, -0.22, 1.12);
    addRuinedArch(-11.4, -4.1, Math.PI / 2 - 0.15, 0.92);
    addRuinedArch(11.3, -3.6, Math.PI / 2 + 0.12, 0.95);
  }

  // --- 5. Four Ornate Iron War Braziers (2 warm PointLights only for mobile GPU!) ---
  const brazierBowlPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.16, 0.04),
    new THREE.Vector2(0.32, 0.16),
    new THREE.Vector2(0.42, 0.36),
    new THREE.Vector2(0.48, 0.42),
    new THREE.Vector2(0.41, 0.44),
    new THREE.Vector2(0.34, 0.26),
    new THREE.Vector2(0.0, 0.2),
  ];
  const brazierBowlGeo = trackGeo(new THREE.LatheGeometry(brazierBowlPts, 8));
  const brazierPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.54, 0.28, 8));
  const brazierStemGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.85, 6));
  const brazierStrutGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.86, 0.08));
  const brazierCoalGeo = trackGeo(new THREE.SphereGeometry(0.3, 8, 6));

  const coalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b1208,
      emissive: 0xff4c12,
      emissiveIntensity: 1.8,
      roughness: 0.75,
    }),
  );
  emberGlows.push({ mat: coalMat, baseIntensity: 1.8, phase: 0.4 });

  const brazierSpecs: [number, number, number, number][] = [
    [-10.42, 0, -5.78, 1.0], // NW (tall commanding)
    [10.42, 0, -5.78, 1.0],  // NE (tall commanding)
    [-10.62, 0, 5.58, 0.76], // SW (compact so camera sightline stays wide open)
    [10.62, 0, 5.58, 0.76],  // SE (compact so camera sightline stays wide open)
  ];

  for (let i = 0; i < brazierSpecs.length; i++) {
    const [bx, by, bz, sc] = brazierSpecs[i];
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, by, bz);
    bGroup.scale.setScalar(sc);

    const plinth = new THREE.Mesh(brazierPlinthGeo, masonryMat);
    plinth.position.y = 0.14;
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const stem = new THREE.Mesh(brazierStemGeo, darkTrimMat);
    stem.position.y = 0.65;
    stem.castShadow = true;

    for (let s = 0; s < 3; s++) {
      const ang = (s * Math.PI * 2) / 3;
      const strut = new THREE.Mesh(brazierStrutGeo, bronzeMat);
      strut.position.set(Math.cos(ang) * 0.23, 0.66, Math.sin(ang) * 0.23);
      strut.rotation.z = -Math.cos(ang) * 0.28;
      strut.rotation.x = Math.sin(ang) * 0.28;
      bGroup.add(strut);
    }

    const bowl = new THREE.Mesh(brazierBowlGeo, darkTrimMat);
    bowl.position.y = 0.96;
    bowl.castShadow = true;

    const coals = new THREE.Mesh(brazierCoalGeo, coalMat);
    coals.scale.set(1.0, 0.42, 1.0);
    coals.position.y = 1.24;

    bGroup.add(plinth, stem, bowl, coals);
    spawnFlameRig(bGroup, 0, 1.28, 0, 1.15, i * 1.7 + 0.3);
    root.add(bGroup);
  }

  // Only 2 warm dynamic PointLights (no shadows -> buttery mobile framerate!)
  const lightLeft = new THREE.PointLight(0xff8a3d, 6.2, 22, 1.45);
  lightLeft.position.set(-7.6, 2.35, -3.4);
  const lightRight = new THREE.PointLight(0xff7730, 6.2, 22, 1.45);
  lightRight.position.set(7.6, 2.35, -3.4);
  root.add(lightLeft, lightRight);

  // --- 6. Ambient 3D Drifting Volcanic Embers (~110 particles) ---
  const emberCount = 110;
  const emberPos = new Float32Array(emberCount * 3);
  const emberCol = new Float32Array(emberCount * 3);
  const emberVel = new Float32Array(emberCount);
  const emberPhase = new Float32Array(emberCount);
  const eRng = seededRandom(8881);

  const eGold = new THREE.Color(0xffdf85);
  const eOrange = new THREE.Color(0xff7b24);
  const eCrimson = new THREE.Color(0xd93814);
  const eTmp = new THREE.Color();

  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (eRng() - 0.5) * 30;
    emberPos[i * 3 + 1] = -1.6 + eRng() * 8.6;
    emberPos[i * 3 + 2] = -10.5 + eRng() * 19.0;
    emberVel[i] = 0.32 + eRng() * 0.65;
    emberPhase[i] = eRng() * Math.PI * 2;

    const pick = eRng();
    if (pick > 0.68) eTmp.copy(eGold);
    else if (pick > 0.25) eTmp.copy(eOrange);
    else eTmp.copy(eCrimson);

    emberCol[i * 3] = eTmp.r;
    emberCol[i * 3 + 1] = eTmp.g;
    emberCol[i * 3 + 2] = eTmp.b;
  }

  const emberGeo = trackGeo(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberCol, 3));
  const emberMat = trackMat(
    new THREE.PointsMaterial({
      size: 0.22,
      map: glowSpriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  root.add(emberPoints);

  // --- 7. Carved Metallic-Stone Hex Grid Overlay (0.985 radius, y = 0.025) ---
  const gridRingGeo = trackGeo(createHexRingGeometry(HEX_RADIUS_3D * 0.985, HEX_RADIUS_3D * 0.935));
  const gridMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: arenaTheme === 'volcanic_siege' ? 0xc09b64 : 0xa38c6e,
      transparent: true,
      opacity: arenaTheme === 'volcanic_siege' ? 0.32 : 0.27,
      depthWrite: false,
    }),
  );
  const gridInst = new THREE.InstancedMesh(gridRingGeo, gridMat, HEX_COLS * HEX_ROWS);
  let gi = 0;
  for (let row = 0; row < HEX_ROWS; row++) {
    for (let col = 0; col < HEX_COLS; col++) {
      const wp = hexToWorld3D({ col, row });
      dummy.position.set(wp.x, 0.025, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gridInst.setMatrixAt(gi++, dummy.matrix);
    }
  }
  gridInst.instanceMatrix.needsUpdate = true;
  root.add(gridInst);

  // --- 8. Pre-Allocated Reusable 3D Hex Highlights (zero allocations per frame!) ---
  const hlFillGeo = trackGeo(createHexFillGeometry(HEX_RADIUS_3D * 0.92));
  const hlBorderGeo = trackGeo(createHexRingGeometry(HEX_RADIUS_3D * 0.97, HEX_RADIUS_3D * 0.84));
  const hlInnerGeo = trackGeo(createHexRingGeometry(HEX_RADIUS_3D * 0.78, HEX_RADIUS_3D * 0.67));

  const hlCells: HighlightCell[] = [];
  const hlGroup = new THREE.Group();
  hlGroup.name = 'hex_highlights';
  root.add(hlGroup);

  for (let row = 0; row < HEX_ROWS; row++) {
    for (let col = 0; col < HEX_COLS; col++) {
      const wp = hexToWorld3D({ col, row });
      const fillMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xe9b956,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const borderMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf3d284,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const innerRingMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfb7185,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );

      const fillMesh = new THREE.Mesh(hlFillGeo, fillMat);
      fillMesh.position.set(wp.x, 0.017, wp.z);
      fillMesh.visible = false;

      const borderMesh = new THREE.Mesh(hlBorderGeo, borderMat);
      borderMesh.position.set(wp.x, 0.029, wp.z);
      borderMesh.visible = false;

      const innerRingMesh = new THREE.Mesh(hlInnerGeo, innerRingMat);
      innerRingMesh.position.set(wp.x, 0.034, wp.z);
      innerRingMesh.visible = false;

      hlGroup.add(fillMesh, borderMesh, innerRingMesh);
      hlCells.push({
        key: hexKey({ col, row }),
        col,
        row,
        fillMesh,
        fillMat,
        borderMesh,
        borderMat,
        innerRingMesh,
        innerRingMat,
      });
    }
  }

  // --- 9. Hyper-Realistic Multi-Faceted Geological Rock Clusters (obstacles) ---
  const obstaclesGroup = new THREE.Group();
  obstaclesGroup.name = 'obstacle_rocks';
  root.add(obstaclesGroup);

  const emberSeamBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b1206,
      emissive: 0xff4a10,
      emissiveIntensity: 1.9,
      roughness: 0.65,
    }),
  );

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const wp = hexToWorld3D(obs);
    const seed = obs.col * 997 + obs.row * 131 + 17;
    const rng = seededRandom(seed);

    const cluster = new THREE.Group();
    cluster.position.set(wp.x, 0, wp.z);

    // 1 wide sculpted volcanic boulder / crag formation
    const mainR = 0.58 + rng() * 0.1;
    const mainH = 1.38 + rng() * 0.52;
    const mainGeo = trackGeo(createSculptedRockGeometry(mainR, mainH, 2, seed + 3, false));
    const mainRock = new THREE.Mesh(mainGeo, rockMat);
    mainRock.position.set((rng() - 0.5) * 0.1, 0.03, (rng() - 0.5) * 0.1);
    mainRock.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22);
    mainRock.castShadow = true;
    mainRock.receiveShadow = true;
    cluster.add(mainRock);

    // 3 nested angular flanking boulders seated firmly around the base
    const flankCount = 3;
    for (let f = 0; f < flankCount; f++) {
      const angle = (f / flankCount) * Math.PI * 2 + rng() * 0.7;
      const dist = 0.4 + rng() * 0.16;
      const fR = 0.3 + rng() * 0.13;
      const fH = 0.8 + rng() * 0.55;
      const fGeo = trackGeo(createSculptedRockGeometry(fR, fH, 1, seed + 41 + f * 29, f % 2 === 0));
      const fRock = new THREE.Mesh(fGeo, rockMat);
      fRock.position.set(Math.cos(angle) * dist, 0.01, Math.sin(angle) * dist);
      fRock.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
      fRock.castShadow = true;
      fRock.receiveShadow = true;
      cluster.add(fRock);
    }

    // 5 scattered scree gravel stones firmly grounded at Y = 0
    for (let s = 0; s < 5; s++) {
      const ang = rng() * Math.PI * 2;
      const d = 0.46 + rng() * 0.28;
      const sr = 0.065 + rng() * 0.065;
      const sGeo = trackGeo(createSculptedRockGeometry(sr, 0.65 + rng() * 0.3, 0, seed + 190 + s * 13, true));
      const stone = new THREE.Mesh(sGeo, rockMat);
      stone.position.set(Math.cos(ang) * d, 0.005, Math.sin(ang) * d);
      stone.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      stone.castShadow = true;
      stone.receiveShadow = true;
      cluster.add(stone);
    }

    // ~1/3 of clusters get dramatic D&D flair: obsidian crystal cluster OR glowing ember seam!
    const flairRoll = rng();
    if (flairRoll < 0.2) {
      // Dark glossy obsidian crystal shards jutting diagonally
      for (let c = 0; c < 3; c++) {
        const cH = 0.45 + rng() * 0.48;
        const cGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.075 + rng() * 0.04, cH, 5));
        cGeo.translate(0, cH * 0.45, 0);
        const shard = new THREE.Mesh(cGeo, obsidianCrystalMat);
        const ca = rng() * Math.PI * 2;
        shard.position.set(Math.cos(ca) * 0.28, 0.25 + rng() * 0.22, Math.sin(ca) * 0.28);
        shard.rotation.set((rng() - 0.5) * 0.9, rng() * Math.PI, (rng() - 0.5) * 0.9);
        shard.castShadow = true;
        cluster.add(shard);
      }
    } else if (flairRoll < 0.38) {
      // Glowing molten ember seam crack tucked inside rock base
      const seamMat = trackMat(emberSeamBaseMat.clone());
      emberGlows.push({ mat: seamMat, baseIntensity: 1.9, phase: rng() * Math.PI * 2 });
      const seamGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.08, 0.07));
      const seam = new THREE.Mesh(seamGeo, seamMat);
      seam.position.set((rng() - 0.5) * 0.22, 0.16 + rng() * 0.22, 0.28 + rng() * 0.08);
      seam.rotation.set(0.2, (rng() - 0.5) * 0.5, 0.45 + (rng() - 0.5) * 0.3);
      cluster.add(seam);
    }

    obstaclesGroup.add(cluster);
  }

  // --- 10. Full 3D Siege Fortifications (when siege is provided) ---
  let gateIntactGroup: THREE.Group | null = null;
  let gateCrackedGroup: THREE.Group | null = null;
  let gateDestroyedGroup: THREE.Group | null = null;
  let gateGlowMat: THREE.MeshStandardMaterial | null = null;

  if (siege && siege.walls.length > 0) {
    const siegeGroup = new THREE.Group();
    siegeGroup.name = 'siege_fortifications';
    root.add(siegeGroup);

    const wallByRow = new Map<number, CombatSiegeWall>();
    for (const w of siege.walls) wallByRow.set(w.row, w);

    const woodDoorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3a2417,
        roughness: 0.85,
        metalness: 0.12,
      }),
    );

    const ironMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a2d33,
        roughness: 0.42,
        metalness: 0.82,
      }),
    );

    const stoneMerlonGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.34));
    const buttressGeo = trackGeo(new THREE.BoxGeometry(0.34, 1.05, 0.38));

    // Glowing molten moat channel in front of wall line + bridge at gate
    const moatLavaMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: lavaTex,
        color: 0xffd092,
      }),
    );

    for (let i = 0; i < siege.walls.length; i++) {
      const w = siege.walls[i];
      const wp = hexToWorld3D({ col: w.col, row: w.row });

      // Moat strip along west (-X) front edge of each wall hex
      if (!w.isGate) {
        const moatGeo = trackGeo(new THREE.PlaneGeometry(0.56, 1.56));
        moatGeo.rotateX(-Math.PI / 2);
        const moatMesh = new THREE.Mesh(moatGeo, moatLavaMat);
        moatMesh.position.set(wp.x - 0.88, 0.008, wp.z);
        siegeGroup.add(moatMesh);

        // Low scorched stone moat curb
        const curbGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.09, 1.58));
        const curb = new THREE.Mesh(curbGeo, darkTrimMat);
        curb.position.set(wp.x - 1.18, 0.04, wp.z);
        curb.receiveShadow = true;
        siegeGroup.add(curb);
      } else {
        // Causeway bridge spanning moat into the gate
        const bridgeGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.08, 1.16));
        const bridge = new THREE.Mesh(bridgeGeo, masonryMat);
        bridge.position.set(wp.x - 0.86, 0.03, wp.z);
        bridge.receiveShadow = true;
        siegeGroup.add(bridge);

        // Bridge bronze rails
        const railGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.14, 0.1));
        const railN = new THREE.Mesh(railGeo, bronzeMat);
        railN.position.set(wp.x - 0.86, 0.1, wp.z - 0.54);
        const railS = new THREE.Mesh(railGeo, bronzeMat);
        railS.position.set(wp.x - 0.86, 0.1, wp.z + 0.54);
        siegeGroup.add(railN, railS);
      }

      if (!w.isGate) {
        // Colossal crenellated obsidian curtain wall segment
        const wallH = 1.44;
        const wallG = new THREE.Group();
        wallG.position.set(wp.x, 0, wp.z);

        const bodyGeo = trackGeo(new THREE.BoxGeometry(0.84, wallH, 1.42));
        const body = new THREE.Mesh(bodyGeo, masonryMat);
        body.position.y = wallH / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        wallG.add(body);

        // Overhanging battlement parapet cornice
        const corniceGeo = trackGeo(new THREE.BoxGeometry(1.0, 0.16, 1.48));
        const cornice = new THREE.Mesh(corniceGeo, darkTrimMat);
        cornice.position.y = wallH + 0.06;
        cornice.castShadow = true;
        cornice.receiveShadow = true;
        wallG.add(cornice);

        // Crenellated merlons on attacker (-X) lip
        for (const mz of [-0.5, 0.0, 0.5]) {
          const merlon = new THREE.Mesh(stoneMerlonGeo, masonryMat);
          merlon.position.set(-0.34, wallH + 0.3, mz);
          merlon.castShadow = true;
          merlon.receiveShadow = true;
          wallG.add(merlon);
        }

        // Sloped stone buttresses on west face
        for (const bz of [-0.45, 0.45]) {
          const but = new THREE.Mesh(buttressGeo, masonryMat);
          but.position.set(-0.46, 0.48, bz);
          but.rotation.z = -0.18;
          but.castShadow = true;
          but.receiveShadow = true;
          wallG.add(but);
        }

        // Bronze wall torch sconce on alternate rows
        if (w.row % 2 === 0) {
          const sconceGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.04, 0.24, 6));
          const sconce = new THREE.Mesh(sconceGeo, bronzeMat);
          sconce.position.set(-0.48, 1.05, 0);
          sconce.rotation.z = 0.35;
          wallG.add(sconce);
          spawnFlameRig(wallG, -0.52, 1.18, 0, 0.42, w.row * 1.1 + 0.5);
        }

        siegeGroup.add(wallG);
      } else {
        // --- Sculpted 3D Double-Leaf Bronze-Bound Castle Gatehouse ---
        const gateG = new THREE.Group();
        gateG.position.set(wp.x, 0, wp.z);
        siegeGroup.add(gateG);

        // Flanking masonry gatehouse piers (always stand!)
        const pierGeo = trackGeo(new THREE.BoxGeometry(1.06, 2.28, 0.48));
        const pierN = new THREE.Mesh(pierGeo, masonryMat);
        pierN.position.set(0, 1.14, -0.68);
        pierN.castShadow = true;
        pierN.receiveShadow = true;
        const pierS = new THREE.Mesh(pierGeo, masonryMat);
        pierS.position.set(0, 1.14, 0.68);
        pierS.castShadow = true;
        pierS.receiveShadow = true;

        // Arched keystone lintel spanning over the portal
        const lintelGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.48, 1.88));
        const lintel = new THREE.Mesh(lintelGeo, masonryMat);
        lintel.position.set(0, 2.24, 0);
        lintel.castShadow = true;
        lintel.receiveShadow = true;

        const archGeo = trackGeo(new THREE.TorusGeometry(0.54, 0.14, 7, 14, Math.PI));
        archGeo.rotateY(Math.PI / 2);
        const arch = new THREE.Mesh(archGeo, bronzeMat);
        arch.position.set(-0.52, 1.56, 0);
        gateG.add(pierN, pierS, lintel, arch);

        // Gatehouse battlements + flanking bronze braziers
        for (const mz of [-0.72, -0.24, 0.24, 0.72]) {
          const m = new THREE.Mesh(stoneMerlonGeo, darkTrimMat);
          m.position.set(-0.36, 2.62, mz);
          m.castShadow = true;
          gateG.add(m);
        }
        spawnFlameRig(gateG, -0.56, 2.48, -0.72, 0.56, 1.1);
        spawnFlameRig(gateG, -0.56, 2.48, 0.72, 0.56, 2.7);

        // --- Intact Double-Leaf Bronze-Bound Doors + Spiked Iron Portcullis ---
        gateIntactGroup = new THREE.Group();
        const leafGeo = trackGeo(new THREE.BoxGeometry(0.18, 1.72, 0.5));
        const leafN = new THREE.Mesh(leafGeo, woodDoorMat);
        leafN.position.set(-0.08, 0.86, -0.26);
        leafN.castShadow = true;
        const leafS = new THREE.Mesh(leafGeo, woodDoorMat);
        leafS.position.set(-0.08, 0.86, 0.26);
        leafS.castShadow = true;
        gateIntactGroup.add(leafN, leafS);

        // Bronze horizontal straps & ring knockers
        const strapGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.08, 0.96));
        for (const sy of [0.42, 0.95, 1.48]) {
          const strap = new THREE.Mesh(strapGeo, bronzeMat);
          strap.position.set(-0.09, sy, 0);
          gateIntactGroup.add(strap);
        }
        const knockerGeo = trackGeo(new THREE.TorusGeometry(0.08, 0.02, 6, 12));
        knockerGeo.rotateY(Math.PI / 2);
        const kN = new THREE.Mesh(knockerGeo, bronzeMat);
        kN.position.set(-0.2, 0.86, -0.14);
        const kS = new THREE.Mesh(knockerGeo, bronzeMat);
        kS.position.set(-0.2, 0.86, 0.14);
        gateIntactGroup.add(kN, kS);

        // Spiked iron portcullis bars in front
        const barGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 1.8, 6));
        for (const bz of [-0.36, -0.18, 0, 0.18, 0.36]) {
          const bar = new THREE.Mesh(barGeo, ironMat);
          bar.position.set(-0.36, 0.92, bz);
          gateIntactGroup.add(bar);
        }
        const hBarGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.06, 0.96));
        for (const hy of [0.55, 1.15]) {
          const hb = new THREE.Mesh(hBarGeo, ironMat);
          hb.position.set(-0.36, hy, 0);
          gateIntactGroup.add(hb);
        }
        gateG.add(gateIntactGroup);

        // --- Cracked / Damaged Gate State (hp/maxHp < 0.55 && !destroyed) ---
        gateCrackedGroup = new THREE.Group();
        const cLeafN = new THREE.Mesh(leafGeo, woodDoorMat);
        cLeafN.position.set(-0.02, 0.86, -0.28);
        cLeafN.rotation.set(0.04, 0.18, -0.05);
        const cLeafS = new THREE.Mesh(leafGeo, woodDoorMat);
        cLeafS.position.set(-0.02, 0.86, 0.28);
        cLeafS.rotation.set(-0.06, -0.22, 0.08);
        gateCrackedGroup.add(cLeafN, cLeafS);

        // Glowing jagged magma fissure cracks inside broken doors
        gateGlowMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xff9b40,
            emissive: 0xff4500,
            emissiveIntensity: 2.8,
            roughness: 0.4,
          }),
        );
        emberGlows.push({ mat: gateGlowMat, baseIntensity: 2.8, phase: 1.9 });

        const fissureGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.18, 0.09));
        const fMain = new THREE.Mesh(fissureGeo, gateGlowMat);
        fMain.position.set(-0.18, 0.85, 0);
        fMain.rotation.x = 0.22;
        const fDiag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.58, 0.08)), gateGlowMat);
        fDiag.position.set(-0.2, 1.1, 0.14);
        fDiag.rotation.x = -0.68;
        gateCrackedGroup.add(fMain, fDiag);

        // Bent tilted portcullis bars
        for (const bz of [-0.35, -0.1, 0.16, 0.36]) {
          const bar = new THREE.Mesh(barGeo, ironMat);
          bar.position.set(-0.36, 0.92, bz);
          bar.rotation.x = bz * 0.5;
          bar.rotation.z = bz > 0 ? 0.16 : -0.12;
          gateCrackedGroup.add(bar);
        }
        gateCrackedGroup.visible = false;
        gateG.add(gateCrackedGroup);

        // --- Destroyed Breach Rubble State (flat scattered debris so units walk through!) ---
        gateDestroyedGroup = new THREE.Group();
        const rRng = seededRandom(4411);
        for (let d = 0; d < 12; d++) {
          const side = d % 2 === 0 ? -1 : 1;
          const rubbleGeo = trackGeo(createSculptedRockGeometry(0.14 + rRng() * 0.1, 0.65, 0, 620 + d * 17, true));
          const rMesh = new THREE.Mesh(rubbleGeo, masonryMat);
          rMesh.position.set((rRng() - 0.5) * 0.95, 0.04, side * (0.28 + rRng() * 0.32));
          rMesh.rotation.set(rRng(), rRng() * Math.PI, rRng());
          rMesh.castShadow = true;
          rMesh.receiveShadow = true;
          gateDestroyedGroup.add(rMesh);
        }
        // Broken timber plank remnants on ground edge
        const plankGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.06, 0.18));
        for (let p = 0; p < 3; p++) {
          const pl = new THREE.Mesh(plankGeo, woodDoorMat);
          pl.position.set(-0.3 + p * 0.25, 0.06, (p % 2 === 0 ? 1 : -1) * 0.42);
          pl.rotation.set(0.1, p * 0.7 - 0.4, 0.12);
          gateDestroyedGroup.add(pl);
        }
        // Low smoldering ember ash bed inside breach
        const breachGlowGeo = trackGeo(new THREE.CircleGeometry(0.36, 8));
        breachGlowGeo.rotateX(-Math.PI / 2);
        const bGlow = new THREE.Mesh(breachGlowGeo, gateGlowMat);
        bGlow.position.set(-0.18, 0.028, 0);
        gateDestroyedGroup.add(bGlow);

        gateDestroyedGroup.visible = false;
        gateG.add(gateDestroyedGroup);
      }

      // Interlock odd-r staggered wall hexes with angled obsidian bastion connectors!
      const nextWall = wallByRow.get(w.row + 1);
      if (nextWall && !w.isGate && !nextWall.isGate) {
        const np = hexToWorld3D({ col: nextWall.col, row: nextWall.row });
        const dx = np.x - wp.x;
        const dz = np.z - wp.z;
        const len = Math.hypot(dx, dz);
        const linkGeo = trackGeo(new THREE.BoxGeometry(0.68, 1.38, len * 0.85));
        const link = new THREE.Mesh(linkGeo, masonryMat);
        link.position.set((wp.x + np.x) / 2, 0.69, (wp.z + np.z) / 2);
        link.rotation.y = Math.atan2(dx, dz);
        link.castShadow = true;
        link.receiveShadow = true;
        siegeGroup.add(link);
      }
    }

    // --- 3D Defense Towers (1 or 2 polygonal obsidian turrets with burning cauldrons) ---
    const buildTower = (tx: number, tz: number, height: number, phaseOffset: number): TowerRig => {
      const tGroup = new THREE.Group();
      tGroup.position.set(tx, 0, tz);

      // Flared stone footing
      const baseGeo = trackGeo(new THREE.CylinderGeometry(0.72, 0.92, 0.72, 8));
      const base = new THREE.Mesh(baseGeo, masonryMat);
      base.position.y = 0.36;
      base.castShadow = true;
      base.receiveShadow = true;

      // Main octagonal masonry shaft
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.6, 0.72, height, 8));
      const shaft = new THREE.Mesh(shaftGeo, masonryMat);
      shaft.position.y = 0.72 + height / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      // Bronze ornamental collar band
      const bandGeo = trackGeo(new THREE.CylinderGeometry(0.66, 0.66, 0.14, 8));
      const band = new THREE.Mesh(bandGeo, bronzeMat);
      band.position.y = 0.72 + height * 0.72;

      // Overhanging corbeled crown
      const crownGeo = trackGeo(new THREE.CylinderGeometry(0.84, 0.62, 0.42, 8));
      const crown = new THREE.Mesh(crownGeo, darkTrimMat);
      crown.position.y = 0.72 + height + 0.18;
      crown.castShadow = true;

      // Crown battlements
      for (let m = 0; m < 8; m++) {
        const ang = (m * Math.PI * 2) / 8;
        const mer = new THREE.Mesh(stoneMerlonGeo, masonryMat);
        mer.position.set(Math.cos(ang) * 0.72, 0.72 + height + 0.5, Math.sin(ang) * 0.72);
        mer.rotation.y = -ang;
        mer.castShadow = true;
        tGroup.add(mer);
      }

      // Narrow glowing amber arrow-slit windows
      const slitMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffa838 }));
      const slitGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.38, 0.08));
      for (let s = 0; s < 3; s++) {
        const ang = Math.PI + (s - 1) * 0.72;
        const slit = new THREE.Mesh(slitGeo, slitMat);
        slit.position.set(Math.cos(ang) * 0.62, 0.72 + height * 0.52, Math.sin(ang) * 0.62);
        slit.rotation.y = -ang + Math.PI / 2;
        tGroup.add(slit);
      }

      // Top burning war cauldron
      const caulGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.28, 0.32, 8));
      const caul = new THREE.Mesh(caulGeo, ironMat);
      const caulY = 0.72 + height + 0.48;
      caul.position.y = caulY;
      tGroup.add(base, shaft, band, crown, caul);

      const flame = spawnFlameRig(tGroup, 0, caulY + 0.12, 0, 1.38, phaseOffset);

      // Additive radial flare ring used when tower fires
      const haloGeo = trackGeo(new THREE.RingGeometry(0.35, 0.92, 18));
      haloGeo.rotateX(-Math.PI / 2);
      const haloMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff9d2e,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = caulY + 0.32;
      tGroup.add(halo);

      siegeGroup.add(tGroup);
      return { group: tGroup, flame, halo, flareTimer: 0 };
    };

    const northWall = wallByRow.get(0);
    const southWall = wallByRow.get(HEX_ROWS - 1);

    if (siege.towerCount >= 1 && northWall) {
      const nw = hexToWorld3D({ col: northWall.col, row: northWall.row });
      // Tower 0 stands majestically on the north flank behind the bastion line
      towers.push(buildTower(nw.x + 0.42, nw.z - 0.85, 2.38, 0.6));
    }
    if (siege.towerCount >= 2 && southWall) {
      const sw = hexToWorld3D({ col: southWall.col, row: southWall.row });
      // Tower 1 sits at the south-east corner flank kept slightly lower so col 8-10 stay legible
      towers.push(buildTower(sw.x + 0.78, sw.z + 0.78, 1.62, 2.4));
    }
  }

  // --- Dynamic Methods ---

  const updateSiegeVisuals = (nextSiege?: CombatSiegeState) => {
    if (!nextSiege || !gateIntactGroup || !gateCrackedGroup || !gateDestroyedGroup) return;
    const gate = nextSiege.walls.find((w) => w.isGate);
    if (!gate) return;

    if (gate.destroyed || gate.hp <= 0) {
      gateIntactGroup.visible = false;
      gateCrackedGroup.visible = false;
      gateDestroyedGroup.visible = true;
    } else if (gate.hp / Math.max(1, gate.maxHp) < 0.55) {
      gateIntactGroup.visible = false;
      gateCrackedGroup.visible = true;
      gateDestroyedGroup.visible = false;
    } else {
      gateIntactGroup.visible = true;
      gateCrackedGroup.visible = false;
      gateDestroyedGroup.visible = false;
    }
  };

  // Initialize exact siege gate visual state right away
  updateSiegeVisuals(siege);

  const flareTower = (index?: number) => {
    if (towers.length === 0) return;
    if (index === undefined) {
      for (const t of towers) t.flareTimer = 1.0;
    } else {
      const target = towers[index] ?? towers[0];
      target.flareTimer = 1.0;
    }
  };

  // Color constants reused without per-frame allocation
  const C_DEPLOY = 0xf3d284;
  const C_REACH = 0xe9b956;
  const C_TARGET = 0xff4d5a;
  const C_ENEMY_FILL = 0xdc265c;
  const C_ENEMY_RIM = 0xfb7185;
  const C_SPELL = 0xff8b3d;
  const C_HOVER = 0xfff3cf;
  const C_MOBILE = 0xffffff;

  const updateHexHighlights = (sets: HexHighlightSets, elapsed: number) => {
    const pulseFast = Math.sin(elapsed * 5.2) * 0.5 + 0.5;
    const pulseSlow = Math.sin(elapsed * 2.6) * 0.5 + 0.5;

    const hoverKey = sets.hover ? hexKey(sets.hover) : null;
    const spellKey = sets.spell ? hexKey(sets.spell) : null;
    const mobileKey = sets.mobileConfirm ? hexKey(sets.mobileConfirm) : null;

    for (let i = 0; i < hlCells.length; i++) {
      const cell = hlCells[i];
      const k = cell.key;

      const isDeploy = sets.deploy.has(k);
      const isReach = sets.reachable.has(k);
      const isTarget = sets.target.has(k);
      const isEnemy = sets.enemyReach.has(k);
      const isSpell = k === spellKey;
      const isHover = k === hoverKey;
      const isMobile = k === mobileKey;

      let showFill = false;
      let fillColor = C_REACH;
      let fillOpacity = 0;

      let showBorder = false;
      let borderColor = C_REACH;
      let borderOpacity = 0;

      let showInner = false;
      let innerColor = C_ENEMY_RIM;
      let innerOpacity = 0;

      if (isDeploy) {
        showFill = true;
        fillColor = C_DEPLOY;
        fillOpacity = 0.16 + pulseSlow * 0.08;
        showBorder = true;
        borderColor = C_DEPLOY;
        borderOpacity = 0.62 + pulseSlow * 0.22;
      }

      if (isEnemy) {
        // Distinct rose-magenta enemy threat zone!
        if (!isReach && !isTarget) {
          showFill = true;
          fillColor = C_ENEMY_FILL;
          fillOpacity = 0.24;
          showBorder = true;
          borderColor = C_ENEMY_RIM;
          borderOpacity = 0.72;
        } else {
          // Clearly visible inner rose ring when overlapping reachable or deploy!
          showInner = true;
          innerColor = C_ENEMY_RIM;
          innerOpacity = 0.85;
        }
      }

      if (isReach) {
        showFill = true;
        fillColor = C_REACH;
        fillOpacity = isEnemy ? 0.18 : 0.06 + pulseSlow * 0.03;
        showBorder = true;
        borderColor = C_REACH;
        borderOpacity = 0.48 + pulseSlow * 0.14;
      }

      if (isTarget) {
        showFill = true;
        fillColor = C_TARGET;
        fillOpacity = 0.25 + pulseFast * 0.16;
        showBorder = true;
        borderColor = C_TARGET;
        borderOpacity = 0.82 + pulseFast * 0.18;
      }

      if (isSpell) {
        showFill = true;
        fillColor = C_SPELL;
        fillOpacity = 0.3 + pulseFast * 0.18;
        showBorder = true;
        borderColor = C_SPELL;
        borderOpacity = 0.92;
      }

      if (isHover) {
        showBorder = true;
        borderColor = C_HOVER;
        borderOpacity = 0.96;
        if (!showFill) {
          showFill = true;
          fillColor = C_HOVER;
          fillOpacity = 0.12;
        }
      }

      if (isMobile) {
        showBorder = true;
        borderColor = C_MOBILE;
        borderOpacity = 0.95;
        showInner = true;
        innerColor = C_DEPLOY;
        innerOpacity = 0.65 + pulseFast * 0.35;
      }

      cell.fillMesh.visible = showFill;
      if (showFill) {
        cell.fillMat.color.setHex(fillColor);
        cell.fillMat.opacity = fillOpacity;
      }

      cell.borderMesh.visible = showBorder;
      if (showBorder) {
        cell.borderMat.color.setHex(borderColor);
        cell.borderMat.opacity = borderOpacity;
      }

      cell.innerRingMesh.visible = showInner;
      if (showInner) {
        cell.innerRingMat.color.setHex(innerColor);
        cell.innerRingMat.opacity = innerOpacity;
      }
    }
  };

  const update = (dt: number, elapsed: number) => {
    const safeDt = Math.min(dt, 0.1);

    // Smooth UV scrolling of flowing molten lava
    lavaTex.offset.x = (elapsed * 0.022) % 1;
    lavaTex.offset.y = (elapsed * 0.036) % 1;

    // Flicker brazier, torch, and cauldron flames
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const w1 = Math.sin(elapsed * 9.5 + f.phase);
      const w2 = Math.cos(elapsed * 14.3 + f.phase * 1.7);
      const boost = f.baseScale;
      f.inner.scale.set(boost * (0.9 + w1 * 0.12), boost * (0.92 + w2 * 0.22), boost * (0.9 + w1 * 0.1));
      f.mid.scale.set(boost * (0.95 + w2 * 0.1), boost * (0.9 + w1 * 0.25), boost * (0.95 + w1 * 0.1));
      f.outer.scale.set(boost * (1.0 + w1 * 0.12), boost * (0.95 + w2 * 0.28), boost * (1.0 + w2 * 0.12));
      f.group.rotation.z = w1 * 0.08;
      f.group.rotation.x = w2 * 0.06;
    }

    // Subtle warm flicker on the 2 GPU-friendly brazier PointLights
    lightLeft.intensity = 5.9 + Math.sin(elapsed * 7.8) * 0.65 + Math.cos(elapsed * 13.1) * 0.28;
    lightRight.intensity = 5.9 + Math.cos(elapsed * 8.4 + 1.2) * 0.65 + Math.sin(elapsed * 11.7) * 0.28;

    // Pulse rock ember seams & damaged gate cracks
    for (let i = 0; i < emberGlows.length; i++) {
      const eg = emberGlows[i];
      eg.mat.emissiveIntensity = eg.baseIntensity * (0.78 + 0.28 * Math.sin(elapsed * 3.4 + eg.phase));
    }

    // Tower flare animation decay
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      if (t.flareTimer > 0) {
        t.flareTimer = Math.max(0, t.flareTimer - safeDt * 1.18);
        t.flame.baseScale = 1 + t.flareTimer * 1.45;
        const hMat = t.halo.material as THREE.MeshBasicMaterial;
        hMat.opacity = t.flareTimer * 0.85;
        const hs = 1 + (1 - t.flareTimer) * 2.4;
        t.halo.scale.set(hs, hs, hs);
      } else {
        t.flame.baseScale = 1;
        const hMat = t.halo.material as THREE.MeshBasicMaterial;
        if (hMat.opacity !== 0) hMat.opacity = 0;
      }
    }

    // Drifting ambient 3D volcanic embers
    const ePosAttr = emberGeo.attributes.position as THREE.BufferAttribute;
    const arr = ePosAttr.array as Float32Array;
    for (let i = 0; i < emberCount; i++) {
      let ex = arr[i * 3];
      let ey = arr[i * 3 + 1];
      let ez = arr[i * 3 + 2];

      ey += emberVel[i] * safeDt;
      ex += Math.sin(elapsed * 0.9 + emberPhase[i]) * 0.22 * safeDt;
      ez += Math.cos(elapsed * 0.7 + emberPhase[i] * 1.3) * 0.14 * safeDt;

      if (ey > 7.2) {
        ey = -1.8;
        ex = ((i * 7.31 + elapsed * 3.1) % 30) - 15;
        ez = ((i * 4.19 + elapsed * 1.7) % 19) - 10.5;
      }

      arr[i * 3] = ex;
      arr[i * 3 + 1] = ey;
      arr[i * 3 + 2] = ez;
    }
    ePosAttr.needsUpdate = true;
  };

  const dispose = () => {
    scene.remove(root);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return {
    group: root,
    updateHexHighlights,
    updateSiegeVisuals,
    flareTower,
    update,
    dispose,
  };
}
