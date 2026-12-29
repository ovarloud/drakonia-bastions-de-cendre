import * as THREE from 'three';
import type { HexCoord } from '../../types/game';
import { hexToWorld3D } from './hex3dMath';

interface ActiveVfx {
  group: THREE.Group;
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  update(dt: number, elapsed: number): boolean;
}

function createGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(255, 236, 180, 0.85)');
  grad.addColorStop(0.68, 'rgba(255, 128, 36, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a tapered crescent blade ribbon lying in the XZ plane, curving around the origin.
 */
function createCrescentSlashGeometry(radius: number, maxWidth: number, arcAngle: number, segments = 18): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = (t - 0.5) * arcAngle;
    const taper = Math.sin(t * Math.PI);
    const width = maxWidth * Math.pow(taper, 0.72);
    const rOuter = radius + width * 0.5;
    const rInner = Math.max(0.05, radius - width * 0.5);

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    positions.push(
      sin * rInner, 0, cos * rInner,
      sin * rOuter, 0, cos * rOuter,
    );
    uvs.push(t, 0, t, 1);

    if (i < segments) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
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
 * Builds a jagged volcanic meteor boulder geometry with displaced rock ridges.
 */
function createMeteorBoulderGeometry(radius: number): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(radius, 1);
  const pos = base.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const ridge = 1 - Math.abs(Math.sin(nx * 3.9 + ny * 2.1) * Math.cos(nz * 4.3));
    const disp = 0.76 + ridge * 0.42;
    pos.setXYZ(i, nx * radius * disp, ny * radius * disp, nz * radius * disp);
  }
  const faceted = base.index ? base.toNonIndexed() : base.clone();
  base.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

interface ParticleState {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  baseScale: number;
  delay: number;
  life: number;
  gravity: number;
}

export class Vfx3DManager {
  private readonly scene: THREE.Scene;
  private readonly active: ActiveVfx[] = [];
  private readonly root = new THREE.Group();

