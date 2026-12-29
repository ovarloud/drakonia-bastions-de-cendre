import * as THREE from 'three';
import type { CombatUnit, UnitDefinition } from '../../types/game';
import { getTierScale } from './hex3dMath';
import {
  BuildContext,
  buildPedestalAndRings,
  buildShield,
  buildWeapon,
  buildWing,
  makeCapeGeometry,
  makeExtrudedBlade,
  makeSculptedArm,
  makeSculptedCuirass,
  makeSculptedHelm,
  makeSculptedLeg,
  makeSculptedPauldron,
  makeSculptedTorso,
  makeTaperedTube,
  populateAuraMotes,
} from './creatureGeometry';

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
/*  1. DRAGONS — Sculpted Scales, Ventral Scutes, Veined Wings & Furnace Jaw  */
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

  // Richer, higher-contrast dark-fantasy hues so sculpted scales read cleanly under forge lighting
  const scaleMat = isAncient
    ? ctx.mat(0xa82420, { metalness: 0.34, roughness: 0.36, tex: 'scales', texRepeat: [2.2, 2.2] })
    : isBone
      ? ctx.mat(0xdad0ba, { metalness: 0.08, roughness: 0.64, tex: 'stoneBone', texRepeat: [1.5, 1.5] })
      : isBoss
        ? ctx.mat(0x3a2f4d, { metalness: 0.56, roughness: 0.32, tex: 'scales', texRepeat: [2.2, 2.2] })
        : ctx.mat(0x3e3a44, { metalness: 0.36, roughness: 0.40, tex: 'scales', texRepeat: [2.0, 2.0] });

  const bellyMat = isAncient
    ? ctx.mat(0xd9ae52, { metalness: 0.72, roughness: 0.30, tex: 'plate', texRepeat: [1.5, 2.0] })
    : isBone
      ? ctx.mat(0xa89f8b, { metalness: 0.08, roughness: 0.74, tex: 'stoneBone' })
      : isBoss
        ? ctx.mat(0xa88240, { metalness: 0.80, roughness: 0.26, tex: 'plate' })
        : ctx.mat(0x7c5b46, { metalness: 0.42, roughness: 0.42, tex: 'plate' });

  const boneMat = isAncient
    ? ctx.mat(0xdab45c, { metalness: 0.74, roughness: 0.26, tex: 'plate' })
    : isBone
      ? ctx.mat(0xe6decb, { metalness: 0.05, roughness: 0.62, tex: 'stoneBone' })
      : isBoss
        ? ctx.mat(0xb08b46, { metalness: 0.82, roughness: 0.24, tex: 'plate' })
        : ctx.mat(0x52484e, { metalness: 0.42, roughness: 0.46, tex: 'stoneBone' });

  const glowColor = isBone ? 0x10b981 : isBoss ? 0xa855f7 : isAncient ? 0xff5a1f : 0xf97316;
  const glowMat = ctx.glow(glowColor, glowColor, isBoss ? 2.5 : 2.15, { flash: false });

  const memColor = isAncient
    ? 0x9b221e
    : isBone
      ? 0x1a5e56
      : isBoss
        ? 0x5c24a8
        : 0x8c2323;
  const memEmissive = isAncient ? 0xa5221b : isBone ? 0x059669 : isBoss ? 0x7e22ce : 0x991b1b;
  const memMat = ctx.mat(memColor, {
    metalness: 0.14,
    roughness: 0.48,
    emissive: memEmissive,
    emissiveIntensity: isBoss ? 0.62 : isBone ? 0.52 : 0.38,
    side: THREE.DoubleSide,
    transparent: isBone || isBoss,
    opacity: isBone ? 0.80 : isBoss ? 0.90 : 1,
    tex: 'wing',
    bumpScale: 0.042,
  });

  const bodyScale = isBoss ? 1.08 : isAncient ? 1.02 : isBone ? 0.88 : 0.86;
  const torso = new THREE.Group();
  torso.position.set(0, 0.58 * bodyScale, 0);
  model.add(torso);
  parts.torso = torso;

  if (isBone) {
    // Sculpted undead dragon vertebrae & arching ribcage around necrotic soul furnace
    ctx.add(
      torso,
      makeTaperedTube([[0, -0.06, -0.36], [0, 0.05, -0.06], [0, 0.18, 0.24]], 0.050, 0.058, 14, 9),
      scaleMat,
    );
    for (let i = 0; i < 5; i++) {
      const z = -0.22 + i * 0.10;
      const r = 0.125 + Math.sin((i / 4) * Math.PI) * 0.055;
      ctx.add(
        torso,
        new THREE.TorusGeometry(r, 0.021, 8, 16, Math.PI * 1.48),
        boneMat,
        { pos: [0, 0.03 + i * 0.028, z], rot: [0.22, 0, Math.PI * 0.76] },
      );
      ctx.add(torso, new THREE.ConeGeometry(0.020, 0.11, 6), boneMat, {
        pos: [0, 0.14 + i * 0.022, z - 0.02],
        rot: [-0.62, 0, 0],
      });
    }
    ctx.add(torso, new THREE.OctahedronGeometry(0.115, 0), glowMat, {
      pos: [0, 0.05, 0.02],
      scale: [0.9, 1.15, 1.35],
      cast: false,
    });
  } else {
    // Muscular sculpted dragon chest & barrel torso
    ctx.add(
      torso,
      makeTaperedTube(
        [
          [0, -0.09, -0.38],
          [0, 0.01, -0.14],
          [0, 0.09, 0.08],
          [0, 0.19, 0.26],
        ],
        0.125 * bodyScale,
        0.215 * bodyScale,
        18,
        14,
        (t, a) => 1 + (Math.cos(a) > 0.65 ? 0.10 : 0) + Math.sin(t * Math.PI) * 0.22,
      ),
      scaleMat,
    );
    // 8 overlapping ventral armor scute plates along chest & belly
    for (let i = 0; i < 8; i++) {
      const f = i / 7;
      const z = -0.26 * bodyScale + f * 0.50 * bodyScale;
      const y = (-0.11 + f * 0.21 + Math.sin(f * Math.PI) * 0.03) * bodyScale;
      const w = (0.14 + Math.sin(f * Math.PI) * 0.09) * bodyScale;
      ctx.add(
        torso,
        new THREE.CylinderGeometry(w, w * 0.92, 0.038 * bodyScale, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
        bellyMat,
        {
          pos: [0, y, z],
          rot: [Math.PI * 0.36 - f * 0.22, Math.PI, 0],
          scale: [1.05, 1.0, 0.78],
        },
      );
    }
    // Muscular shoulder crests
    for (const s of [-1, 1] as const) {
      ctx.add(
        torso,
        new THREE.SphereGeometry(0.145 * bodyScale, 12, 10),
        scaleMat,
        { pos: [s * 0.13 * bodyScale, 0.14 * bodyScale, 0.16 * bodyScale], scale: [0.85, 0.95, 1.18] },
      );
    }
    // Dorsal ridge armor plates / spines
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      ctx.add(
        torso,
        new THREE.ConeGeometry((0.032 - f * 0.008) * bodyScale, (0.16 - f * 0.035) * bodyScale, 6),
        boneMat,
        {
          pos: [0, (0.28 - f * 0.17) * bodyScale, (0.18 - f * 0.50) * bodyScale],
          rot: [-0.68, 0, 0],
        },
      );
    }
    if (isBoss) {
      // Malvorn's glowing violet furnace core & spiked dread pauldrons
      ctx.add(torso, new THREE.OctahedronGeometry(0.115, 0), glowMat, {
        pos: [0, 0.11, 0.38],
        scale: [0.95, 1.35, 0.52],
        cast: false,
      });
      for (const s of [-1, 1] as const) {
        const dp = makeSculptedPauldron(ctx, 0.15, 2, scaleMat, boneMat, s, boneMat);
        dp.position.set(s * 0.22, 0.20, 0.18);
        torso.add(dp);
      }
    }
  }

  // Smooth S-curved neck (16×10 segs) with overlapping cervical plates
  const head = new THREE.Group();
  head.position.set(0, 0.20 * bodyScale, 0.22 * bodyScale);
  torso.add(head);
  parts.head = head;

  ctx.add(
    head,
    makeTaperedTube(
      [
        [0, 0, 0],
        [0, 0.16 * bodyScale, 0.14 * bodyScale],
        [0, 0.36 * bodyScale, 0.10 * bodyScale],
        [0, 0.50 * bodyScale, 0.24 * bodyScale],
      ],
      isBone ? 0.056 : 0.112 * bodyScale,
      isBone ? 0.044 : 0.070 * bodyScale,
      16,
      10,
      (t) => 1 + Math.sin(t * Math.PI * 5) * 0.06,
    ),
    scaleMat,
  );
  // Overlapping ventral neck plates & dorsal spines
  for (let i = 0; i < 4; i++) {
    const f = i / 3;
    const ny = (0.10 + f * 0.30) * bodyScale;
    const nz = (0.09 + Math.sin(f * Math.PI) * 0.06) * bodyScale;
    if (!isBone) {
      ctx.add(head, new THREE.BoxGeometry(0.11 * bodyScale, 0.028 * bodyScale, 0.06 * bodyScale), bellyMat, {
        pos: [0, ny, nz + 0.045 * bodyScale],
        rot: [-0.35 + f * 0.25, 0, 0],
      });
    }
    ctx.add(head, new THREE.ConeGeometry(0.022 * bodyScale, 0.105 * bodyScale, 6), boneMat, {
      pos: [0, ny + 0.04 * bodyScale, nz - 0.055 * bodyScale],
      rot: [-0.92, 0, 0],
    });
  }

  // Sculpted angular dragon skull (cheeks, brow ridges, flared snout, nostrils, horns & fangs)
  const skull = new THREE.Group();
  skull.position.set(0, 0.50 * bodyScale, 0.24 * bodyScale);
  head.add(skull);

  // Cranium dome
  ctx.add(skull, new THREE.SphereGeometry(0.105 * bodyScale, 12, 10), scaleMat, {
    pos: [0, 0.03 * bodyScale, 0.01 * bodyScale],
    scale: [0.95, 0.72, 1.25],
  });
  // Tapered angular upper snout + flared nostril crest
  ctx.add(
    skull,
    makeTaperedTube(
      [
        [0, 0.025 * bodyScale, 0.08 * bodyScale],
        [0, 0.015 * bodyScale, 0.20 * bodyScale],
        [0, 0.01 * bodyScale, 0.32 * bodyScale],
      ],
      0.072 * bodyScale,
      0.036 * bodyScale,
      10,
      8,
    ),
    scaleMat,
  );
  // Sculpted cheekbones, brow ridges & glowing eyes
  for (const s of [-1, 1] as const) {
    ctx.add(skull, new THREE.ConeGeometry(0.032 * bodyScale, 0.12 * bodyScale, 6), boneMat, {
      pos: [s * 0.095 * bodyScale, 0.005 * bodyScale, -0.02 * bodyScale],
      rot: [-1.1, s * 0.35, -s * 0.45],
    });
    ctx.add(skull, new THREE.BoxGeometry(0.045 * bodyScale, 0.020 * bodyScale, 0.095 * bodyScale), scaleMat, {
      pos: [s * 0.068 * bodyScale, 0.072 * bodyScale, 0.08 * bodyScale],
      rot: [0.12, -s * 0.18, -s * 0.25],
    });
    ctx.add(skull, new THREE.SphereGeometry(0.022 * bodyScale, 8, 8), glowMat, {
      pos: [s * 0.070 * bodyScale, 0.050 * bodyScale, 0.115 * bodyScale],
      cast: false,
    });
    // Nostril ridge flare
    ctx.add(skull, new THREE.SphereGeometry(0.018 * bodyScale, 7, 6), scaleMat, {
      pos: [s * 0.026 * bodyScale, 0.036 * bodyScale, 0.275 * bodyScale],
    });
    // Upper fangs
    ctx.add(skull, new THREE.ConeGeometry(0.011 * bodyScale, 0.044 * bodyScale, 5), boneMat, {
      pos: [s * 0.030 * bodyScale, -0.022 * bodyScale, 0.24 * bodyScale],
      rot: [Math.PI, 0, 0],
    });
    // Long sweeping fluted horns
    ctx.add(
      skull,
      makeTaperedTube(
        [
          [s * 0.06 * bodyScale, 0.085 * bodyScale, -0.01 * bodyScale],
          [s * 0.14 * bodyScale, 0.20 * bodyScale, -0.14 * bodyScale],
          [s * (isBoss ? 0.23 : 0.18) * bodyScale, (isBoss ? 0.36 : 0.27) * bodyScale, -0.29 * bodyScale],
        ],
        0.029 * bodyScale,
        0.007 * bodyScale,
        12,
        8,
      ),
      boneMat,
    );
  }
  // Glowing furnace throat
  ctx.add(skull, new THREE.SphereGeometry(0.048 * bodyScale, 10, 8), glowMat, {
    pos: [0, -0.015 * bodyScale, 0.13 * bodyScale],
    scale: [0.9, 0.52, 1.35],
    cast: false,
  });

  if (isBoss) {
    // Tall floating obsidian-gold crown atop Malvorn
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.46;
      ctx.add(
        skull,
        new THREE.ConeGeometry(0.020, 0.19 - Math.abs(i) * 0.026, 6),
        boneMat,
        { pos: [Math.sin(a) * 0.115, 0.22, Math.cos(a) * 0.055 - 0.02], rot: [-0.14, 0, -a * 0.38] },
      );
    }
    ctx.add(skull, new THREE.OctahedronGeometry(0.044, 0), glowMat, {
      pos: [0, 0.21, 0.08],
      cast: false,
    });
  }

  // Articulated lower jaw + fangs
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.022 * bodyScale, 0.04 * bodyScale);
  skull.add(jaw);
  parts.jaw = jaw;
  ctx.add(
    jaw,
    makeTaperedTube([[0, 0, 0], [0, -0.014 * bodyScale, 0.24 * bodyScale]], 0.056 * bodyScale, 0.026 * bodyScale, 8, 7),
    isBone ? scaleMat : bellyMat,
  );
  for (const s of [-1, 1] as const) {
    ctx.add(jaw, new THREE.ConeGeometry(0.011 * bodyScale, 0.046 * bodyScale, 5), boneMat, {
      pos: [s * 0.026 * bodyScale, 0.020 * bodyScale, 0.20 * bodyScale],
    });
  }

  // Expansive veined membrane wings
  const wingSpan = isBoss ? 1.18 : isAncient ? 1.10 : isBone ? 0.92 : 0.84;
  const wingH = isBoss ? 0.96 : isAncient ? 0.88 : isBone ? 0.74 : 0.66;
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
  leftWing.position.set(0.14 * bodyScale, 0.20 * bodyScale, 0.09 * bodyScale);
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
  rightWing.position.set(-0.14 * bodyScale, 0.20 * bodyScale, 0.09 * bodyScale);
  torso.add(rightWing);
  parts.rightWing = rightWing;

  // Segmented spined tail with sculpted arrowhead/scythe blade tip
  const tail = new THREE.Group();
  tail.position.set(0, -0.06 * bodyScale, -0.34 * bodyScale);
  torso.add(tail);
  parts.tail = tail;

  ctx.add(
    tail,
    makeTaperedTube(
      [
        [0, 0, 0],
        [0.05, -0.08, -0.30],
        [-0.04, -0.04, -0.62],
        [0.02, 0.11, -0.90],
      ],
      0.096 * bodyScale,
      0.019 * bodyScale,
      18,
      10,
    ),
    scaleMat,
  );
  for (let i = 0; i < 4; i++) {
    const f = i / 3;
    ctx.add(tail, new THREE.ConeGeometry(0.018 * bodyScale, 0.085 * bodyScale, 5), boneMat, {
      pos: [0, -0.01 + f * 0.06, -0.18 - f * 0.54],
      rot: [-0.85, 0, 0],
    });
  }
  const tipGeo = makeExtrudedBlade(
    isBoss
      ? [[0, 0], [0.11, 0.09], [0.18, 0.26], [0, 0.34], [-0.09, 0.12]]
      : [[0, 0], [0.09, 0.09], [0, 0.26], [-0.09, 0.09]],
    0.019,
    0.008,
  );
  ctx.add(tail, tipGeo, isBoss ? glowMat : boneMat, {
    pos: [0.02, 0.11, -0.90],
    rot: [-Math.PI / 2 - 0.35, 0, 0],
    cast: !isBoss,
  });

  // Articulated 4 clawed legs
  const legs: THREE.Object3D[] = [];
  const leftArm = new THREE.Group();
  leftArm.position.set(0.17 * bodyScale, 0.04 * bodyScale, 0.18 * bodyScale);
  torso.add(leftArm);
  parts.leftArm = leftArm;
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.17 * bodyScale, 0.04 * bodyScale, 0.18 * bodyScale);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  for (const [grp, s] of [[leftArm, 1], [rightArm, -1]] as const) {
    ctx.add(
      grp,
      makeTaperedTube(
        [[0, 0, 0], [s * 0.05, -0.17 * bodyScale, 0.09], [s * 0.03, -0.29 * bodyScale, 0.22]],
        0.064 * bodyScale,
        0.034 * bodyScale,
        10,
        8,
      ),
      scaleMat,
    );
    for (let c = -1; c <= 1; c++) {
      ctx.add(grp, new THREE.ConeGeometry(0.015 * bodyScale, 0.095 * bodyScale, 5), boneMat, {
        pos: [s * 0.03 + c * 0.025, -0.32 * bodyScale, 0.25 + (c === 0 ? 0.02 : 0)],
        rot: [1.35, 0, c * -0.22],
      });
    }
  }

  for (const s of [1, -1] as const) {
    const hind = new THREE.Group();
    hind.position.set(s * 0.16 * bodyScale, -0.05 * bodyScale, -0.20 * bodyScale);
    torso.add(hind);
    ctx.add(
      hind,
      makeTaperedTube(
        [[0, 0, 0], [s * 0.04, -0.18 * bodyScale, -0.08], [s * 0.03, -0.36 * bodyScale, 0.04]],
        0.078 * bodyScale,
        0.034 * bodyScale,
        10,
        8,
      ),
      scaleMat,
    );
    for (let c = -1; c <= 1; c++) {
      ctx.add(hind, new THREE.ConeGeometry(0.015 * bodyScale, 0.09 * bodyScale, 5), boneMat, {
        pos: [s * 0.03 + c * 0.024, -0.39 * bodyScale, 0.07],
        rot: [1.28, 0, c * -0.20],
      });
    }
    legs.push(hind);
  }
  parts.legs = legs;

  if (isAncient || isBoss) {
    const aura = new THREE.Group();
    populateAuraMotes(
      ctx,
      aura,
      isBoss ? 10 : 7,
      isBoss ? 0.94 : 0.80,
      isBoss ? 0.95 : 0.85,
      0.38,
      glowColor,
      isBoss ? 0.056 : 0.044,
      isBoss ? 'crystal' : 'ember',
    );
    model.add(aura);
    parts.auraGroup = aura;
  }

  return isBoss ? 1.88 : isAncient ? 1.72 : isBone ? 1.48 : 1.38;
}

