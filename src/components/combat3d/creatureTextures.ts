import * as THREE from 'three';

export type CreatureTexKind =
  | 'scales'
  | 'plate'
  | 'cloth'
  | 'wing'
  | 'hide'
  | 'stoneBone';

export interface CreatureTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const cache = new Map<CreatureTexKind, CreatureTextureSet | null>();

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  isColorMap: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  if (isColorMap) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

function generateScales(size: number): CreatureTextureSet | null {
  const cPair = makeCanvas(size);
  const bPair = makeCanvas(size);
  if (!cPair || !bPair) return null;
  const [cCanvas, cCtx] = cPair;
  const [bCanvas, bCtx] = bPair;

  // Base neutral tone so material color multiplies cleanly
  cCtx.fillStyle = '#cfcfcf';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);

  const cols = 10;
  const rows = 14;
  const sw = size / cols;
  const sh = size / rows;

  for (let row = -1; row <= rows + 1; row++) {
    const offX = (row & 1) === 1 ? sw * 0.5 : 0;
    for (let col = -1; col <= cols + 1; col++) {
      const cx = col * sw + offX;
      const cy = row * sh;
      const jitter = (hash2D(col + 10, row + 10, 17) - 0.5) * 18;
      const base = 198 + jitter;
      const dark = Math.max(92, base - 76);
      const hi = Math.min(255, base + 42);

      // Diamond/overlapping shield scale path
      const drawScale = (ctx: CanvasRenderingContext2D) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - sh * 0.62);
        ctx.quadraticCurveTo(cx + sw * 0.62, cy - sh * 0.08, cx + sw * 0.52, cy + sh * 0.42);
        ctx.quadraticCurveTo(cx, cy + sh * 0.85, cx - sw * 0.52, cy + sh * 0.42);
        ctx.quadraticCurveTo(cx - sw * 0.62, cy - sh * 0.08, cx, cy - sh * 0.62);
        ctx.closePath();
      };

      // Color map with bright ridge + dark crevice
      const gradC = cCtx.createRadialGradient(
        cx - sw * 0.10,
        cy - sh * 0.08,
        sw * 0.05,
        cx,
        cy + sh * 0.12,
        sw * 0.72,
      );
      gradC.addColorStop(0, `rgb(${clampByte(hi)},${clampByte(hi)},${clampByte(hi)})`);
      gradC.addColorStop(0.55, `rgb(${clampByte(base)},${clampByte(base)},${clampByte(base)})`);
      gradC.addColorStop(1, `rgb(${clampByte(dark)},${clampByte(dark)},${clampByte(dark)})`);
      drawScale(cCtx);
      cCtx.fillStyle = gradC;
      cCtx.fill();
      cCtx.strokeStyle = 'rgba(42, 36, 38, 0.72)';
      cCtx.lineWidth = 1.6;
      cCtx.stroke();

      // Subtle central keel line
      cCtx.beginPath();
      cCtx.moveTo(cx, cy - sh * 0.36);
      cCtx.lineTo(cx, cy + sh * 0.42);
      cCtx.strokeStyle = 'rgba(255,255,255,0.22)';
      cCtx.lineWidth = 1.0;
      cCtx.stroke();

      // Bump map
      const gradB = bCtx.createRadialGradient(cx, cy - sh * 0.05, sw * 0.04, cx, cy + sh * 0.1, sw * 0.7);
      gradB.addColorStop(0, 'rgb(245,245,245)');
      gradB.addColorStop(0.65, 'rgb(165,165,165)');
      gradB.addColorStop(1, 'rgb(28,28,28)');
      drawScale(bCtx);
      bCtx.fillStyle = gradB;
      bCtx.fill();
      bCtx.strokeStyle = 'rgb(16,16,16)';
      bCtx.lineWidth = 1.6;
      bCtx.stroke();
    }
  }

  return {
    map: finishTexture(cCanvas, true),
    bumpMap: finishTexture(bCanvas, false),
  };
}

