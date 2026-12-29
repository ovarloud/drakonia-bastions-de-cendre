import * as THREE from 'three';
import type { CombatUnit, UnitDefinition } from '../../types/game';
import { getTierScale } from './hex3dMath';

export type CreatureArchetype =
  | 'dragon'
  | 'titan'
  | 'knight'
  | 'rider'
  | 'hound'
  | 'archer'
  | 'caster'
  | 'infantry';

export interface CreatureRigParts {
  torso?: THREE.Object3D;
  head?: THREE.Object3D;
  jaw?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  weapon?: THREE.Object3D;
  shield?: THREE.Object3D;
  leftWing?: THREE.Object3D;
  rightWing?: THREE.Object3D;
  tail?: THREE.Object3D;
  legs?: THREE.Object3D[];
  auraGroup?: THREE.Group;
}

export interface CreatureFigurineRig {
  root: THREE.Group;
  modelGroup: THREE.Group;
  baseMesh: THREE.Mesh;
  activeRing: THREE.Mesh;
  inspectRing: THREE.Mesh;
  hitBox: THREE.Mesh;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  baseEmissiveColors: THREE.Color[];
  parts: CreatureRigParts;
  archetype: CreatureArchetype;
  baseHeight: number;
  badgeAnchorY: number;
  flying: boolean;
  tier: number;
  dispose(): void;
}

interface MatOpts {
  metalness?: number;
  roughness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  flatShading?: boolean;
  flash?: boolean;
}

interface MeshOpts {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number] | number;
  cast?: boolean;
  receive?: boolean;
  name?: string;
}

class BuildContext {
  readonly geometries = new Set<THREE.BufferGeometry>();
  readonly materials = new Set<THREE.Material>();
  readonly hitFlashMaterials: THREE.MeshStandardMaterial[] = [];
  readonly baseEmissiveColors: THREE.Color[] = [];
  private disposed = false;

  trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.add(geo);
    return geo;
  }

  trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.add(mat);
    return mat;
  }

  mat(color: number, opts: MatOpts = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      color,
      metalness: opts.metalness ?? 0.25,
      roughness: opts.roughness ?? 0.62,
      emissive: new THREE.Color(opts.emissive ?? 0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      side: opts.side ?? THREE.FrontSide,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      flatShading: opts.flatShading ?? false,
    });
    this.materials.add(m);
    if (opts.flash !== false) {
      this.hitFlashMaterials.push(m);
      this.baseEmissiveColors.push(m.emissive.clone());
    }
    return m;
  }

  glow(
    color: number,
    emissive: number = color,
    intensity = 1.9,
    opts: Omit<MatOpts, 'emissive' | 'emissiveIntensity'> = {},
  ): THREE.MeshStandardMaterial {
    return this.mat(color, {
      metalness: opts.metalness ?? 0.1,
      roughness: opts.roughness ?? 0.25,
      emissive,
      emissiveIntensity: intensity,
      side: opts.side,
      transparent: opts.transparent,
      opacity: opts.opacity,
      flatShading: opts.flatShading,
      flash: opts.flash ?? false,
    });
  }

  add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    opts: MeshOpts = {},
  ): THREE.Mesh {
    this.geometries.add(geo);
    const mesh = new THREE.Mesh(geo, material);
    if (opts.pos) mesh.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) mesh.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (typeof opts.scale === 'number') {
      mesh.scale.setScalar(opts.scale);
    } else if (opts.scale) {
      mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    }
    mesh.castShadow = opts.cast ?? true;
    mesh.receiveShadow = opts.receive ?? true;
    if (opts.name) mesh.name = opts.name;
    parent.add(mesh);
    return mesh;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    this.geometries.clear();
    this.materials.clear();
  }
}

/**
 * Generates a smooth, non-twisting tapered tube along a 3D Catmull-Rom curve
 * with optional dorsal ridge/muscle modulation and closed end caps.
 */