/* -------------------------------------------------------------------------- */
/*  2. TITANS — Sculpted Colossi, Faceted Basalt/Magma & Horned Visors        */
/* -------------------------------------------------------------------------- */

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
    ? ctx.mat(0x28293a, { metalness: 0.48, roughness: 0.40, tex: 'plate' })
    : isGolem
      ? ctx.mat(0x323442, { metalness: 0.16, roughness: 0.78, tex: 'stoneBone', flatShading: true })
      : isBehemoth
        ? ctx.mat(0x463a36, { metalness: 0.08, roughness: 0.84, tex: 'hide' })
        : isArchdevil
          ? ctx.mat(0x3b1b22, { metalness: 0.52, roughness: 0.34, tex: 'plate' })
          : ctx.mat(0x8e2420, { metalness: 0.20, roughness: 0.46, tex: 'hide' });

  const trimMat = isObsTitan
    ? ctx.mat(0xd4a94e, { metalness: 0.88, roughness: 0.22, tex: 'plate' })
    : isArchdevil
      ? ctx.mat(0xb88d42, { metalness: 0.88, roughness: 0.24, tex: 'plate' })
      : isPitFiend
        ? ctx.mat(0xc9963f, { metalness: 0.82, roughness: 0.28, tex: 'plate' })
        : ctx.mat(0x525663, { metalness: 0.34, roughness: 0.68, tex: 'stoneBone' });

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

  const legSpread = isBehemoth ? 0.22 : 0.17;
  const legH = isBehemoth ? 0.42 : isGolem ? 0.48 : 0.56;
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = makeSculptedLeg(ctx, {
      length: legH,
      thighR: isGolem ? 0.125 : isBehemoth ? 0.135 : 0.105,
      shinR: isGolem ? 0.102 : 0.088,
      thighMat: bodyMat,
      greaveMat: isArchdevil || isObsTitan ? trimMat : bodyMat,
      kneeMat: trimMat,
      bootMat: trimMat,
      side: s,
      armored: !isBehemoth,
    });
    leg.position.set(s * legSpread, legH, 0);
    model.add(leg);
    legs.push(leg);
  }
  parts.legs = legs;

  const torso = new THREE.Group();
  torso.position.set(0, legH + 0.06, 0);
  if (isBehemoth) torso.rotation.x = 0.26;
  model.add(torso);
  parts.torso = torso;

  if (isGolem) {
    // Glowing molten heart framed by articulated fractured basalt slabs
    ctx.add(torso, new THREE.OctahedronGeometry(0.14, 0), glowMat, {
      pos: [0, 0.26, 0.02],
      scale: [0.95, 1.35, 0.9],
      cast: false,
    });
    ctx.add(torso, new THREE.DodecahedronGeometry(0.28, 1), bodyMat, {
      pos: [0, 0.36, 0],
      scale: [1.28, 0.85, 0.90],
    });
    ctx.add(
      torso,
      makeSculptedTorso({ height: 0.32, hipR: 0.15, waistR: 0.14, chestR: 0.22, shoulderR: 0.26 }),
      bodyMat,
    );
    ctx.add(torso, new THREE.BoxGeometry(0.12, 0.20, 0.05), glowMat, {
      pos: [0, 0.34, 0.25],
      cast: false,
    });
  } else {
    ctx.add(
      torso,
      makeSculptedTorso({
        height: 0.58,
        hipR: isBehemoth ? 0.21 : 0.17,
        waistR: isBehemoth ? 0.20 : 0.15,
        chestR: isBehemoth ? 0.33 : 0.26,
        shoulderR: isBehemoth ? 0.35 : 0.28,
        depthRatio: 0.80,
      }),
      bodyMat,
    );

    if (isObsTitan || isArchdevil || isPitFiend) {
      const cuirass = makeSculptedCuirass(ctx, 0.50, 0.56, 0.36, bodyMat, trimMat, glowMat, true);
      torso.add(cuirass);
    }

    if (isBehemoth) {
      for (let i = 0; i < 4; i++) {
        ctx.add(torso, new THREE.DodecahedronGeometry(0.12 - i * 0.014, 1), trimMat, {
          pos: [0, 0.58 - i * 0.09, -0.14 - i * 0.05],
          scale: [1.15, 0.88, 0.92],
        });
      }
      for (const s of [-1, 1] as const) {
        ctx.add(torso, new THREE.BoxGeometry(0.06, 0.24, 0.07), glowMat, {
          pos: [s * 0.24, 0.44, 0.15],
          rot: [0, 0, s * 0.38],
          cast: false,
        });
      }
    }

    if (isPitFiend) {
      ctx.add(torso, new THREE.TorusGeometry(0.22, 0.05, 8, 18), ctx.mat(0x2a2a30, { tex: 'stoneBone' }), {
        pos: [0, 0.57, 0],
        rot: [Math.PI / 2, 0, 0],
      });
      ctx.add(
        torso,
        makeCapeGeometry(0.34, 0.52, 0.62, 0.20),
        ctx.mat(0x4c0c0c, { tex: 'cloth', roughness: 0.78, side: THREE.DoubleSide }),
        { pos: [0, 0.53, -0.17] },
      );
    }

    if (isArchdevil) {
      ctx.add(
        torso,
        makeCapeGeometry(0.38, 0.66, 0.90, 0.28),
        ctx.mat(0x52091c, { tex: 'cloth', roughness: 0.66, side: THREE.DoubleSide }),
        { pos: [0, 0.57, -0.17] },
      );
    }
  }

  // Multi-layered sculpted pauldrons
  for (const s of [-1, 1] as const) {
    const pd = makeSculptedPauldron(
      ctx,
      isBehemoth ? 0.20 : isGolem ? 0.18 : 0.165,
      isObsTitan || isArchdevil ? 3 : 2,
      isObsTitan || isArchdevil ? trimMat : bodyMat,
      trimMat,
      s,
      isArchdevil || isPitFiend ? trimMat : undefined,
    );
    pd.position.set(s * (isBehemoth ? 0.35 : 0.30), 0.50, 0);
    torso.add(pd);
    if (isObsTitan) {
      ctx.add(torso, new THREE.OctahedronGeometry(0.068, 0), glowMat, {
        pos: [s * 0.38, 0.67, 0],
        scale: [0.65, 1.55, 0.65],
        cast: false,
      });
    }
  }

  // Sculpted horned/crowned head (no blocky cubes!)
  const head = new THREE.Group();
  head.position.set(0, isBehemoth ? 0.58 : 0.62, isBehemoth ? 0.22 : 0.04);
  torso.add(head);
  parts.head = head;

  if (isGolem) {
    ctx.add(head, new THREE.DodecahedronGeometry(0.145, 0), bodyMat, { pos: [0, 0.10, 0] });
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.BoxGeometry(0.052, 0.022, 0.036), glowMat, {
        pos: [s * 0.048, 0.11, 0.125],
        cast: false,
      });
    }
    for (let i = -1; i <= 1; i++) {
      ctx.add(head, new THREE.OctahedronGeometry(0.052, 0), glowMat, {
        pos: [i * 0.08, 0.25 + (i === 0 ? 0.04 : 0), -0.02],
        scale: [0.65, 1.45, 0.65],
        cast: false,
      });
    }
  } else if (isBehemoth) {
    ctx.add(head, new THREE.SphereGeometry(0.135, 12, 10), bodyMat, {
      pos: [0, 0.09, 0.03],
      scale: [1.08, 0.92, 1.15],
    });
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.SphereGeometry(0.022, 8, 6), glowMat, {
        pos: [s * 0.055, 0.11, 0.15],
        cast: false,
      });
      ctx.add(
        head,
        makeTaperedTube([[s * 0.08, 0.14, 0], [s * 0.20, 0.26, 0.06], [s * 0.22, 0.34, 0.14]], 0.032, 0.008, 10, 7),
        trimMat,
      );
      ctx.add(head, new THREE.ConeGeometry(0.020, 0.09, 6), ctx.mat(0xd8ceb8, { tex: 'stoneBone' }), {
        pos: [s * 0.065, 0.03, 0.15],
        rot: [-0.25, 0, -s * 0.2],
      });
    }
  } else {
    const helm = makeSculptedHelm(
      ctx,
      isObsTitan ? 'horned_crown' : 'great',
      isObsTitan || isArchdevil ? trimMat : bodyMat,
      trimMat,
      glowMat,
      1.18,
    );
    head.add(helm);
    if (isArchdevil || isPitFiend) {
      for (const s of [-1, 1] as const) {
        ctx.add(
          head,
          makeTaperedTube(
            [[s * 0.09, 0.22, 0], [s * 0.22, 0.36, -0.06], [s * 0.25, 0.48, 0.04]],
            0.034,
            0.008,
            12,
            8,
          ),
          isArchdevil ? trimMat : ctx.mat(0x281e1c, { tex: 'stoneBone' }),
        );
      }
    }
  }

  // Sculpted articulated arms
  const armSpan = isBehemoth ? 0.36 : 0.32;
  const leftArm = makeSculptedArm(ctx, {
    side: 1,
    upperLen: 0.26,
    foreLen: 0.26,
    radius: isBehemoth ? 0.10 : 0.082,
    upperMat: bodyMat,
    bracerMat: isObsTitan || isArchdevil || isPitFiend ? trimMat : bodyMat,
    handMat: trimMat,
    forwardReach: 0.16,
  });
  leftArm.position.set(armSpan, 0.48, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = makeSculptedArm(ctx, {
    side: -1,
    upperLen: 0.26,
    foreLen: 0.26,
    radius: isBehemoth ? 0.10 : 0.082,
    upperMat: bodyMat,
    bracerMat: isObsTitan || isArchdevil || isPitFiend ? trimMat : bodyMat,
    handMat: trimMat,
    forwardReach: 0.16,
  });
  rightArm.position.set(-armSpan, 0.48, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  // Massive sculpted titan armaments
  if (isObsTitan || isArchdevil) {
    const weapon = buildWeapon(
      ctx,
      isObsTitan ? 'glaive' : 'dread_sword',
      trimMat,
      ctx.mat(0x231d28, { tex: 'stoneBone' }),
      trimMat,
      glowMat,
    );
    weapon.scale.setScalar(1.22);
    weapon.position.set(-0.025, -0.44, 0.18);
    weapon.rotation.set(Math.PI * 0.30, 0, 0.10);
    rightArm.add(weapon);
    parts.weapon = weapon;
  } else if (isPitFiend) {
    const whip = buildWeapon(ctx, 'lava_whip', trimMat, ctx.mat(0x2d1a16), trimMat, glowMat);
    whip.scale.setScalar(1.18);
    whip.position.set(-0.025, -0.42, 0.18);
    rightArm.add(whip);
    parts.weapon = whip;
  } else if (isGolem) {
    const hammer = buildWeapon(ctx, 'warhammer', bodyMat, ctx.mat(0x2e2a28), trimMat, glowMat);
    hammer.scale.setScalar(1.08);
    hammer.position.set(-0.025, -0.40, 0.18);
    hammer.rotation.set(Math.PI * 0.28, 0, 0.08);
    rightArm.add(hammer);
    parts.weapon = hammer;
  }

  // Winged devils (Archdevil & Pit Fiend)
  if (isArchdevil || isPitFiend) {
    const dMem = ctx.mat(isArchdevil ? 0x5c0c1f : 0x6e1a14, {
      emissive: glowColor,
      emissiveIntensity: 0.45,
      side: THREE.DoubleSide,
      tex: 'wing',
    });
    const leftWing = buildWing(ctx, 1, {
      span: isArchdevil ? 1.05 : 0.88,
      height: isArchdevil ? 0.90 : 0.74,
      sweepBack: 0.48,
      boneMat: trimMat,
      membraneMat: dMem,
      clawMat: trimMat,
      style: 'tattered',
    });
    leftWing.position.set(0.14, 0.50, -0.16);
    torso.add(leftWing);
    parts.leftWing = leftWing;

    const rightWing = buildWing(ctx, -1, {
      span: isArchdevil ? 1.05 : 0.88,
      height: isArchdevil ? 0.90 : 0.74,
      sweepBack: 0.48,
      boneMat: trimMat,
      membraneMat: dMem,
      clawMat: trimMat,
      style: 'tattered',
    });
    rightWing.position.set(-0.14, 0.50, -0.16);
    torso.add(rightWing);
    parts.rightWing = rightWing;
  }

  // Orbiting arcane shards / embers
  if (isObsTitan || isArchdevil || isBehemoth || isPitFiend) {
    const aura = new THREE.Group();
    populateAuraMotes(
      ctx,
      aura,
      isObsTitan || isArchdevil ? 8 : 6,
      isBehemoth ? 0.74 : 0.68,
      isObsTitan ? 1.15 : 0.92,
      0.34,
      glowColor,
      0.048,
      isObsTitan ? 'crystal' : 'ember',
    );
    model.add(aura);
    parts.auraGroup = aura;
  }

  return isBehemoth ? 1.50 : isGolem ? 1.44 : isObsTitan || isArchdevil ? 1.76 : 1.60;
}

/* -------------------------------------------------------------------------- */
/*  3. KNIGHTS — Full Sculpted Plate, Layered Pauldrons, Visors & Capes       */
/* -------------------------------------------------------------------------- */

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
    ? ctx.mat(0x9e2320, { metalness: 0.68, roughness: 0.28, tex: 'plate' })
    : isDread
      ? ctx.mat(0x2c303e, { metalness: 0.84, roughness: 0.24, tex: 'plate' })
      : isOrc
        ? ctx.mat(0x4b5b32, { metalness: 0.12, roughness: 0.70, tex: 'hide' })
        : ctx.mat(0x3a3e4d, { metalness: 0.26, roughness: 0.66, tex: 'stoneBone', flatShading: true });

  const trimMat = isDraconid
    ? ctx.mat(0xdab458, { metalness: 0.88, roughness: 0.20, tex: 'plate' })
    : isDread
      ? ctx.mat(0x7c8496, { metalness: 0.82, roughness: 0.28, tex: 'plate' })
      : isOrc
        ? ctx.mat(0x666870, { metalness: 0.72, roughness: 0.36, tex: 'plate' })
        : ctx.mat(0x5d6778, { metalness: 0.44, roughness: 0.50, tex: 'stoneBone' });

  const glowColor = isDraconid ? 0xf97316 : isDread ? 0xfb7185 : isOrc ? 0xf59e0b : 0x8b5cf6;
  const glowMat = ctx.glow(glowColor, glowColor, 2.05, { flash: false });

  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = makeSculptedLeg(ctx, {
      length: 0.44,
      thighR: 0.074,
      shinR: 0.056,
      thighMat: isOrc ? plateMat : plateMat,
      greaveMat: isOrc ? trimMat : plateMat,
      kneeMat: trimMat,
      bootMat: trimMat,
      side: s,
      armored: true,
    });
    leg.position.set(s * 0.13, 0.44, 0);
    model.add(leg);
    legs.push(leg);
  }
  parts.legs = legs;

  const torso = new THREE.Group();
  torso.position.set(0, 0.46, 0);
  model.add(torso);
  parts.torso = torso;

  ctx.add(
    torso,
    makeSculptedTorso({
      height: 0.48,
      hipR: 0.15,
      waistR: 0.135,
      chestR: isOrc ? 0.23 : 0.20,
      shoulderR: isOrc ? 0.25 : 0.22,
      depthRatio: 0.78,
    }),
    plateMat,
  );
  torso.add(
    makeSculptedCuirass(
      ctx,
      isOrc ? 0.44 : 0.39,
      0.46,
      0.29,
      isOrc ? trimMat : plateMat,
      trimMat,
      isSentinel || isDraconid || isDread ? glowMat : undefined,
      true,
    ),
  );

  if (isDraconid || isDread) {
    ctx.add(
      torso,
      makeCapeGeometry(0.32, 0.54, 0.72, 0.24),
      ctx.mat(isDraconid ? 0x861f1d : 0x421020, { tex: 'cloth', roughness: 0.76, side: THREE.DoubleSide }),
      { pos: [0, 0.47, -0.14] },
    );
  }

  // Layered overlapping pauldrons
  for (const s of [-1, 1] as const) {
    const pd = makeSculptedPauldron(
      ctx,
      isOrc ? 0.155 : 0.135,
      2,
      isDraconid || isDread ? plateMat : trimMat,
      trimMat,
      s,
      isOrc || isDread || isDraconid ? trimMat : undefined,
    );
    pd.position.set(s * 0.25, 0.41, 0);
    torso.add(pd);
  }

  // Sculpted head / helm
  const head = new THREE.Group();
  head.position.set(0, 0.50, 0.02);
  torso.add(head);
  parts.head = head;

  if (isOrc) {
    ctx.add(head, new THREE.SphereGeometry(0.115, 14, 12), plateMat, {
      pos: [0, 0.10, 0],
      scale: [1.0, 1.06, 1.08],
    });
    const pot = makeSculptedHelm(ctx, 'pot', trimMat, trimMat, glowMat, 0.96);
    pot.position.set(0, 0.07, 0);
    head.add(pot);
    ctx.add(
      head,
      makeTaperedTube([[0, 0.22, 0.02], [0, 0.33, -0.10], [0, 0.24, -0.24]], 0.042, 0.014, 10, 7),
      ctx.mat(0xa31f1d, { tex: 'cloth', roughness: 0.80 }),
    );
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.ConeGeometry(0.017, 0.078, 6), ctx.mat(0xddd2bc, { tex: 'stoneBone' }), {
        pos: [s * 0.052, 0.055, 0.11],
      });
    }
  } else {
    const helm = makeSculptedHelm(
      ctx,
      isDraconid ? 'great' : 'sallet',
      isDraconid ? trimMat : plateMat,
      trimMat,
      glowMat,
      1.04,
    );
    head.add(helm);
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube(
          [[s * 0.08, 0.16, 0], [s * 0.16, 0.26, -0.05], [s * 0.19, 0.36, 0.02]],
          0.022,
          0.006,
          10,
          7,
        ),
        isDraconid ? trimMat : plateMat,
      );
    }
    if (isDraconid) {
      ctx.add(
        head,
        makeTaperedTube([[0, 0.26, -0.02], [0, 0.34, -0.14], [0, 0.22, -0.25]], 0.036, 0.014, 9, 7),
        ctx.mat(0xb91c1c, { tex: 'cloth', roughness: 0.72 }),
      );
    }
  }

  // Sculpted articulated arms
  const leftArm = makeSculptedArm(ctx, {
    side: 1,
    upperLen: 0.20,
    foreLen: 0.20,
    radius: 0.056,
    upperMat: plateMat,
    bracerMat: trimMat,
    forwardReach: 0.16,
  });
  leftArm.position.set(0.25, 0.38, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = makeSculptedArm(ctx, {
    side: -1,
    upperLen: 0.20,
    foreLen: 0.20,
    radius: 0.056,
    upperMat: plateMat,
    bracerMat: trimMat,
    forwardReach: 0.16,
  });
  rightArm.position.set(-0.25, 0.38, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  const shield = buildShield(
    ctx,
    isOrc ? 'round' : isDread ? 'tower' : 'kite',
    isOrc ? 0.34 : 0.36,
    isOrc ? 0.34 : 0.56,
    plateMat,
    trimMat,
    glowMat,
  );
  shield.position.set(0.06, -0.24, 0.21);
  shield.rotation.set(0, 0.18, 0);
  leftArm.add(shield);
  parts.shield = shield;

  const weapon = buildWeapon(
    ctx,
    isDraconid ? 'greatsword' : isDread ? 'dread_sword' : isOrc ? 'mace' : 'halberd',
    isSentinel ? plateMat : trimMat,
    ctx.mat(0x3a2c24, { tex: 'cloth', roughness: 0.80 }),
    trimMat,
    glowMat,
  );
  weapon.position.set(-0.02, -0.32, 0.18);
  weapon.rotation.set(Math.PI * 0.32, 0, 0.10);
  rightArm.add(weapon);
  parts.weapon = weapon;

  if (isSentinel) {
    const stoneMem = ctx.mat(0x2c2f3d, {
      metalness: 0.18,
      roughness: 0.74,
      emissive: 0x5b21b6,
      emissiveIntensity: 0.28,
      side: THREE.DoubleSide,
      tex: 'stoneBone',
    });
    const leftWing = buildWing(ctx, 1, {
      span: 0.72,
      height: 0.58,
      sweepBack: 0.38,
      boneMat: trimMat,
      membraneMat: stoneMem,
      style: 'stone',
    });
    leftWing.position.set(0.14, 0.38, -0.14);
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
    rightWing.position.set(-0.14, 0.38, -0.14);
    torso.add(rightWing);
    parts.rightWing = rightWing;
  }

  return isSentinel ? 1.40 : 1.38;
}

/* -------------------------------------------------------------------------- */
/*  4. QUADRUPEDS & RIDERS — Anatomical Lupine Fur/Hide & Goblin Lancer       */
/* -------------------------------------------------------------------------- */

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

  // Deep-chested muscular canine torso tapered neatly to flank
  ctx.add(
    torso,
    makeTaperedTube(
      [[0, 0.02, -0.36 * s], [0, 0.03, -0.06 * s], [0, 0.09, 0.28 * s]],
      0.125 * s,
      0.18 * s,
      14,
      12,
      (t) => 1 + Math.sin(t * Math.PI) * 0.14,
    ),
    opts.furMat,
  );

  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    ctx.add(
      torso,
      new THREE.ConeGeometry((opts.flameRidge ? 0.040 : 0.034) * s, (opts.flameRidge ? 0.17 : 0.12) * s, 6),
      opts.flameRidge ? opts.glowMat : opts.accentMat,
      {
        pos: [0, (0.21 - f * 0.06) * s, (0.27 - f * 0.56) * s],
        rot: [-0.62, 0, 0],
        cast: !opts.flameRidge,
      },
    );
  }

  // Sculpted lupine skull + muzzle + cheeks + ears + jaw
  const head = new THREE.Group();
  head.position.set(0, 0.15 * s, 0.30 * s);
  torso.add(head);
  parts.head = head;

  ctx.add(head, new THREE.SphereGeometry(0.11 * s, 12, 10), opts.furMat, {
    pos: [0, 0.06 * s, 0.06 * s],
    scale: [0.95, 0.85, 1.18],
  });
  ctx.add(
    head,
    makeTaperedTube([[0, 0.055 * s, 0.14 * s], [0, 0.032 * s, 0.35 * s]], 0.068 * s, 0.036 * s, 10, 8),
    opts.furMat,
  );
  for (const side of [-1, 1] as const) {
    ctx.add(head, new THREE.ConeGeometry(0.030 * s, 0.13 * s, 6), opts.furMat, {
      pos: [side * 0.072 * s, 0.16 * s, 0.01 * s],
      rot: [-0.25, 0, -side * 0.32],
    });
    ctx.add(head, new THREE.SphereGeometry(0.020 * s, 8, 6), opts.glowMat, {
      pos: [side * 0.064 * s, 0.082 * s, 0.165 * s],
      cast: false,
    });
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.005, 0.12 * s);
  head.add(jaw);
  parts.jaw = jaw;
  ctx.add(
    jaw,
    makeTaperedTube([[0, 0, 0], [0, -0.018 * s, 0.22 * s]], 0.050 * s, 0.025 * s, 8, 6),
    opts.furMat,
  );

  // 4 sculpted digitigrade legs with claws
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
      makeTaperedTube(
        [[0, 0, 0], [0, -0.22 * s, lz > 0 ? 0.03 : -0.06], [0, -0.42 * s, 0.03]],
        0.064 * s,
        0.032 * s,
        10,
        8,
      ),
      opts.furMat,
    );
    ctx.add(leg, new THREE.SphereGeometry(0.044 * s, 8, 6), opts.accentMat, {
      pos: [0, -0.40 * s, 0.065 * s],
      scale: [0.95, 0.65, 1.35],
    });
    legs.push(leg);
  }
  parts.legs = legs;

  const tail = new THREE.Group();
  tail.position.set(0, 0.06 * s, -0.35 * s);
  torso.add(tail);
  parts.tail = tail;
  ctx.add(
    tail,
    makeTaperedTube([[0, 0, 0], [0, 0.04 * s, -0.18 * s], [0, 0.14 * s, -0.36 * s]], 0.046 * s, 0.014 * s, 12, 8),
    opts.flameRidge ? opts.glowMat : opts.furMat,
    { cast: !opts.flameRidge },
  );

  return torso;
}