function generatePlate(size: number): CreatureTextureSet | null {
  const cPair = makeCanvas(size);
  const bPair = makeCanvas(size);
  if (!cPair || !bPair) return null;
  const [cCanvas, cCtx] = cPair;
  const [bCanvas, bCtx] = bPair;

  cCtx.fillStyle = '#e3e3e6';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#9a9a9a';
  bCtx.fillRect(0, 0, size, size);

  // Subtle hammered dimples & brushed steel grain
  for (let i = 0; i < 420; i++) {
    const x = hash2D(i, 1, 91) * size;
    const y = hash2D(i, 2, 91) * size;
    const r = 3 + hash2D(i, 3, 91) * 11;
    const light = hash2D(i, 4, 91) > 0.5;
    cCtx.fillStyle = light ? 'rgba(255,255,255,0.06)' : 'rgba(60,62,72,0.05)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
    bCtx.fillStyle = light ? 'rgba(220,220,220,0.09)' : 'rgba(80,80,80,0.09)';
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine directional brush strokes
  for (let y = 0; y < size; y += 2) {
    const v = clampByte(218 + (hash2D(y, 7, 33) - 0.5) * 32);
    cCtx.fillStyle = `rgba(${v},${v},${v},0.18)`;
    cCtx.fillRect(0, y, size, 1);
    const bv = clampByte(150 + (hash2D(y, 9, 33) - 0.5) * 34);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bCtx.fillRect(0, y, size, 1);
  }

  // Fine forged armor seams + bevel highlights + micro-rivets
  const seamYs = [64, 192];
  for (const sy of seamYs) {
    cCtx.fillStyle = 'rgba(42, 44, 52, 0.42)';
    cCtx.fillRect(0, sy, size, 2);
    cCtx.fillStyle = 'rgba(255, 255, 255, 0.30)';
    cCtx.fillRect(0, sy + 2, size, 1.5);

    bCtx.fillStyle = 'rgb(28,28,28)';
    bCtx.fillRect(0, sy, size, 2);
    bCtx.fillStyle = 'rgb(215,215,215)';
    bCtx.fillRect(0, sy + 2, size, 1.5);

    for (let x = 16; x < size; x += 32) {
      cCtx.fillStyle = 'rgba(255,255,255,0.45)';
      cCtx.beginPath();
      cCtx.arc(x, sy - 9, 2.2, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.strokeStyle = 'rgba(40,42,48,0.5)';
      cCtx.lineWidth = 0.9;
      cCtx.stroke();

      bCtx.fillStyle = 'rgb(245,245,245)';
      bCtx.beginPath();
      bCtx.arc(x, sy - 9, 2.4, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Subtle vertical scratch ticks
  for (let i = 0; i < 90; i++) {
    const x = hash2D(i, 12, 45) * size;
    const y = hash2D(i, 13, 45) * size;
    const len = 8 + hash2D(i, 14, 45) * 28;
    const ang = (hash2D(i, 15, 45) - 0.5) * 0.8;
    cCtx.strokeStyle = 'rgba(255,255,255,0.16)';
    cCtx.lineWidth = 0.8;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    cCtx.stroke();
    bCtx.strokeStyle = 'rgba(70,70,70,0.32)';
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  return {
    map: finishTexture(cCanvas, true),
    bumpMap: finishTexture(bCanvas, false),
  };
}

function generateCloth(size: number): CreatureTextureSet | null {
  const cPair = makeCanvas(size);
  const bPair = makeCanvas(size);
  if (!cPair || !bPair) return null;
  const [cCanvas, cCtx] = cPair;
  const [bCanvas, bCtx] = bPair;

  cCtx.fillStyle = '#d4d0cc';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft vertical drapery folds
  for (let x = 0; x < size; x++) {
    const fold = Math.sin((x / size) * Math.PI * 6) * 14 + Math.sin((x / size) * Math.PI * 14) * 5;
    const cv = clampByte(212 + fold);
    cCtx.fillStyle = `rgb(${cv},${cv - 2},${cv - 4})`;
    cCtx.fillRect(x, 0, 1, size);
    const bv = clampByte(128 + fold * 2.2);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, 0, 1, size);
  }

  // Woven linen/leather crosshatch
  const step = 4;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const checker = ((x / step + y / step) & 1) === 0;
      const noise = (hash2D(x, y, 71) - 0.5) * 16;
      cCtx.fillStyle = checker
        ? `rgba(255,255,255,${0.09 + Math.max(0, noise) * 0.003})`
        : `rgba(38,32,30,${0.12 + Math.max(0, -noise) * 0.004})`;
      cCtx.fillRect(x, y, step - 0.5, step - 0.5);

      bCtx.fillStyle = checker ? 'rgba(210,210,210,0.28)' : 'rgba(65,65,65,0.28)';
      bCtx.fillRect(x, y, step - 0.5, step - 0.5);
    }
  }

  // Stitched seam band
  for (const sy of [32, 224]) {
    cCtx.strokeStyle = 'rgba(255,246,230,0.38)';
    cCtx.lineWidth = 1.6;
    cCtx.setLineDash([5, 4]);
    cCtx.beginPath();
    cCtx.moveTo(0, sy);
    cCtx.lineTo(size, sy);
    cCtx.stroke();
    cCtx.setLineDash([]);

    bCtx.strokeStyle = 'rgb(230,230,230)';
    bCtx.lineWidth = 1.6;
    bCtx.setLineDash([5, 4]);
    bCtx.beginPath();
    bCtx.moveTo(0, sy);
    bCtx.lineTo(size, sy);
    bCtx.stroke();
    bCtx.setLineDash([]);
  }

  return {
    map: finishTexture(cCanvas, true),
    bumpMap: finishTexture(bCanvas, false),
  };
}

function generateWing(size: number): CreatureTextureSet | null {
  const cPair = makeCanvas(size);
  const bPair = makeCanvas(size);
  if (!cPair || !bPair) return null;
  const [cCanvas, cCtx] = cPair;
  const [bCanvas, bCtx] = bPair;

  // Slightly brighter center tapering to darker leathery scalloped border
  const grad = cCtx.createRadialGradient(size * 0.5, size * 0.25, size * 0.06, size * 0.5, size * 0.65, size * 0.78);
  grad.addColorStop(0, '#f2e8e2');
  grad.addColorStop(0.55, '#c9b4ae');
  grad.addColorStop(1, '#68504d');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  // Subtle translucent stretch striation ripples
  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    const y = t * size;
    cCtx.strokeStyle = i % 2 === 0 ? 'rgba(255,235,220,0.09)' : 'rgba(52,32,30,0.13)';
    cCtx.lineWidth = 2.0;
    cCtx.beginPath();
    cCtx.moveTo(0, y + Math.sin(t * 6) * 6);
    cCtx.quadraticCurveTo(size * 0.5, y - 10 + Math.cos(t * 4) * 8, size, y + Math.sin(t * 6 + 1.5) * 6);
    cCtx.stroke();

    bCtx.strokeStyle = i % 2 === 0 ? 'rgba(185,185,185,0.20)' : 'rgba(65,65,65,0.20)';
    bCtx.lineWidth = 2.0;
    bCtx.beginPath();
    bCtx.moveTo(0, y + Math.sin(t * 6) * 6);
    bCtx.quadraticCurveTo(size * 0.5, y - 10 + Math.cos(t * 4) * 8, size, y + Math.sin(t * 6 + 1.5) * 6);
    bCtx.stroke();
  }

  // Branching organic veins radiating downward from wing root
  for (let v = 0; v < 14; v++) {
    let x = (0.08 + (v / 13) * 0.84) * size;
    let y = 0;
    cCtx.strokeStyle = 'rgba(48, 22, 22, 0.44)';
    cCtx.lineWidth = 1.8 - (v % 3) * 0.4;
    bCtx.strokeStyle = 'rgba(220, 220, 220, 0.45)';
    bCtx.lineWidth = 2.2 - (v % 3) * 0.4;

    cCtx.beginPath();
    cCtx.moveTo(x, y);
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    for (let step = 0; step < 7; step++) {
      x += (hash2D(v, step, 113) - 0.5) * 28;
      y += size / 7;
      cCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // Fine mottled membrane pores
  for (let i = 0; i < 650; i++) {
    const x = hash2D(i, 1, 221) * size;
    const y = hash2D(i, 2, 221) * size;
    const r = 1 + hash2D(i, 3, 221) * 3.5;
    cCtx.fillStyle = hash2D(i, 4, 221) > 0.5 ? 'rgba(255,245,235,0.06)' : 'rgba(40,20,20,0.08)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  return {
    map: finishTexture(cCanvas, true),
    bumpMap: finishTexture(bCanvas, false),
  };
}

function generateHide(size: number): CreatureTextureSet | null {
  const cPair = makeCanvas(size);
  const bPair = makeCanvas(size);
  if (!cPair || !bPair) return null;
  const [cCanvas, cCtx] = cPair;
  const [bCanvas, bCtx] = bPair;

  cCtx.fillStyle = '#cfccc4';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Organic mottled skin/fur patches so creature skin reads natural, never plastic
  for (let i = 0; i < 360; i++) {
    const x = hash2D(i, 1, 307) * size;
    const y = hash2D(i, 2, 307) * size;
    const r = 6 + hash2D(i, 3, 307) * 20;
    const light = hash2D(i, 4, 307) > 0.48;
    const gC = cCtx.createRadialGradient(x, y, 0, x, y, r);
    gC.addColorStop(0, light ? 'rgba(245,240,228,0.14)' : 'rgba(46,42,36,0.16)');
    gC.addColorStop(1, 'rgba(128,128,128,0)');
    cCtx.fillStyle = gC;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const gB = bCtx.createRadialGradient(x, y, 0, x, y, r);
    gB.addColorStop(0, light ? 'rgba(215,215,215,0.20)' : 'rgba(55,55,55,0.20)');
    gB.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = gB;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine directional fur / skin pore striations
  for (let i = 0; i < 1600; i++) {
    const x = hash2D(i, 5, 307) * size;
    const y = hash2D(i, 6, 307) * size;
    const len = 3 + hash2D(i, 7, 307) * 7;
    const a = -0.35 + (hash2D(i, 8, 307) - 0.5) * 0.5;
    const bright = hash2D(i, 9, 307) > 0.5;
    cCtx.strokeStyle = bright ? 'rgba(255,250,238,0.12)' : 'rgba(42,38,32,0.15)';
    cCtx.lineWidth = 1.0;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    cCtx.stroke();

    bCtx.strokeStyle = bright ? 'rgba(210,210,210,0.26)' : 'rgba(60,60,60,0.26)';
    bCtx.lineWidth = 1.0;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    bCtx.stroke();
  }

  return {
    map: finishTexture(cCanvas, true),
    bumpMap: finishTexture(bCanvas, false),
  };
}

function generateStoneBone(size: number): CreatureTextureSet | null {
  const cPair = makeCanvas(size);
  const bPair = makeCanvas(size);
  if (!cPair || !bPair) return null;
  const [cCanvas, cCtx] = cPair;
  const [bCanvas, bCtx] = bPair;

  cCtx.fillStyle = '#cfccc6';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, size, size);

  // Mineral mottling & striations
  for (let i = 0; i < 420; i++) {
    const x = hash2D(i, 1, 519) * size;
    const y = hash2D(i, 2, 519) * size;
    const w = 6 + hash2D(i, 3, 519) * 28;
    const h = 3 + hash2D(i, 4, 519) * 14;
    const light = hash2D(i, 5, 519) > 0.5;
    cCtx.fillStyle = light ? 'rgba(255,252,244,0.10)' : 'rgba(38,36,42,0.14)';
    cCtx.fillRect(x, y, w, h);
    bCtx.fillStyle = light ? 'rgba(220,220,220,0.18)' : 'rgba(42,42,42,0.20)';
    bCtx.fillRect(x, y, w, h);
  }

  // Fine rock / bone fracture cracks
  for (let c = 0; c < 18; c++) {
    let x = hash2D(c, 1, 773) * size;
    let y = hash2D(c, 2, 773) * size;
    cCtx.strokeStyle = 'rgba(26,24,30,0.48)';
    cCtx.lineWidth = 1.1;
    bCtx.strokeStyle = 'rgba(18,18,18,0.68)';
    bCtx.lineWidth = 1.6;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (hash2D(c, s + 10, 773) - 0.5) * 34;
      y += (hash2D(c, s + 20, 773) - 0.5) * 28;
      cCtx.lineTo(x, y);
      bCtx.lineTo(x, y);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // Crisp mineral grain speckles
  for (let i = 0; i < 900; i++) {
    const x = hash2D(i, 8, 519) * size;
    const y = hash2D(i, 9, 519) * size;
    const bright = hash2D(i, 10, 519) > 0.5;
    cCtx.fillStyle = bright ? 'rgba(255,255,255,0.16)' : 'rgba(28,26,32,0.18)';
    cCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = bright ? 'rgba(235,235,235,0.28)' : 'rgba(38,38,38,0.28)';
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: finishTexture(cCanvas, true),
    bumpMap: finishTexture(bCanvas, false),
  };
}

/**
 * Lazy singleton cache of procedural PBR micro-detail textures shared across all 3D figurines.
 * Never dispose these inside per-unit `rig.dispose()`; they stay resident for the page lifetime.
 */
export function getCreatureTextureSet(kind: CreatureTexKind): CreatureTextureSet | null {
  if (cache.has(kind)) return cache.get(kind) ?? null;

  let created: CreatureTextureSet | null = null;
  try {
    switch (kind) {
      case 'scales':
        created = generateScales(256);
        break;
      case 'plate':
        created = generatePlate(256);
        break;
      case 'cloth':
        created = generateCloth(256);
        break;
      case 'wing':
        created = generateWing(256);
        break;
      case 'hide':
        created = generateHide(256);
        break;
      case 'stoneBone':
        created = generateStoneBone(256);
        break;
    }
  } catch {
    created = null;
  }

  cache.set(kind, created);
  return created;
}