function makeTaperedTube(
  points: [number, number, number][],
  rStart: number,
  rEnd: number,
  tubularSegs = 14,
  radialSegs = 8,
  profileFn?: (t: number, angle: number) => number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  );
  const tangents: THREE.Vector3[] = [];
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    tangents.push(curve.getTangentAt(i / tubularSegs).normalize());
  }

  // Parallel transport initial frame
  const seed = Math.abs(tangents[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const n0 = new THREE.Vector3().crossVectors(tangents[0], seed).normalize();
  const b0 = new THREE.Vector3().crossVectors(tangents[0], n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  for (let i = 1; i <= tubularSegs; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const axis = new THREE.Vector3().crossVectors(prevT, currT);
    const n = normals[i - 1].clone();
    if (axis.lengthSq() > 1e-8) {
      axis.normalize();
      const dot = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
      n.applyAxisAngle(axis, Math.acos(dot));
    }
    n.normalize();
    normals.push(n);
    binormals.push(new THREE.Vector3().crossVectors(currT, n).normalize());
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringStride = radialSegs + 1;

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const center = curve.getPointAt(t);
    const baseR = THREE.MathUtils.lerp(rStart, rEnd, t);
    const n = normals[i];
    const b = binormals[i];

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const angle = v * Math.PI * 2;
      const mult = profileFn ? profileFn(t, angle) : 1;
      const r = Math.max(0.004, baseR * mult);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const px = center.x + r * (cos * n.x + sin * b.x);
      const py = center.y + r * (cos * n.y + sin * b.y);
      const pz = center.z + r * (cos * n.z + sin * b.z);
      positions.push(px, py, pz);
      uvs.push(t, v);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  // Start cap
  const startCenterIdx = positions.length / 3;
  const pStart = curve.getPointAt(0);
  positions.push(pStart.x, pStart.y, pStart.z);
  uvs.push(0, 0.5);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(startCenterIdx, j + 1, j);
  }

  // End cap
  const endCenterIdx = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  positions.push(pEnd.x, pEnd.y, pEnd.z);
  uvs.push(1, 0.5);
  const lastRing = tubularSegs * ringStride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(endCenterIdx, lastRing + j, lastRing + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an extruded beveled weapon blade extending upward along +Y (hilt base at y=0).
 */
function makeExtrudedBlade(
  outline: [number, number][],
  depth = 0.032,
  bevel = 0.012,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i++) {
    shape.lineTo(outline[i][0], outline[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single geometric dashed ring (no textures required, 1 draw call).
 */
function makeDashedRingGeometry(
  innerR: number,
  outerR: number,
  segments = 12,
  dutyCycle = 0.62,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const step = (Math.PI * 2) / segments;
  const arcSpan = step * dutyCycle;
  const sub = 3;

  let vOffset = 0;
  for (let s = 0; s < segments; s++) {
    const startA = s * step;
    for (let k = 0; k <= sub; k++) {
      const a = startA + (arcSpan * k) / sub;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(innerR * ca, innerR * sa, 0);
      positions.push(outerR * ca, outerR * sa, 0);
    }
    for (let k = 0; k < sub; k++) {
      const a = vOffset + k * 2;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    vOffset += (sub + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved draped cape hanging behind torso (-Z side).
 */
function makeCapeGeometry(
  widthTop: number,
  widthBot: number,
  length: number,
  flareZ = 0.28,
): THREE.BufferGeometry {
  const cols = 7;
  const rows = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const w = THREE.MathUtils.lerp(widthTop, widthBot, Math.pow(v, 0.85));
    const y = -v * length;
    const zBase = -Math.pow(v, 1.3) * flareZ;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols - 0.5;
      const x = u * w;
      const ripple = Math.sin(u * Math.PI * 3) * 0.032 * v;
      const cup = -Math.cos(u * Math.PI) * 0.06 * (0.4 + 0.6 * v);
      positions.push(x, y, zBase + cup + ripple);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = (r + 1) * stride + c;
      const c1 = (r + 1) * stride + (c + 1);
      const d = r * stride + (c + 1);
      indices.push(a, b, d, b, c1, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted triangle/scalloped wing membrane spanning between 3D rib polylines.
 */
function makeMembranePanel(
  a0: [number, number, number],
  a1: [number, number, number],
  b1: [number, number, number],
  b0: [number, number, number],
  scallopIn = 0.28,
  tattered = false,
): THREE.BufferGeometry {
  const va0 = new THREE.Vector3(...a0);
  const va1 = new THREE.Vector3(...a1);
  const vb1 = new THREE.Vector3(...b1);
  const vb0 = new THREE.Vector3(...b0);

  const midTip = new THREE.Vector3().lerpVectors(va1, vb1, 0.5);
  const anchorMid = new THREE.Vector3().lerpVectors(va0, vb0, 0.5);
  midTip.lerp(anchorMid, scallopIn);
  midTip.z -= 0.015;

  const q1 = new THREE.Vector3().lerpVectors(va1, vb1, 0.25).lerp(anchorMid, scallopIn * 0.45);
  const q2 = new THREE.Vector3().lerpVectors(va1, vb1, 0.75).lerp(anchorMid, scallopIn * 0.45);
  if (tattered) {
    midTip.lerp(anchorMid, 0.16);
    q1.z -= 0.03;
    q2.y += 0.02;
  }

  const center = new THREE.Vector3()
    .add(va0)
    .add(va1)
    .add(vb1)
    .add(vb0)
    .multiplyScalar(0.25);
  center.z -= 0.012;

  const verts = [va0, va1, q1, midTip, q2, vb1, vb0, center];
  const positions: number[] = [];
  for (const v of verts) positions.push(v.x, v.y, v.z);

  const indices = [
    0, 1, 7,
    1, 2, 7,
    2, 3, 7,
    3, 4, 7,
    4, 5, 7,
    5, 6, 7,
    6, 0, 7,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface WingOpts {
  span: number;
  height: number;
  sweepBack: number;
  boneMat: THREE.Material;
  membraneMat: THREE.Material;
  clawMat?: THREE.Material;
  style?: 'dragon' | 'tattered' | 'bone' | 'stone' | 'imp';
  ribs?: number;
}

/**
 * Builds an articulated dragon/bat/gargoyle wing pivoting cleanly at shoulder (0,0,0).
 * side = +1 => creature LEFT (+X when facing +Z); side = -1 => creature RIGHT (-X).
 */
function buildWing(
  ctx: BuildContext,
  side: 1 | -1,
  opts: WingOpts,
): THREE.Group {
  const wing = new THREE.Group();
  wing.name = side === 1 ? 'leftWing' : 'rightWing';
  const s = opts.span;
  const h = opts.height;
  const b = opts.sweepBack;
  const style = opts.style ?? 'dragon';
  const tattered = style === 'tattered' || style === 'bone' || style === 'imp';

  // Articulated leading arm: shoulder -> elbow -> wrist
  const shoulder: [number, number, number] = [0, 0, 0];
  const elbow: [number, number, number] = [side * s * 0.28, h * 0.56, -b * 0.22];
  const wrist: [number, number, number] = [side * s * 0.62, h * 0.94, -b * 0.08];

  const armThick = style === 'bone' ? 0.026 : style === 'stone' ? 0.045 : 0.042;
  ctx.add(
    wing,
    makeTaperedTube([shoulder, elbow, wrist], armThick * 1.15, armThick * 0.72, 10, 6),
    opts.boneMat,
  );

  // Thumb spike claw at wrist
  if (opts.clawMat || style !== 'stone') {
    const tip: [number, number, number] = [
      wrist[0] + side * s * 0.08,
      wrist[1] + h * 0.19,
      wrist[2] + 0.09,
    ];
    ctx.add(
      wing,
      makeTaperedTube([wrist, tip], armThick * 0.62, 0.008, 6, 5),
      opts.clawMat ?? opts.boneMat,
    );
  }

  // Wing ribs fanning from wrist outward and backward
  const ribDefs: [number, number, number][][] =
    style === 'imp'
      ? [
          [wrist, [side * s * 0.98, h * 0.85, -b * 0.35]],
          [wrist, [side * s * 0.84, h * 0.32, -b * 0.52]],
          [elbow, [side * s * 0.42, -h * 0.06, -b * 0.46]],
        ]
      : style === 'stone'
        ? [
            [wrist, [side * s * 1.05, h * 0.90, -b * 0.24]],
            [wrist, [side * s * 0.92, h * 0.36, -b * 0.42]],
            [wrist, [side * s * 0.66, -h * 0.04, -b * 0.48]],
            [elbow, [side * s * 0.30, -h * 0.22, -b * 0.42]],
          ]
        : [
            [
              wrist,
              [side * s * 0.88, h * 1.02, -b * 0.22],
              [side * s * 1.10, h * 0.86, -b * 0.44],
            ],
            [
              wrist,
              [side * s * 0.85, h * 0.56, -b * 0.36],
              [side * s * 1.02, h * 0.26, -b * 0.62],
            ],
            [
              wrist,
              [side * s * 0.68, h * 0.24, -b * 0.42],
              [side * s * 0.72, -h * 0.14, -b * 0.68],
            ],
            [
              elbow,
              [side * s * 0.38, -h * 0.06, -b * 0.40],
              [side * s * 0.32, -h * 0.34, -b * 0.56],
            ],
          ];

  const ribAnchors: [number, number, number][] = [];
  const ribTips: [number, number, number][] = [];

  for (const pts of ribDefs) {
    ctx.add(
      wing,
      makeTaperedTube(pts, armThick * 0.55, 0.009, 8, 5),
      opts.boneMat,
    );
    ribAnchors.push(pts[0]);
    ribTips.push(pts[pts.length - 1]);
  }

  // Add inner body attachment anchor for closing the membrane against the shoulder/flank
  const flankAnchor: [number, number, number] = [0, -h * 0.22, -b * 0.22];
  ribAnchors.push(shoulder);
  ribTips.push(flankAnchor);

  const scallop = style === 'stone' ? 0.12 : tattered ? 0.36 : 0.24;
  for (let i = 0; i < ribTips.length - 1; i++) {
    const memGeo = makeMembranePanel(
      ribAnchors[i],
      ribTips[i],
      ribTips[i + 1],
      ribAnchors[i + 1],
      i === ribTips.length - 2 ? scallop * 0.85 : scallop,
      tattered && i !== 0,
    );
    ctx.add(wing, memGeo, opts.membraneMat, {
      cast: style === 'stone',
      receive: true,
    });
  }

  return wing;
}

/**
 * Adds a sculpted shield attached cleanly to left arm/forearm, facing forward (+Z) when raised.
 */
function buildShield(
  ctx: BuildContext,
  kind: 'kite' | 'tower' | 'round' | 'buckler',
  w: number,
  h: number,
  bodyMat: THREE.Material,
  rimMat: THREE.Material,
  emblemMat?: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'shield';

  if (kind === 'round' || kind === 'buckler') {
    const r = w * 0.5;
    ctx.add(
      g,
      new THREE.CylinderGeometry(r, r * 0.96, 0.036, 12),
      bodyMat,
      { rot: [Math.PI / 2, 0, 0] },
    );
    ctx.add(
      g,
      new THREE.TorusGeometry(r * 0.96, r * 0.11, 6, 16),
      rimMat,
      { pos: [0, 0, 0.012] },
    );
    ctx.add(
      g,
      new THREE.SphereGeometry(r * 0.28, 8, 6),
      emblemMat ?? rimMat,
      { pos: [0, 0, 0.022], scale: [1, 1, 0.55] },
    );
  } else {
    const pts: [number, number][] =
      kind === 'tower'
        ? [
            [-w * 0.48, h * 0.48],
            [w * 0.48, h * 0.48],
            [w * 0.50, -h * 0.15],
            [w * 0.30, -h * 0.48],
            [0, -h * 0.56],
            [-w * 0.30, -h * 0.48],
            [-w * 0.50, -h * 0.15],
          ]
        : [
            [-w * 0.48, h * 0.46],
            [0, h * 0.54],
            [w * 0.48, h * 0.46],
            [w * 0.44, -h * 0.04],
            [w * 0.20, -h * 0.36],
            [0, -h * 0.56],
            [-w * 0.20, -h * 0.36],
            [-w * 0.44, -h * 0.04],
          ];
    ctx.add(g, makeExtrudedBlade(pts, 0.036, 0.012), bodyMat);
    const rimPts = pts.map(([x, y]) => [x * 1.07, y * 1.05] as [number, number]);
    ctx.add(g, makeExtrudedBlade(rimPts, 0.022, 0.010), rimMat, { pos: [0, 0, -0.010] });
    // Center ridge / emblem
    ctx.add(
      g,
      new THREE.OctahedronGeometry(Math.min(w, h) * 0.16, 0),
      emblemMat ?? rimMat,
      { pos: [0, h * 0.08, 0.034], scale: [0.85, 1.5, 0.48] },
    );
    ctx.add(
      g,
      new THREE.BoxGeometry(w * 0.08, h * 0.78, 0.026),
      rimMat,
      { pos: [0, 0, 0.022] },
    );
  }

  return g;
}

/**
 * Adds a sculpted sword, glaive, halberd, spear, axe, or mace centered at grip (0,0,0).
 */
function buildWeapon(
  ctx: BuildContext,
  kind:
    | 'greatsword'
    | 'dread_sword'
    | 'spear'
    | 'halberd'
    | 'axe'
    | 'cleaver'
    | 'warhammer'
    | 'glaive'
    | 'mace'
    | 'staff_sun'
    | 'staff_totem'
    | 'lava_whip'
    | 'recurve_bow'
    | 'crossbow'
    | 'sling',
  metalMat: THREE.Material,
  shaftMat: THREE.Material,
  accentMat: THREE.Material,
  glowMat?: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'weapon';

  switch (kind) {
    case 'greatsword':
    case 'dread_sword': {
      ctx.add(g, new THREE.CylinderGeometry(0.022, 0.026, 0.24, 6), shaftMat, { pos: [0, -0.06, 0] });
      ctx.add(g, new THREE.OctahedronGeometry(0.036, 0), accentMat, { pos: [0, -0.19, 0] });
      const guardPts: [number, number][] =
        kind === 'dread_sword'
          ? [[-0.17, 0.03], [-0.07, -0.02], [0.07, -0.02], [0.17, 0.03], [0.12, 0.07], [0, 0.04], [-0.12, 0.07]]
          : [[-0.14, 0.02], [0, -0.02], [0.14, 0.02], [0.14, 0.06], [0, 0.04], [-0.14, 0.06]];
      ctx.add(g, makeExtrudedBlade(guardPts, 0.032, 0.01), accentMat, { pos: [0, 0.05, 0] });
      const bladePts: [number, number][] =
        kind === 'dread_sword'
          ? [
              [-0.046, 0],
              [0.046, 0],
              [0.062, 0.22],
              [0.040, 0.30],
              [0.058, 0.56],
              [0.034, 0.72],
              [0, 0.88],
              [-0.034, 0.72],
              [-0.058, 0.56],
              [-0.040, 0.30],
              [-0.062, 0.22],
            ]
          : [
              [-0.046, 0],
              [0.046, 0],
              [0.038, 0.64],
              [0, 0.86],
              [-0.038, 0.64],
            ];
      ctx.add(g, makeExtrudedBlade(bladePts, 0.022, 0.012), metalMat, { pos: [0, 0.08, 0] });
      if (glowMat) {
        ctx.add(
          g,
          new THREE.BoxGeometry(0.018, 0.60, 0.052),
          glowMat,
          { pos: [0, 0.42, 0], cast: false },
        );
      }
      break;
    }
    case 'spear': {
      ctx.add(g, new THREE.CylinderGeometry(0.017, 0.019, 1.15, 6), shaftMat, { pos: [0, 0.30, 0] });
      const tipPts: [number, number][] = [
        [-0.018, 0],
        [-0.052, 0.08],
        [0, 0.32],
        [0.052, 0.08],
        [0.018, 0],
      ];
      ctx.add(g, makeExtrudedBlade(tipPts, 0.016, 0.008), metalMat, { pos: [0, 0.84, 0] });
      ctx.add(g, new THREE.CylinderGeometry(0.030, 0.026, 0.045, 6), accentMat, { pos: [0, 0.83, 0] });
      break;
    }
    case 'halberd': {
      ctx.add(g, new THREE.CylinderGeometry(0.020, 0.022, 1.24, 6), shaftMat, { pos: [0, 0.30, 0] });
      const axePts: [number, number][] = [
        [0.015, 0.02],
        [0.14, 0.14],
        [0.22, 0.02],
        [0.19, -0.14],
        [0.08, -0.16],
        [0.015, -0.08],
      ];
      ctx.add(g, makeExtrudedBlade(axePts, 0.018, 0.008), metalMat, { pos: [0, 0.82, 0] });
      const spikePts: [number, number][] = [[-0.025, 0], [0, 0.30], [0.025, 0]];
      ctx.add(g, makeExtrudedBlade(spikePts, 0.016, 0.007), metalMat, { pos: [0, 0.90, 0] });
      if (glowMat) {
        ctx.add(g, new THREE.OctahedronGeometry(0.032, 0), glowMat, { pos: [0.02, 0.82, 0.02], cast: false });
      }
      break;
    }
    case 'axe':
    case 'cleaver': {
      const len = kind === 'cleaver' ? 0.92 : 0.72;
      ctx.add(g, new THREE.CylinderGeometry(0.022, 0.026, len, 6), shaftMat, { pos: [0, len * 0.34, 0] });
      const bladePts: [number, number][] =
        kind === 'cleaver'
          ? [
              [0.01, -0.18],
              [0.18, -0.22],
              [0.24, 0.0],
              [0.20, 0.24],
              [0.10, 0.28],
              [0.01, 0.14],
            ]
          : [
              [0.01, -0.08],
              [0.16, -0.18],
              [0.22, 0.0],
              [0.16, 0.16],
              [0.01, 0.08],
            ];
      ctx.add(g, makeExtrudedBlade(bladePts, 0.022, 0.010), metalMat, { pos: [0, len * 0.62, 0] });
      if (glowMat) {
        const edgePts: [number, number][] = [
          [0.17, -0.20],
          [0.25, 0.0],
          [0.21, 0.23],
          [0.16, 0.18],
          [0.19, 0.0],
          [0.14, -0.14],
        ];
        ctx.add(g, makeExtrudedBlade(edgePts, 0.026, 0.008), glowMat, {
          pos: [0, len * 0.62, 0],
          cast: false,
        });
      }
      break;
    }
    case 'warhammer': {
      ctx.add(g, new THREE.CylinderGeometry(0.028, 0.030, 1.05, 8), shaftMat, { pos: [0, 0.28, 0] });
      ctx.add(g, new THREE.BoxGeometry(0.38, 0.22, 0.20), metalMat, { pos: [0, 0.78, 0] });
      ctx.add(g, new THREE.BoxGeometry(0.07, 0.26, 0.23), accentMat, { pos: [-0.17, 0.78, 0] });
      ctx.add(g, new THREE.BoxGeometry(0.07, 0.26, 0.23), accentMat, { pos: [0.17, 0.78, 0] });
      ctx.add(g, new THREE.ConeGeometry(0.06, 0.18, 6), accentMat, { pos: [0, 0.96, 0] });
      if (glowMat) {
        ctx.add(g, new THREE.OctahedronGeometry(0.065, 0), glowMat, {
          pos: [0, 0.78, 0.11],
          scale: [1, 1, 0.45],
          cast: false,
        });
        ctx.add(g, new THREE.OctahedronGeometry(0.065, 0), glowMat, {
          pos: [0, 0.78, -0.11],
          scale: [1, 1, 0.45],
          cast: false,
        });
      }
      break;
    }
    case 'glaive': {
      ctx.add(g, new THREE.CylinderGeometry(0.022, 0.024, 1.38, 8), shaftMat, { pos: [0, 0.34, 0] });
      ctx.add(g, new THREE.OctahedronGeometry(0.048, 0), accentMat, { pos: [0, -0.35, 0] });
      const bladePts: [number, number][] = [
        [-0.03, 0],
        [0.05, 0.02],
        [0.14, 0.18],
        [0.16, 0.38],
        [0.06, 0.62],
        [-0.14, 0.72],
        [-0.04, 0.44],
        [-0.05, 0.16],
      ];
      ctx.add(g, makeExtrudedBlade(bladePts, 0.020, 0.010), metalMat, { pos: [0, 0.92, 0] });
      if (glowMat) {
        const flamePts: [number, number][] = [
          [0.06, 0.08],
          [0.17, 0.22],
          [0.20, 0.42],
          [0.08, 0.66],
          [-0.14, 0.75],
          [-0.02, 0.56],
          [0.10, 0.34],
        ];
        ctx.add(g, makeExtrudedBlade(flamePts, 0.026, 0.008), glowMat, {
          pos: [0, 0.92, 0],
          cast: false,
        });
      }
      break;
    }
    case 'mace': {
      ctx.add(g, new THREE.CylinderGeometry(0.024, 0.026, 0.85, 6), shaftMat, { pos: [0, 0.26, 0] });
      ctx.add(g, new THREE.DodecahedronGeometry(0.11, 0), metalMat, { pos: [0, 0.66, 0] });
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        ctx.add(
          g,
          new THREE.ConeGeometry(0.032, 0.11, 5),
          accentMat,
          {
            pos: [Math.cos(a) * 0.11, 0.66, Math.sin(a) * 0.11],
            rot: [0, -a, -Math.PI / 2],
          },
        );
      }
      ctx.add(g, new THREE.ConeGeometry(0.036, 0.14, 5), accentMat, { pos: [0, 0.79, 0] });
      break;
    }
    case 'staff_sun': {
      ctx.add(g, new THREE.CylinderGeometry(0.020, 0.024, 1.32, 8), shaftMat, { pos: [0, 0.28, 0] });
      ctx.add(
        g,
        new THREE.TorusGeometry(0.13, 0.018, 6, 16, Math.PI * 1.45),
        accentMat,
        { pos: [0, 0.99, 0], rot: [0, 0, Math.PI * 0.78] },
      );
      ctx.add(
        g,
        new THREE.TorusGeometry(0.095, 0.014, 6, 16),
        accentMat,
        { pos: [0, 1.00, 0], rot: [Math.PI / 2, 0.3, 0] },
      );
      ctx.add(g, new THREE.SphereGeometry(0.068, 12, 10), glowMat ?? accentMat, {
        pos: [0, 1.00, 0],
        cast: false,
      });
      break;
    }
    case 'staff_totem': {
      ctx.add(
        g,
        makeTaperedTube(
          [[0, -0.35, 0], [0.02, 0.15, 0.02], [-0.02, 0.60, 0], [0.01, 0.92, 0.02]],
          0.026,
          0.022,
          10,
          6,
        ),
        shaftMat,
      );
      ctx.add(g, new THREE.BoxGeometry(0.28, 0.045, 0.045), accentMat, { pos: [0, 0.84, 0] });
      ctx.add(g, new THREE.SphereGeometry(0.065, 8, 8), accentMat, { pos: [0, 0.96, 0.03], scale: [1, 1.15, 0.9] });
      ctx.add(
        g,
        makeTaperedTube([[-0.05, 0.99, 0.02], [-0.14, 1.08, 0.02], [-0.16, 1.17, 0.04]], 0.018, 0.006, 5, 5),
        accentMat,
      );
      ctx.add(
        g,
        makeTaperedTube([[0.05, 0.99, 0.02], [0.14, 1.08, 0.02], [0.16, 1.17, 0.04]], 0.018, 0.006, 5, 5),
        accentMat,
      );
      ctx.add(g, new THREE.OctahedronGeometry(0.06, 0), glowMat ?? accentMat, {
        pos: [0, 1.09, 0.02],
        cast: false,
      });
      break;
    }
    case 'lava_whip': {
      ctx.add(g, new THREE.CylinderGeometry(0.020, 0.024, 0.22, 6), shaftMat, { pos: [0, 0, 0] });
      ctx.add(
        g,
        makeTaperedTube(
          [
            [0, 0.10, 0],
            [0.06, 0.14, 0.22],
            [0.18, 0.06, 0.44],
            [0.04, -0.02, 0.68],
            [-0.10, 0.08, 0.88],
          ],
          0.024,
          0.008,
          14,
          6,
        ),
        glowMat ?? accentMat,
        { cast: false },
      );
      break;
    }
    case 'recurve_bow': {
      ctx.add(
        g,
        makeTaperedTube(
          [
            [0, -0.46, -0.06],
            [0, -0.34, 0.02],
            [0, -0.18, 0.11],
            [0, 0, 0.14],
            [0, 0.18, 0.11],
            [0, 0.34, 0.02],
            [0, 0.46, -0.06],
          ],
          0.012,
          0.012,
          14,
          6,
          (t) => 1 + Math.sin(t * Math.PI) * 0.7,
        ),
        shaftMat,
      );
      // Bowstring
      ctx.add(
        g,
        makeTaperedTube(
          [[0, -0.46, -0.06], [0, 0, -0.14], [0, 0.46, -0.06]],
          0.004,
          0.004,
          6,
          4,
        ),
        accentMat,
        { cast: false },
      );
      // Nocked ember arrow
      ctx.add(g, new THREE.CylinderGeometry(0.009, 0.009, 0.56, 5), shaftMat, {
        pos: [0.02, 0, 0.14],
        rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(g, new THREE.ConeGeometry(0.026, 0.08, 5), glowMat ?? metalMat, {
        pos: [0.02, 0, 0.43],
        rot: [Math.PI / 2, 0, 0],
        cast: false,
      });
      break;
    }
    case 'crossbow': {
      // Stock extending along +Z
      ctx.add(g, new THREE.BoxGeometry(0.055, 0.068, 0.54), shaftMat, { pos: [0, 0, 0.16] });
      // Heavy iron prod bow arms
      ctx.add(
        g,
        makeTaperedTube(
          [[-0.30, 0, 0.25], [-0.16, 0, 0.36], [0, 0, 0.38], [0.16, 0, 0.36], [0.30, 0, 0.25]],
          0.018,
          0.018,
          10,
          6,
          (t) => 1 + Math.sin(t * Math.PI) * 0.45,
        ),
        metalMat,
      );
      // Glowing bolt
      ctx.add(g, new THREE.CylinderGeometry(0.011, 0.011, 0.38, 5), metalMat, {
        pos: [0, 0.045, 0.28],
        rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(g, new THREE.ConeGeometry(0.026, 0.09, 4), glowMat ?? accentMat, {
        pos: [0, 0.045, 0.49],
        rot: [Math.PI / 2, 0, 0],
        cast: false,
      });
      break;
    }
    case 'sling': {
      ctx.add(
        g,
        makeTaperedTube([[0, 0, 0], [0.06, 0.18, 0.06], [0.02, 0.34, 0.12]], 0.008, 0.006, 6, 4),
        shaftMat,
      );
      ctx.add(
        g,
        makeTaperedTube([[0, 0, 0], [-0.06, 0.18, 0.04], [0.02, 0.34, 0.12]], 0.008, 0.006, 6, 4),
        shaftMat,
      );
      ctx.add(g, new THREE.SphereGeometry(0.056, 8, 8), glowMat ?? accentMat, {
        pos: [0.02, 0.35, 0.12],
        cast: false,
      });
      break;
    }
  }

  return g;
}

/**
 * Adds floating 3D glowing shards/embers into auraGroup for high-tier & boss units.
 */
function populateAuraMotes(
  ctx: BuildContext,
  auraGroup: THREE.Group,
  count: number,
  radius: number,
  yCenter: number,
  ySpread: number,
  color: number,
  size = 0.045,
  shape: 'crystal' | 'ember' = 'crystal',
): void {
  const mat = ctx.glow(color, color, 2.3, { flash: false });
  for (let i = 0; i < count; i++) {
    const a = (i * Math.PI * 2) / count;
    const y = yCenter + Math.sin(i * 2.1) * ySpread;
    const geo =
      shape === 'crystal'
        ? new THREE.OctahedronGeometry(size, 0)
        : new THREE.DodecahedronGeometry(size * 0.8, 0);
    ctx.add(auraGroup, geo, mat, {
      pos: [Math.cos(a) * radius, y, Math.sin(a) * radius],
      scale: shape === 'crystal' ? [0.7, 1.5, 0.7] : 1,
      cast: false,
      receive: false,
    });
  }
}

/**
 * Builds the miniature pedestal base, active/inspect tactical rings, and raycast hitbox.
 */
function buildPedestalAndRings(
  ctx: BuildContext,
  root: THREE.Group,
  unit: CombatUnit,
  def: UnitDefinition,
): {
  baseMesh: THREE.Mesh;
  activeRing: THREE.Mesh;
  inspectRing: THREE.Mesh;
  baseHeight: number;
  baseRadius: number;
} {
  const isBoss = Boolean(unit.isBossUnit || def.isBossUnit);
  const grand = def.tier >= 5 || isBoss;

  const baseRadius = isBoss
    ? 0.79
    : def.tier === 6
      ? 0.73
      : def.tier === 5
        ? 0.67
        : def.tier === 4
          ? 0.61
          : def.tier === 3
            ? 0.56
            : def.tier === 2
              ? 0.52
              : 0.48;

  const factionHex = unit.side === 'player' ? 0x10b981 : 0xe11d48;
  const obsidianMat = ctx.mat(0x181920, { metalness: 0.18, roughness: 0.78, flash: false });
  const obsidianTopMat = ctx.mat(0x232530, { metalness: 0.22, roughness: 0.68, flash: false });
  const goldMat = ctx.mat(0xc99c42, { metalness: 0.85, roughness: 0.26, flash: false });
  const factionRingMat = ctx.glow(factionHex, factionHex, 1.35, { flash: false });

  let baseHeight = 0.12;
  let baseMesh: THREE.Mesh;

  if (!grand) {
    baseHeight = 0.11 + def.tier * 0.008;
    baseMesh = ctx.add(
      root,
      new THREE.CylinderGeometry(baseRadius * 0.9, baseRadius, baseHeight, 8),
      obsidianMat,
      { pos: [0, baseHeight / 2, 0], rot: [0, Math.PI / 8, 0], cast: true, receive: true },
    );
    ctx.add(
      root,
      new THREE.CylinderGeometry(baseRadius * 0.84, baseRadius * 0.88, 0.018, 8),
      obsidianTopMat,
      { pos: [0, baseHeight + 0.004, 0], rot: [0, Math.PI / 8, 0], cast: false, receive: true },
    );
    // Crisp faction rim collar
    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.94, 0.022, 6, 8),
      factionRingMat,
      {
        pos: [0, baseHeight * 0.55, 0],
        rot: [Math.PI / 2, 0, Math.PI / 8],
        cast: false,
        receive: false,
      },
    );
  } else {
    // Grand double-tier sculpted gilded-and-obsidian runic pedestal
    const lowerH = isBoss ? 0.12 : 0.105;
    const upperH = isBoss ? 0.11 : 0.095;
    baseHeight = lowerH + upperH;

    baseMesh = ctx.add(
      root,
      new THREE.CylinderGeometry(baseRadius * 0.94, baseRadius * 1.0, lowerH, 8),
      obsidianMat,
      { pos: [0, lowerH / 2, 0], rot: [0, Math.PI / 8, 0], cast: true, receive: true },
    );
    // Gilded collar ring between tiers
    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.91, 0.024, 6, 8),
      goldMat,
      {
        pos: [0, lowerH, 0],
        rot: [Math.PI / 2, 0, Math.PI / 8],
        cast: false,
        receive: false,
      },
    );
    // Upper elevated obsidian dais
    ctx.add(
      root,
      new THREE.CylinderGeometry(baseRadius * 0.77, baseRadius * 0.86, upperH, 8),
      obsidianTopMat,
      { pos: [0, lowerH + upperH / 2, 0], rot: [0, Math.PI / 8, 0], cast: true, receive: true },
    );
    // Faction rim light on base edge
    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.97, 0.024, 6, 8),
      factionRingMat,
      {
        pos: [0, lowerH * 0.42, 0],
        rot: [Math.PI / 2, 0, Math.PI / 8],
        cast: false,
        receive: false,
      },
    );

    // 8 carved corner buttresses & glowing runic inlays
    const runeHex = isBoss ? 0xa855f7 : unit.side === 'player' ? 0xf59e0b : 0xfb7185;
    const runeMat = ctx.glow(runeHex, runeHex, 2.0, { flash: false });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8 + Math.PI / 8;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Corner claw/buttress
      ctx.add(
        root,
        new THREE.BoxGeometry(0.058, lowerH + 0.03, 0.085),
        goldMat,
        {
          pos: [ca * baseRadius * 0.92, lowerH * 0.56, sa * baseRadius * 0.92],
          rot: [0, -a + Math.PI / 2, 0],
          cast: false,
          receive: true,
        },
      );
      // Glowing rune bar inset on upper bevel face
      const ma = (i * Math.PI * 2) / 8;
      ctx.add(
        root,
        new THREE.BoxGeometry(0.085, 0.028, 0.018),
        runeMat,
        {
          pos: [Math.cos(ma) * baseRadius * 0.77, lowerH + upperH * 0.52, Math.sin(ma) * baseRadius * 0.77],
          rot: [0, -ma + Math.PI / 2, 0],
          cast: false,
          receive: false,
        },
      );
    }
  }

  // Active gold turn ring
  const activeRingMat = ctx.glow(0xf3d284, 0xf3d284, 2.4, {
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    flash: false,
  });
  const activeRing = ctx.add(
    root,
    new THREE.RingGeometry(baseRadius * 1.04, baseRadius * 1.19, 32),
    activeRingMat,
    {
      pos: [0, 0.025, 0],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
      receive: false,
      name: 'activeRing',
    },
  );
  activeRing.visible = false;

  // Inspect threat dashed crimson-rose ring
  const inspectRingMat = ctx.glow(0xfb7185, 0xfb7185, 2.5, {
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    flash: false,
  });
  const inspectRing = ctx.add(
    root,
    makeDashedRingGeometry(baseRadius * 1.11, baseRadius * 1.25, 12, 0.62),
    inspectRingMat,
    {
      pos: [0, 0.036, 0],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
      receive: false,
      name: 'inspectRing',
    },
  );
  inspectRing.visible = false;

  return { baseMesh, activeRing, inspectRing, baseHeight, baseRadius };
}

function getArchetype(unitId: string): CreatureArchetype {
  switch (unitId) {
    case 'ancient_crimson_dragon':
    case 'ash_drake':
    case 'bone_wyvern':
    case 'malvorn_avatar':
      return 'dragon';
    case 'obsidian_titan':
    case 'volcanic_behemoth':
    case 'obsidian_golem':
    case 'pit_fiend':
    case 'archdevil':
      return 'titan';
    case 'draconid_knight':
    case 'dread_knight':
    case 'orc_warbringer':
    case 'basalt_sentinel':
      return 'knight';
    case 'warg_rider':
      return 'rider';
    case 'hellhound':
      return 'hound';
    case 'ember_archer':
    case 'crypt_arbalest':
    case 'goblin_slinger':
      return 'archer';
    case 'flame_priestess':
    case 'blood_shaman':
    case 'brimstone_succubus':
      return 'caster';
    default:
      return 'infantry';
  }
}

/* -------------------------------------------------------------------------- */
/*  Archetype Builders — All 26 Sculpted Dark Fantasy Miniatures              */
/* -------------------------------------------------------------------------- */

function buildDragon(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  unitId: string,
): number {
  const isBoss = unitId === 'malvorn_avatar';
  const isAncient = unitId === 'ancient_crimson_dragon';
  const isBone = unitId === 'bone_wyvern';
  const isAsh = unitId === 'ash_drake';

  const scaleMat = isAncient
    ? ctx.mat(0x9b1c1c, { metalness: 0.30, roughness: 0.38 })
    : isBone
      ? ctx.mat(0xd8ceb8, { metalness: 0.08, roughness: 0.68 })
      : isBoss
        ? ctx.mat(0x231d2c, { metalness: 0.56, roughness: 0.34 })
        : ctx.mat(0x2e2a30, { metalness: 0.28, roughness: 0.44 });

  const bellyMat = isAncient
    ? ctx.mat(0xc99c42, { metalness: 0.72, roughness: 0.32 })
    : isBone
      ? ctx.mat(0x9f9684, { metalness: 0.06, roughness: 0.78 })
      : isBoss
        ? ctx.mat(0x8e6f35, { metalness: 0.80, roughness: 0.28 })
        : ctx.mat(0x4a3d40, { metalness: 0.22, roughness: 0.52 });

  const boneMat = isAncient
    ? ctx.mat(0xd4a94e, { metalness: 0.76, roughness: 0.26 })
    : isBone
      ? ctx.mat(0xe3dbc7, { metalness: 0.05, roughness: 0.64 })
      : isBoss
        ? ctx.mat(0x9e7d3b, { metalness: 0.80, roughness: 0.28 })
        : ctx.mat(0x1f1c22, { metalness: 0.26, roughness: 0.56 });

  const glowColor = isBone ? 0x10b981 : isBoss ? 0xa855f7 : isAncient ? 0xff5a1f : 0xef4444;
  const glowMat = ctx.glow(glowColor, glowColor, isBoss ? 2.5 : 2.1, { flash: false });

  const memColor = isAncient
    ? 0x7f1d1d
    : isBone
      ? 0x134e4a
      : isBoss
        ? 0x4c1d95
        : 0x5f1c1c;
  const memEmissive = isAncient ? 0x991b1b : isBone ? 0x059669 : isBoss ? 0x7e22ce : 0xb91c1c;
  const memMat = ctx.mat(memColor, {
    metalness: 0.12,
    roughness: 0.45,
    emissive: memEmissive,
    emissiveIntensity: isBoss ? 0.65 : isBone ? 0.55 : 0.40,
    side: THREE.DoubleSide,
    transparent: isBone || isBoss,
    opacity: isBone ? 0.76 : isBoss ? 0.88 : 1,
  });

  const bodyScale = isBoss ? 1.06 : isAncient ? 1.0 : isBone ? 0.86 : 0.82;
  const torso = new THREE.Group();
  torso.position.set(0, 0.56 * bodyScale, 0);
  model.add(torso);
  parts.torso = torso;

  if (isBone) {
    // Skeletal spine + arching ribcage around glowing necrotic soul core
    ctx.add(
      torso,
      makeTaperedTube([[0, -0.05, -0.34], [0, 0.06, -0.06], [0, 0.18, 0.20]], 0.048, 0.055, 10, 6),
      scaleMat,
    );
    for (let i = 0; i < 4; i++) {
      const z = -0.18 + i * 0.105;
      const r = 0.125 + Math.sin((i / 3) * Math.PI) * 0.045;
      ctx.add(
        torso,
        new THREE.TorusGeometry(r, 0.022, 6, 12, Math.PI * 1.45),
        scaleMat,
        { pos: [0, 0.04 + i * 0.025, z], rot: [0.22, 0, Math.PI * 0.78] },
      );
    }
    ctx.add(torso, new THREE.OctahedronGeometry(0.11, 0), glowMat, {
      pos: [0, 0.05, 0.02],
      scale: [0.9, 1.1, 1.3],
      cast: false,
    });
  } else {
    // Muscular sculpted dragon chest & barrel torso
    ctx.add(
      torso,
      makeTaperedTube(
        [[0, -0.08, -0.34], [0, 0.02, -0.06], [0, 0.16, 0.22]],
        0.13 * bodyScale,
        0.21 * bodyScale,
        12,
        10,
        (t, a) => 1 + (Math.cos(a) > 0.65 ? 0.12 : 0) + Math.sin(t * Math.PI) * 0.18,
      ),
      scaleMat,
    );
    // Armored chest plate / underbelly ribs
    ctx.add(
      torso,
      new THREE.SphereGeometry(0.17 * bodyScale, 10, 8),
      bellyMat,
      { pos: [0, 0.04 * bodyScale, 0.16 * bodyScale], scale: [0.95, 0.9, 1.18] },
    );
    if (isBoss) {
      // Colossal glowing violet soul furnace heart & dread pauldrons
      ctx.add(torso, new THREE.OctahedronGeometry(0.11, 0), glowMat, {
        pos: [0, 0.08, 0.34],
        scale: [0.9, 1.3, 0.5],
        cast: false,
      });
      for (const s of [-1, 1] as const) {
        ctx.add(
          torso,
          new THREE.SphereGeometry(0.13, 8, 6),
          scaleMat,
          { pos: [s * 0.22, 0.24, 0.16], scale: [1.0, 0.8, 1.1] },
        );
        ctx.add(
          torso,
          new THREE.ConeGeometry(0.042, 0.22, 6),
          boneMat,
          { pos: [s * 0.29, 0.35, 0.16], rot: [0, 0, -s * 0.7] },
        );
      }
    } else if (isAncient) {
      // Glowing molten chest vents
      ctx.add(torso, new THREE.BoxGeometry(0.14, 0.032, 0.04), glowMat, {
        pos: [0, 0.06, 0.34],
        cast: false,
      });
      ctx.add(torso, new THREE.BoxGeometry(0.10, 0.025, 0.04), glowMat, {
        pos: [0, -0.02, 0.31],
        cast: false,
      });
    }
    // Dorsal crest spines
    const spineCount = isBoss ? 5 : 4;
    for (let i = 0; i < spineCount; i++) {
      const f = i / (spineCount - 1);
      ctx.add(
        torso,
        new THREE.ConeGeometry(0.026 * bodyScale, (0.11 + (1 - f) * 0.06) * bodyScale, 5),
        boneMat,
        {
          pos: [0, (0.24 - f * 0.12) * bodyScale, (0.18 - f * 0.44) * bodyScale],
          rot: [-0.65, 0, 0],
        },
      );
    }
  }

  // Arching sculpted neck + horned head + hinged jaw
  const head = new THREE.Group();
  head.position.set(0, 0.18 * bodyScale, 0.20 * bodyScale);
  torso.add(head);
  parts.head = head;

  ctx.add(
    head,
    makeTaperedTube(
      [
        [0, 0, 0],
        [0, 0.19 * bodyScale, 0.14 * bodyScale],
        [0, 0.40 * bodyScale, 0.09 * bodyScale],
        [0, 0.50 * bodyScale, 0.22 * bodyScale],
      ],
      isBone ? 0.056 : 0.105 * bodyScale,
      isBone ? 0.044 : 0.072 * bodyScale,
      12,
      8,
    ),
    scaleMat,
  );
  // Neck spines
  for (let i = 0; i < 3; i++) {
    ctx.add(
      head,
      new THREE.ConeGeometry(0.022 * bodyScale, 0.10 * bodyScale, 5),
      boneMat,
      {
        pos: [0, (0.18 + i * 0.12) * bodyScale, (0.04 - i * 0.01) * bodyScale],
        rot: [-0.95, 0, 0],
      },
    );
  }

  const skullOrigin: [number, number, number] = [0, 0.50 * bodyScale, 0.22 * bodyScale];
  const snoutGroup = new THREE.Group();
  snoutGroup.position.set(...skullOrigin);
  head.add(snoutGroup);

  // Upper cranium & angular snout pointing +Z
  ctx.add(
    snoutGroup,
    new THREE.BoxGeometry(0.16 * bodyScale, 0.11 * bodyScale, 0.20 * bodyScale),
    scaleMat,
    { pos: [0, 0.03 * bodyScale, 0.04 * bodyScale] },
  );
  ctx.add(
    snoutGroup,
    makeTaperedTube(
      [[0, 0.02 * bodyScale, 0.10 * bodyScale], [0, 0.01 * bodyScale, 0.28 * bodyScale]],
      0.072 * bodyScale,
      0.042 * bodyScale,
      6,
      6,
    ),
    scaleMat,
  );
  // Glowing eyes
  for (const s of [-1, 1] as const) {
    ctx.add(snoutGroup, new THREE.SphereGeometry(0.023 * bodyScale, 6, 6), glowMat, {
      pos: [s * 0.072 * bodyScale, 0.055 * bodyScale, 0.11 * bodyScale],
      cast: false,
    });
  }
  // Glowing molten/necrotic inner throat
  ctx.add(snoutGroup, new THREE.SphereGeometry(0.048 * bodyScale, 8, 6), glowMat, {
    pos: [0, -0.015 * bodyScale, 0.12 * bodyScale],
    scale: [0.9, 0.55, 1.3],
    cast: false,
  });

  // Sweeping dragon horns / dread crown
  for (const s of [-1, 1] as const) {
    ctx.add(
      snoutGroup,
      makeTaperedTube(
        [
          [s * 0.06 * bodyScale, 0.08 * bodyScale, -0.02 * bodyScale],
          [s * 0.14 * bodyScale, 0.19 * bodyScale, -0.14 * bodyScale],
          [s * (isBoss ? 0.22 : 0.17) * bodyScale, (isBoss ? 0.34 : 0.26) * bodyScale, -0.26 * bodyScale],
        ],
        0.028 * bodyScale,
        0.008 * bodyScale,
        8,
        6,
      ),
      boneMat,
    );
  }
  if (isBoss) {
    // Tall spiked floating lich crown on Malvorn
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.48;
      ctx.add(
        snoutGroup,
        new THREE.ConeGeometry(0.022, 0.18 - Math.abs(i) * 0.025, 4),
        boneMat,
        {
          pos: [Math.sin(a) * 0.11, 0.21, Math.cos(a) * 0.06 - 0.02],
          rot: [-0.15, 0, -a * 0.4],
        },
      );
    }
    ctx.add(snoutGroup, new THREE.OctahedronGeometry(0.042, 0), glowMat, {
      pos: [0, 0.20, 0.08],
      cast: false,
    });
  }

  // Articulated lower jaw (rotates +X to open downward exposing throat)
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.02 * bodyScale, 0.05 * bodyScale);
  snoutGroup.add(jaw);
  parts.jaw = jaw;
  ctx.add(
    jaw,
    makeTaperedTube(
      [[0, 0, 0], [0, -0.015 * bodyScale, 0.21 * bodyScale]],
      0.055 * bodyScale,
      0.028 * bodyScale,
      6,
      6,
    ),
    isBone ? scaleMat : bellyMat,
  );
  // Fangs
  for (const s of [-1, 1] as const) {
    ctx.add(jaw, new THREE.ConeGeometry(0.012 * bodyScale, 0.045 * bodyScale, 4), boneMat, {
      pos: [s * 0.028 * bodyScale, 0.018 * bodyScale, 0.18 * bodyScale],
    });
  }

  // Wide multi-ribbed wings
  const wingSpan = isBoss ? 1.18 : isAncient ? 1.08 : isBone ? 0.90 : 0.80;
  const wingH = isBoss ? 0.96 : isAncient ? 0.86 : isBone ? 0.72 : 0.62;
  const wingStyle = isBone ? 'bone' : isBoss ? 'tattered' : 'dragon';

  const leftWing = buildWing(ctx, 1, {
    span: wingSpan,
    height: wingH,
    sweepBack: isBoss ? 0.66 : 0.56,
    boneMat: isAsh ? boneMat : isAncient ? scaleMat : boneMat,
    membraneMat: memMat,
    clawMat: boneMat,
    style: wingStyle,
  });
  leftWing.position.set(0.14 * bodyScale, 0.18 * bodyScale, 0.08 * bodyScale);
  torso.add(leftWing);
  parts.leftWing = leftWing;

  const rightWing = buildWing(ctx, -1, {
    span: wingSpan,
    height: wingH,
    sweepBack: isBoss ? 0.66 : 0.56,
    boneMat: isAsh ? boneMat : isAncient ? scaleMat : boneMat,
    membraneMat: memMat,
    clawMat: boneMat,
    style: wingStyle,
  });
  rightWing.position.set(-0.14 * bodyScale, 0.18 * bodyScale, 0.08 * bodyScale);
  torso.add(rightWing);
  parts.rightWing = rightWing;

  // Segmented spiked tapering tail
  const tail = new THREE.Group();
  tail.position.set(0, -0.06 * bodyScale, -0.30 * bodyScale);
  torso.add(tail);
  parts.tail = tail;

  ctx.add(
    tail,
    makeTaperedTube(
      [
        [0, 0, 0],
        [0.05, -0.08, -0.30],
        [-0.04, -0.04, -0.62],
        [0.02, 0.10, -0.88],
      ],
      0.095 * bodyScale,
      0.020 * bodyScale,
      14,
      7,
    ),
    scaleMat,
  );
  // Tail blade / soul scythe tip
  const tipGeo = makeExtrudedBlade(
    isBoss
      ? [[0, 0], [0.10, 0.08], [0.16, 0.24], [0, 0.30], [-0.08, 0.12]]
      : [[0, 0], [0.08, 0.08], [0, 0.24], [-0.08, 0.08]],
    0.020,
    0.008,
  );
  ctx.add(tail, tipGeo, isBoss ? glowMat : boneMat, {
    pos: [0.02, 0.10, -0.88],
    rot: [-Math.PI / 2 - 0.35, 0, 0],
    cast: !isBoss,
  });

  // Articulated limbs (forearms + tucked muscular hind talons for dynamic flight)
  const legs: THREE.Object3D[] = [];
  const leftArm = new THREE.Group();
  leftArm.position.set(0.16 * bodyScale, 0.04 * bodyScale, 0.18 * bodyScale);
  torso.add(leftArm);
  parts.leftArm = leftArm;
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.16 * bodyScale, 0.04 * bodyScale, 0.18 * bodyScale);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
    ctx.add(
      grp,
      makeTaperedTube(
        [[0, 0, 0], [s * 0.05, -0.17 * bodyScale, 0.09], [s * 0.03, -0.28 * bodyScale, 0.20]],
        0.062 * bodyScale,
        0.036 * bodyScale,
        8,
        6,
      ),
      scaleMat,
    );
    for (let c = -1; c <= 1; c++) {
      ctx.add(grp, new THREE.ConeGeometry(0.015, 0.085, 4), boneMat, {
        pos: [s * 0.03 + c * 0.028, -0.30 * bodyScale, 0.25],
        rot: [Math.PI * 0.68, 0, 0],
      });
    }
  }

  for (const s of [-1, 1] as const) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.14 * bodyScale, -0.09 * bodyScale, -0.16 * bodyScale);
    torso.add(leg);
    ctx.add(
      leg,
      makeTaperedTube(
        [[0, 0, 0], [s * 0.06, -0.22 * bodyScale, -0.06], [s * 0.04, -0.40 * bodyScale, 0.06]],
        0.078 * bodyScale,
        0.038 * bodyScale,
        8,
        6,
      ),
      scaleMat,
    );
    for (let c = -1; c <= 1; c++) {
      ctx.add(leg, new THREE.ConeGeometry(0.016, 0.095, 4), boneMat, {
        pos: [s * 0.04 + c * 0.030, -0.43 * bodyScale, 0.12],
        rot: [Math.PI * 0.72, 0, 0],
      });
    }
    legs.push(leg);
  }
  parts.legs = legs;

  // Aura motes for Ancient Dragon, Bone Wyvern, and Malvorn Avatar
  if (isAncient || isBone || isBoss) {
    const aura = new THREE.Group();
    populateAuraMotes(
      ctx,
      aura,
      isBoss ? 10 : isAncient ? 7 : 5,
      isBoss ? 0.68 : 0.56,
      0.72 * bodyScale,
      0.24,
      glowColor,
      isBoss ? 0.055 : 0.040,
      isAncient ? 'ember' : 'crystal',
    );
    model.add(aura);
    parts.auraGroup = aura;
  }

  return (isBoss ? 1.72 : isAncient ? 1.56 : isBone ? 1.38 : 1.24);
}

function buildTitan(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  unitId: string,
): number {
  const isObsTitan = unitId === 'obsidian_titan';
  const isBehemoth = unitId === 'volcanic_behemoth';
  const isGolem = unitId === 'obsidian_golem';
  const isPitFiend = unitId === 'pit_fiend';
  const isArchdevil = unitId === 'archdevil';

  const bodyMat = isObsTitan
    ? ctx.mat(0x1f202b, { metalness: 0.42, roughness: 0.46 })
    : isGolem
      ? ctx.mat(0x282933, { metalness: 0.14, roughness: 0.84, flatShading: true })
      : isBehemoth
        ? ctx.mat(0x3a2f2c, { metalness: 0.06, roughness: 0.88 })
        : isArchdevil
          ? ctx.mat(0x2b151a, { metalness: 0.48, roughness: 0.36 })
          : ctx.mat(0x7f1d1d, { metalness: 0.16, roughness: 0.48 });

  const trimMat = isObsTitan
    ? ctx.mat(0xc99c42, { metalness: 0.84, roughness: 0.25 })
    : isArchdevil
      ? ctx.mat(0x9a7535, { metalness: 0.85, roughness: 0.26 })
      : isPitFiend
        ? ctx.mat(0xb88635, { metalness: 0.80, roughness: 0.30 })
        : ctx.mat(0x454752, { metalness: 0.30, roughness: 0.72 });

  const glowColor = isObsTitan
    ? 0xa855f7
    : isGolem
      ? 0xf59e0b
      : isBehemoth
        ? 0xff5a1f
        : isArchdevil
          ? 0xfb7185
          : 0xff451f;
  const glowMat = ctx.glow(glowColor, glowColor, 2.35, { flash: false });

  // Legs
  const legs: THREE.Object3D[] = [];
  const legSpread = isBehemoth ? 0.22 : 0.17;
  const legH = isBehemoth ? 0.42 : isGolem ? 0.46 : 0.56;
  for (const s of [-1, 1] as const) {
    const leg = new THREE.Group();
    leg.position.set(s * legSpread, legH, 0);
    model.add(leg);
    ctx.add(
      leg,
      makeTaperedTube(
        [[0, 0, 0], [s * 0.02, -legH * 0.52, isBehemoth ? -0.04 : 0.02], [0, -legH, 0.04]],
        isGolem ? 0.125 : isBehemoth ? 0.135 : 0.105,
        isGolem ? 0.105 : 0.088,
        8,
        isGolem ? 6 : 8,
      ),
      bodyMat,
    );
    ctx.add(
      leg,
      new THREE.BoxGeometry(0.16, 0.09, 0.25),
      isArchdevil || isPitFiend ? trimMat : bodyMat,
      { pos: [0, -legH + 0.04, 0.06] },
    );
    legs.push(leg);
  }
  parts.legs = legs;

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, legH + 0.08, 0);
  if (isBehemoth) torso.rotation.x = 0.28; // Huge forward-hunched brute
  model.add(torso);
  parts.torso = torso;

  if (isGolem) {
    ctx.add(torso, new THREE.OctahedronGeometry(0.14, 0), glowMat, {
      pos: [0, 0.24, 0.02],
      scale: [0.95, 1.35, 0.9],
      cast: false,
    });
    // Jagged basalt upper slab
    ctx.add(torso, new THREE.DodecahedronGeometry(0.28, 0), bodyMat, {
      pos: [0, 0.36, 0],
      scale: [1.3, 0.85, 0.92],
    });
    ctx.add(torso, new THREE.CylinderGeometry(0.22, 0.16, 0.18, 6), bodyMat, {
      pos: [0, 0.06, 0],
    });
    // Glowing front rune seam
    ctx.add(torso, new THREE.BoxGeometry(0.14, 0.18, 0.06), glowMat, {
      pos: [0, 0.34, 0.24],
      cast: false,
    });
  } else {
    // Broad sculpted heroic/monstrous torso
    ctx.add(
      torso,
      new THREE.CylinderGeometry(isBehemoth ? 0.34 : 0.27, isBehemoth ? 0.22 : 0.16, 0.56, 8),
      bodyMat,
      { pos: [0, 0.30, 0], scale: [1.18, 1.0, 0.82] },
    );
    // Chest armor & glowing core
    if (isObsTitan || isArchdevil || isPitFiend) {
      ctx.add(torso, new THREE.BoxGeometry(0.36, 0.30, 0.20), trimMat, {
        pos: [0, 0.37, 0.10],
      });
      ctx.add(torso, new THREE.OctahedronGeometry(0.095, 0), glowMat, {
        pos: [0, 0.37, 0.21],
        scale: [0.9, 1.25, 0.5],
        cast: false,
      });
    }
    if (isBehemoth) {
      // Hunched stone-fur dorsal ridge & glowing magma shoulder fissures
      for (let i = 0; i < 4; i++) {
        ctx.add(torso, new THREE.DodecahedronGeometry(0.12 - i * 0.012, 0), trimMat, {
          pos: [0, 0.56 - i * 0.08, -0.14 - i * 0.05],
          scale: [1.1, 0.9, 0.9],
        });
      }
      for (const s of [-1, 1] as const) {
        ctx.add(torso, new THREE.BoxGeometry(0.08, 0.24, 0.08), glowMat, {
          pos: [s * 0.24, 0.44, 0.12],
          rot: [0, 0, s * 0.4],
          cast: false,
        });
      }
    }
    if (isPitFiend) {
      // Smoke-ash spiked collar around neck + gold skull belt buckle
      ctx.add(torso, new THREE.TorusGeometry(0.22, 0.055, 6, 12), ctx.mat(0x27272a, { roughness: 0.9 }), {
        pos: [0, 0.56, 0],
        rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(torso, new THREE.SphereGeometry(0.072, 8, 6), trimMat, { pos: [0, 0.06, 0.18] });
      ctx.add(torso, makeCapeGeometry(0.32, 0.48, 0.54, 0.18), ctx.mat(0x450a0a, { side: THREE.DoubleSide }), {
        pos: [0, 0.52, -0.16],
      });
    }
    if (isArchdevil) {
      ctx.add(
        torso,
        makeCapeGeometry(0.36, 0.62, 0.85, 0.28),
        ctx.mat(0x4c0519, { metalness: 0.12, roughness: 0.72, side: THREE.DoubleSide }),
        { pos: [0, 0.56, -0.16] },
      );
    }
  }

  // Ornate heavy pauldrons
  for (const s of [-1, 1] as const) {
    ctx.add(
      torso,
      new THREE.SphereGeometry(isBehemoth ? 0.22 : isGolem ? 0.19 : 0.17, 8, 6),
      isObsTitan || isArchdevil ? trimMat : bodyMat,
      {
        pos: [s * (isBehemoth ? 0.36 : 0.31), isBehemoth ? 0.48 : 0.48, 0],
        scale: [1.15, 0.85, 1.05],
      },
    );
    if (isObsTitan) {
      ctx.add(torso, new THREE.OctahedronGeometry(0.075, 0), glowMat, {
        pos: [s * 0.38, 0.64, 0],
        scale: [0.65, 1.6, 0.65],
        cast: false,
      });
    } else if (isArchdevil || isPitFiend) {
      ctx.add(torso, new THREE.ConeGeometry(0.042, 0.20, 5), trimMat, {
        pos: [s * 0.38, 0.60, 0],
        rot: [0, 0, -s * 0.55],
      });
    }
  }

  // Head + Horns + Jaw
  const head = new THREE.Group();
  head.position.set(0, isBehemoth ? 0.58 : 0.62, isBehemoth ? 0.22 : 0.04);
  torso.add(head);
  parts.head = head;

  ctx.add(
    head,
    isGolem
      ? new THREE.OctahedronGeometry(0.145, 0)
      : new THREE.BoxGeometry(0.20, 0.22, 0.21),
    isObsTitan || isArchdevil ? trimMat : bodyMat,
    { pos: [0, 0.10, 0] },
  );
  // Glowing eyes/visor
  for (const s of [-1, 1] as const) {
    ctx.add(head, new THREE.BoxGeometry(0.055, 0.028, 0.04), glowMat, {
      pos: [s * 0.05, 0.11, 0.105],
      cast: false,
    });
  }

  if (isObsTitan) {
    // Floating amethyst crown shards are added to auraMain below so both rings orbit cleanly
  } else if (isGolem) {
    for (let i = -1; i <= 1; i++) {
      ctx.add(head, new THREE.OctahedronGeometry(0.055, 0), glowMat, {
        pos: [i * 0.08, 0.24 + (i === 0 ? 0.04 : 0), -0.02],
        scale: [0.6, 1.8, 0.6],
        rot: [0, 0, -i * 0.3],
        cast: false,
      });
    }
  } else if (isPitFiend || isArchdevil) {
    // Massive sweeping curved demon horns
    const hornMat = ctx.mat(0x1f1919, { metalness: 0.35, roughness: 0.45 });
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube(
          [
            [s * 0.09, 0.18, 0],
            [s * 0.22, 0.29, -0.06],
            [s * (isArchdevil ? 0.30 : 0.25), isArchdevil ? 0.48 : 0.40, isArchdevil ? 0.04 : -0.14],
          ],
          0.036,
          0.008,
          9,
          6,
        ),
        isArchdevil ? trimMat : hornMat,
      );
    }
    const jaw = new THREE.Group();
    jaw.position.set(0, 0.02, 0.06);
    head.add(jaw);
    parts.jaw = jaw;
    ctx.add(jaw, new THREE.BoxGeometry(0.14, 0.055, 0.11), bodyMat, { pos: [0, -0.02, 0.04] });
  } else if (isBehemoth) {
    const jaw = new THREE.Group();
    jaw.position.set(0, 0.02, 0.06);
    head.add(jaw);
    parts.jaw = jaw;
    ctx.add(jaw, new THREE.BoxGeometry(0.18, 0.075, 0.15), bodyMat, { pos: [0, -0.02, 0.06] });
    for (const s of [-1, 1] as const) {
      ctx.add(jaw, new THREE.ConeGeometry(0.024, 0.11, 5), ctx.mat(0xd8ceb8, { roughness: 0.6 }), {
        pos: [s * 0.07, 0.04, 0.12],
      });
    }
  }

  // Arms & iconic weapons
  const leftArm = new THREE.Group();
  leftArm.position.set(isBehemoth ? 0.38 : 0.34, 0.42, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = new THREE.Group();
  rightArm.position.set(isBehemoth ? -0.38 : -0.34, 0.42, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  if (isBehemoth) {
    // Huge gorilloid forearms with giant curved obsidian sickle claws
    const clawMat = ctx.mat(0x16161e, { metalness: 0.55, roughness: 0.28 });
    for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
      ctx.add(
        grp,
        makeTaperedTube([[0, 0, 0], [s * 0.08, -0.28, 0.10], [s * 0.04, -0.56, 0.24]], 0.11, 0.12, 8, 7),
        bodyMat,
      );
      for (let c = -1; c <= 1; c++) {
        ctx.add(
          grp,
          makeTaperedTube(
            [
              [s * 0.04 + c * 0.05, -0.56, 0.26],
              [s * 0.04 + c * 0.06, -0.68, 0.46],
              [s * 0.04 + c * 0.05, -0.82, 0.52],
            ],
            0.032,
            0.008,
            6,
            5,
          ),
          clawMat,
        );
      }
    }
  } else if (isGolem) {
    // Massive jagged monolith fists
    for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
      ctx.add(grp, new THREE.DodecahedronGeometry(0.14, 0), bodyMat, {
        pos: [s * 0.04, -0.18, 0.04],
      });
      ctx.add(grp, new THREE.BoxGeometry(0.22, 0.28, 0.22), bodyMat, {
        pos: [s * 0.04, -0.44, 0.12],
        rot: [0.2, 0, 0],
      });
      ctx.add(grp, new THREE.BoxGeometry(0.235, 0.045, 0.235), glowMat, {
        pos: [s * 0.04, -0.42, 0.12],
        cast: false,
      });
    }
  } else {
    for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
      ctx.add(
        grp,
        makeTaperedTube([[0, 0, 0], [s * 0.04, -0.24, 0.04], [s * 0.02, -0.42, 0.18]], 0.082, 0.064, 8, 7),
        bodyMat,
      );
      ctx.add(grp, new THREE.SphereGeometry(0.068, 7, 6), trimMat, { pos: [s * 0.02, -0.43, 0.20] });
    }

    if (isObsTitan) {
      const hammer = buildWeapon(ctx, 'warhammer', bodyMat, trimMat, trimMat, glowMat);
      hammer.position.set(-0.02, -0.42, 0.22);
      hammer.rotation.set(Math.PI * 0.36, 0, 0.14);
      rightArm.add(hammer);
      parts.weapon = hammer;

      const auraMain = new THREE.Group();
      populateAuraMotes(ctx, auraMain, 6, 0.26, 1.52, 0.05, glowColor, 0.052, 'crystal');
      populateAuraMotes(ctx, auraMain, 6, 0.58, 0.85, 0.28, glowColor, 0.044, 'crystal');
      model.add(auraMain);
      parts.auraGroup = auraMain;
    } else if (isPitFiend) {
      const cleaver = buildWeapon(ctx, 'cleaver', bodyMat, trimMat, trimMat, glowMat);
      cleaver.position.set(-0.02, -0.42, 0.22);
      cleaver.rotation.set(Math.PI * 0.34, 0, 0.18);
      rightArm.add(cleaver);
      parts.weapon = cleaver;

      const whip = buildWeapon(ctx, 'lava_whip', trimMat, bodyMat, trimMat, glowMat);
      whip.position.set(0.02, -0.42, 0.22);
      leftArm.add(whip);
    } else if (isArchdevil) {
      const glaive = buildWeapon(ctx, 'glaive', trimMat, ctx.mat(0x1f1919, { metalness: 0.5 }), trimMat, glowMat);
      glaive.position.set(-0.02, -0.40, 0.22);
      glaive.rotation.set(Math.PI * 0.30, 0, -0.18);
      rightArm.add(glaive);
      parts.weapon = glaive;

      // Sweeping tattered flaming hellfire wings
      const flameMem = ctx.mat(0x7f1d1d, {
        emissive: 0xe11d48,
        emissiveIntensity: 0.72,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.90,
      });
      const leftWing = buildWing(ctx, 1, {
        span: 1.05,
        height: 0.92,
        sweepBack: 0.62,
        boneMat: trimMat,
        membraneMat: flameMem,
        clawMat: glowMat,
        style: 'tattered',
      });
      leftWing.position.set(0.18, 0.44, -0.14);
      torso.add(leftWing);
      parts.leftWing = leftWing;

      const rightWing = buildWing(ctx, -1, {
        span: 1.05,
        height: 0.92,
        sweepBack: 0.62,
        boneMat: trimMat,
        membraneMat: flameMem,
        clawMat: glowMat,
        style: 'tattered',
      });
      rightWing.position.set(-0.18, 0.44, -0.14);
      torso.add(rightWing);
      parts.rightWing = rightWing;

      const aura = new THREE.Group();
      populateAuraMotes(ctx, aura, 8, 0.62, 0.90, 0.28, glowColor, 0.046, 'ember');
      model.add(aura);
      parts.auraGroup = aura;
    }
  }

  // Tail on demons
  if (isPitFiend || isArchdevil) {
    const tail = new THREE.Group();
    tail.position.set(0, 0.06, -0.18);
    torso.add(tail);
    parts.tail = tail;
    ctx.add(
      tail,
      makeTaperedTube([[0, 0, 0], [0.06, -0.12, -0.26], [-0.04, -0.02, -0.52]], 0.046, 0.014, 10, 6),
      bodyMat,
    );
    ctx.add(tail, new THREE.ConeGeometry(0.042, 0.14, 4), glowMat, {
      pos: [-0.04, -0.02, -0.56],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
    });
  }

  return isArchdevil ? 1.66 : isObsTitan ? 1.62 : isBehemoth ? 1.48 : isPitFiend ? 1.52 : 1.38;
}

function buildKnight(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  unitId: string,
): number {
  const isDraconid = unitId === 'draconid_knight';
  const isDread = unitId === 'dread_knight';
  const isOrc = unitId === 'orc_warbringer';
  const isSentinel = unitId === 'basalt_sentinel';

  const plateMat = isDraconid
    ? ctx.mat(0x8b1e1e, { metalness: 0.64, roughness: 0.30 })
    : isDread
      ? ctx.mat(0x232630, { metalness: 0.80, roughness: 0.28 })
      : isOrc
        ? ctx.mat(0x3f5129, { metalness: 0.10, roughness: 0.72 })
        : ctx.mat(0x2f323d, { metalness: 0.20, roughness: 0.78, flatShading: true });

  const trimMat = isDraconid
    ? ctx.mat(0xd4a94e, { metalness: 0.84, roughness: 0.24 })
    : isDread
      ? ctx.mat(0x6b7280, { metalness: 0.76, roughness: 0.32 })
      : isOrc
        ? ctx.mat(0x5b5d63, { metalness: 0.66, roughness: 0.42 })
        : ctx.mat(0x4b5563, { metalness: 0.38, roughness: 0.56 });

  const glowColor = isDraconid ? 0xf97316 : isDread ? 0xfb7185 : isOrc ? 0xf59e0b : 0x8b5cf6;
  const glowMat = ctx.glow(glowColor, glowColor, 2.0, { flash: false });

  // Legs
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.13, 0.44, 0);
    model.add(leg);
    ctx.add(
      leg,
      makeTaperedTube([[0, 0, 0], [0, -0.22, 0.02], [0, -0.44, 0.01]], 0.072, 0.056, 7, 7),
      isOrc ? trimMat : plateMat,
    );
    ctx.add(leg, new THREE.BoxGeometry(0.11, 0.068, 0.18), trimMat, { pos: [0, -0.41, 0.05] });
    legs.push(leg);
  }
  parts.legs = legs;

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.48, 0);
  model.add(torso);
  parts.torso = torso;

  ctx.add(
    torso,
    new THREE.CylinderGeometry(isOrc ? 0.24 : 0.21, isOrc ? 0.16 : 0.14, 0.44, 8),
    plateMat,
    { pos: [0, 0.24, 0], scale: [1.12, 1, 0.78] },
  );
  // Breastplate relief & tabard/tassets
  ctx.add(torso, new THREE.BoxGeometry(0.28, 0.24, 0.16), trimMat, { pos: [0, 0.29, 0.08] });
  ctx.add(torso, new THREE.BoxGeometry(0.16, 0.24, 0.04), plateMat, { pos: [0, 0.0, 0.13] });
  if (isSentinel) {
    ctx.add(torso, new THREE.OctahedronGeometry(0.068, 0), glowMat, {
      pos: [0, 0.28, 0.17],
      scale: [0.85, 1.4, 0.45],
      cast: false,
    });
  }

  // Cape on Knights
  if (isDraconid || isDread) {
    ctx.add(
      torso,
      makeCapeGeometry(0.30, 0.50, 0.68, 0.22),
      ctx.mat(isDraconid ? 0x7f1d1d : 0x3b0d1b, { roughness: 0.78, side: THREE.DoubleSide }),
      { pos: [0, 0.46, -0.14] },
    );
  }

  // Pauldrons
  for (const s of [-1, 1] as const) {
    ctx.add(
      torso,
      new THREE.SphereGeometry(isOrc ? 0.16 : 0.135, 8, 6),
      trimMat,
      { pos: [s * 0.25, 0.40, 0], scale: [1.12, 0.86, 1.0] },
    );
    if (isOrc || isDread || isDraconid) {
      ctx.add(torso, new THREE.ConeGeometry(0.028, 0.14, 5), trimMat, {
        pos: [s * 0.30, 0.50, 0],
        rot: [0, 0, -s * 0.6],
      });
    }
  }

  // Head / Helm
  const head = new THREE.Group();
  head.position.set(0, 0.50, 0.02);
  torso.add(head);
  parts.head = head;

  if (isOrc) {
    ctx.add(head, new THREE.SphereGeometry(0.115, 8, 8), plateMat, { pos: [0, 0.10, 0], scale: [1, 1.05, 1.05] });
    // Iron war-cap + tusks + crimson plume
    ctx.add(head, new THREE.CylinderGeometry(0.125, 0.125, 0.08, 8), trimMat, { pos: [0, 0.15, 0] });
    ctx.add(
      head,
      makeTaperedTube([[0, 0.20, 0.02], [0, 0.30, -0.10], [0, 0.24, -0.22]], 0.04, 0.015, 7, 5),
      ctx.mat(0x991b1b, { roughness: 0.8 }),
    );
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.ConeGeometry(0.018, 0.075, 4), ctx.mat(0xd9ceb8, { roughness: 0.6 }), {
        pos: [s * 0.055, 0.06, 0.11],
      });
    }
  } else {
    ctx.add(head, new THREE.CylinderGeometry(0.095, 0.115, 0.21, 8), trimMat, { pos: [0, 0.10, 0] });
    ctx.add(head, new THREE.BoxGeometry(0.14, 0.026, 0.05), glowMat, {
      pos: [0, 0.10, 0.10],
      cast: false,
    });
    // Helm horns
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube(
          [[s * 0.08, 0.16, 0], [s * 0.16, 0.25, -0.04], [s * 0.18, 0.34, 0.02]],
          0.022,
          0.006,
          7,
          5,
        ),
        isDraconid ? trimMat : plateMat,
      );
    }
    if (isDraconid) {
      ctx.add(head, new THREE.ConeGeometry(0.036, 0.16, 5), ctx.mat(0xb91c1c, { roughness: 0.6 }), {
        pos: [0, 0.25, -0.06],
        rot: [-0.6, 0, 0],
      });
    }
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(0.27, 0.36, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.27, 0.36, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
    ctx.add(
      grp,
      makeTaperedTube([[0, 0, 0], [s * 0.03, -0.20, 0.05], [s * 0.02, -0.34, 0.16]], 0.060, 0.048, 7, 6),
      plateMat,
    );
  }

  // Shield on leftArm
  const shield = buildShield(
    ctx,
    isOrc ? 'round' : isDread ? 'tower' : 'kite',
    isOrc ? 0.34 : 0.36,
    isOrc ? 0.34 : 0.56,
    plateMat,
    trimMat,
    glowMat,
  );
  shield.position.set(0.06, -0.26, 0.22);
  shield.rotation.set(0, 0.18, 0);
  leftArm.add(shield);
  parts.shield = shield;

  // Weapon on rightArm
  const weapon = buildWeapon(
    ctx,
    isDraconid ? 'greatsword' : isDread ? 'dread_sword' : isOrc ? 'mace' : 'halberd',
    isSentinel ? plateMat : trimMat,
    ctx.mat(0x2d241f, { roughness: 0.8 }),
    trimMat,
    glowMat,
  );
  weapon.position.set(-0.02, -0.33, 0.18);
  weapon.rotation.set(Math.PI * 0.32, 0, 0.10);
  rightArm.add(weapon);
  parts.weapon = weapon;

  // Basalt Sentinel gargoyle wings
  if (isSentinel) {
    const stoneMem = ctx.mat(0x242630, {
      metalness: 0.15,
      roughness: 0.82,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
    });
    const leftWing = buildWing(ctx, 1, {
      span: 0.72,
      height: 0.58,
      sweepBack: 0.38,
      boneMat: trimMat,
      membraneMat: stoneMem,
      style: 'stone',
    });
    leftWing.position.set(0.14, 0.36, -0.14);
    torso.add(leftWing);
    parts.leftWing = leftWing;

    const rightWing = buildWing(ctx, -1, {
      span: 0.72,
      height: 0.58,
      sweepBack: 0.38,
      boneMat: trimMat,
      membraneMat: stoneMem,
      style: 'stone',
    });
    rightWing.position.set(-0.14, 0.36, -0.14);
    torso.add(rightWing);
    parts.rightWing = rightWing;
  }

  return isSentinel ? 1.38 : 1.36;
}