function buildHound(ctx: BuildContext, model: THREE.Group, parts: CreatureRigParts): number {
  const furMat = ctx.mat(0x362022, { metalness: 0.18, roughness: 0.62, tex: 'hide' });
  const accentMat = ctx.mat(0x7c2420, { metalness: 0.25, roughness: 0.48, tex: 'hide' });
  const glowMat = ctx.glow(0xff6b1a, 0xff4500, 2.35, { flash: false });
  buildQuadrupedBody(ctx, model, parts, { furMat, accentMat, glowMat, flameRidge: true, scale: 1.05 });
  return 0.96;
}

function buildRider(ctx: BuildContext, model: THREE.Group, parts: CreatureRigParts): number {
  const wargFur = ctx.mat(0x3c342e, { metalness: 0.04, roughness: 0.88, tex: 'hide' });
  const wargMane = ctx.mat(0x26201c, { metalness: 0.05, roughness: 0.92, tex: 'hide' });
  const eyeGlow = ctx.glow(0xf59e0b, 0xf59e0b, 2.0, { flash: false });
  const torso = buildQuadrupedBody(ctx, model, parts, {
    furMat: wargFur,
    accentMat: wargMane,
    glowMat: eyeGlow,
    flameRidge: false,
    scale: 1.08,
  });

  const leatherMat = ctx.mat(0x5c3a28, { roughness: 0.80, tex: 'cloth' });
  const skinMat = ctx.mat(0x5a6b3e, { roughness: 0.68, tex: 'hide' });
  const ironMat = ctx.mat(0x626875, { metalness: 0.78, roughness: 0.30, tex: 'plate' });
  ctx.add(torso, new THREE.BoxGeometry(0.28, 0.08, 0.26), leatherMat, { pos: [0, 0.18, -0.02] });

  const rider = new THREE.Group();
  rider.position.set(0, 0.22, -0.02);
  torso.add(rider);

  ctx.add(
    rider,
    makeSculptedTorso({ height: 0.28, hipR: 0.095, waistR: 0.085, chestR: 0.12, shoulderR: 0.13 }),
    leatherMat,
  );
  ctx.add(
    rider,
    makeCapeGeometry(0.17, 0.24, 0.32, 0.18),
    ctx.mat(0x9a201e, { tex: 'cloth', side: THREE.DoubleSide }),
    { pos: [0, 0.27, -0.09] },
  );

  // Refined goblin lancer head
  ctx.add(rider, new THREE.SphereGeometry(0.092, 12, 10), skinMat, { pos: [0, 0.35, 0.04] });
  ctx.add(rider, new THREE.ConeGeometry(0.024, 0.085, 6), skinMat, {
    pos: [0, 0.34, 0.125],
    rot: [Math.PI / 2 + 0.18, 0, 0],
  });
  const helm = makeSculptedHelm(ctx, 'pot', ironMat, ironMat, eyeGlow, 0.78);
  helm.position.set(0, 0.35, 0.02);
  rider.add(helm);
  for (const s of [-1, 1] as const) {
    ctx.add(rider, new THREE.ConeGeometry(0.022, 0.11, 6), skinMat, {
      pos: [s * 0.11, 0.35, 0.01],
      rot: [0, 0, -s * 1.25],
    });
  }

  const leftArm = makeSculptedArm(ctx, {
    side: 1,
    upperLen: 0.11,
    foreLen: 0.11,
    radius: 0.032,
    upperMat: skinMat,
    bracerMat: leatherMat,
    forwardReach: 0.14,
  });
  leftArm.position.set(0.13, 0.24, 0.02);
  rider.add(leftArm);
  parts.leftArm = leftArm;
  const buckler = buildShield(ctx, 'buckler', 0.24, 0.24, leatherMat, ironMat);
  buckler.position.set(0.05, -0.11, 0.18);
  leftArm.add(buckler);
  parts.shield = buckler;

  const rightArm = makeSculptedArm(ctx, {
    side: -1,
    upperLen: 0.11,
    foreLen: 0.11,
    radius: 0.032,
    upperMat: skinMat,
    bracerMat: leatherMat,
    forwardReach: 0.14,
  });
  rightArm.position.set(-0.13, 0.24, 0.02);
  rider.add(rightArm);
  parts.rightArm = rightArm;
  const spear = buildWeapon(ctx, 'spear', ironMat, leatherMat, ironMat);
  spear.position.set(-0.02, -0.04, 0.16);
  spear.rotation.set(Math.PI * 0.42, 0, 0);
  rightArm.add(spear);
  parts.weapon = spear;

  return 1.26;
}

