import * as THREE from 'three';
import type { CombatUnit, UnitDefinition } from '../../types/game';
import { getCreatureTextureSet, type CreatureTexKind } from './creatureTextures';

export interface MatOpts {
  metalness?: number;
  roughness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  flatShading?: boolean;
  flash?: boolean;
  tex?: CreatureTexKind;
  bumpScale?: number;
  texRepeat?: [number, number];
}

export interface MeshOpts {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number] | number;
  cast?: boolean;
  receive?: boolean;
  name?: string;
}

export class BuildContext {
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
    const texSet = opts.tex ? getCreatureTextureSet(opts.tex) : null;
    const defaultBump =
      opts.tex === 'scales'
        ? 0.048
        : opts.tex === 'wing'
          ? 0.036
          : opts.tex === 'stoneBone'
            ? 0.042
            : opts.tex === 'hide'
              ? 0.034
              : opts.tex === 'cloth'
                ? 0.028
                : opts.tex === 'plate'
                  ? 0.022
                  : 0.025;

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
      map: texSet?.map ?? null,
      bumpMap: texSet?.bumpMap ?? null,
      bumpScale: texSet ? (opts.bumpScale ?? defaultBump) : 0,
    });

    if (texSet && opts.texRepeat) {
      // Share base image source via cloned repeat parameters without mutating global singleton
      const mMap = texSet.map.clone();
      mMap.repeat.set(opts.texRepeat[0], opts.texRepeat[1]);
      mMap.needsUpdate = true;
      const bMap = texSet.bumpMap.clone();
      bMap.repeat.set(opts.texRepeat[0], opts.texRepeat[1]);
      bMap.needsUpdate = true;
      m.map = mMap;
      m.bumpMap = bMap;
      m.userData.ownsTexClone = true;
    }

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
      roughness: opts.roughness ?? 0.24,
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
      // Only dispose cloned CanvasTextures with custom repeat — never dispose shared singletons!
      if (mat.userData?.ownsTexClone && mat instanceof THREE.MeshStandardMaterial) {
        mat.map?.dispose();
        mat.bumpMap?.dispose();
      }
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
export function makeTaperedTube(
  points: [number, number, number][],
  rStart: number,
  rEnd: number,
  tubularSegs = 16,
  radialSegs = 10,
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
      const r = Math.max(0.003, baseR * mult);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(
        center.x + r * (cos * n.x + sin * b.x),
        center.y + r * (cos * n.y + sin * b.y),
        center.z + r * (cos * n.z + sin * b.z),
      );
      uvs.push(t * 2, v);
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

  const startCenterIdx = positions.length / 3;
  const pStart = curve.getPointAt(0);
  positions.push(pStart.x, pStart.y, pStart.z);
  uvs.push(0, 0.5);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(startCenterIdx, j + 1, j);
  }

  const endCenterIdx = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  positions.push(pEnd.x, pEnd.y, pEnd.z);
  uvs.push(2, 0.5);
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
export function makeExtrudedBlade(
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
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anatomical torso using LatheGeometry (18 radial segs, 10 profile pts), gently oval in Z.
 */
export function makeSculptedTorso(opts: {
  height: number;
  hipR: number;
  waistR: number;
  chestR: number;
  shoulderR: number;
  neckR?: number;
  depthRatio?: number;
  radialSegs?: number;
}): THREE.BufferGeometry {
  const {
    height,
    hipR,
    waistR,
    chestR,
    shoulderR,
    neckR = waistR * 0.62,
    depthRatio = 0.74,
    radialSegs = 18,
  } = opts;

  const pts = [
    new THREE.Vector2(0.004, 0),
    new THREE.Vector2(hipR * 0.92, height * 0.04),
    new THREE.Vector2(hipR, height * 0.14),
    new THREE.Vector2(waistR, height * 0.30),
    new THREE.Vector2(waistR * 1.04, height * 0.44),
    new THREE.Vector2(chestR * 0.96, height * 0.60),
    new THREE.Vector2(chestR * 1.06, height * 0.74),
    new THREE.Vector2(shoulderR, height * 0.86),
    new THREE.Vector2(neckR * 1.15, height * 0.96),
    new THREE.Vector2(neckR, height),
  ];

  const geo = new THREE.LatheGeometry(pts, radialSegs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / Math.max(0.001, height), 0, 1);
    // Slight forward pectoral swell & subtle spine tuck on back
    const chestBulge = z > 0 && t > 0.55 && t < 0.85 ? 1.10 : 1.0;
    pos.setXYZ(i, x, y, z * depthRatio * chestBulge);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured curved breastplate + beveled belt + waist faulds/tassets.
 */
export function makeSculptedCuirass(
  ctx: BuildContext,
  width: number,
  height: number,
  depth: number,
  plateMat: THREE.Material,
  trimMat: THREE.Material,
  emblemMat?: THREE.Material,
  withTassets = true,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'cuirass';

  // Curved front breastplate shell (half-ellipsoid lathe arc)
  const plateGeo = new THREE.CylinderGeometry(
    width * 0.52,
    width * 0.36,
    height * 0.66,
    14,
    3,
    true,
    -Math.PI * 0.52,
    Math.PI * 1.04,
  );
  plateGeo.scale(1, 1, depth / Math.max(0.01, width));
  ctx.add(g, plateGeo, plateMat, { pos: [0, height * 0.62, 0.01] });

  // Center raised sternum ridge
  ctx.add(
    g,
    makeTaperedTube(
      [
        [0, height * 0.30, depth * 0.44],
        [0, height * 0.62, depth * 0.56],
        [0, height * 0.92, depth * 0.42],
      ],
      0.016,
      0.020,
      8,
      6,
    ),
    trimMat,
  );

  // Upper gorget collar rim
  ctx.add(
    g,
    new THREE.TorusGeometry(width * 0.40, 0.016, 8, 18),
    trimMat,
    {
      pos: [0, height * 0.93, 0],
      rot: [Math.PI / 2 + 0.14, 0, 0],
      scale: [1, depth / Math.max(0.01, width), 1],
    },
  );

  // Sculpted armored belt
  ctx.add(
    g,
    new THREE.CylinderGeometry(width * 0.38, width * 0.42, height * 0.16, 16),
    trimMat,
    {
      pos: [0, height * 0.24, 0],
      scale: [1, 1, (depth / Math.max(0.01, width)) * 1.05],
    },
  );
  // Front diamond buckle / soul gem
  ctx.add(
    g,
    new THREE.OctahedronGeometry(width * 0.12, 0),
    emblemMat ?? trimMat,
    {
      pos: [0, height * 0.24, depth * 0.44],
      scale: [0.95, 1.15, 0.48],
      cast: false,
    },
  );

  // Front emblem crest on chest
  if (emblemMat) {
    ctx.add(
      g,
      new THREE.OctahedronGeometry(width * 0.14, 0),
      emblemMat,
      {
        pos: [0, height * 0.66, depth * 0.52],
        scale: [0.85, 1.35, 0.42],
        cast: false,
      },
    );
  }

  // Layered waist faulds & side tassets
  if (withTassets) {
    for (const s of [-1, 1] as const) {
      const tassetPts: [number, number][] = [
        [-width * 0.20, 0],
        [width * 0.20, 0],
        [width * 0.18, -height * 0.32],
        [0, -height * 0.40],
        [-width * 0.18, -height * 0.32],
      ];
      ctx.add(g, makeExtrudedBlade(tassetPts, 0.018, 0.008), plateMat, {
        pos: [s * width * 0.26, height * 0.20, depth * 0.18],
        rot: [-0.14, s * 0.48, s * 0.12],
      });
    }
    // Center hanging tabard sash
    const tabPts: [number, number][] = [
      [-width * 0.16, 0],
      [width * 0.16, 0],
      [width * 0.14, -height * 0.46],
      [0, -height * 0.56],
      [-width * 0.14, -height * 0.46],
    ];
    ctx.add(g, makeExtrudedBlade(tabPts, 0.016, 0.006), plateMat, {
      pos: [0, height * 0.18, depth * 0.36],
      rot: [-0.08, 0, 0],
    });
  }

  return g;
}

/**
 * Layered curved overlapping shoulder lames with raised metallic trim rim.
 */
export function makeSculptedPauldron(
  ctx: BuildContext,
  radius: number,
  layers: number,
  plateMat: THREE.Material,
  trimMat: THREE.Material,
  side: 1 | -1,
  spikeMat?: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < layers; i++) {
    const f = i / Math.max(1, layers);
    const r = radius * (1 - f * 0.18);
    const domeGeo = new THREE.SphereGeometry(r, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.54);
    ctx.add(g, domeGeo, i === 0 ? plateMat : trimMat, {
      pos: [side * f * radius * 0.16, -f * radius * 0.34, 0],
      rot: [0, 0, -side * (0.42 + f * 0.18)],
      scale: [1.08, 0.88, 1.02],
    });
    ctx.add(
      g,
      new THREE.TorusGeometry(r * 0.96, 0.012, 6, 16),
      trimMat,
      {
        pos: [side * f * radius * 0.16, -f * radius * 0.34, 0],
        rot: [Math.PI / 2, -side * (0.42 + f * 0.18), 0],
        scale: [1.08, 1.02, 1],
      },
    );
  }
  if (spikeMat) {
    ctx.add(g, new THREE.ConeGeometry(radius * 0.22, radius * 1.15, 7), spikeMat, {
      pos: [side * radius * 0.38, radius * 0.72, 0],
      rot: [0, 0, -side * 0.58],
    });
    ctx.add(g, new THREE.ConeGeometry(radius * 0.14, radius * 0.72, 6), spikeMat, {
      pos: [side * radius * 0.16, radius * 0.78, -radius * 0.34],
      rot: [-0.45, 0, -side * 0.32],
    });
  }
  return g;
}

/**
 * Articulated two-segment anatomical leg with thigh, kneecap/poleyn, tapered greave, and contoured boot.
 */
export function makeSculptedLeg(
  ctx: BuildContext,
  opts: {
    length: number;
    thighR: number;
    shinR: number;
    thighMat: THREE.Material;
    greaveMat: THREE.Material;
    bootMat?: THREE.Material;
    kneeMat?: THREE.Material;
    side: 1 | -1;
    armored?: boolean;
  },
): THREE.Group {
  const {
    length,
    thighR,
    shinR,
    thighMat,
    greaveMat,
    bootMat = greaveMat,
    kneeMat = greaveMat,
    armored = true,
  } = opts;
  const leg = new THREE.Group();
  const kneeY = -length * 0.48;

  // Muscular thigh
  ctx.add(
    leg,
    makeTaperedTube(
      [
        [0, 0, 0],
        [0, kneeY * 0.52, 0.018],
        [0, kneeY, 0.022],
      ],
      thighR,
      shinR * 1.08,
      10,
      10,
      (t) => 1 + Math.sin(t * Math.PI) * 0.12,
    ),
    thighMat,
  );

  // Kneecap / poleyn
  ctx.add(
    leg,
    new THREE.SphereGeometry(shinR * (armored ? 1.16 : 0.96), 10, 8),
    kneeMat,
    { pos: [0, kneeY, 0.036], scale: [0.95, 1.0, 0.78] },
  );

  // Tapered shin / greave
  ctx.add(
    leg,
    makeTaperedTube(
      [
        [0, kneeY, 0.018],
        [0, kneeY * 1.48, -0.012],
        [0, -length + 0.03, 0.012],
      ],
      shinR * 1.08,
      shinR * 0.76,
      10,
      10,
      (t) => 1 + Math.sin(t * Math.PI) * 0.14,
    ),
    greaveMat,
  );

  // Contoured boot / sabaton
  const footLen = shinR * 3.1;
  ctx.add(
    leg,
    makeTaperedTube(
      [
        [0, -length + 0.036, -0.018],
        [0, -length + 0.034, footLen * 0.52],
        [0, -length + 0.022, footLen * 0.94],
      ],
      shinR * 0.88,
      shinR * 0.52,
      8,
      8,
    ),
    bootMat,
  );

  if (armored) {
    ctx.add(
      leg,
      new THREE.TorusGeometry(shinR * 0.92, 0.010, 6, 12),
      kneeMat,
      { pos: [0, -length + 0.072, 0.008], rot: [Math.PI / 2, 0, 0] },
    );
  }

  return leg;
}

/**
 * Articulated arm with bicep, elbow guard, tapered vambrace/bracer, and gauntlet hand.
 */
export function makeSculptedArm(
  ctx: BuildContext,
  opts: {
    side: 1 | -1;
    upperLen: number;
    foreLen: number;
    radius: number;
    upperMat: THREE.Material;
    bracerMat: THREE.Material;
    handMat?: THREE.Material;
    forwardReach?: number;
  },
): THREE.Group {
  const {
    side,
    upperLen,
    foreLen,
    radius,
    upperMat,
    bracerMat,
    handMat = bracerMat,
    forwardReach = 0.14,
  } = opts;
  const arm = new THREE.Group();
  const elbowPos: [number, number, number] = [side * 0.035, -upperLen, 0.035];
  const wristPos: [number, number, number] = [side * 0.025, -(upperLen + foreLen * 0.72), forwardReach];

  ctx.add(
    arm,
    makeTaperedTube([[0, 0, 0], elbowPos], radius, radius * 0.84, 8, 9),
    upperMat,
  );
  ctx.add(arm, new THREE.SphereGeometry(radius * 0.88, 9, 8), bracerMat, {
    pos: elbowPos,
  });
  ctx.add(
    arm,
    makeTaperedTube([elbowPos, wristPos], radius * 0.90, radius * 0.72, 8, 9),
    bracerMat,
  );
  // Sculpted gauntlet fist
  ctx.add(arm, new THREE.SphereGeometry(radius * 0.82, 8, 8), handMat, {
    pos: [wristPos[0], wristPos[1] - 0.01, wristPos[2] + 0.016],
    scale: [0.95, 0.92, 1.12],
  });
  return arm;
}

/**
 * Smooth domed LatheGeometry helmet with angled visor plate, glowing eye slit, cheek guards & gorget.
 */
export function makeSculptedHelm(
  ctx: BuildContext,
  style: 'great' | 'sallet' | 'horned_crown' | 'pot',
  helmMat: THREE.Material,
  trimMat: THREE.Material,
  glowMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const h = new THREE.Group();
  h.name = 'helm';

  const domePts =
    style === 'pot'
      ? [
          new THREE.Vector2(0.004, 0.16),
          new THREE.Vector2(0.085, 0.14),
          new THREE.Vector2(0.125, 0.07),
          new THREE.Vector2(0.132, 0.01),
          new THREE.Vector2(0.148, -0.01),
        ]
      : [
          new THREE.Vector2(0.004, 0.23),
          new THREE.Vector2(0.055, 0.21),
          new THREE.Vector2(0.105, 0.15),
          new THREE.Vector2(0.118, 0.06),
          new THREE.Vector2(0.110, -0.03),
          new THREE.Vector2(0.132, -0.06),
        ];

  ctx.add(h, new THREE.LatheGeometry(domePts, 18), helmMat, {
    pos: [0, 0.04, 0],
    scale: [scale, scale, scale * 1.08],
  });

  if (style !== 'pot') {
    // Angled V-visor faceplate
    const visorPts: [number, number][] = [
      [-0.088, 0.085],
      [0, 0.105],
      [0.088, 0.085],
      [0.074, -0.035],
      [0, -0.078],
      [-0.074, -0.035],
    ];
    ctx.add(h, makeExtrudedBlade(visorPts, 0.028, 0.008), trimMat, {
      pos: [0, 0.06 * scale, 0.105 * scale],
      rot: [-0.08, 0, 0],
      scale,
    });
    // Glowing eye slit beneath brow
    ctx.add(h, new THREE.BoxGeometry(0.115 * scale, 0.018 * scale, 0.034 * scale), glowMat, {
      pos: [0, 0.11 * scale, 0.112 * scale],
      cast: false,
    });
    // Raised brow ridge / nose guard
    ctx.add(h, new THREE.BoxGeometry(0.018 * scale, 0.12 * scale, 0.032 * scale), trimMat, {
      pos: [0, 0.095 * scale, 0.124 * scale],
    });
    // Center dorsal comb crest
    const combPts: [number, number][] = [
      [-0.01, 0],
      [0.09, 0.045],
      [0.12, 0.015],
      [0.01, -0.04],
    ];
    ctx.add(h, makeExtrudedBlade(combPts, 0.016, 0.005), trimMat, {
      pos: [0, 0.21 * scale, 0],
      rot: [0, Math.PI / 2, 0],
      scale,
    });
  } else {
    // Riveted brim rim for pot-helm
    ctx.add(h, new THREE.TorusGeometry(0.132 * scale, 0.013 * scale, 6, 18), trimMat, {
      pos: [0, 0.032 * scale, 0],
      rot: [Math.PI / 2, 0, 0],
    });
  }

  return h;
}

/**
 * Builds a single geometric dashed ring (no textures required, 1 draw call).
 */
export function makeDashedRingGeometry(
  innerR: number,
  outerR: number,
  segments = 16,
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
 * Smooth multi-segment draped/billowing cape hanging behind torso (-Z side) with UV mapping.
 */
export function makeCapeGeometry(
  widthTop: number,
  widthBot: number,
  length: number,
  flareZ = 0.28,
): THREE.BufferGeometry {
  const cols = 12;
  const rows = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const w = THREE.MathUtils.lerp(widthTop, widthBot, Math.pow(v, 0.82));
    const y = -v * length;
    const zBase = -Math.pow(v, 1.25) * flareZ;

    for (let c = 0; c <= cols; c++) {
      const uNorm = c / cols;
      const u = uNorm - 0.5;
      const x = u * w;
      const ripple = (Math.sin(u * Math.PI * 5) * 0.028 + Math.sin(u * Math.PI * 9) * 0.010) * (0.2 + 0.8 * v);
      const cup = -Math.cos(u * Math.PI) * 0.062 * (0.4 + 0.6 * v);
      positions.push(x, y, zBase + cup + ripple);
      uvs.push(uNorm, v);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted triangle/scalloped wing membrane with normalized UVs [0..1] for veined texture mapping.
 */
export function makeMembranePanel(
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

  const q1 = new THREE.Vector3().lerpVectors(va1, vb1, 0.25).lerp(anchorMid, scallopIn * 0.48);
  const q2 = new THREE.Vector3().lerpVectors(va1, vb1, 0.75).lerp(anchorMid, scallopIn * 0.48);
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
  center.z -= 0.014;

  const verts = [va0, va1, q1, midTip, q2, vb1, vb0, center];
  const uvCoords: [number, number][] = [
    [0.0, 0.0],
    [0.0, 1.0],
    [0.25, 0.92],
    [0.5, 0.78],
    [0.75, 0.92],
    [1.0, 1.0],
    [1.0, 0.0],
    [0.5, 0.45],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < verts.length; i++) {
    positions.push(verts[i].x, verts[i].y, verts[i].z);
    uvs.push(uvCoords[i][0], uvCoords[i][1]);
  }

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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface WingOpts {
  span: number;
  height: number;
  sweepBack: number;
  boneMat: THREE.Material;
  membraneMat: THREE.Material;
  clawMat?: THREE.Material;
  style?: 'dragon' | 'tattered' | 'bone' | 'stone' | 'imp';
}

/**
 * Refined articulated dragon/bat/gargoyle wing pivoting cleanly at shoulder (0,0,0).
 */
export function buildWing(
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

  const shoulder: [number, number, number] = [0, 0, 0];
  const elbow: [number, number, number] = [side * s * 0.28, h * 0.56, -b * 0.22];
  const wrist: [number, number, number] = [side * s * 0.62, h * 0.94, -b * 0.08];

  const armThick = style === 'bone' ? 0.026 : style === 'stone' ? 0.044 : 0.040;
  ctx.add(
    wing,
    makeTaperedTube([shoulder, elbow, wrist], armThick * 1.18, armThick * 0.72, 14, 8),
    opts.boneMat,
  );
  // Subtle joint knuckles at elbow and wrist
  ctx.add(wing, new THREE.SphereGeometry(armThick * 0.95, 8, 8), opts.boneMat, { pos: elbow });
  ctx.add(wing, new THREE.SphereGeometry(armThick * 0.85, 8, 8), opts.boneMat, { pos: wrist });

  if (opts.clawMat || style !== 'stone') {
    const tip: [number, number, number] = [
      wrist[0] + side * s * 0.08,
      wrist[1] + h * 0.20,
      wrist[2] + 0.09,
    ];
    ctx.add(
      wing,
      makeTaperedTube([wrist, tip], armThick * 0.58, 0.007, 8, 6),
      opts.clawMat ?? opts.boneMat,
    );
  }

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
      makeTaperedTube(pts, armThick * 0.54, 0.008, 10, 6),
      opts.boneMat,
    );
    ribAnchors.push(pts[0]);
    ribTips.push(pts[pts.length - 1]);
  }

  const flankAnchor: [number, number, number] = [0, -h * 0.22, -b * 0.22];
  ribAnchors.push(shoulder);
  ribTips.push(flankAnchor);

  const scallop = style === 'stone' ? 0.12 : tattered ? 0.34 : 0.24;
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
 * High-resolution sculpted shield (24-seg round/buckler or beveled kite/tower with riveted rim & emblem).
 */
export function buildShield(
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
    ctx.add(g, new THREE.CylinderGeometry(r, r * 0.96, 0.032, 24), bodyMat, {
      rot: [Math.PI / 2, 0, 0],
    });
    ctx.add(g, new THREE.TorusGeometry(r * 0.96, r * 0.10, 8, 24), rimMat, {
      pos: [0, 0, 0.012],
    });
    // Cross heraldic bands
    ctx.add(g, new THREE.BoxGeometry(r * 1.72, r * 0.11, 0.016), rimMat, {
      pos: [0, 0, 0.018],
    });
    ctx.add(g, new THREE.BoxGeometry(r * 0.11, r * 1.72, 0.016), rimMat, {
      pos: [0, 0, 0.018],
    });
    // Central domed shield boss
    ctx.add(g, new THREE.SphereGeometry(r * 0.28, 12, 8), emblemMat ?? rimMat, {
      pos: [0, 0, 0.022],
      scale: [1, 1, 0.58],
    });
    // Perimeter rivets
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8 + Math.PI / 8;
      ctx.add(g, new THREE.SphereGeometry(r * 0.055, 6, 5), rimMat, {
        pos: [Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86, 0.024],
        cast: false,
      });
    }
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
    ctx.add(g, makeExtrudedBlade(pts, 0.032, 0.011), bodyMat);
    const rimPts = pts.map(([x, y]) => [x * 1.07, y * 1.05] as [number, number]);
    ctx.add(g, makeExtrudedBlade(rimPts, 0.020, 0.009), rimMat, { pos: [0, 0, -0.010] });
    ctx.add(g, new THREE.BoxGeometry(w * 0.08, h * 0.82, 0.024), rimMat, {
      pos: [0, 0, 0.022],
    });
    ctx.add(g, new THREE.BoxGeometry(w * 0.72, h * 0.06, 0.022), rimMat, {
      pos: [0, h * 0.08, 0.022],
    });
    ctx.add(g, new THREE.OctahedronGeometry(Math.min(w, h) * 0.16, 0), emblemMat ?? rimMat, {
      pos: [0, h * 0.08, 0.038],
      scale: [0.85, 1.45, 0.48],
    });
  }

  return g;
}

/**
 * Refined sculpted weapons covering all 15 melee/ranged/arcane armaments.
 */
export function buildWeapon(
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
      ctx.add(g, new THREE.CylinderGeometry(0.021, 0.025, 0.24, 10), shaftMat, { pos: [0, -0.06, 0] });
      for (const gy of [-0.12, -0.04, 0.02]) {
        ctx.add(g, new THREE.TorusGeometry(0.025, 0.006, 6, 12), accentMat, {
          pos: [0, gy, 0],
          rot: [Math.PI / 2, 0, 0],
        });
      }
      ctx.add(g, new THREE.OctahedronGeometry(0.036, 0), accentMat, { pos: [0, -0.19, 0] });
      const guardPts: [number, number][] =
        kind === 'dread_sword'
          ? [[-0.18, 0.03], [-0.07, -0.02], [0.07, -0.02], [0.18, 0.03], [0.13, 0.08], [0, 0.04], [-0.13, 0.08]]
          : [[-0.15, 0.02], [0, -0.02], [0.15, 0.02], [0.15, 0.06], [0, 0.04], [-0.15, 0.06]];
      ctx.add(g, makeExtrudedBlade(guardPts, 0.032, 0.01), accentMat, { pos: [0, 0.05, 0] });
      const bladePts: [number, number][] =
        kind === 'dread_sword'
          ? [
              [-0.048, 0], [0.048, 0], [0.064, 0.22], [0.040, 0.30], [0.060, 0.56],
              [0.034, 0.72], [0, 0.90], [-0.034, 0.72], [-0.060, 0.56], [-0.040, 0.30], [-0.064, 0.22],
            ]
          : [
              [-0.048, 0], [0.048, 0], [0.038, 0.66], [0, 0.88], [-0.038, 0.66],
            ];
      ctx.add(g, makeExtrudedBlade(bladePts, 0.020, 0.011), metalMat, { pos: [0, 0.08, 0] });
      // Fuller groove strip
      ctx.add(g, new THREE.BoxGeometry(0.016, 0.58, 0.048), glowMat ?? accentMat, {
        pos: [0, 0.42, 0],
        cast: !glowMat,
      });
      break;
    }
    case 'spear': {
      ctx.add(g, new THREE.CylinderGeometry(0.016, 0.019, 1.18, 10), shaftMat, { pos: [0, 0.30, 0] });
      // Butt cap
      ctx.add(g, new THREE.ConeGeometry(0.020, 0.08, 8), accentMat, {
        pos: [0, -0.32, 0],
        rot: [Math.PI, 0, 0],
      });
      // Crossbar lug below leaf blade
      ctx.add(g, new THREE.BoxGeometry(0.11, 0.020, 0.024), accentMat, { pos: [0, 0.84, 0] });
      ctx.add(g, new THREE.CylinderGeometry(0.028, 0.024, 0.052, 10), accentMat, { pos: [0, 0.82, 0] });
      const tipPts: [number, number][] = [
        [-0.020, 0], [-0.056, 0.09], [0, 0.34], [0.056, 0.09], [0.020, 0],
      ];
      ctx.add(g, makeExtrudedBlade(tipPts, 0.015, 0.008), metalMat, { pos: [0, 0.85, 0] });
      // Crimson trailing pennant banner
      const penPts: [number, number][] = [
        [0, 0], [0.09, -0.05], [0.16, -0.14], [0.07, -0.12], [0.0, -0.22],
      ];
      ctx.add(
        g,
        makeExtrudedBlade(penPts, 0.006, 0.002),
        ctx.mat(0x8e1f1f, { tex: 'cloth', roughness: 0.78, side: THREE.DoubleSide }),
        { pos: [0.018, 0.80, 0], rot: [0, 0.25, 0] },
      );
      break;
    }
    case 'halberd': {
      ctx.add(g, new THREE.CylinderGeometry(0.020, 0.022, 1.26, 10), shaftMat, { pos: [0, 0.30, 0] });
      const axePts: [number, number][] = [
        [0.015, 0.04], [0.15, 0.16], [0.23, 0.02], [0.20, -0.15], [0.09, -0.18], [0.015, -0.08],
      ];
      ctx.add(g, makeExtrudedBlade(axePts, 0.017, 0.008), metalMat, { pos: [0, 0.82, 0] });
      // Rear armor-piercing fluke
      const flukePts: [number, number][] = [[-0.015, 0.02], [-0.14, 0.06], [-0.015, -0.06]];
      ctx.add(g, makeExtrudedBlade(flukePts, 0.015, 0.006), metalMat, { pos: [0, 0.82, 0] });
      const spikePts: [number, number][] = [[-0.026, 0], [0, 0.32], [0.026, 0]];
      ctx.add(g, makeExtrudedBlade(spikePts, 0.015, 0.007), metalMat, { pos: [0, 0.90, 0] });
      if (glowMat) {
        ctx.add(g, new THREE.OctahedronGeometry(0.032, 0), glowMat, { pos: [0.02, 0.82, 0.02], cast: false });
      }
      break;
    }
    case 'axe':
    case 'cleaver': {
      const len = kind === 'cleaver' ? 0.94 : 0.74;
      ctx.add(g, new THREE.CylinderGeometry(0.022, 0.026, len, 10), shaftMat, { pos: [0, len * 0.34, 0] });
      // Leather grip rings
      for (const gy of [0.0, 0.08, 0.16]) {
        ctx.add(g, new THREE.TorusGeometry(0.027, 0.006, 6, 12), accentMat, {
          pos: [0, gy, 0],
          rot: [Math.PI / 2, 0, 0],
        });
      }
      const bladePts: [number, number][] =
        kind === 'cleaver'
          ? [
              [0.01, -0.20], [0.19, -0.24], [0.26, 0.0], [0.21, 0.25], [0.10, 0.29], [0.01, 0.14],
            ]
          : [
              [0.01, -0.07], [0.14, -0.20], [0.24, -0.04], [0.22, 0.10], [0.16, 0.17], [0.01, 0.08],
            ];
      ctx.add(g, makeExtrudedBlade(bladePts, 0.020, 0.010), metalMat, { pos: [0, len * 0.62, 0] });
      // Back spike counterbalance
      ctx.add(g, new THREE.ConeGeometry(0.028, 0.10, 6), accentMat, {
        pos: [-0.06, len * 0.62, 0],
        rot: [0, 0, Math.PI / 2],
      });
      if (glowMat) {
        const edgePts: [number, number][] = [
          [0.17, -0.21], [0.27, 0.0], [0.22, 0.24], [0.16, 0.18], [0.20, 0.0], [0.14, -0.14],
        ];
        ctx.add(g, makeExtrudedBlade(edgePts, 0.024, 0.007), glowMat, {
          pos: [0, len * 0.62, 0],
          cast: false,
        });
      }
      break;
    }
    case 'warhammer': {
      ctx.add(g, new THREE.CylinderGeometry(0.027, 0.030, 1.06, 10), shaftMat, { pos: [0, 0.28, 0] });
      ctx.add(g, new THREE.BoxGeometry(0.38, 0.22, 0.20), metalMat, { pos: [0, 0.78, 0] });
      ctx.add(g, new THREE.BoxGeometry(0.075, 0.26, 0.23), accentMat, { pos: [-0.18, 0.78, 0] });
      ctx.add(g, new THREE.BoxGeometry(0.075, 0.26, 0.23), accentMat, { pos: [0.18, 0.78, 0] });
      ctx.add(g, new THREE.ConeGeometry(0.056, 0.19, 8), accentMat, { pos: [0, 0.96, 0] });
      if (glowMat) {
        ctx.add(g, new THREE.OctahedronGeometry(0.062, 0), glowMat, {
          pos: [0, 0.78, 0.11], scale: [1, 1, 0.45], cast: false,
        });
        ctx.add(g, new THREE.OctahedronGeometry(0.062, 0), glowMat, {
          pos: [0, 0.78, -0.11], scale: [1, 1, 0.45], cast: false,
        });
      }
      break;
    }
    case 'glaive': {
      ctx.add(g, new THREE.CylinderGeometry(0.021, 0.024, 1.40, 10), shaftMat, { pos: [0, 0.34, 0] });
      ctx.add(g, new THREE.OctahedronGeometry(0.048, 0), accentMat, { pos: [0, -0.35, 0] });
      const bladePts: [number, number][] = [
        [-0.03, 0], [0.05, 0.02], [0.14, 0.18], [0.17, 0.38], [0.06, 0.64],
        [-0.14, 0.74], [-0.04, 0.44], [-0.05, 0.16],
      ];
      ctx.add(g, makeExtrudedBlade(bladePts, 0.019, 0.010), metalMat, { pos: [0, 0.92, 0] });
      if (glowMat) {
        const flamePts: [number, number][] = [
          [0.06, 0.08], [0.18, 0.22], [0.21, 0.42], [0.08, 0.68], [-0.14, 0.77], [-0.02, 0.56], [0.10, 0.34],
        ];
        ctx.add(g, makeExtrudedBlade(flamePts, 0.024, 0.008), glowMat, { pos: [0, 0.92, 0], cast: false });
      }
      break;
    }
    case 'mace': {
      ctx.add(g, new THREE.CylinderGeometry(0.022, 0.026, 0.86, 10), shaftMat, { pos: [0, 0.26, 0] });
      ctx.add(g, new THREE.SphereGeometry(0.095, 12, 10), metalMat, { pos: [0, 0.66, 0] });
      // Flanged war-mace fins
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const finPts: [number, number][] = [
          [0.04, -0.09], [0.15, -0.04], [0.16, 0.04], [0.04, 0.10],
        ];
        ctx.add(g, makeExtrudedBlade(finPts, 0.016, 0.006), accentMat, {
          pos: [0, 0.66, 0],
          rot: [0, a, 0],
        });
      }
      ctx.add(g, new THREE.ConeGeometry(0.036, 0.14, 8), accentMat, { pos: [0, 0.80, 0] });
      break;
    }
    case 'staff_sun': {
      ctx.add(g, new THREE.CylinderGeometry(0.019, 0.023, 1.34, 10), shaftMat, { pos: [0, 0.28, 0] });
      ctx.add(g, new THREE.TorusGeometry(0.135, 0.017, 8, 22, Math.PI * 1.48), accentMat, {
        pos: [0, 1.00, 0], rot: [0, 0, Math.PI * 0.76],
      });
      ctx.add(g, new THREE.TorusGeometry(0.095, 0.013, 8, 22), accentMat, {
        pos: [0, 1.01, 0], rot: [Math.PI / 2, 0.3, 0],
      });
      ctx.add(g, new THREE.SphereGeometry(0.068, 14, 12), glowMat ?? accentMat, {
        pos: [0, 1.01, 0], cast: false,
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
          12,
          8,
        ),
        shaftMat,
      );
      ctx.add(g, new THREE.BoxGeometry(0.28, 0.044, 0.044), accentMat, { pos: [0, 0.84, 0] });
      ctx.add(g, new THREE.SphereGeometry(0.066, 12, 10), accentMat, {
        pos: [0, 0.96, 0.03], scale: [1, 1.15, 0.9],
      });
      for (const s of [-1, 1] as const) {
        ctx.add(
          g,
          makeTaperedTube(
            [[s * 0.05, 0.99, 0.02], [s * 0.14, 1.08, 0.02], [s * 0.16, 1.17, 0.04]],
            0.018,
            0.006,
            8,
            6,
          ),
          accentMat,
        );
      }
      ctx.add(g, new THREE.OctahedronGeometry(0.062, 0), glowMat ?? accentMat, {
        pos: [0, 1.09, 0.02], cast: false,
      });
      break;
    }
    case 'lava_whip': {
      ctx.add(g, new THREE.CylinderGeometry(0.020, 0.024, 0.22, 10), shaftMat, { pos: [0, 0, 0] });
      ctx.add(
        g,
        makeTaperedTube(
          [
            [0, 0.10, 0], [0.06, 0.14, 0.22], [0.18, 0.06, 0.44],
            [0.04, -0.02, 0.68], [-0.10, 0.08, 0.88],
          ],
          0.024,
          0.008,
          18,
          8,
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
            [0, -0.48, -0.07], [0, -0.35, 0.03], [0, -0.18, 0.12],
            [0, 0, 0.15], [0, 0.18, 0.12], [0, 0.35, 0.03], [0, 0.48, -0.07],
          ],
          0.012,
          0.012,
          18,
          8,
          (t) => 1 + Math.sin(t * Math.PI) * 0.72,
        ),
        shaftMat,
      );
      // Gilded bow nocks
      for (const s of [-1, 1] as const) {
        ctx.add(g, new THREE.SphereGeometry(0.020, 8, 6), accentMat, { pos: [0, s * 0.48, -0.07] });
      }
      ctx.add(
        g,
        makeTaperedTube([[0, -0.48, -0.07], [0, 0, -0.15], [0, 0.48, -0.07]], 0.004, 0.004, 8, 5),
        accentMat,
        { cast: false },
      );
      ctx.add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.58, 6), shaftMat, {
        pos: [0.02, 0, 0.14], rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(g, new THREE.ConeGeometry(0.026, 0.085, 6), glowMat ?? metalMat, {
        pos: [0.02, 0, 0.44], rot: [Math.PI / 2, 0, 0], cast: false,
      });
      break;
    }
    case 'crossbow': {
      ctx.add(g, new THREE.BoxGeometry(0.056, 0.068, 0.56), shaftMat, { pos: [0, 0, 0.16] });
      // Front iron foot stirrup
      ctx.add(g, new THREE.TorusGeometry(0.048, 0.008, 6, 12), accentMat, {
        pos: [0, 0, 0.44], rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(
        g,
        makeTaperedTube(
          [[-0.31, 0, 0.24], [-0.16, 0, 0.36], [0, 0, 0.38], [0.16, 0, 0.36], [0.31, 0, 0.24]],
          0.017,
          0.017,
          14,
          8,
          (t) => 1 + Math.sin(t * Math.PI) * 0.48,
        ),
        metalMat,
      );
      ctx.add(g, new THREE.CylinderGeometry(0.010, 0.010, 0.40, 6), metalMat, {
        pos: [0, 0.046, 0.28], rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(g, new THREE.ConeGeometry(0.026, 0.09, 6), glowMat ?? accentMat, {
        pos: [0, 0.046, 0.49], rot: [Math.PI / 2, 0, 0], cast: false,
      });
      break;
    }
    case 'sling': {
      ctx.add(
        g,
        makeTaperedTube([[0, 0, 0], [0.06, 0.18, 0.06], [0.02, 0.34, 0.12]], 0.008, 0.006, 8, 5),
        shaftMat,
      );
      ctx.add(
        g,
        makeTaperedTube([[0, 0, 0], [-0.06, 0.18, 0.04], [0.02, 0.34, 0.12]], 0.008, 0.006, 8, 5),
        shaftMat,
      );
      ctx.add(g, new THREE.SphereGeometry(0.056, 10, 8), glowMat ?? accentMat, {
        pos: [0.02, 0.35, 0.12], cast: false,
      });
      break;
    }
  }

  return g;
}

/**
 * Adds floating 3D glowing shards/embers into auraGroup for high-tier & boss units.
 */
export function populateAuraMotes(
  ctx: BuildContext,
  auraGroup: THREE.Group,
  count: number,
  radius: number,
  yCenter: number,
  ySpread: number,
  color: number,
  size = 0.042,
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
 * Sleek 32-segment beveled circular LatheGeometry obsidian pedestal proportioned for half-size miniatures.
 */
export function buildPedestalAndRings(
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
    ? 0.62
    : def.tier === 6
      ? 0.57
      : def.tier === 5
        ? 0.52
        : def.tier === 4
          ? 0.47
          : def.tier === 3
            ? 0.43
            : def.tier === 2
              ? 0.39
              : 0.36;

  const factionHex = unit.side === 'player' ? 0x10b981 : 0xe11d48;
  const obsidianMat = ctx.mat(0x1f212b, {
    metalness: 0.24,
    roughness: 0.62,
    tex: 'stoneBone',
    bumpScale: 0.025,
    flash: false,
  });
  const obsidianTopMat = ctx.mat(0x2d3040, {
    metalness: 0.28,
    roughness: 0.52,
    tex: 'stoneBone',
    bumpScale: 0.020,
    flash: false,
  });
  const goldMat = ctx.mat(0xd4a94e, {
    metalness: 0.88,
    roughness: 0.22,
    tex: 'plate',
    bumpScale: 0.012,
    flash: false,
  });
  const factionRingMat = ctx.glow(factionHex, factionHex, 1.45, { flash: false });

  let baseHeight = 0.075;
  let baseMesh: THREE.Mesh;

  if (!grand) {
    baseHeight = 0.068 + def.tier * 0.005;
    // Smooth 32-segment beveled tabletop miniature base
    const pts = [
      new THREE.Vector2(0.004, 0),
      new THREE.Vector2(baseRadius, 0),
      new THREE.Vector2(baseRadius * 0.99, baseHeight * 0.35),
      new THREE.Vector2(baseRadius * 0.92, baseHeight * 0.82),
      new THREE.Vector2(baseRadius * 0.86, baseHeight),
      new THREE.Vector2(0.004, baseHeight),
    ];
    baseMesh = ctx.add(root, new THREE.LatheGeometry(pts, 32), obsidianMat, {
      cast: true,
      receive: true,
    });
    // Subtle faction rim ring
    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.96, 0.012, 8, 36),
      factionRingMat,
      { pos: [0, baseHeight * 0.38, 0], rot: [Math.PI / 2, 0, 0], cast: false, receive: false },
    );
    // Fine brass/gold top chamfer trim
    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.87, 0.007, 6, 36),
      goldMat,
      { pos: [0, baseHeight + 0.001, 0], rot: [Math.PI / 2, 0, 0], cast: false, receive: false },
    );
  } else {
    const lowerH = isBoss ? 0.076 : 0.070;
    const upperH = isBoss ? 0.068 : 0.060;
    baseHeight = lowerH + upperH;

    const lowerPts = [
      new THREE.Vector2(0.004, 0),
      new THREE.Vector2(baseRadius, 0),
      new THREE.Vector2(baseRadius * 0.99, lowerH * 0.40),
      new THREE.Vector2(baseRadius * 0.93, lowerH),
      new THREE.Vector2(0.004, lowerH),
    ];
    baseMesh = ctx.add(root, new THREE.LatheGeometry(lowerPts, 32), obsidianMat, {
      cast: true,
      receive: true,
    });

    const upperPts = [
      new THREE.Vector2(0.004, lowerH),
      new THREE.Vector2(baseRadius * 0.87, lowerH),
      new THREE.Vector2(baseRadius * 0.84, lowerH + upperH * 0.72),
      new THREE.Vector2(baseRadius * 0.78, baseHeight),
      new THREE.Vector2(0.004, baseHeight),
    ];
    ctx.add(root, new THREE.LatheGeometry(upperPts, 32), obsidianTopMat, {
      cast: true,
      receive: true,
    });

    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.92, 0.013, 8, 36),
      goldMat,
      { pos: [0, lowerH, 0], rot: [Math.PI / 2, 0, 0], cast: false, receive: false },
    );
    ctx.add(
      root,
      new THREE.TorusGeometry(baseRadius * 0.97, 0.013, 8, 36),
      factionRingMat,
      { pos: [0, lowerH * 0.42, 0], rot: [Math.PI / 2, 0, 0], cast: false, receive: false },
    );

    // 8 delicate carved gold claws & glowing runic inlays
    const runeHex = isBoss ? 0xa855f7 : unit.side === 'player' ? 0xf59e0b : 0xfb7185;
    const runeMat = ctx.glow(runeHex, runeHex, 2.0, { flash: false });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8 + Math.PI / 8;
      ctx.add(root, new THREE.BoxGeometry(0.036, lowerH + 0.018, 0.052), goldMat, {
        pos: [Math.cos(a) * baseRadius * 0.93, lowerH * 0.56, Math.sin(a) * baseRadius * 0.93],
        rot: [0, -a + Math.PI / 2, 0],
        cast: false,
        receive: true,
      });
      const ma = (i * Math.PI * 2) / 8;
      ctx.add(root, new THREE.BoxGeometry(0.058, 0.016, 0.012), runeMat, {
        pos: [Math.cos(ma) * baseRadius * 0.81, lowerH + upperH * 0.52, Math.sin(ma) * baseRadius * 0.81],
        rot: [0, -ma + Math.PI / 2, 0],
        cast: false,
        receive: false,
      });
    }
  }

  // Active gold turn ring
  const activeRingMat = ctx.glow(0xf3d284, 0xf3d284, 2.35, {
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    flash: false,
  });
  const activeRing = ctx.add(
    root,
    new THREE.RingGeometry(baseRadius * 1.06, baseRadius * 1.24, 40),
    activeRingMat,
    {
      pos: [0, 0.022, 0],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
      receive: false,
      name: 'activeRing',
    },
  );
  activeRing.visible = false;

  // Inspect threat dashed crimson-rose ring
  const inspectRingMat = ctx.glow(0xfb7185, 0xfb7185, 2.45, {
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    flash: false,
  });
  const inspectRing = ctx.add(
    root,
    makeDashedRingGeometry(baseRadius * 1.12, baseRadius * 1.28, 16, 0.62),
    inspectRingMat,
    {
      pos: [0, 0.032, 0],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
      receive: false,
      name: 'inspectRing',
    },
  );
  inspectRing.visible = false;

  return { baseMesh, activeRing, inspectRing, baseHeight, baseRadius };
}