function buildQuadrupedBody(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  opts: {
    furMat: THREE.Material;
    accentMat: THREE.Material;
    glowMat: THREE.Material;
    flameRidge?: boolean;
    scale: number;
  },
): THREE.Group {
  const s = opts.scale;
  const torso = new THREE.Group();
  torso.position.set(0, 0.44 * s, 0);
  model.add(torso);
  parts.torso = torso;

  // Barrel canine/warg torso oriented along +Z
  ctx.add(
    torso,
    makeTaperedTube(
      [[0, 0.02, -0.34 * s], [0, 0.04, 0], [0, 0.09, 0.28 * s]],
      0.13 * s,
      0.17 * s,
      10,
      8,
    ),
    opts.furMat,
  );

  // Dorsal mane / fiery flame ridge
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    ctx.add(
      torso,
      new THREE.ConeGeometry((opts.flameRidge ? 0.042 : 0.036) * s, (opts.flameRidge ? 0.16 : 0.11) * s, 5),
      opts.flameRidge ? opts.glowMat : opts.accentMat,
      {
        pos: [0, (0.20 - f * 0.06) * s, (0.26 - f * 0.56) * s],
        rot: [-0.62, 0, 0],
        cast: !opts.flameRidge,
      },
    );
  }

  // Head + ears + hinged jaw
  const head = new THREE.Group();
  head.position.set(0, 0.14 * s, 0.30 * s);
  torso.add(head);
  parts.head = head;

  ctx.add(head, new THREE.BoxGeometry(0.18 * s, 0.15 * s, 0.22 * s), opts.furMat, {
    pos: [0, 0.05 * s, 0.08 * s],
  });
  ctx.add(
    head,
    makeTaperedTube([[0, 0.05 * s, 0.16 * s], [0, 0.03 * s, 0.34 * s]], 0.07 * s, 0.04 * s, 6, 6),
    opts.furMat,
  );
  // Pointed ears
  for (const side of [-1, 1] as const) {
    ctx.add(head, new THREE.ConeGeometry(0.032 * s, 0.12 * s, 4), opts.furMat, {
      pos: [side * 0.07 * s, 0.15 * s, 0.02 * s],
      rot: [-0.25, 0, -side * 0.3],
    });
    ctx.add(head, new THREE.SphereGeometry(0.020 * s, 6, 6), opts.glowMat, {
      pos: [side * 0.065 * s, 0.08 * s, 0.17 * s],
      cast: false,
    });
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.00, 0.12 * s);
  head.add(jaw);
  parts.jaw = jaw;
  ctx.add(
    jaw,
    makeTaperedTube([[0, 0, 0], [0, -0.02 * s, 0.21 * s]], 0.052 * s, 0.026 * s, 5, 5),
    opts.furMat,
  );

  // 4 articulated legs
  const legs: THREE.Object3D[] = [];
  const legOffsets: [number, number, number][] = [
    [0.13 * s, -0.02, 0.24 * s],
    [-0.13 * s, -0.02, 0.24 * s],
    [0.14 * s, -0.03, -0.24 * s],
    [-0.14 * s, -0.03, -0.24 * s],
  ];
  for (const [lx, ly, lz] of legOffsets) {
    const leg = new THREE.Group();
    leg.position.set(lx, ly, lz);
    torso.add(leg);
    ctx.add(
      leg,
      makeTaperedTube([[0, 0, 0], [0, -0.22 * s, lz > 0 ? 0.03 : -0.05], [0, -0.42 * s, 0.03]], 0.062 * s, 0.034 * s, 7, 6),
      opts.furMat,
    );
    ctx.add(leg, new THREE.BoxGeometry(0.075 * s, 0.05 * s, 0.11 * s), opts.accentMat, {
      pos: [0, -0.40 * s, 0.06 * s],
    });
    legs.push(leg);
  }
  parts.legs = legs;

  // Tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.06 * s, -0.34 * s);
  torso.add(tail);
  parts.tail = tail;
  ctx.add(
    tail,
    makeTaperedTube([[0, 0, 0], [0, 0.04 * s, -0.18 * s], [0, 0.14 * s, -0.34 * s]], 0.046 * s, 0.015 * s, 8, 6),
    opts.flameRidge ? opts.glowMat : opts.furMat,
    { cast: !opts.flameRidge },
  );

  return torso;
}