/* -------------------------------------------------------------------------- */
/*  5. ARCHERS — Hooded Ranger Cowl, Quiver, Gilded Bow & Heavy Crossbow      */
/* -------------------------------------------------------------------------- */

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
    ? ctx.mat(0x962220, { metalness: 0.18, roughness: 0.56, tex: 'cloth' })
    : isCrossbow
      ? ctx.mat(0x322d44, { metalness: 0.26, roughness: 0.62, tex: 'cloth' })
      : ctx.mat(0x5a6b3e, { metalness: 0.05, roughness: 0.72, tex: 'hide' });

  const accentMat = isEmber
    ? ctx.mat(0xd4a94e, { metalness: 0.86, roughness: 0.22, tex: 'plate' })
    : isCrossbow
      ? ctx.mat(0xddd2bc, { metalness: 0.06, roughness: 0.64, tex: 'stoneBone' })
      : ctx.mat(0x63402c, { metalness: 0.06, roughness: 0.84, tex: 'cloth' });

  const glowColor = isEmber ? 0xff6b1a : isCrossbow ? 0xa78bfa : 0xf59e0b;
  const glowMat = ctx.glow(glowColor, glowColor, 2.25, { flash: false });

  const hScale = isSlinger ? 0.85 : 1.0;

  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = makeSculptedLeg(ctx, {
      length: 0.40 * hScale,
      thighR: 0.056 * hScale,
      shinR: 0.044 * hScale,
      thighMat: garbMat,
      greaveMat: isSlinger ? garbMat : accentMat,
      bootMat: ctx.mat(0x3a251a, { tex: 'cloth', roughness: 0.82 }),
      kneeMat: accentMat,
      side: s,
      armored: isCrossbow,
    });
    leg.position.set(s * 0.10 * hScale, 0.40 * hScale, 0);
    model.add(leg);
    legs.push(leg);
  }
  parts.legs = legs;

  const torso = new THREE.Group();
  torso.position.set(0, 0.41 * hScale, 0);
  model.add(torso);
  parts.torso = torso;

  ctx.add(
    torso,
    makeSculptedTorso({
      height: 0.42 * hScale,
      hipR: 0.125 * hScale,
      waistR: 0.11 * hScale,
      chestR: 0.165 * hScale,
      shoulderR: 0.18 * hScale,
    }),
    garbMat,
  );

  if (isEmber || isCrossbow) {
    torso.add(
      makeSculptedCuirass(
        ctx,
        0.31,
        0.38,
        0.24,
        isEmber ? garbMat : ctx.mat(0x282636, { tex: 'plate', metalness: 0.65, roughness: 0.36 }),
        accentMat,
        undefined,
        true,
      ),
    );
    const pd = makeSculptedPauldron(ctx, 0.095, 2, garbMat, accentMat, 1);
    pd.position.set(0.18, 0.36, 0);
    torso.add(pd);
    ctx.add(
      torso,
      makeCapeGeometry(0.25, 0.38, 0.60, 0.20),
      ctx.mat(isEmber ? 0x641818 : 0x221e30, { tex: 'cloth', side: THREE.DoubleSide }),
      { pos: [0, 0.40, -0.11] },
    );
  }

  if (isEmber) {
    // Detailed leather quiver with feathered ember arrows
    ctx.add(
      torso,
      new THREE.CylinderGeometry(0.050, 0.040, 0.30, 10),
      ctx.mat(0x523422, { tex: 'cloth', roughness: 0.80 }),
      { pos: [0.09, 0.33, -0.16], rot: [0.22, 0, -0.42] },
    );
    for (let i = -1; i <= 1; i++) {
      ctx.add(torso, new THREE.ConeGeometry(0.015, 0.065, 5), glowMat, {
        pos: [0.14 + i * 0.022, 0.49, -0.14],
        cast: false,
      });
    }
  } else if (isSlinger) {
    ctx.add(torso, new THREE.BoxGeometry(0.13, 0.11, 0.08), accentMat, { pos: [0.11, 0.06, 0.06] });
  }

  // Sculpted head + layered hooded cowl / goblin face
  const head = new THREE.Group();
  head.position.set(0, 0.45 * hScale, 0.02);
  torso.add(head);
  parts.head = head;

  if (isSlinger) {
    ctx.add(head, new THREE.SphereGeometry(0.10, 12, 10), garbMat, { pos: [0, 0.09, 0] });
    ctx.add(head, new THREE.ConeGeometry(0.024, 0.085, 6), garbMat, {
      pos: [0, 0.08, 0.10],
      rot: [Math.PI / 2 + 0.16, 0, 0],
    });
    const hood = makeSculptedHelm(ctx, 'pot', accentMat, accentMat, glowMat, 0.84);
    hood.position.set(0, 0.09, -0.01);
    head.add(hood);
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.ConeGeometry(0.024, 0.115, 6), garbMat, {
        pos: [s * 0.12, 0.09, 0.01],
        rot: [0, 0, -s * 1.25],
      });
      ctx.add(head, new THREE.SphereGeometry(0.016, 6, 6), glowMat, {
        pos: [s * 0.036, 0.10, 0.092],
        cast: false,
      });
    }
  } else {
    ctx.add(
      head,
      new THREE.SphereGeometry(0.092, 12, 10),
      isCrossbow ? accentMat : ctx.mat(0xd7a889, { roughness: 0.58 }),
      { pos: [0, 0.09, 0.02] },
    );
    // Draped ranger hood curving over cranium & sweeping back
    ctx.add(
      head,
      makeTaperedTube([[0, 0.06, 0.04], [0, 0.16, -0.03], [0, 0.13, -0.18]], 0.125, 0.028, 12, 10),
      garbMat,
    );
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.SphereGeometry(0.016, 7, 6), glowMat, {
        pos: [s * 0.034, 0.10, 0.104],
        cast: false,
      });
    }
  }

  const leftArm = makeSculptedArm(ctx, {
    side: 1,
    upperLen: 0.16 * hScale,
    foreLen: 0.16 * hScale,
    radius: 0.042 * hScale,
    upperMat: garbMat,
    bracerMat: accentMat,
    forwardReach: 0.24 * hScale,
  });
  leftArm.position.set(0.19 * hScale, 0.35 * hScale, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = makeSculptedArm(ctx, {
    side: -1,
    upperLen: 0.16 * hScale,
    foreLen: 0.16 * hScale,
    radius: 0.042 * hScale,
    upperMat: garbMat,
    bracerMat: accentMat,
    forwardReach: 0.22 * hScale,
  });
  rightArm.position.set(-0.19 * hScale, 0.35 * hScale, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  if (isEmber) {
    const bow = buildWeapon(ctx, 'recurve_bow', accentMat, ctx.mat(0x523422, { tex: 'cloth' }), accentMat, glowMat);
    bow.position.set(0.02, -0.19, 0.28);
    leftArm.add(bow);
    parts.weapon = bow;
  } else if (isCrossbow) {
    const xbow = buildWeapon(
      ctx,
      'crossbow',
      ctx.mat(0x464d5c, { metalness: 0.84, roughness: 0.26, tex: 'plate' }),
      ctx.mat(0x322422, { tex: 'cloth', roughness: 0.80 }),
      accentMat,
      glowMat,
    );
    xbow.position.set(-0.02, -0.16, 0.22);
    rightArm.add(xbow);
    parts.weapon = xbow;
  } else {
    rightArm.rotation.x = -0.95;
    const sling = buildWeapon(ctx, 'sling', accentMat, accentMat, accentMat, glowMat);
    sling.position.set(0, -0.14, 0.22);
    rightArm.add(sling);
    parts.weapon = sling;
  }

  return isSlinger ? 0.96 : 1.18;
}

/* -------------------------------------------------------------------------- */
/*  6. CASTERS — Pleated Ceremonial Robes, Halos, Tribal Masks & Wings        */
/* -------------------------------------------------------------------------- */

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
    ? ctx.mat(0xa11f1d, { metalness: 0.20, roughness: 0.54, tex: 'cloth' })
    : isShaman
      ? ctx.mat(0x443528, { metalness: 0.08, roughness: 0.86, tex: 'cloth' })
      : ctx.mat(0x580c20, { metalness: 0.36, roughness: 0.42, tex: 'cloth' });

  const accentMat = isPriestess
    ? ctx.mat(0xdcb252, { metalness: 0.90, roughness: 0.20, tex: 'plate' })
    : isShaman
      ? ctx.mat(0xdad0bc, { metalness: 0.06, roughness: 0.66, tex: 'stoneBone' })
      : ctx.mat(0xc69442, { metalness: 0.86, roughness: 0.24, tex: 'plate' });

  const glowColor = isPriestess ? 0xfbbf24 : isShaman ? 0xef4444 : 0xfb7185;
  const glowMat = ctx.glow(glowColor, glowColor, 2.35, { flash: false });

  const torso = new THREE.Group();
  torso.position.set(0, isPriestess ? 0.52 : 0.46, 0);
  model.add(torso);
  parts.torso = torso;

  if (isPriestess) {
    // Pleated bell-shaped LatheGeometry ceremonial robe
    const robePts = [
      new THREE.Vector2(0.004, -0.38),
      new THREE.Vector2(0.28, -0.38),
      new THREE.Vector2(0.24, -0.22),
      new THREE.Vector2(0.17, -0.04),
      new THREE.Vector2(0.125, 0.10),
      new THREE.Vector2(0.165, 0.24),
      new THREE.Vector2(0.12, 0.34),
      new THREE.Vector2(0.06, 0.36),
    ];
    ctx.add(torso, new THREE.LatheGeometry(robePts, 24), robeMat);
    ctx.add(torso, new THREE.TorusGeometry(0.275, 0.020, 8, 28), accentMat, {
      pos: [0, -0.37, 0],
      rot: [Math.PI / 2, 0, 0],
    });
    // Filigree gold collar mantle
    ctx.add(torso, new THREE.TorusGeometry(0.16, 0.026, 8, 22), accentMat, {
      pos: [0, 0.28, 0],
      rot: [Math.PI / 2, 0, 0],
    });
  } else if (isShaman) {
    const skirtPts = [
      new THREE.Vector2(0.004, -0.26),
      new THREE.Vector2(0.24, -0.26),
      new THREE.Vector2(0.19, 0.02),
      new THREE.Vector2(0.21, 0.26),
      new THREE.Vector2(0.12, 0.32),
    ];
    ctx.add(torso, new THREE.LatheGeometry(skirtPts, 20), robeMat);
    ctx.add(torso, new THREE.TorusGeometry(0.19, 0.030, 8, 16), accentMat, {
      pos: [0, 0.24, 0.02],
      rot: [Math.PI / 2 + 0.18, 0, 0],
    });
  } else {
    for (const s of [-1, 1] as const) {
      const leg = makeSculptedLeg(ctx, {
        length: 0.44,
        thighR: 0.052,
        shinR: 0.038,
        thighMat: ctx.mat(0x6e1a2e, { tex: 'hide', roughness: 0.46 }),
        greaveMat: accentMat,
        bootMat: accentMat,
        side: s,
        armored: true,
      });
      leg.position.set(s * 0.09, 0.44, 0);
      model.add(leg);
    }
    ctx.add(
      torso,
      makeSculptedTorso({ height: 0.38, hipR: 0.12, waistR: 0.095, chestR: 0.145, shoulderR: 0.15 }),
      robeMat,
    );
    ctx.add(torso, new THREE.TorusGeometry(0.135, 0.020, 8, 18), accentMat, {
      pos: [0, 0.26, 0],
      rot: [Math.PI / 2, 0, 0],
    });
  }

  const head = new THREE.Group();
  head.position.set(0, isSuccubus ? 0.39 : 0.36, 0.02);
  torso.add(head);
  parts.head = head;

  if (isPriestess) {
    ctx.add(head, new THREE.SphereGeometry(0.098, 14, 12), ctx.mat(0xdeb396, { roughness: 0.56 }), { pos: [0, 0.10, 0] });
    ctx.add(head, new THREE.TorusGeometry(0.195, 0.016, 8, 28), accentMat, { pos: [0, 0.15, -0.09] });
    for (let i = 0; i < 11; i++) {
      const a = (i / 10 - 0.5) * Math.PI * 1.2;
      ctx.add(head, new THREE.ConeGeometry(0.016, 0.12, 6), accentMat, {
        pos: [Math.sin(a) * 0.24, 0.15 + Math.cos(a) * 0.24, -0.09],
        rot: [0, 0, -a],
      });
    }
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.SphereGeometry(0.017, 7, 6), glowMat, { pos: [s * 0.036, 0.11, 0.088], cast: false });
    }
  } else if (isShaman) {
    ctx.add(head, new THREE.SphereGeometry(0.108, 12, 10), accentMat, { pos: [0, 0.10, 0.02] });
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube([[s * 0.08, 0.14, 0], [s * 0.18, 0.24, -0.06], [s * 0.16, 0.35, 0.02]], 0.024, 0.007, 10, 6),
        accentMat,
      );
      ctx.add(head, new THREE.SphereGeometry(0.022, 8, 6), glowMat, { pos: [s * 0.04, 0.10, 0.11], cast: false });
    }
    for (let i = -2; i <= 2; i++) {
      ctx.add(head, new THREE.ConeGeometry(0.026, 0.22, 6), ctx.mat(0xa11f1d, { tex: 'cloth' }), {
        pos: [i * 0.046, 0.24, -0.09],
        rot: [-0.55, 0, -i * 0.25],
      });
    }
  } else {
    ctx.add(head, new THREE.SphereGeometry(0.095, 14, 12), ctx.mat(0xa2344b, { tex: 'hide', roughness: 0.45 }), {
      pos: [0, 0.10, 0],
    });
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube([[s * 0.06, 0.17, 0], [s * 0.14, 0.28, -0.06], [s * 0.11, 0.37, -0.02]], 0.021, 0.006, 10, 6),
        accentMat,
      );
      ctx.add(head, new THREE.SphereGeometry(0.017, 7, 6), glowMat, { pos: [s * 0.036, 0.11, 0.088], cast: false });
    }
  }

  const armMat = isSuccubus ? ctx.mat(0x94283d, { tex: 'hide', roughness: 0.46 }) : robeMat;
  const leftArm = makeSculptedArm(ctx, {
    side: 1,
    upperLen: 0.15,
    foreLen: 0.15,
    radius: 0.038,
    upperMat: armMat,
    bracerMat: accentMat,
    forwardReach: 0.23,
  });
  leftArm.position.set(0.18, 0.28, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = makeSculptedArm(ctx, {
    side: -1,
    upperLen: 0.15,
    foreLen: 0.15,
    radius: 0.038,
    upperMat: armMat,
    bracerMat: accentMat,
    forwardReach: 0.23,
  });
  rightArm.position.set(-0.18, 0.28, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  if (isPriestess) {
    const staff = buildWeapon(ctx, 'staff_sun', accentMat, accentMat, accentMat, glowMat);
    staff.position.set(-0.02, -0.14, 0.25);
    staff.rotation.set(0.18, 0, 0);
    rightArm.add(staff);
    parts.weapon = staff;
    ctx.add(leftArm, new THREE.OctahedronGeometry(0.054, 0), glowMat, { pos: [0.02, -0.12, 0.26], cast: false });
  } else if (isShaman) {
    const totem = buildWeapon(ctx, 'staff_totem', accentMat, ctx.mat(0x523826, { tex: 'cloth' }), accentMat, glowMat);
    totem.position.set(-0.02, -0.16, 0.25);
    totem.rotation.set(0.16, 0, 0);
    rightArm.add(totem);
    parts.weapon = totem;
    ctx.add(leftArm, new THREE.OctahedronGeometry(0.050, 0), glowMat, { pos: [0.02, -0.12, 0.25], cast: false });
  } else {
    const whip = buildWeapon(ctx, 'lava_whip', accentMat, robeMat, accentMat, glowMat);
    whip.position.set(-0.02, -0.16, 0.23);
    rightArm.add(whip);
    parts.weapon = whip;
    ctx.add(leftArm, new THREE.SphereGeometry(0.064, 12, 10), glowMat, { pos: [0.02, -0.08, 0.24], cast: false });

    const wingMem = ctx.mat(0x5c0c20, {
      emissive: 0xe11d48,
      emissiveIntensity: 0.48,
      side: THREE.DoubleSide,
      tex: 'wing',
    });
    const leftWing = buildWing(ctx, 1, {
      span: 0.64,
      height: 0.54,
      sweepBack: 0.34,
      boneMat: accentMat,
      membraneMat: wingMem,
      style: 'dragon',
    });
    leftWing.position.set(0.10, 0.28, -0.10);
    torso.add(leftWing);
    parts.leftWing = leftWing;

    const rightWing = buildWing(ctx, -1, {
      span: 0.64,
      height: 0.54,
      sweepBack: 0.34,
      boneMat: accentMat,
      membraneMat: wingMem,
      style: 'dragon',
    });
    rightWing.position.set(-0.10, 0.28, -0.10);
    torso.add(rightWing);
    parts.rightWing = rightWing;
  }

  if (isPriestess || isShaman) {
    const aura = new THREE.Group();
    populateAuraMotes(ctx, aura, 6, 0.44, 0.78, 0.22, glowColor, 0.042, 'crystal');
    model.add(aura);
    parts.auraGroup = aura;
  }

  return isSuccubus ? 1.24 : 1.48;
}

/* -------------------------------------------------------------------------- */
/*  7. INFANTRY — Fine Reptilian Kobold, Natural Goblin/Orc, Bone Skeleton    */
/* -------------------------------------------------------------------------- */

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
    const impMat = ctx.mat(0xa1201d, { metalness: 0.18, roughness: 0.44, tex: 'hide' });
    const glowMat = ctx.glow(0xff6b1a, 0xff4500, 2.5, { flash: false });
    const wingMem = ctx.mat(0x3a1816, {
      emissive: 0xdc2626,
      emissiveIntensity: 0.62,
      side: THREE.DoubleSide,
      tex: 'wing',
    });

    const torso = new THREE.Group();
    torso.position.set(0, 0.46, 0);
    model.add(torso);
    parts.torso = torso;
    ctx.add(
      torso,
      makeSculptedTorso({ height: 0.34, hipR: 0.095, waistR: 0.082, chestR: 0.125, shoulderR: 0.135 }),
      impMat,
      { pos: [0, -0.14, 0] },
    );

    const head = new THREE.Group();
    head.position.set(0, 0.20, 0.04);
    torso.add(head);
    parts.head = head;
    ctx.add(head, new THREE.SphereGeometry(0.115, 14, 12), impMat, { pos: [0, 0.07, 0] });
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube([[s * 0.06, 0.14, 0], [s * 0.12, 0.24, -0.04]], 0.022, 0.006, 8, 6),
        ctx.mat(0x2d1f1c, { tex: 'stoneBone' }),
      );
      ctx.add(head, new THREE.SphereGeometry(0.020, 8, 6), glowMat, {
        pos: [s * 0.042, 0.08, 0.10],
        cast: false,
      });
    }

    const leftArm = makeSculptedArm(ctx, {
      side: 1,
      upperLen: 0.11,
      foreLen: 0.11,
      radius: 0.030,
      upperMat: impMat,
      bracerMat: impMat,
      forwardReach: 0.16,
    });
    leftArm.position.set(0.14, 0.08, 0.02);
    torso.add(leftArm);
    parts.leftArm = leftArm;
    ctx.add(leftArm, new THREE.SphereGeometry(0.052, 10, 8), glowMat, { pos: [0.02, -0.14, 0.18], cast: false });

    const rightArm = makeSculptedArm(ctx, {
      side: -1,
      upperLen: 0.11,
      foreLen: 0.11,
      radius: 0.030,
      upperMat: impMat,
      bracerMat: impMat,
      forwardReach: 0.16,
    });
    rightArm.position.set(-0.14, 0.08, 0.02);
    torso.add(rightArm);
    parts.rightArm = rightArm;
    ctx.add(rightArm, new THREE.SphereGeometry(0.052, 10, 8), glowMat, { pos: [-0.02, -0.14, 0.18], cast: false });

    const legs: THREE.Object3D[] = [];
    for (const s of [-1, 1] as const) {
      const leg = makeSculptedLeg(ctx, {
        length: 0.24,
        thighR: 0.038,
        shinR: 0.026,
        thighMat: impMat,
        greaveMat: impMat,
        side: s,
        armored: false,
      });
      leg.position.set(s * 0.07, -0.14, 0);
      torso.add(leg);
      legs.push(leg);
    }
    parts.legs = legs;

    const leftWing = buildWing(ctx, 1, {
      span: 0.50,
      height: 0.42,
      sweepBack: 0.28,
      boneMat: impMat,
      membraneMat: wingMem,
      style: 'imp',
    });
    leftWing.position.set(0.08, 0.08, -0.10);
    torso.add(leftWing);
    parts.leftWing = leftWing;

    const rightWing = buildWing(ctx, -1, {
      span: 0.50,
      height: 0.42,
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
    ctx.add(
      tail,
      makeTaperedTube([[0, 0, 0], [0.02, -0.06, -0.16], [0, 0.04, -0.34]], 0.028, 0.009, 12, 7),
      impMat,
    );
    ctx.add(tail, new THREE.ConeGeometry(0.034, 0.10, 6), glowMat, {
      pos: [0, 0.04, -0.36],
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
    });

    return 0.92;
  }

  // Natural desaturated dark-fantasy palettes with tactile PBR textures
  const bodyColor = isKobold
    ? 0xb0422a
    : isSkeleton
      ? 0xdad0ba
      : isOrc
        ? 0x4d5b34
        : 0x5a6b3e;
  const bodyTex = isKobold ? 'scales' : isSkeleton ? 'stoneBone' : 'hide';
  const bodyMat = ctx.mat(bodyColor, {
    metalness: isKobold ? 0.24 : 0.06,
    roughness: isKobold ? 0.42 : 0.72,
    tex: bodyTex,
  });
  const ironMat = ctx.mat(isKobold ? 0xb8863d : 0x5a606d, {
    metalness: 0.80,
    roughness: 0.30,
    tex: 'plate',
  });
  const leatherMat = ctx.mat(0x563926, { roughness: 0.82, tex: 'cloth' });
  const glowMat = ctx.glow(isSkeleton ? 0xa78bfa : 0xf59e0b, isSkeleton ? 0x7c3aed : 0xd97706, 2.2, {
    flash: false,
  });

  const hScale = isOrc ? 1.12 : isKobold || isGoblin ? 0.88 : 0.98;
  const legH = 0.38 * hScale;

  // Articulated anatomical legs
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1] as const) {
    const leg = makeSculptedLeg(ctx, {
      length: legH,
      thighR: (isSkeleton ? 0.032 : isOrc ? 0.072 : 0.052) * hScale,
      shinR: (isSkeleton ? 0.024 : isOrc ? 0.056 : 0.042) * hScale,
      thighMat: bodyMat,
      greaveMat: isKobold ? ironMat : isOrc ? leatherMat : bodyMat,
      bootMat: isSkeleton ? bodyMat : leatherMat,
      kneeMat: ironMat,
      side: s,
      armored: !isSkeleton,
    });
    leg.position.set(s * 0.10 * hScale, legH, 0);
    model.add(leg);
    legs.push(leg);
  }
  parts.legs = legs;

  const torso = new THREE.Group();
  torso.position.set(0, legH + 0.01, 0);
  model.add(torso);
  parts.torso = torso;

  if (isSkeleton) {
    ctx.add(torso, new THREE.CylinderGeometry(0.026, 0.026, 0.38, 10), bodyMat, { pos: [0, 0.19, -0.02] });
    for (let i = 0; i < 4; i++) {
      ctx.add(
        torso,
        new THREE.TorusGeometry(0.115 - Math.abs(i - 1.5) * 0.012, 0.016, 7, 16, Math.PI * 1.4),
        bodyMat,
        { pos: [0, 0.13 + i * 0.068, 0.02], rot: [Math.PI / 2, 0, Math.PI * 0.8] },
      );
    }
    ctx.add(torso, new THREE.OctahedronGeometry(0.048, 0), glowMat, {
      pos: [0, 0.22, 0.02],
      cast: false,
    });
    ctx.add(torso, new THREE.BoxGeometry(0.20, 0.07, 0.10), bodyMat, { pos: [0, 0.01, 0] });
    ctx.add(
      torso,
      makeCapeGeometry(0.22, 0.34, 0.50, 0.18),
      ctx.mat(0x2d2438, { tex: 'cloth', side: THREE.DoubleSide }),
      { pos: [0, 0.38, -0.09] },
    );
  } else {
    ctx.add(
      torso,
      makeSculptedTorso({
        height: 0.40 * hScale,
        hipR: (isOrc ? 0.155 : 0.115) * hScale,
        waistR: (isOrc ? 0.14 : 0.102) * hScale,
        chestR: (isOrc ? 0.22 : 0.145) * hScale,
        shoulderR: (isOrc ? 0.24 : 0.16) * hScale,
      }),
      isOrc ? bodyMat : isKobold ? bodyMat : leatherMat,
    );
    // Leather harness / bronze lamellar chestplate / studded orc war belt
    torso.add(
      makeSculptedCuirass(
        ctx,
        (isOrc ? 0.40 : 0.28) * hScale,
        0.36 * hScale,
        0.22 * hScale,
        isKobold ? ironMat : leatherMat,
        ironMat,
        isKobold ? ironMat : undefined,
        true,
      ),
    );
    if (isOrc) {
      const pd = makeSculptedPauldron(ctx, 0.135, 2, ironMat, ironMat, -1, ironMat);
      pd.position.set(-0.22 * hScale, 0.36 * hScale, 0);
      torso.add(pd);
    } else if (isKobold) {
      const pd = makeSculptedPauldron(ctx, 0.09, 2, ironMat, ironMat, 1);
      pd.position.set(0.16 * hScale, 0.34 * hScale, 0);
      torso.add(pd);

      const tail = new THREE.Group();
      tail.position.set(0, 0.06, -0.11);
      torso.add(tail);
      parts.tail = tail;
      ctx.add(
        tail,
        makeTaperedTube([[0, 0, 0], [0, -0.05, -0.22], [0.02, -0.01, -0.40]], 0.046, 0.011, 12, 8),
        bodyMat,
      );
      for (let i = 0; i < 3; i++) {
        ctx.add(tail, new THREE.ConeGeometry(0.012, 0.05, 5), ironMat, {
          pos: [0, 0.01, -0.10 - i * 0.11],
          rot: [-0.8, 0, 0],
        });
      }
    }
  }

  // Sculpted head / snout / tusked jaw / pot-helm
  const head = new THREE.Group();
  head.position.set(0, 0.42 * hScale, 0.02);
  torso.add(head);
  parts.head = head;

  if (isKobold) {
    ctx.add(head, new THREE.SphereGeometry(0.092, 12, 10), bodyMat, { pos: [0, 0.07, 0] });
    ctx.add(head, makeTaperedTube([[0, 0.06, 0.05], [0, 0.05, 0.21]], 0.052, 0.024, 9, 7), bodyMat);
    for (const s of [-1, 1] as const) {
      ctx.add(
        head,
        makeTaperedTube([[s * 0.045, 0.12, -0.02], [s * 0.07, 0.20, -0.11]], 0.018, 0.005, 8, 6),
        ctx.mat(0xdcd2bc, { tex: 'stoneBone' }),
      );
      ctx.add(head, new THREE.SphereGeometry(0.016, 7, 6), glowMat, {
        pos: [s * 0.042, 0.08, 0.10],
        cast: false,
      });
    }
  } else if (isSkeleton) {
    ctx.add(head, new THREE.SphereGeometry(0.092, 12, 10), bodyMat, { pos: [0, 0.09, 0] });
    ctx.add(head, new THREE.BoxGeometry(0.082, 0.058, 0.072), bodyMat, { pos: [0, 0.02, 0.04] });
    const pot = makeSculptedHelm(ctx, 'pot', ironMat, ironMat, glowMat, 0.82);
    pot.position.set(0, 0.08, 0);
    head.add(pot);
    for (const s of [-1, 1] as const) {
      ctx.add(head, new THREE.SphereGeometry(0.020, 8, 6), glowMat, {
        pos: [s * 0.036, 0.095, 0.085],
        cast: false,
      });
    }
  } else {
    ctx.add(head, new THREE.SphereGeometry(isOrc ? 0.115 : 0.096, 14, 12), bodyMat, { pos: [0, 0.09, 0] });
    if (isGoblin) {
      // Long hooked goblin nose & ribbed swept ears + riveted iron pot-helm
      ctx.add(head, new THREE.ConeGeometry(0.024, 0.088, 6), bodyMat, {
        pos: [0, 0.075, 0.105],
        rot: [Math.PI / 2 + 0.18, 0, 0],
      });
      for (const s of [-1, 1] as const) {
        ctx.add(head, new THREE.ConeGeometry(0.024, 0.125, 6), bodyMat, {
          pos: [s * 0.12, 0.10, 0.0],
          rot: [0, 0, -s * 1.25],
        });
        ctx.add(head, new THREE.SphereGeometry(0.015, 7, 6), glowMat, {
          pos: [s * 0.038, 0.098, 0.086],
          cast: false,
        });
      }
      const pot = makeSculptedHelm(ctx, 'pot', ironMat, ironMat, glowMat, 0.78);
      pot.position.set(0, 0.10, -0.01);
      head.add(pot);
    } else if (isOrc) {
      // Heavy brow ridge, topknot & prominent tusks
      ctx.add(head, new THREE.BoxGeometry(0.14, 0.038, 0.06), bodyMat, { pos: [0, 0.13, 0.085] });
      ctx.add(
        head,
        makeTaperedTube([[0, 0.19, -0.01], [0, 0.28, -0.09], [0, 0.22, -0.17]], 0.028, 0.010, 8, 6),
        ctx.mat(0x231d19, { tex: 'hide', roughness: 0.90 }),
      );
      for (const s of [-1, 1] as const) {
        ctx.add(head, new THREE.ConeGeometry(0.016, 0.072, 6), ctx.mat(0xddd2bc, { tex: 'stoneBone' }), {
          pos: [s * 0.052, 0.04, 0.11],
        });
        ctx.add(head, new THREE.SphereGeometry(0.016, 7, 6), glowMat, {
          pos: [s * 0.044, 0.108, 0.098],
          cast: false,
        });
      }
    }
  }

  // Articulated arms with bracers/gauntlets
  const leftArm = makeSculptedArm(ctx, {
    side: 1,
    upperLen: 0.14 * hScale,
    foreLen: 0.14 * hScale,
    radius: (isSkeleton ? 0.026 : isOrc ? 0.060 : 0.042) * hScale,
    upperMat: bodyMat,
    bracerMat: isSkeleton ? bodyMat : ironMat,
    forwardReach: 0.16 * hScale,
  });
  leftArm.position.set((isOrc ? 0.23 : 0.18) * hScale, 0.34 * hScale, 0);
  torso.add(leftArm);
  parts.leftArm = leftArm;

  const rightArm = makeSculptedArm(ctx, {
    side: -1,
    upperLen: 0.14 * hScale,
    foreLen: 0.14 * hScale,
    radius: (isSkeleton ? 0.026 : isOrc ? 0.060 : 0.042) * hScale,
    upperMat: bodyMat,
    bracerMat: isSkeleton ? bodyMat : ironMat,
    forwardReach: 0.16 * hScale,
  });
  rightArm.position.set(-(isOrc ? 0.23 : 0.18) * hScale, 0.34 * hScale, 0);
  torso.add(rightArm);
  parts.rightArm = rightArm;

  const shield = buildShield(
    ctx,
    isKobold || isGoblin ? 'buckler' : isSkeleton ? 'kite' : 'round',
    isOrc ? 0.34 : 0.28,
    isOrc ? 0.34 : 0.36,
    isOrc || isGoblin ? leatherMat : ironMat,
    ironMat,
    isKobold ? ironMat : undefined,
  );
  shield.position.set(0.05, -0.20 * hScale, 0.19);
  leftArm.add(shield);
  parts.shield = shield;

  const weapon = buildWeapon(
    ctx,
    isKobold || isSkeleton ? 'spear' : 'axe',
    isKobold ? ctx.mat(0x3a404c, { metalness: 0.88, roughness: 0.22, tex: 'plate' }) : ironMat,
    leatherMat,
    ironMat,
  );
  weapon.position.set(-0.02, -0.22 * hScale, 0.17);
  weapon.rotation.set(isKobold || isSkeleton ? Math.PI * 0.42 : Math.PI * 0.30, 0, 0.08);
  rightArm.add(weapon);
  parts.weapon = weapon;

  return isOrc ? 1.18 : isSkeleton ? 1.08 : 0.96;
}