  // Shared read-only base geometries & sprite texture (disposed only in Vfx3DManager.dispose())
  private readonly sphereGeo = new THREE.IcosahedronGeometry(1, 1);
  private readonly sparkGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly shardGeo = new THREE.ConeGeometry(0.18, 1.0, 5);
  private readonly ringGeo = new THREE.TorusGeometry(1, 0.085, 6, 24);
  private readonly discGeo = new THREE.CircleGeometry(1, 20);
  private readonly pillarGeo = new THREE.CylinderGeometry(0.28, 0.56, 1.0, 12, 1, true);
  private readonly shaftGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.78, 6);
  private readonly headGeo = new THREE.ConeGeometry(0.082, 0.25, 6);
  private readonly glowTex = createGlowTexture();

  private shakeIntensity = 0;
  private shakeClock = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'drakonia_vfx_3d';
    this.discGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(Math.PI / 2);
    this.pillarGeo.translate(0, 0.5, 0);
    this.shardGeo.translate(0, 0.45, 0);
    this.shaftGeo.rotateX(Math.PI / 2);
    this.headGeo.rotateX(Math.PI / 2);
    this.headGeo.translate(0, 0, 0.44);
    this.scene.add(this.root);
  }

  private addEffect(vfx: ActiveVfx): void {
    this.root.add(vfx.group);
    this.active.push(vfx);
  }

  private triggerShake(intensity: number): void {
    this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, intensity));
  }

  private disposeEffect(vfx: ActiveVfx): void {
    this.root.remove(vfx.group);
    for (const g of vfx.ownedGeometries) g.dispose();
    for (const m of vfx.ownedMaterials) m.dispose();
  }

  private toWorldVec(coord: HexCoord, y: number): THREE.Vector3 {
    const wp = hexToWorld3D(coord);
    return new THREE.Vector3(wp.x, y, wp.z);
  }

  /**
   * Sweeping glowing 3D crescent blade ribbon curving across target + flying hot metallic sparks.
   */
  spawnSlash(from: HexCoord, to: HexCoord, color = '#ffbe66'): void {
    const fromP = this.toWorldVec(from, 1.0);
    const toP = this.toWorldVec(to, 1.02);
    const yaw = Math.atan2(toP.x - fromP.x, toP.z - fromP.z);

    const group = new THREE.Group();
    group.position.copy(toP);
    group.rotation.y = yaw;

    const tiltPivot = new THREE.Group();
    tiltPivot.rotation.z = Math.random() > 0.5 ? 0.52 : -0.48;
    group.add(tiltPivot);

    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const outerGeo = createCrescentSlashGeometry(0.92, 0.34, Math.PI * 0.85, 18);
    const innerGeo = createCrescentSlashGeometry(0.95, 0.14, Math.PI * 0.72, 16);
    ownedGeometries.push(outerGeo, innerGeo);

    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMaterials.push(outerMat, innerMat, sparkMat);

    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    tiltPivot.add(outerMesh, innerMesh);

    // 18 hot metallic spark particles bursting tangentially across the hit
    const sparks: ParticleState[] = [];
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, sparkMat);
      const ang = (Math.random() - 0.5) * 2.2;
      const spd = 2.4 + Math.random() * 4.2;
      const sc = 0.045 + Math.random() * 0.055;
      mesh.scale.set(sc, sc * 0.7, sc * 2.2);
      mesh.position.set(Math.sin(ang) * 0.25, (Math.random() - 0.5) * 0.3, Math.cos(ang) * 0.25);
      tiltPivot.add(mesh);
      sparks.push({
        mesh,
        vx: Math.sin(ang) * spd + 1.4,
        vy: 1.2 + Math.random() * 3.0,
        vz: Math.cos(ang) * spd * 0.65,
        rotX: Math.random() * 6,
        rotY: Math.random() * 6,
        baseScale: sc,
        delay: 0,
        life: 0.36 + Math.random() * 0.16,
        gravity: 9.8,
      });
    }

    let age = 0;
    const duration = 0.5;
    this.triggerShake(0.08);

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        const t = age / duration;
        if (t >= 1) return false;

        // Whip crescent swiftly around the target
        const sweepT = Math.min(1, t * 2.2);
        const eased = 1 - Math.pow(1 - sweepT, 3);
        outerMesh.rotation.y = -1.35 + eased * 2.5;
        innerMesh.rotation.y = -1.25 + eased * 2.6;
        const fade = Math.max(0, 1 - Math.pow(t, 1.35));
        outerMat.opacity = fade * 0.92;
        innerMat.opacity = Math.max(0, 1 - t * 1.9);
        const sc = 0.85 + eased * 0.42;
        outerMesh.scale.setScalar(sc);
        innerMesh.scale.setScalar(sc * 1.02);

        sparkMat.opacity = Math.max(0, 1 - Math.pow(t, 1.2));
        for (const s of sparks) {
          s.vy -= s.gravity * dt;
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.mesh.rotation.x += s.rotX * dt;
          s.mesh.rotation.y += s.rotY * dt;
          const st = Math.max(0, 1 - age / s.life);
          s.mesh.scale.set(s.baseScale * st, s.baseScale * 0.7 * st, s.baseScale * 2.2 * st);
        }
        return true;
      },
    });
  }

  /**
   * Glowing 3D arrow/bolt/firebolt flying along crisp parabolic arc with ember trail + impact burst.
   */
  spawnProjectile(from: HexCoord, to: HexCoord, isTower = false, color?: string): void {
    const startY = isTower ? 3.2 : 1.15;
    const endY = 0.78;
    const startP = this.toWorldVec(from, startY);
    const endP = this.toWorldVec(to, endY);
    const dist = startP.distanceTo(endP);
    const flightTime = Math.max(0.24, Math.min(0.56, 0.22 + dist * 0.028));
    const arcHeight = isTower ? Math.max(2.1, dist * 0.26) : Math.max(0.75, dist * 0.16);
    const projColor = color ?? (isTower ? '#ff6a18' : '#ffd878');

    const group = new THREE.Group();
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const projMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(projColor),
      transparent: true,
      opacity: 1.0,
    });
    const trailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isTower ? '#ff8b2b' : projColor),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const impactRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(projColor),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(projMat, trailMat, impactRingMat);

    const projectile = new THREE.Group();
    if (isTower) {
      // Flaming siege ember-bolt
      const core = new THREE.Mesh(this.sphereGeo, projMat);
      core.scale.setScalar(0.24);
      const aura = new THREE.Mesh(this.sphereGeo, trailMat);
      aura.scale.setScalar(0.38);
      projectile.add(aura, core);
    } else {
      // Crisp 3D glowing arrow/bolt
      const shaft = new THREE.Mesh(this.shaftGeo, projMat);
      const head = new THREE.Mesh(this.headGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      ownedMaterials.push(head.material as THREE.Material);
      const fletch = new THREE.Mesh(this.sphereGeo, trailMat);
      fletch.scale.set(0.08, 0.08, 0.24);
      fletch.position.z = -0.34;
      projectile.add(shaft, head, fletch);
    }
    group.add(projectile);

    // Pre-allocated trail beads updated sequentially along the flight arc
    const trailCount = 12;
    const trailMeshes: THREE.Mesh[] = [];
    const trailAges = new Float32Array(trailCount);
    for (let i = 0; i < trailCount; i++) {
      const tm = new THREE.Mesh(this.sphereGeo, trailMat);
      tm.visible = false;
      tm.scale.setScalar(isTower ? 0.16 : 0.085);
      group.add(tm);
      trailMeshes.push(tm);
    }

    // Impact ring & burst sparks
    const ring = new THREE.Mesh(this.ringGeo, impactRingMat);
    ring.position.copy(endP);
    ring.visible = false;
    group.add(ring);

    const burstSparks: ParticleState[] = [];
    const burstCount = isTower ? 18 : 12;
    for (let i = 0; i < burstCount; i++) {
      const sm = new THREE.Mesh(this.sparkGeo, trailMat);
      sm.visible = false;
      sm.position.copy(endP);
      const a = (i / burstCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.0 + Math.random() * (isTower ? 4.2 : 2.8);
      group.add(sm);
      burstSparks.push({
        mesh: sm,
        vx: Math.cos(a) * spd,
        vy: 1.5 + Math.random() * 2.8,
        vz: Math.sin(a) * spd,
        rotX: 4 + Math.random() * 5,
        rotY: 4 + Math.random() * 5,
        baseScale: isTower ? 0.095 : 0.065,
        delay: 0,
        life: 0.34,
        gravity: 9.2,
      });
    }

    const currPos = new THREE.Vector3();
    const nextPos = new THREE.Vector3();
    const evalArc = (u: number, out: THREE.Vector3) => {
      out.lerpVectors(startP, endP, u);
      out.y += Math.sin(u * Math.PI) * arcHeight;
    };

    let age = 0;
    let trailIdx = 0;
    let trailTimer = 0;
    let impacted = false;
    const postDuration = 0.38;

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        if (!impacted) {
          const u = Math.min(1, age / flightTime);
          evalArc(u, currPos);
          evalArc(Math.min(1, u + 0.04), nextPos);
          projectile.position.copy(currPos);
          projectile.lookAt(nextPos);

          trailTimer += dt;
          if (trailTimer >= flightTime / trailCount) {
            trailTimer = 0;
            const tm = trailMeshes[trailIdx % trailCount];
            tm.position.copy(currPos);
            tm.visible = true;
            trailAges[trailIdx % trailCount] = 0.001;
            trailIdx++;
          }

          if (u >= 1) {
            impacted = true;
            projectile.visible = false;
            ring.visible = true;
            for (const s of burstSparks) s.mesh.visible = true;
            this.triggerShake(isTower ? 0.14 : 0.05);
          }
        } else {
          const ia = age - flightTime;
          const it = ia / postDuration;
          if (it >= 1) return false;

          const rs = 0.35 + it * (isTower ? 1.55 : 0.95);
          ring.scale.set(rs, rs, rs);
          impactRingMat.opacity = Math.max(0, 1 - it);

          for (const s of burstSparks) {
            s.vy -= s.gravity * dt;
            s.mesh.position.x += s.vx * dt;
            s.mesh.position.y += s.vy * dt;
            s.mesh.position.z += s.vz * dt;
            s.mesh.rotation.x += s.rotX * dt;
            s.mesh.rotation.y += s.rotY * dt;
            const sc = s.baseScale * Math.max(0, 1 - it);
            s.mesh.scale.setScalar(sc);
          }
        }

        // Fade trail beads
        for (let i = 0; i < trailCount; i++) {
          if (trailAges[i] > 0) {
            trailAges[i] += dt;
            const ft = Math.max(0, 1 - trailAges[i] / 0.24);
            const sc = (isTower ? 0.18 : 0.09) * ft;
            trailMeshes[i].scale.setScalar(sc);
            if (ft <= 0.02) trailMeshes[i].visible = false;
          }
        }
        return true;
      },
    });
  }

  /**
   * Volumetric roaring 3D jet of layered golden-orange-crimson fire spheres & embers streaming across target (+ secondary).
   */
  spawnDragonBreath(from: HexCoord, to: HexCoord, secondary?: HexCoord): void {
    const fromP = this.toWorldVec(from, 1.65);
    const toP = this.toWorldVec(to, 0.72);
    const dir = new THREE.Vector3().subVectors(toP, fromP).normalize();
    const startP = fromP.clone().addScaledVector(dir, 0.45);
    const farCoord = secondary ?? to;
    const endP = this.toWorldVec(farCoord, 0.56).addScaledVector(new THREE.Vector3(dir.x, 0, dir.z).normalize(), 0.45);

    const group = new THREE.Group();
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3a8,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const midMat = new THREE.MeshBasicMaterial({
      color: 0xff6e14,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xc91e0e,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const scorchMat = new THREE.MeshBasicMaterial({
      color: 0xff5a14,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashSpriteMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffc864,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMaterials.push(coreMat, midMat, outerMat, scorchMat, flashSpriteMat);

    // Volumetric muzzle bloom sprite at the dragon's jaw
    const muzzleSprite = new THREE.Sprite(flashSpriteMat);
    muzzleSprite.position.copy(startP);
    muzzleSprite.scale.setScalar(1.3);
    group.add(muzzleSprite);

    // Scorch ground flash under primary & secondary hexes
    const scorch1 = new THREE.Mesh(this.discGeo, scorchMat);
    scorch1.position.set(toP.x, 0.045, toP.z);
    group.add(scorch1);

    let scorch2: THREE.Mesh | null = null;
    if (secondary) {
      const sp = this.toWorldVec(secondary, 0.045);
      scorch2 = new THREE.Mesh(this.discGeo, scorchMat);
      scorch2.position.copy(sp);
      group.add(scorch2);
    }

    // 32-42 layered billowing fire spheres streaming along the breath cone
    const puffs: {
      mesh: THREE.Mesh;
      delay: number;
      life: number;
      spreadX: number;
      spreadY: number;
      spreadZ: number;
      maxScale: number;
    }[] = [];

    const count = secondary ? 42 : 32;
    for (let i = 0; i < count; i++) {
      const layer = i % 3;
      const mat = layer === 0 ? coreMat : layer === 1 ? midMat : outerMat;
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.visible = false;
      group.add(mesh);
      puffs.push({
        mesh,
        delay: (i / count) * 0.42,
        life: 0.38 + Math.random() * 0.24,
        spreadX: (Math.random() - 0.5) * 0.95,
        spreadY: (Math.random() - 0.42) * 0.65,
        spreadZ: (Math.random() - 0.5) * 0.95,
        maxScale: layer === 0 ? 0.32 : layer === 1 ? 0.52 : 0.68,
      });
    }

    let age = 0;
    const duration = 0.98;
    this.triggerShake(0.2);

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        const globalT = age / duration;
        if (globalT >= 1) return false;

        // Billowing stream progression
        for (const p of puffs) {
          const localAge = age - p.delay;
          if (localAge < 0 || localAge > p.life) {
            p.mesh.visible = false;
            continue;
          }
          p.mesh.visible = true;
          const u = localAge / p.life;
          const eased = 1 - Math.pow(1 - u, 1.8);
          p.mesh.position.lerpVectors(startP, endP, eased);
          p.mesh.position.x += p.spreadX * eased;
          p.mesh.position.y += p.spreadY * eased + u * 0.38;
          p.mesh.position.z += p.spreadZ * eased;

          const scaleEnv = Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.72) * (0.35 + eased * 0.95);
          p.mesh.scale.setScalar(p.maxScale * scaleEnv);
          p.mesh.rotation.y += dt * 3.0;
        }

        const sf = Math.max(0, Math.sin(Math.min(1, globalT * 1.35) * Math.PI));
        scorchMat.opacity = sf * 0.65;
        const ss = 0.4 + globalT * 0.95;
        scorch1.scale.setScalar(ss);
        if (scorch2) scorch2.scale.setScalar(ss * 0.92);

        const globalFade = globalT > 0.68 ? (1 - globalT) / 0.32 : 1;
        coreMat.opacity = 0.95 * globalFade;
        midMat.opacity = 0.85 * globalFade;
        outerMat.opacity = 0.68 * globalFade;
        flashSpriteMat.opacity = Math.max(0, (1 - globalT * 1.45) * 0.92);
        muzzleSprite.scale.setScalar(1.1 + Math.sin(age * 28) * 0.25);
        return true;
      },
    });
  }

  /**
   * Blazing 3D fireball arcing down + expanding fiery ring shockwave + sparks + gentle shake.
   */
  spawnFireSpell(from: HexCoord | undefined, to: HexCoord): void {
    const endP = this.toWorldVec(to, 0.55);
    const startP = from
      ? this.toWorldVec(from, 1.85)
      : new THREE.Vector3(endP.x - 2.6, 5.8, endP.z - 1.8);

    const group = new THREE.Group();
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3a0,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xff6214,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff8c2a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(coreMat, fireMat, ringMat);

    const ball = new THREE.Group();
    const inner = new THREE.Mesh(this.sphereGeo, coreMat);
    inner.scale.setScalar(0.32);
    const outer = new THREE.Mesh(this.sphereGeo, fireMat);
    outer.scale.setScalar(0.5);
    ball.add(outer, inner);
    group.add(ball);

    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(endP.x, 0.14, endP.z);
    ring.visible = false;
    group.add(ring);

    const dome = new THREE.Mesh(this.sphereGeo, fireMat);
    dome.position.set(endP.x, 0.35, endP.z);
    dome.visible = false;
    group.add(dome);

    const sparks: ParticleState[] = [];
    for (let i = 0; i < 20; i++) {
      const sm = new THREE.Mesh(this.sparkGeo, i % 2 === 0 ? coreMat : fireMat);
      sm.visible = false;
      sm.position.set(endP.x, 0.4, endP.z);
      const a = (i / 20) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 2.6 + Math.random() * 3.8;
      group.add(sm);
      sparks.push({
        mesh: sm,
        vx: Math.cos(a) * spd,
        vy: 1.8 + Math.random() * 3.8,
        vz: Math.sin(a) * spd,
        rotX: 5,
        rotY: 6,
        baseScale: 0.08 + Math.random() * 0.05,
        delay: 0,
        life: 0.52,
        gravity: 9.8,
      });
    }

    const flightTime = 0.36;
    const blastTime = 0.56;
    let age = 0;
    let blasted = false;

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        if (!blasted) {
          const u = Math.min(1, age / flightTime);
          ball.position.lerpVectors(startP, endP, u);
          ball.position.y += Math.sin(u * Math.PI) * 1.45;
          outer.rotation.y += dt * 7;
          outer.rotation.x += dt * 5;
          if (u >= 1) {
            blasted = true;
            ball.visible = false;
            ring.visible = true;
            dome.visible = true;
            for (const s of sparks) s.mesh.visible = true;
            this.triggerShake(0.18);
          }
          return true;
        }

        const bt = (age - flightTime) / blastTime;
        if (bt >= 1) return false;

        const rs = 0.4 + bt * 2.4;
        ring.scale.set(rs, rs, rs);
        ringMat.opacity = Math.max(0, 1 - bt);

        const ds = 0.45 + Math.pow(bt, 0.6) * 1.45;
        dome.scale.set(ds, ds * 0.85, ds);
        fireMat.opacity = Math.max(0, (1 - bt) * 0.85);
        coreMat.opacity = Math.max(0, 1 - bt * 1.3);

        for (const s of sparks) {
          s.vy -= s.gravity * dt;
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.mesh.rotation.x += s.rotX * dt;
          s.mesh.rotation.y += s.rotY * dt;
          s.mesh.scale.setScalar(s.baseScale * Math.max(0, 1 - bt));
        }
        return true;
      },
    });
  }

  /**
   * Huge flaming jagged 3D boulder plummeting diagonally from sky + magma shockwave + scorch ring + strong shake.
   */
  spawnMeteor(to: HexCoord): void {
    const endP = this.toWorldVec(to, 0.34);
    const startP = new THREE.Vector3(endP.x - 4.4, 11.4, endP.z - 2.6);

    const group = new THREE.Group();
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const boulderGeo = createMeteorBoulderGeometry(0.72);
    ownedGeometries.push(boulderGeo);

    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0x2c1614,
      emissive: 0xff4508,
      emissiveIntensity: 2.2,
      roughness: 0.78,
      flatShading: true,
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff5b0,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const scorchMat = new THREE.MeshBasicMaterial({
      color: 0x1a0c08,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff6a14,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffa638,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(boulderMat, flameMat, coreMat, scorchMat, ringMat, pillarMat);

    const meteor = new THREE.Group();
    const boulder = new THREE.Mesh(boulderGeo, boulderMat);
    const sheath = new THREE.Mesh(this.sphereGeo, flameMat);
    sheath.scale.setScalar(0.95);
    meteor.add(boulder, sheath);
    group.add(meteor);

    const ring1 = new THREE.Mesh(this.ringGeo, ringMat);
    ring1.position.set(endP.x, 0.14, endP.z);
    ring1.visible = false;
    const ring2 = new THREE.Mesh(this.ringGeo, coreMat);
    ring2.position.set(endP.x, 0.24, endP.z);
    ring2.visible = false;
    const scorch = new THREE.Mesh(this.discGeo, scorchMat);
    scorch.position.set(endP.x, 0.04, endP.z);
    scorch.scale.setScalar(1.95);
    const pillar = new THREE.Mesh(this.pillarGeo, pillarMat);
    pillar.position.set(endP.x, 0.04, endP.z);
    pillar.visible = false;
    group.add(scorch, ring1, ring2, pillar);

    const debris: ParticleState[] = [];
    for (let i = 0; i < 20; i++) {
      const dm = new THREE.Mesh(i % 2 === 0 ? this.sparkGeo : this.sphereGeo, i % 3 === 0 ? coreMat : boulderMat);
      dm.visible = false;
      dm.position.set(endP.x, 0.35, endP.z);
      const a = (i / 20) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 2.8 + Math.random() * 5.2;
      group.add(dm);
      debris.push({
        mesh: dm,
        vx: Math.cos(a) * spd,
        vy: 3.2 + Math.random() * 4.5,
        vz: Math.sin(a) * spd,
        rotX: 6 + Math.random() * 6,
        rotY: 6 + Math.random() * 6,
        baseScale: i % 3 === 0 ? 0.12 : 0.16,
        delay: 0,
        life: 0.72,
        gravity: 13.5,
      });
    }

    const fallTime = 0.44;
    const blastTime = 0.92;
    let age = 0;
    let impacted = false;

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        if (!impacted) {
          const u = Math.min(1, age / fallTime);
          const eased = u * u;
          meteor.position.lerpVectors(startP, endP, eased);
          boulder.rotation.x += dt * 4.8;
          boulder.rotation.z += dt * 3.6;
          sheath.scale.setScalar(0.95 + Math.sin(age * 36) * 0.12);
          if (u >= 1) {
            impacted = true;
            meteor.visible = false;
            ring1.visible = true;
            ring2.visible = true;
            pillar.visible = true;
            for (const d of debris) d.mesh.visible = true;
            this.triggerShake(0.42);
          }
          return true;
        }

        const bt = (age - fallTime) / blastTime;
        if (bt >= 1) return false;

        const r1s = 0.65 + bt * 3.8;
        ring1.scale.set(r1s, r1s, r1s);
        ringMat.opacity = Math.max(0, (1 - bt) * 0.95);

        const r2s = 0.4 + Math.pow(bt, 0.7) * 2.5;
        ring2.scale.set(r2s, r2s, r2s);
        coreMat.opacity = Math.max(0, 1 - bt * 1.4);

        const ps = 0.7 + bt * 1.1;
        pillar.scale.set(ps, 3.8 * (1 - bt * 0.55), ps);
        pillarMat.opacity = Math.max(0, (1 - bt * 1.25) * 0.85);

        scorchMat.opacity = Math.max(0, (1 - Math.max(0, (bt - 0.35) / 0.65)) * 0.72);

        for (const d of debris) {
          d.vy -= d.gravity * dt;
          d.mesh.position.x += d.vx * dt;
          d.mesh.position.y = Math.max(0.06, d.mesh.position.y + d.vy * dt);
          d.mesh.position.z += d.vz * dt;
          d.mesh.rotation.x += d.rotX * dt;
          d.mesh.rotation.y += d.rotY * dt;
          d.mesh.scale.setScalar(d.baseScale * Math.max(0, 1 - bt));
        }
        return true;
      },
    });
  }

  /**
   * Cluster of translucent cyan-blue 3D ice crystal spikes bursting upward & shattering.
   */
  spawnFrost(to: HexCoord): void {
    const center = this.toWorldVec(to, 0);
    const group = new THREE.Group();
    group.position.copy(center);

    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x7ce8ff,
      emissive: 0x1e8bb8,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.88,
      roughness: 0.14,
      metalness: 0.25,
      flatShading: true,
    });
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xbcf6ff,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(iceMat, mistMat);

    const spikes: {
      mesh: THREE.Mesh;
      targetH: number;
      basePos: THREE.Vector3;
      shatterVel: THREE.Vector3;
      rotSpeed: number;
    }[] = [];

    const count = 10;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const dist = i === 0 ? 0.04 : 0.36 + Math.random() * 0.38;
      const h = i === 0 ? 1.65 : 0.85 + Math.random() * 0.68;
      const mesh = new THREE.Mesh(this.shardGeo, iceMat);
      const basePos = new THREE.Vector3(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      mesh.position.copy(basePos);
      mesh.rotation.set(Math.sin(ang) * 0.32, Math.random() * Math.PI, -Math.cos(ang) * 0.32);
      mesh.scale.set(0.85 + Math.random() * 0.45, 0.01, 0.85 + Math.random() * 0.45);
      group.add(mesh);

      spikes.push({
        mesh,
        targetH: h,
        basePos,
        shatterVel: new THREE.Vector3(Math.cos(ang) * (2.2 + Math.random() * 2.0), 1.8 + Math.random() * 1.8, Math.sin(ang) * (2.2 + Math.random() * 2.0)),
        rotSpeed: 4 + Math.random() * 6,
      });
    }

    const ring = new THREE.Mesh(this.ringGeo, mistMat);
    ring.position.y = 0.09;
    group.add(ring);

    let age = 0;
    const duration = 0.92;
    this.triggerShake(0.09);

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        const t = age / duration;
        if (t >= 1) return false;

        if (t < 0.2) {
          // Burst upward sharply
          const u = t / 0.2;
          const eased = 1 - Math.pow(1 - u, 3);
          for (const s of spikes) {
            s.mesh.scale.y = Math.max(0.01, s.targetH * eased);
          }
          ring.scale.setScalar(0.35 + eased * 1.25);
          mistMat.opacity = 0.72;
        } else if (t < 0.56) {
          // Hold glistening crystalline lock
          ring.scale.setScalar(1.6 + (t - 0.2) * 0.4);
          mistMat.opacity = 0.72 * (1 - (t - 0.2) / 0.36);
        } else {
          // Shatter outward
          const st = (t - 0.56) / 0.44;
          iceMat.opacity = Math.max(0, 0.88 * (1 - st));
          for (const s of spikes) {
            s.shatterVel.y -= 9.8 * dt;
            s.mesh.position.addScaledVector(s.shatterVel, dt);
            s.mesh.rotation.x += s.rotSpeed * dt;
            s.mesh.rotation.z += s.rotSpeed * 0.7 * dt;
            s.mesh.scale.multiplyScalar(1 - dt * 1.9);
          }
        }
        return true;
      },
    });
  }

  /**
   * Rising emerald-gold glowing arcane ring & spiral motes.
   */
  spawnHeal(to: HexCoord): void {
    const center = this.toWorldVec(to, 0);
    const group = new THREE.Group();
    group.position.copy(center);

    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x45f0a2,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const goldMat = new THREE.MeshBasicMaterial({
      color: 0xf7e07e,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const colMat = new THREE.MeshBasicMaterial({
      color: 0x3ef0a8,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(ringMat, goldMat, colMat);

    const ring1 = new THREE.Mesh(this.ringGeo, ringMat);
    const ring2 = new THREE.Mesh(this.ringGeo, goldMat);
    ring2.scale.setScalar(0.76);
    const column = new THREE.Mesh(this.pillarGeo, colMat);
    column.scale.set(1.4, 2.35, 1.4);
    group.add(ring1, ring2, column);

    const motes: { mesh: THREE.Mesh; angle0: number; speed: number; radius: number; phase: number }[] = [];
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(this.sparkGeo, i % 2 === 0 ? ringMat : goldMat);
      m.scale.setScalar(0.068);
      group.add(m);
      motes.push({
        mesh: m,
        angle0: (i / 20) * Math.PI * 2,
        speed: 3.4 + Math.random() * 1.6,
        radius: 0.56 + Math.random() * 0.28,
        phase: Math.random() * 0.28,
      });
    }

    let age = 0;
    const duration = 1.05;

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        const t = age / duration;
        if (t >= 1) return false;

        ring1.position.y = 0.08 + t * 2.15;
        ring1.scale.setScalar(0.82 + Math.sin(t * Math.PI) * 0.28);
        ring2.position.y = 0.08 + Math.max(0, t - 0.14) * 2.4;
        ring2.scale.setScalar(0.68 + Math.sin(t * Math.PI) * 0.24);

        const fade = Math.sin(t * Math.PI);
        ringMat.opacity = fade * 0.92;
        goldMat.opacity = fade * 0.92;
        colMat.opacity = fade * 0.22;

        for (const mt of motes) {
          const mtT = Math.min(1, Math.max(0, (t - mt.phase * 0.5) / (1 - mt.phase * 0.5)));
          const a = mt.angle0 + age * mt.speed;
          mt.mesh.position.set(Math.cos(a) * mt.radius, 0.12 + mtT * 2.35, Math.sin(a) * mt.radius);
          mt.mesh.rotation.y += dt * 4;
          mt.mesh.scale.setScalar(0.072 * Math.sin(mtT * Math.PI));
        }
        return true;
      },
    });
  }

  /**
   * Ascending golden runic ring & orbiting sparks.
   */
  spawnBuff(to: HexCoord, color = '#f6c85f'): void {
    const center = this.toWorldVec(to, 0);
    const group = new THREE.Group();
    group.position.copy(center);

    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const buffMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMaterials.push(buffMat, auraMat);

    const ring = new THREE.Mesh(this.ringGeo, buffMat);
    const aura = new THREE.Mesh(this.discGeo, auraMat);
    aura.position.y = 0.045;
    group.add(ring, aura);

    const runes: { mesh: THREE.Mesh; angle0: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const rm = new THREE.Mesh(this.sparkGeo, buffMat);
      rm.scale.set(0.08, 0.18, 0.08);
      group.add(rm);
      runes.push({ mesh: rm, angle0: (i / 8) * Math.PI * 2 });
    }

    let age = 0;
    const duration = 0.85;

    this.addEffect({
      group,
      ownedGeometries,
      ownedMaterials,
      update: (dt) => {
        age += dt;
        const t = age / duration;
        if (t >= 1) return false;

        const fade = Math.sin(t * Math.PI);
        buffMat.opacity = fade * 0.95;
        auraMat.opacity = fade * 0.38;

        ring.position.y = 0.12 + t * 1.95;
        ring.scale.setScalar(0.88 + Math.sin(t * Math.PI) * 0.35);
        aura.scale.setScalar(0.75 + t * 0.65);

        for (const r of runes) {
          const a = r.angle0 + age * 4.5;
          r.mesh.position.set(Math.cos(a) * 0.88, 0.2 + t * 1.7, Math.sin(a) * 0.88);
          r.mesh.rotation.y = -a;
          r.mesh.scale.set(0.08 * fade, 0.19 * fade, 0.08 * fade);
        }
        return true;
      },
    });
  }

  getCameraShakeOffset(dt: number): { x: number; y: number } {
    if (this.shakeIntensity <= 0.002) {
      this.shakeIntensity = 0;
      return { x: 0, y: 0 };
    }
    this.shakeClock += dt * 42;
    const decay = Math.exp(-dt * 8.5);
    const amp = this.shakeIntensity;
    this.shakeIntensity *= decay;
    return {
      x: (Math.sin(this.shakeClock * 1.13) * 0.7 + Math.cos(this.shakeClock * 2.41) * 0.3) * amp,
      y: (Math.cos(this.shakeClock * 1.37) * 0.7 + Math.sin(this.shakeClock * 2.89) * 0.3) * amp,
    };
  }

  update(dt: number, elapsed: number): void {
    const safeDt = Math.min(dt, 0.1);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const vfx = this.active[i];
      const alive = vfx.update(safeDt, elapsed);
      if (!alive) {
        this.disposeEffect(vfx);
        this.active.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const vfx of this.active) {
      this.disposeEffect(vfx);
    }
    this.active.length = 0;

    this.sphereGeo.dispose();
    this.sparkGeo.dispose();
    this.shardGeo.dispose();
    this.ringGeo.dispose();
    this.discGeo.dispose();
    this.pillarGeo.dispose();
    this.shaftGeo.dispose();
    this.headGeo.dispose();
    this.glowTex.dispose();

    this.scene.remove(this.root);
  }
}