function buildHound(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
): number {
  const furMat = ctx.mat(0x28181a, { metalness: 0.15, roughness: 0.62 });
  const accentMat = ctx.mat(0x6b1d1d, { metalness: 0.25, roughness: 0.50 });
  const glowMat = ctx.glow(0xff6b1a, 0xff4500, 2.35, { flash: false });
  buildQuadrupedBody(ctx, model, parts, { furMat, accentMat, glowMat, flameRidge: true, scale: 1.05 });
  return 0.96;
}

function buildRider(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
): number {
  const wargFur = ctx.mat(0x322b26, { metalness: 0.04, roughness: 0.88 });
  const wargMane = ctx.mat(0x1f1916, { metalness: 0.05, roughness: 0.92 });
  const eyeGlow = ctx.glow(0xf59e0b, 0xf59e0b, 2.0, { flash: false });
  const torso = buildQuadrupedBody(ctx, model, parts, {
    furMat: wargFur,
    accentMat: wargMane,
    glowMat: eyeGlow,
    flameRidge: false,
    scale: 1.08,
  });

  // Leather war-saddle & goblin lancer atop the warg
  const leatherMat = ctx.mat(0x523424, { roughness: 0.82 });
  const skinMat = ctx.mat(0x506a30, { roughness: 0.68 });
  const ironMat = ctx.mat(0x525864, { metalness: 0.72, roughness: 0.36 });
  ctx.add(torso, new THREE.BoxGeometry(0.28, 0.08, 0.26), leatherMat, { pos: [0, 0.18, -0.02] });

  const rider = new THREE.Group();
  rider.position.set(0, 0.22, -0.02);
  torso.add(rider);

  ctx.add(rider, new THREE.CylinderGeometry(0.11, 0.095, 0.28, 7), leatherMat, { pos: [0, 0.14, 0] });
  ctx.add(rider, makeCapeGeometry(0.16, 0.22, 0.30, 0.18), ctx.mat(0x991b1b, { side: THREE.DoubleSide }), {
    pos: [0, 0.26, -0.09],
  });

  // Goblin head with pointed ears & spiked iron helm
  ctx.add(rider, new THREE.SphereGeometry(0.095, 8, 7), skinMat, { pos: [0, 0.35, 0.04] });
  ctx.add(rider, new THREE.ConeGeometry(0.11, 0.14, 7), ironMat, { pos: [0, 0.43, 0.02] });
  for (const s of [-1, 1] as const) {
    ctx.add(rider, new THREE.ConeGeometry(0.022, 0.10, 4), skinMat, {
      pos: [s * 0.11, 0.35, 0.02],
      rot: [0, 0, -s * 1.2],
    });
  }

  const leftArm = new THREE.Group();
  leftArm.position.set(0.14, 0.24, 0.02);
  rider.add(leftArm);
  parts.leftArm = leftArm;
  ctx.add(leftArm, new THREE.CylinderGeometry(0.032, 0.026, 0.22, 6), skinMat, {
    pos: [0.02, -0.06, 0.08],
    rot: [1.0, 0, 0],
  });
  const buckler = buildShield(ctx, 'buckler', 0.24, 0.24, leatherMat, ironMat);
  buckler.position.set(0.05, -0.08, 0.19);
  leftArm.add(buckler);
  parts.shield = buckler;

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.14, 0.24, 0.02);
  rider.add(rightArm);
  parts.rightArm = rightArm;
  ctx.add(rightArm, new THREE.CylinderGeometry(0.032, 0.026, 0.24, 6), skinMat, {
    pos: [-0.02, 0.02, 0.08],
    rot: [1.2, 0, 0],
  });
  const spear = buildWeapon(ctx, 'spear', ironMat, leatherMat, ironMat);
  spear.position.set(-0.02, 0.04, 0.16);
  spear.rotation.set(Math.PI * 0.42, 0, 0);
  rightArm.add(spear);
  parts.weapon = spear;

  return 1.24;
}