/* -------------------------------------------------------------------------- */
/*  Public Factory — Exact Half Scale (tierScale * 0.72)                      */
/* -------------------------------------------------------------------------- */

export function buildCreatureFigurine(
  unit: CombatUnit,
  def: UnitDefinition,
): CreatureFigurineRig {
  const ctx = new BuildContext();
  const root = new THREE.Group();
  root.name = `unit_${unit.uid}`;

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

  // Exact half-scale tabletop miniatures (~half of previous 1.45) preserving dramatic tier hierarchy
  const modelScale = tierScale * 0.72;
  modelGroup.scale.setScalar(modelScale);
  modelGroup.position.y = baseHeight;

  const hoverClearance = flying
    ? archetype === 'dragon'
      ? def.tier >= 6
        ? 0.14
        : 0.09
      : archetype === 'titan'
        ? 0.12
        : archetype === 'knight'
          ? 0.09
          : 0.08
    : 0;

  const scaledHeight = localHeight * modelScale;
  const badgeAnchorY = baseHeight + scaledHeight + hoverClearance + 0.24;

  // Generous invisible raycast cylinder so halved figurines stay effortless to click/hover on PC & touch
  const hitHeight = Math.max(1.05, baseHeight + scaledHeight + hoverClearance + 0.18);
  const hitRadius = Math.min(0.72, Math.max(baseRadius * 1.38, 0.54));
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