function buildArcher(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  unitId: string,
): number {
  const isEmber = unitId === 'ember_archer';
  const isCrossbow = unitId === 'crypt_arbalest';
  const isSlinger = unitId === 'goblin_slinger';

  const garbMat = isEmber
    ? ctx.mat(0x881f1f, { metalness: 0.28, roughness: 0.48 })
    : isCrossbow
      ? ctx.mat(0x2a2638, { metalness: 0.30, roughness: 0.62 })
      : ctx.mat(0x4e6632, { metalness: 0.05, roughness: 0.68 });

  const accentMat = isEmber
    ? ctx.mat(0xc99c42, { metalness: 0.80, roughness: 0.28 })
    : isCrossbow
      ? ctx.mat(0xd8ceb8, { metalness: 0.06, roughness: 0.68 })
      : ctx.mat(0x5b3a29, { metalness: 0.08, roughness: 0.82 });

  const glowColor = isEmber ? 0xff6b1a : isCrossbow ? 0xa78bfa : 0xf59e0b;
  const glowMat = ctx.glow(glowColor, glowColor, 2.25, { flash: false });

  const hScale = isSlinger ? 0.84 : 1.0;

  // Legs
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.10 * hScale, 0.40 * hScale, 0);
    model.add(leg);
    ctx.add(
      leg,
      makeTaperedTube([[0, 0, 0], [0, -0.40 * hScale, 0]], 0.055 * hScale, 0.042 * hScale, 6, 6),
      isSlinger ? garbMat : accentMat,
    );
    legs.push(leg);
  }
  parts.legs = legs;

  const torso = new THREE.Group();
  torso.position.set(0, 0.42 * hScale, 0);
  model.add(torso);
  parts.torso = torso;

  ctx.add(torso, new THREE.CylinderGeometry(0.16 * hScale, 0.12 * hScale, 0.40 * hScale, 8), garbMat, {
    pos: [0, 0.21 * hScale, 0],
  });

  if (isEmber) {
    ctx.add(
      torso,
      makeCapeGeometry(0.24, 0.34, 0.56, 0.18),
      ctx.mat(0x5f1515, { side: THREE.DoubleSide }),
      { pos: [0, 0.39, -0.11] },
    );
    // Quiver with glowing ember arrow tips
    ctx.add(torso, new THREE.CylinderGeometry(0.052, 0.042, 0.30, 7), ctx.mat(0x4a2e1e, { roughness: 0.8 }), {
      pos: [0.09, 0.32, -0.16],
      rot: [0.22, 0, -0.42],
    });
    for (let i = -1; i <= 1; i++) {
      ctx.add(torso, new THREE.ConeGeometry(0.015, 0.06, 4), glowMat, {
        pos: [0.14 + i * 0.02, 0.48, -0.14],
        cast: false,
      });
    }
  } else if (isCrossbow) {
    ctx.add(
      torso,
      makeCapeGeometry(0.26, 0.40, 0.62, 0.18),
      ctx.mat(0x1f1c2b, { side: THREE.DoubleSide }),
      { pos: [0, 0.39, -0.11] },
    );
  } else {
    // Leather sling strap + sulfur pouch
    ctx.add(torso, new THREE.BoxGeometry(0.14, 0.12, 0.09), accentMat, { pos: [0.12, 0.04, 0.06] });
  }

  // Head + hood/ears
  const head = new THREE.Group();
  head.position.set(0, 0.45 * hScale, 0.02);
  torso.add(head);
  parts.head = head;

  if (isSlinger) {
    ctx.add(head, new THREE.SphereGeometry(0.105, 8, 7), garbMat, { pos: [0, 0.09, 0] });
    ctx.add(head, new THREE.ConeGeometry(0.12, 0.15, 7), accentMat, { pos: [0, 0.15, -0.02], rot: [-0.25, 0, 0] });
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.ConeGeometry(0.024, 0.11, 4), garbMat, {
        pos: [s * 0.12, 0.09, 0.01],
        rot: [0, 0, -s * 1.25],
      });
    }
  } else {
    ctx.add(head, new THREE.SphereGeometry(0.095, 8, 8), isCrossbow ? accentMat : ctx.mat(0xd7a889, { roughness: 0.62 }), {
      pos: [0, 0.09, 0.02],
    });
    // Pointed swept hood
    ctx.add(head, new THREE.ConeGeometry(0.13, 0.24, 8), garbMat, {
      pos: [0, 0.13, -0.02],
      rot: [-0.45, 0, 0],
    });
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.SphereGeometry(0.016, 6, 6), glowMat, {
        pos: [s * 0.036, 0.10, 0.105],
        cast: false,
      });
    }
  }

  const leftArm = new THREE.Group();
  leftArm.position.set(0.20 * hScale, 0.34 * hScale, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.20 * hScale, 0.34 * hScale, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
    ctx.add(
      grp,
      makeTaperedTube([[0, 0, 0], [s * 0.02, -0.14 * hScale, 0.10], [0, -0.16 * hScale, 0.26 * hScale]], 0.044 * hScale, 0.035 * hScale, 6, 6),
      garbMat,
    );
  }

  if (isEmber) {
    const bow = buildWeapon(ctx, 'recurve_bow', accentMat, ctx.mat(0x4b2f1f, { roughness: 0.72 }), accentMat, glowMat);
    bow.position.set(0.02, -0.16, 0.28);
    leftArm.add(bow);
    parts.weapon = bow;
  } else if (isCrossbow) {
    const xbow = buildWeapon(
      ctx,
      'crossbow',
      ctx.mat(0x3a3f4a, { metalness: 0.80, roughness: 0.30 }),
      ctx.mat(0x2a1f1d, { roughness: 0.82 }),
      accentMat,
      glowMat,
    );
    xbow.position.set(-0.02, -0.14, 0.22);
    rightArm.add(xbow);
    parts.weapon = xbow;
  } else {
    rightArm.rotation.x = -0.95;
    const sling = buildWeapon(ctx, 'sling', accentMat, accentMat, accentMat, glowMat);
    sling.position.set(0, -0.14, 0.24);
    rightArm.add(sling);
    parts.weapon = sling;
  }

  return isSlinger ? 0.96 : 1.18;
}

function buildCaster(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  unitId: string,
): number {
  const isPriestess = unitId === 'flame_priestess';
  const isShaman = unitId === 'blood_shaman';
  const isSuccubus = unitId === 'brimstone_succubus';

  const robeMat = isPriestess
    ? ctx.mat(0x991b1b, { metalness: 0.25, roughness: 0.50 })
    : isShaman
      ? ctx.mat(0x3b2d22, { metalness: 0.08, roughness: 0.86 })
      : ctx.mat(0x4c0519, { metalness: 0.36, roughness: 0.42 });

  const accentMat = isPriestess
    ? ctx.mat(0xd9ae4f, { metalness: 0.88, roughness: 0.22 })
    : isShaman
      ? ctx.mat(0xd6cbb8, { metalness: 0.06, roughness: 0.68 })
      : ctx.mat(0xb8893c, { metalness: 0.84, roughness: 0.26 });

  const glowColor = isPriestess ? 0xfbbf24 : isShaman ? 0xef4444 : 0xfb7185;
  const glowMat = ctx.glow(glowColor, glowColor, 2.35, { flash: false });

  const torso = new THREE.Group();
  torso.position.set(0, isPriestess ? 0.52 : 0.46, 0);
  model.add(torso);
  parts.torso = torso;

  if (isPriestess) {
    // Flowing levitating ceremonial robe skirt
    ctx.add(torso, new THREE.CylinderGeometry(0.14, 0.28, 0.64, 10), robeMat, {
      pos: [0, -0.06, 0],
    });
    ctx.add(torso, new THREE.TorusGeometry(0.27, 0.024, 6, 16), accentMat, {
      pos: [0, -0.37, 0],
      rot: [Math.PI / 2, 0, 0],
    });
    // Sculpted gold chest mantle
    ctx.add(torso, new THREE.CylinderGeometry(0.18, 0.14, 0.22, 8), accentMat, { pos: [0, 0.22, 0] });
  } else if (isShaman) {
    ctx.add(torso, new THREE.CylinderGeometry(0.20, 0.24, 0.54, 8), robeMat, { pos: [0, 0.02, 0] });
    // Bone necklace mantle
    ctx.add(torso, new THREE.TorusGeometry(0.19, 0.032, 6, 10), accentMat, {
      pos: [0, 0.24, 0.02],
      rot: [Math.PI / 2 + 0.18, 0, 0],
    });
  } else {
    // Brimstone succubus sleek armor & legs
    for (const s of [-1, 1] as const) {
      ctx.add(
        model,
        makeTaperedTube([[s * 0.09, 0.44, 0], [s * 0.09, 0, 0.02]], 0.056, 0.038, 7, 6),
        ctx.mat(0x5f1526, { roughness: 0.48 }),
      );
    }
    ctx.add(torso, new THREE.CylinderGeometry(0.15, 0.10, 0.36, 8), robeMat, { pos: [0, 0.16, 0] });
    ctx.add(torso, new THREE.TorusGeometry(0.13, 0.022, 6, 12), accentMat, {
      pos: [0, 0.26, 0],
      rot: [Math.PI / 2, 0, 0],
    });
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, isSuccubus ? 0.39 : 0.36, 0.02);
  torso.add(head);
  parts.head = head;

  if (isPriestess) {
    ctx.add(head, new THREE.SphereGeometry(0.10, 10, 8), ctx.mat(0xdeb396, { roughness: 0.56 }), { pos: [0, 0.10, 0] });
    // Radiant golden sun-halo crown behind head
    ctx.add(head, new THREE.TorusGeometry(0.19, 0.018, 6, 16), accentMat, { pos: [0, 0.15, -0.09] });
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * Math.PI * 1.15;
      ctx.add(head, new THREE.ConeGeometry(0.018, 0.11, 4), accentMat, {
        pos: [Math.sin(a) * 0.23, 0.15 + Math.cos(a) * 0.23, -0.09],
        rot: [0, 0, -a],
      });
    }
    ctx.add(head, new THREE.SphereGeometry(0.018, 6, 6), glowMat, { pos: [0.036, 0.11, 0.09], cast: false });
    ctx.add(head, new THREE.SphereGeometry(0.018, 6, 6), glowMat, { pos: [-0.036, 0.11, 0.09], cast: false });
  } else if (isShaman) {
    // Horned tribal skull mask + red feathers
    ctx.add(head, new THREE.SphereGeometry(0.11, 8, 8), accentMat, { pos: [0, 0.10, 0.02] });
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube([[s * 0.08, 0.14, 0], [s * 0.18, 0.24, -0.06], [s * 0.16, 0.34, 0.02]], 0.024, 0.008, 7, 5),
        accentMat,
      );
      ctx.add(head, new THREE.SphereGeometry(0.022, 6, 6), glowMat, {
        pos: [s * 0.04, 0.10, 0.11],
        cast: false,
      });
    }
    for (let i = -2; i <= 2; i++) {
      ctx.add(head, new THREE.ConeGeometry(0.026, 0.20, 4), ctx.mat(0x991b1b, { roughness: 0.72 }), {
        pos: [i * 0.045, 0.24, -0.09],
        rot: [-0.55, 0, -i * 0.25],
      });
    }
  } else {
    // Succubus horned diadem
    ctx.add(head, new THREE.SphereGeometry(0.095, 10, 8), ctx.mat(0x9e3046, { roughness: 0.45 }), { pos: [0, 0.10, 0] });
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube([[s * 0.06, 0.17, 0], [s * 0.14, 0.27, -0.06], [s * 0.11, 0.36, -0.02]], 0.022, 0.006, 7, 5),
        accentMat,
      );
      ctx.add(head, new THREE.SphereGeometry(0.018, 6, 6), glowMat, {
        pos: [s * 0.036, 0.11, 0.088],
        cast: false,
      });
    }
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(0.20, 0.28, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.20, 0.28, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
    ctx.add(
      grp,
      makeTaperedTube([[0, 0, 0], [s * 0.04, -0.15, 0.08], [s * 0.02, -0.16, 0.24]], 0.042, 0.032, 6, 6),
      isSuccubus ? ctx.mat(0x882438, { roughness: 0.48 }) : robeMat,
    );
  }

  if (isPriestess) {
    const staff = buildWeapon(ctx, 'staff_sun', accentMat, accentMat, accentMat, glowMat);
    staff.position.set(-0.02, -0.14, 0.26);
    staff.rotation.set(0.18, 0, 0);
    rightArm.add(staff);
    parts.weapon = staff;
    ctx.add(leftArm, new THREE.OctahedronGeometry(0.056, 0), glowMat, { pos: [0.02, -0.10, 0.28], cast: false });
  } else if (isShaman) {
    const totem = buildWeapon(ctx, 'staff_totem', accentMat, ctx.mat(0x4a3321, { roughness: 0.85 }), accentMat, glowMat);
    totem.position.set(-0.02, -0.16, 0.26);
    totem.rotation.set(0.16, 0, 0);
    rightArm.add(totem);
    parts.weapon = totem;
    ctx.add(leftArm, new THREE.OctahedronGeometry(0.052, 0), glowMat, { pos: [0.02, -0.12, 0.27], cast: false });
  } else {
    const whip = buildWeapon(ctx, 'lava_whip', accentMat, robeMat, accentMat, glowMat);
    whip.position.set(-0.02, -0.16, 0.24);
    rightArm.add(whip);
    parts.weapon = whip;
    ctx.add(leftArm, new THREE.SphereGeometry(0.068, 10, 8), glowMat, { pos: [0.02, -0.06, 0.26], cast: false });

    const wingMem = ctx.mat(0x4c0519, {
      emissive: 0xe11d48,
      emissiveIntensity: 0.50,
      side: THREE.DoubleSide,
    });
    const leftWing = buildWing(ctx, 1, {
      span: 0.62,
      height: 0.52,
      sweepBack: 0.34,
      boneMat: accentMat,
      membraneMat: wingMem,
      style: 'dragon',
    });
    leftWing.position.set(0.10, 0.28, -0.10);
    torso.add(leftWing);
    parts.leftWing = leftWing;

    const rightWing = buildWing(ctx, -1, {
      span: 0.62,
      height: 0.52,
      sweepBack: 0.34,
      boneMat: accentMat,
      membraneMat: wingMem,
      style: 'dragon',
    });
    rightWing.position.set(-0.10, 0.28, -0.10);
    torso.add(rightWing);
    parts.rightWing = rightWing;
  }

  // Orbiting arcane motes on Tier 5 casters
  if (isPriestess || isShaman) {
    const aura = new THREE.Group();
    populateAuraMotes(ctx, aura, 6, 0.44, 0.78, 0.22, glowColor, 0.042, 'crystal');
    model.add(aura);
    parts.auraGroup = aura;
  }

  return isSuccubus ? 1.24 : 1.48;
}

function buildInfantry(
  ctx: BuildContext,
  model: THREE.Group,
  parts: CreatureRigParts,
  unitId: string,
): number {
  const isKobold = unitId === 'kobold_lancer';
  const isGoblin = unitId === 'goblin_raider';
  const isOrc = unitId === 'orc_bruiser';
  const isSkeleton = unitId === 'ash_skeleton';
  const isImp = unitId === 'cinder_imp';

  if (isImp) {
    const impMat = ctx.mat(0x991b1b, { metalness: 0.16, roughness: 0.42 });
    const glowMat = ctx.glow(0xff6b1a, 0xff4500, 2.5, { flash: false });
    const wingMem = ctx.mat(0x271212, {
      emissive: 0xdc2626,
      emissiveIntensity: 0.65,
      side: THREE.DoubleSide,
    });

    const torso = new THREE.Group();
    torso.position.set(0, 0.46, 0);
    model.add(torso);
    parts.torso = torso;
    ctx.add(torso, new THREE.SphereGeometry(0.145, 8, 8), impMat, { scale: [0.95, 1.22, 0.85] });

    const head = new THREE.Group();
    head.position.set(0, 0.20, 0.04);
    torso.add(head);
    parts.head = head;
    ctx.add(head, new THREE.SphereGeometry(0.125, 9, 8), impMat, { pos: [0, 0.07, 0] });
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.ConeGeometry(0.026, 0.13, 5), ctx.mat(0x231815, { roughness: 0.6 }), {
        pos: [s * 0.08, 0.17, -0.02],
        rot: [-0.25, 0, -s * 0.45],
      });
      ctx.add(head, new THREE.SphereGeometry(0.022, 6, 6), glowMat, {
        pos: [s * 0.045, 0.08, 0.11],
        cast: false,
      });
    }

    // Flame arms clutching embers
    const leftArm = new THREE.Group();
    leftArm.position.set(0.15, 0.06, 0.02);
    torso.add(leftArm);
    parts.leftArm = leftArm;
    ctx.add(leftArm, new THREE.CylinderGeometry(0.032, 0.024, 0.20, 6), impMat, {
      pos: [0.02, -0.05, 0.08],
      rot: [1.1, 0, 0],
    });
    ctx.add(leftArm, new THREE.SphereGeometry(0.056, 8, 8), glowMat, { pos: [0.02, -0.07, 0.19], cast: false });

    const rightArm = new THREE.Group();
    rightArm.position.set(-0.15, 0.06, 0.02);
    torso.add(rightArm);
    parts.rightArm = rightArm;
    ctx.add(rightArm, new THREE.CylinderGeometry(0.032, 0.024, 0.20, 6), impMat, {
      pos: [-0.02, -0.05, 0.08],
      rot: [1.1, 0, 0],
    });
    ctx.add(rightArm, new THREE.SphereGeometry(0.056, 8, 8), glowMat, { pos: [-0.02, -0.07, 0.19], cast: false });

    const legs: THREE.Object3D[] = [];
    for (const s of [-1, 1] as const) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.07, -0.14, 0);
      torso.add(leg);
      ctx.add(leg, makeTaperedTube([[0, 0, 0], [0, -0.18, 0.05]], 0.04, 0.022, 5, 5), impMat);
      legs.push(leg);
    }
    parts.legs = legs;

    const leftWing = buildWing(ctx, 1, {
      span: 0.48,
      height: 0.40,
      sweepBack: 0.28,
      boneMat: impMat,
      membraneMat: wingMem,
      style: 'imp',
    });
    leftWing.position.set(0.08, 0.08, -0.10);
    torso.add(leftWing);
    parts.leftWing = leftWing;

    const rightWing = buildWing(ctx, -1, {
      span: 0.48,
      height: 0.40,
      sweepBack: 0.28,
      boneMat: impMat,
      membraneMat: wingMem,
      style: 'imp',
    });
    rightWing.position.set(-0.08, 0.08, -0.10);
    torso.add(rightWing);
    parts.rightWing = rightWing;

    const tail = new THREE.Group();
    tail.position.set(0, -0.10, -0.11);
    torso.add(tail);
    parts.tail = tail;
    ctx.add(tail, makeTaperedTube([[0, 0, 0], [0.02, -0.06, -0.16], [0, 0.04, -0.32]], 0.028, 0.010, 8, 5), impMat);
    ctx.add(tail, new THREE.ConeGeometry(0.036, 0.10, 4), glowMat, {
      pos: [0, 0.04, -0.34],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
    });

    return 0.92;
  }

  const bodyColor = isKobold
    ? 0xa33a24
    : isSkeleton
      ? 0xd8ceb8
      : isOrc
        ? 0x3f5429
        : 0x4e6632;
  const bodyMat = ctx.mat(bodyColor, {
    metalness: isKobold ? 0.22 : 0.06,
    roughness: isKobold ? 0.44 : 0.70,
  });
  const ironMat = ctx.mat(isKobold ? 0x997036 : 0x484d57, { metalness: 0.74, roughness: 0.36 });
  const leatherMat = ctx.mat(0x4a3122, { roughness: 0.84 });
  const glowMat = ctx.glow(isSkeleton ? 0xa78bfa : 0xf59e0b, isSkeleton ? 0x7c3aed : 0xd97706, 2.2, { flash: false });

  const hScale = isOrc ? 1.12 : isKobold || isGoblin ? 0.88 : 0.98;
  const legH = 0.38 * hScale;

  // Legs
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.10 * hScale, legH, 0);
    model.add(leg);
    ctx.add(
      leg,
      makeTaperedTube(
        [[0, 0, 0], [0, -legH, 0.01]],
        (isSkeleton ? 0.028 : isOrc ? 0.072 : 0.052) * hScale,
        (isSkeleton ? 0.022 : isOrc ? 0.058 : 0.042) * hScale,
        6,
        6,
      ),
      bodyMat,
    );
    legs.push(leg);
  }
  parts.legs = legs;

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, legH + 0.02, 0);
  model.add(torso);
  parts.torso = torso;

  if (isSkeleton) {
    // Pale spine + arched ivory ribs + faint glowing violet soul core inside
    ctx.add(torso, new THREE.CylinderGeometry(0.026, 0.026, 0.38, 6), bodyMat, { pos: [0, 0.19, -0.02] });
    for (let i = 0; i < 4; i++) {
      ctx.add(
        torso,
        new THREE.TorusGeometry(0.115 - Math.abs(i - 1.5) * 0.012, 0.017, 5, 10, Math.PI * 1.4),
        bodyMat,
        { pos: [0, 0.13 + i * 0.068, 0.02], rot: [Math.PI / 2, 0, Math.PI * 0.8] },
      );
    }
    ctx.add(torso, new THREE.OctahedronGeometry(0.048, 0), glowMat, {
      pos: [0, 0.22, 0.02],
      cast: false,
    });
    ctx.add(torso, new THREE.BoxGeometry(0.20, 0.07, 0.10), bodyMat, { pos: [0, 0.01, 0] });
  } else {
    ctx.add(
      torso,
      new THREE.CylinderGeometry(
        (isOrc ? 0.22 : 0.15) * hScale,
        (isOrc ? 0.14 : 0.11) * hScale,
        0.38 * hScale,
        8,
      ),
      isOrc ? bodyMat : isKobold ? bodyMat : leatherMat,
      { pos: [0, 0.19 * hScale, 0], scale: [1.1, 1, 0.82] },
    );
    ctx.add(torso, new THREE.BoxGeometry(0.22 * hScale, 0.06, 0.16 * hScale), ironMat, { pos: [0, 0.08 * hScale, 0] });
    if (isKobold) {
      const tail = new THREE.Group();
      tail.position.set(0, 0.06, -0.11);
      torso.add(tail);
      parts.tail = tail;
      ctx.add(
        tail,
        makeTaperedTube([[0, 0, 0], [0, -0.05, -0.22], [0.02, -0.01, -0.38]], 0.048, 0.012, 8, 6),
        bodyMat,
      );
    }
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.42 * hScale, 0.02);
  torso.add(head);
  parts.head = head;

  if (isKobold) {
    ctx.add(head, new THREE.SphereGeometry(0.095, 8, 7), bodyMat, { pos: [0, 0.07, 0] });
    ctx.add(head, makeTaperedTube([[0, 0.06, 0.06], [0, 0.05, 0.20]], 0.052, 0.028, 5, 5), bodyMat);
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.ConeGeometry(0.020, 0.11, 4), ctx.mat(0xd8ceb8, { roughness: 0.6 }), {
        pos: [s * 0.05, 0.14, -0.05],
        rot: [-0.65, 0, -s * 0.3],
      });
      ctx.add(head, new THREE.SphereGeometry(0.016, 5, 5), glowMat, {
        pos: [s * 0.045, 0.08, 0.10],
        cast: false,
      });
    }
  } else if (isSkeleton) {
    ctx.add(head, new THREE.SphereGeometry(0.095, 9, 8), bodyMat, { pos: [0, 0.09, 0] });
    ctx.add(head, new THREE.BoxGeometry(0.09, 0.065, 0.08), bodyMat, { pos: [0, 0.02, 0.04] });
    ctx.add(head, new THREE.CylinderGeometry(0.102, 0.108, 0.065, 8), ironMat, { pos: [0, 0.14, 0] });
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.SphereGeometry(0.020, 6, 6), glowMat, {
        pos: [s * 0.036, 0.095, 0.088],
        cast: false,
      });
    }
  } else {
    ctx.add(head, new THREE.SphereGeometry(isOrc ? 0.115 : 0.098, 8, 7), bodyMat, { pos: [0, 0.09, 0] });
    if (isGoblin) {
      for (const s of [-1, 1] as const) {
        ctx.add(head, new THREE.ConeGeometry(0.024, 0.12, 4), bodyMat, {
          pos: [s * 0.12, 0.10, 0.0],
          rot: [0, 0, -s * 1.25],
        });
      }
      ctx.add(head, new THREE.ConeGeometry(0.10, 0.11, 6), ironMat, { pos: [0, 0.16, 0] });
    } else if (isOrc) {
      ctx.add(head, new THREE.ConeGeometry(0.030, 0.16, 5), ctx.mat(0x1f1916, { roughness: 0.9 }), {
        pos: [0, 0.22, -0.05],
        rot: [-0.45, 0, 0],
      });
      for (const s of [-1, 1] as const) {
        ctx.add(head, new THREE.ConeGeometry(0.016, 0.065, 4), ctx.mat(0xd8ceb8, { roughness: 0.6 }), {
          pos: [s * 0.05, 0.04, 0.11],
        });
      }
    }
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set((isOrc ? 0.24 : 0.19) * hScale, 0.32 * hScale, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;
  const rightArm = new THREE.Group();
  rightArm.position.set(-(isOrc ? 0.24 : 0.19) * hScale, 0.32 * hScale, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
    ctx.add(
      grp,
      makeTaperedTube(
        [[0, 0, 0], [s * 0.02, -0.17 * hScale, 0.05], [s * 0.02, -0.26 * hScale, 0.15]],
        (isSkeleton ? 0.026 : isOrc ? 0.062 : 0.044) * hScale,
        (isSkeleton ? 0.020 : isOrc ? 0.050 : 0.034) * hScale,
        6,
        6,
      ),
      bodyMat,
    );
  }

  const shield = buildShield(
    ctx,
    isKobold || isGoblin ? 'buckler' : 'round',
    isOrc ? 0.34 : 0.28,
    isOrc ? 0.34 : 0.28,
    isOrc || isGoblin ? leatherMat : ironMat,
    ironMat,
    isKobold ? ironMat : undefined,
  );
  shield.position.set(0.05, -0.22 * hScale, 0.19);
  leftArm.add(shield);
  parts.shield = shield;

  const weapon = buildWeapon(
    ctx,
    isKobold || isSkeleton ? 'spear' : 'axe',
    isKobold ? ctx.mat(0x1f1f26, { metalness: 0.7, roughness: 0.25 }) : ironMat,
    leatherMat,
    ironMat,
  );
  weapon.position.set(-0.02, -0.25 * hScale, 0.17);
  weapon.rotation.set(isKobold || isSkeleton ? Math.PI * 0.42 : Math.PI * 0.30, 0, 0.08);
  rightArm.add(weapon);
  parts.weapon = weapon;

  return isOrc ? 1.18 : isSkeleton ? 1.08 : 0.96;
}

/* -------------------------------------------------------------------------- */
/*  Public Factory                                                            */
/* -------------------------------------------------------------------------- */

export function buildCreatureFigurine(
  unit: CombatUnit,
  def: UnitDefinition,
): CreatureFigurineRig {
  const ctx = new BuildContext();
  const root = new THREE.Group();
  root.name = `figurine_${unit.uid}`;

  const modelGroup = new THREE.Group();
  modelGroup.name = `model_${def.id}`;
  root.add(modelGroup);

  const { baseMesh, activeRing, inspectRing, baseHeight, baseRadius } =
    buildPedestalAndRings(ctx, root, unit, def);

  const parts: CreatureRigParts = {};
  const archetype = getArchetype(def.id);
  const flying = Boolean(unit.flying || def.flying);
  const isBoss = Boolean(unit.isBossUnit || def.isBossUnit);
  const tierScale = getTierScale(def.tier, isBoss);

  let localHeight = 1.15;
  switch (archetype) {
    case 'dragon':
      localHeight = buildDragon(ctx, modelGroup, parts, def.id);
      break;
    case 'titan':
      localHeight = buildTitan(ctx, modelGroup, parts, def.id);
      break;
    case 'knight':
      localHeight = buildKnight(ctx, modelGroup, parts, def.id);
      break;
    case 'rider':
      localHeight = buildRider(ctx, modelGroup, parts);
      break;
    case 'hound':
      localHeight = buildHound(ctx, modelGroup, parts);
      break;
    case 'archer':
      localHeight = buildArcher(ctx, modelGroup, parts, def.id);
      break;
    case 'caster':
      localHeight = buildCaster(ctx, modelGroup, parts, def.id);
      break;
    case 'infantry':
      localHeight = buildInfantry(ctx, modelGroup, parts, def.id);
      break;
  }

  const modelScale = tierScale * 1.45;
  modelGroup.scale.setScalar(modelScale);
  modelGroup.position.y = baseHeight;

  const hoverClearance = flying
    ? archetype === 'dragon'
      ? def.tier >= 6
        ? 0.20
        : 0.14
      : archetype === 'titan'
        ? 0.18
        : archetype === 'knight'
          ? 0.14
          : 0.12
    : 0;

  const scaledHeight = localHeight * modelScale;
  const badgeAnchorY = baseHeight + scaledHeight + hoverClearance + 0.30;

  // Invisible raycast cylinder covering full figurine height for crisp mouse/touch selection
  const hitHeight = Math.max(1.15, baseHeight + scaledHeight + hoverClearance + 0.12);
  const hitRadius = Math.min(0.84, Math.max(baseRadius * 1.12, 0.58));
  const hitBoxMat = ctx.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitBox = ctx.add(
    root,
    new THREE.CylinderGeometry(hitRadius, hitRadius, hitHeight, 10),
    hitBoxMat,
    {
      pos: [0, hitHeight / 2, 0],
      cast: false,
      receive: false,
      name: `hitBox_${unit.uid}`,
    },
  );
  hitBox.userData.unitUid = unit.uid;

  return {
    root,
    modelGroup,
    baseMesh,
    activeRing,
    inspectRing,
    hitBox,
    hitFlashMaterials: ctx.hitFlashMaterials,
    baseEmissiveColors: ctx.baseEmissiveColors,
    parts,
    archetype,
    baseHeight,
    badgeAnchorY,
    flying,
    tier: def.tier,
    dispose() {
      ctx.dispose();
    },
  };
}
