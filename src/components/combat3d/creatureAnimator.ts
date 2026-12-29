import * as THREE from 'three';
import type { CombatUnit, HexCoord } from '../../types/game';
import type { CreatureFigurineRig } from './creatureModels';
import { hexToWorld3D } from './hex3dMath';

interface VecEulerRest {
  pos: THREE.Vector3;
  rot: THREE.Euler;
}

interface RestPose {
  modelPos: THREE.Vector3;
  modelRot: THREE.Euler;
  modelScale: THREE.Vector3;
  torso?: VecEulerRest;
  head?: VecEulerRest;
  jaw?: VecEulerRest;
  leftArm?: VecEulerRest;
  rightArm?: VecEulerRest;
  weapon?: VecEulerRest;
  shield?: VecEulerRest;
  leftWing?: VecEulerRest;
  rightWing?: VecEulerRest;
  tail?: VecEulerRest;
  legs: VecEulerRest[];
  auraGroup?: VecEulerRest;
}

type ActionKind = 'move' | 'strike' | 'shoot' | 'breath' | 'cast' | 'death';

interface ActiveAction {
  kind: ActionKind;
  elapsed: number;
  duration: number;
  targetFacing: number;
  lungeDirX: number;
  lungeDirZ: number;
  waypoints?: THREE.Vector3[];
  onDone?: () => void;
  doneFired?: boolean;
}

interface AnimEntry {
  uid: string;
  rig: CreatureFigurineRig;
  side: 'player' | 'enemy';
  defaultFacing: number;
  rest: RestPose;
  phase: number;
  hoverBase: number;
  isActive: boolean;
  isInspected: boolean;
  isDeploySelected: boolean;
  defending: boolean;
  defendBlend: number;
  baseWorldX: number;
  baseWorldZ: number;
  currentFacing: number;
  desiredFacing: number;
  action: ActiveAction | null;
  hitTimer: number;
  hitDuration: number;
  hitDirX: number;
  hitDirZ: number;
  emissiveDirty: boolean;
  castGlowStrength: number;
  dying: boolean;
  deadDone: boolean;
}

const _flashColor = new THREE.Color(0xff5252);
const _flashPeak = new THREE.Color(0xffd6db);
const _castGlow = new THREE.Color(0xfbbf24);
const _tempColor = new THREE.Color();

function hashUid(uid: string): number {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function capturePart(obj?: THREE.Object3D): VecEulerRest | undefined {
  if (!obj) return undefined;
  return {
    pos: obj.position.clone(),
    rot: obj.rotation.clone(),
  };
}

function captureRestPose(rig: CreatureFigurineRig): RestPose {
  const { parts, modelGroup } = rig;
  return {
    modelPos: modelGroup.position.clone(),
    modelRot: modelGroup.rotation.clone(),
    modelScale: modelGroup.scale.clone(),
    torso: capturePart(parts.torso),
    head: capturePart(parts.head),
    jaw: capturePart(parts.jaw),
    leftArm: capturePart(parts.leftArm),
    rightArm: capturePart(parts.rightArm),
    weapon: capturePart(parts.weapon),
    shield: capturePart(parts.shield),
    leftWing: capturePart(parts.leftWing),
    rightWing: capturePart(parts.rightWing),
    tail: capturePart(parts.tail),
    legs: (parts.legs ?? []).map((leg) => ({
      pos: leg.position.clone(),
      rot: leg.rotation.clone(),
    })),
    auraGroup: capturePart(parts.auraGroup),
  };
}

function resetPart(obj: THREE.Object3D | undefined, rest: VecEulerRest | undefined): void {
  if (!obj || !rest) return;
  obj.position.copy(rest.pos);
  obj.rotation.copy(rest.rot);
}

function lerpAngle(current: number, target: number, alpha: number): number {
  const diff = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + diff * Math.min(1, Math.max(0, alpha));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function getHoverElevation(rig: CreatureFigurineRig): number {
  if (!rig.flying) return 0;
  if (rig.archetype === 'dragon') return rig.tier >= 6 ? 0.20 : 0.14;
  if (rig.archetype === 'titan') return 0.18;
  if (rig.archetype === 'knight') return 0.14;
  return 0.12;
}

export class FigurineAnimController {
  private readonly entries = new Map<string, AnimEntry>();

  register(
    uid: string,
    rig: CreatureFigurineRig,
    coord: HexCoord,
    side: 'player' | 'enemy',
  ): void {
    const world = hexToWorld3D(coord);
    const defaultFacing = side === 'player' ? Math.PI / 2 : -Math.PI / 2;
    const hoverBase = getHoverElevation(rig);

    rig.root.position.set(world.x, 0, world.z);
    rig.root.rotation.set(0, defaultFacing, 0);

    const rest = captureRestPose(rig);

    this.entries.set(uid, {
      uid,
      rig,
      side,
      defaultFacing,
      rest,
      phase: hashUid(uid) * Math.PI * 2,
      hoverBase,
      isActive: false,
      isInspected: false,
      isDeploySelected: false,
      defending: false,
      defendBlend: 0,
      baseWorldX: world.x,
      baseWorldZ: world.z,
      currentFacing: defaultFacing,
      desiredFacing: defaultFacing,
      action: null,
      hitTimer: 0,
      hitDuration: 0.28,
      hitDirX: side === 'player' ? -1 : 1,
      hitDirZ: 0,
      emissiveDirty: false,
      castGlowStrength: 0,
      dying: false,
      deadDone: false,
    });
  }

  unregister(uid: string): void {
    const entry = this.entries.get(uid);
    if (!entry) return;
    this.restoreBaseEmissives(entry);
    this.entries.delete(uid);
  }

  getRig(uid: string): CreatureFigurineRig | undefined {
    return this.entries.get(uid)?.rig;
  }

  has(uid: string): boolean {
    return this.entries.has(uid);
  }

  syncUnitState(
    uid: string,
    unit: CombatUnit,
    isActive: boolean,
    isInspected: boolean,
    isDeploySelected: boolean,
  ): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    entry.defending = unit.defending;
    entry.isActive = isActive;
    entry.isInspected = isInspected;
    entry.isDeploySelected = isDeploySelected;
  }

  snapToHex(uid: string, coord: HexCoord): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    const world = hexToWorld3D(coord);
    entry.baseWorldX = world.x;
    entry.baseWorldZ = world.z;
    entry.currentFacing = entry.defaultFacing;
    entry.desiredFacing = entry.defaultFacing;
    if (entry.action?.kind === 'move') {
      entry.action = null;
    }
    entry.rig.root.position.set(world.x, 0, world.z);
    entry.rig.root.rotation.y = entry.defaultFacing;
  }

  queueMove(uid: string, path: HexCoord[], onDone?: () => void): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) {
      onDone?.();
      return;
    }
    if (!path.length) {
      onDone?.();
      return;
    }

    const waypoints: THREE.Vector3[] = [new THREE.Vector3(entry.baseWorldX, 0, entry.baseWorldZ)];
    for (const c of path) {
      const w = hexToWorld3D(c);
      const prev = waypoints[waypoints.length - 1];
      if (Math.hypot(w.x - prev.x, w.z - prev.z) > 0.01) {
        waypoints.push(new THREE.Vector3(w.x, 0, w.z));
      }
    }

    if (waypoints.length < 2) {
      onDone?.();
      return;
    }

    const finalWp = waypoints[waypoints.length - 1];
    entry.baseWorldX = finalWp.x;
    entry.baseWorldZ = finalWp.z;

    const steps = waypoints.length - 1;
    const perHex = THREE.MathUtils.clamp(0.88 / steps, 0.17, 0.27);
    const totalDuration = Math.min(0.92, steps * perHex);

    entry.action = {
      kind: 'move',
      elapsed: 0,
      duration: totalDuration,
      targetFacing: entry.defaultFacing,
      lungeDirX: 0,
      lungeDirZ: 0,
      waypoints,
      onDone,
      doneFired: false,
    };
  }

  private computeTargetVector(
    entry: AnimEntry,
    target: HexCoord,
  ): { facing: number; dx: number; dz: number } {
    const tw = hexToWorld3D(target);
    const rawX = tw.x - entry.baseWorldX;
    const rawZ = tw.z - entry.baseWorldZ;
    const len = Math.hypot(rawX, rawZ);
    if (len < 1e-4) {
      const fx = Math.sin(entry.defaultFacing);
      const fz = Math.cos(entry.defaultFacing);
      return { facing: entry.defaultFacing, dx: fx, dz: fz };
    }
    return {
      facing: Math.atan2(rawX, rawZ),
      dx: rawX / len,
      dz: rawZ / len,
    };
  }

  triggerStrike(uid: string, target: HexCoord): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    const { facing, dx, dz } = this.computeTargetVector(entry, target);
    entry.desiredFacing = facing;
    entry.action = {
      kind: 'strike',
      elapsed: 0,
      duration: 0.56,
      targetFacing: facing,
      lungeDirX: dx,
      lungeDirZ: dz,
    };
  }

  triggerShoot(uid: string, target: HexCoord): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    const { facing, dx, dz } = this.computeTargetVector(entry, target);
    entry.desiredFacing = facing;
    entry.action = {
      kind: 'shoot',
      elapsed: 0,
      duration: 0.54,
      targetFacing: facing,
      lungeDirX: dx,
      lungeDirZ: dz,
    };
  }

  triggerBreath(uid: string, target: HexCoord): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    const { facing, dx, dz } = this.computeTargetVector(entry, target);
    entry.desiredFacing = facing;
    entry.action = {
      kind: 'breath',
      elapsed: 0,
      duration: 0.78,
      targetFacing: facing,
      lungeDirX: dx,
      lungeDirZ: dz,
    };
  }

  triggerCast(uid: string, target: HexCoord): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    const { facing, dx, dz } = this.computeTargetVector(entry, target);
    entry.desiredFacing = facing;
    entry.action = {
      kind: 'cast',
      elapsed: 0,
      duration: 0.64,
      targetFacing: facing,
      lungeDirX: dx,
      lungeDirZ: dz,
    };
  }

  triggerHit(uid: string, from?: HexCoord): void {
    const entry = this.entries.get(uid);
    if (!entry || entry.dying) return;
    if (from) {
      const fw = hexToWorld3D(from);
      const vx = entry.baseWorldX - fw.x;
      const vz = entry.baseWorldZ - fw.z;
      const len = Math.hypot(vx, vz);
      if (len > 1e-4) {
        entry.hitDirX = vx / len;
        entry.hitDirZ = vz / len;
      }
    } else {
      entry.hitDirX = -Math.sin(entry.currentFacing);
      entry.hitDirZ = -Math.cos(entry.currentFacing);
    }
    entry.hitTimer = entry.hitDuration;
  }

  triggerDeath(uid: string, onRemoved: () => void): void {
    const entry = this.entries.get(uid);
    if (!entry) {
      onRemoved();
      return;
    }
    if (entry.dying) return;
    entry.dying = true;
    entry.isActive = false;
    entry.isInspected = false;
    entry.isDeploySelected = false;
    entry.rig.activeRing.visible = false;
    entry.rig.inspectRing.visible = false;
    entry.hitTimer = entry.hitDuration;
    entry.action = {
      kind: 'death',
      elapsed: 0,
      duration: 0.68,
      targetFacing: entry.currentFacing,
      lungeDirX: -Math.sin(entry.currentFacing),
      lungeDirZ: -Math.cos(entry.currentFacing),
      onDone: onRemoved,
      doneFired: false,
    };
  }

  isDying(uid: string): boolean {
    return this.entries.get(uid)?.dying ?? false;
  }

  isBusy(uid: string): boolean {
    const entry = this.entries.get(uid);
    if (!entry) return false;
    return entry.action !== null && !entry.deadDone;
  }

  getWorldPosition(uid: string): THREE.Vector3 | null {
    const entry = this.entries.get(uid);
    if (!entry) return null;
    const pos = entry.rig.root.position;
    return new THREE.Vector3(pos.x, pos.y, pos.z);
  }

  update(dt: number, elapsed: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);

    for (const entry of this.entries.values()) {
      this.updateEntry(entry, safeDt, elapsed);
    }
  }

  disposeAll(): void {
    for (const entry of this.entries.values()) {
      this.restoreBaseEmissives(entry);
      entry.rig.dispose();
    }
    this.entries.clear();
  }

  private restoreBaseEmissives(entry: AnimEntry): void {
    const { hitFlashMaterials, baseEmissiveColors } = entry.rig;
    for (let i = 0; i < hitFlashMaterials.length; i++) {
      hitFlashMaterials[i].emissive.copy(baseEmissiveColors[i]);
    }
    entry.emissiveDirty = false;
  }

  private updateEntry(entry: AnimEntry, dt: number, elapsed: number): void {
    const { rig, rest } = entry;
    const { parts, modelGroup, root, activeRing, inspectRing } = rig;
    const p = entry.phase;

    // Reset all articulated parts cleanly to immutable rest pose (zero drift!)
    modelGroup.position.copy(rest.modelPos);
    modelGroup.rotation.copy(rest.modelRot);
    modelGroup.scale.copy(rest.modelScale);
    resetPart(parts.torso, rest.torso);
    resetPart(parts.head, rest.head);
    resetPart(parts.jaw, rest.jaw);
    resetPart(parts.leftArm, rest.leftArm);
    resetPart(parts.rightArm, rest.rightArm);
    resetPart(parts.weapon, rest.weapon);
    resetPart(parts.shield, rest.shield);
    resetPart(parts.leftWing, rest.leftWing);
    resetPart(parts.rightWing, rest.rightWing);
    resetPart(parts.tail, rest.tail);
    if (parts.legs) {
      for (let i = 0; i < parts.legs.length; i++) {
        resetPart(parts.legs[i], rest.legs[i]);
      }
    }
    if (parts.auraGroup) {
      parts.auraGroup.scale.setScalar(1);
    }

    // Organic idle breathing & ambient motion
    const isQuad = rig.archetype === 'hound' || rig.archetype === 'rider';
    const breathFreq = rig.archetype === 'dragon' ? 1.85 : rig.archetype === 'titan' ? 1.45 : 2.35;
    const breath = Math.sin(elapsed * breathFreq + p);
    const sway = Math.sin(elapsed * 1.2 + p * 1.7);

    let rootX = entry.baseWorldX;
    let rootY = 0;
    let rootZ = entry.baseWorldZ;

    // Hover lift for flying units
    let hoverY = entry.hoverBase;
    if (rig.flying) {
      hoverY += Math.sin(elapsed * 2.5 + p) * 0.085;
    } else if (rig.archetype === 'caster' && rig.tier >= 5) {
      hoverY += Math.sin(elapsed * 2.2 + p) * 0.03;
    }
    modelGroup.position.y = rest.modelPos.y + hoverY;

    // Base idle secondary motions
    if (parts.torso) {
      parts.torso.position.y += breath * (isQuad ? 0.014 : 0.022);
      parts.torso.rotation.x += breath * 0.026;
      parts.torso.rotation.y += sway * 0.032;
    }
    if (parts.head) {
      parts.head.rotation.x += -breath * 0.035;
      parts.head.rotation.y += Math.sin(elapsed * 0.95 + p * 2.3) * 0.08;
    }
    if (parts.jaw) {
      parts.jaw.rotation.x += Math.max(0, Math.sin(elapsed * 1.7 + p)) * 0.09;
    }
    if (parts.leftArm && !isQuad) {
      parts.leftArm.rotation.x += Math.sin(elapsed * 1.8 + p) * 0.05;
    }
    if (parts.rightArm && !isQuad) {
      parts.rightArm.rotation.x += -Math.sin(elapsed * 1.8 + p) * 0.06;
    }
    if (parts.tail) {
      parts.tail.rotation.y += Math.sin(elapsed * 2.1 + p) * 0.20;
      parts.tail.rotation.x += Math.cos(elapsed * 1.4 + p) * 0.06;
    }

    // Idle wing beat (full soaring beat for flying units, gentle flare for succubus)
    let wingFreq = rig.flying ? (rig.tier >= 6 ? 3.2 : 4.4) : 1.9;
    let wingAmp = rig.flying ? 0.44 : 0.14;
    let wingBias = rig.flying ? 0.16 : -0.10;
    let auraSpinSpeed = 0.72;
    entry.castGlowStrength = 0;

    // Smooth defend blend
    const targetDefend = entry.defending && !entry.dying ? 1 : 0;
    entry.defendBlend += (targetDefend - entry.defendBlend) * Math.min(1, dt * 10);

    // Handle active action state
    const action = entry.action;
    if (action) {
      action.elapsed += dt;
      const t = Math.min(1, action.elapsed / action.duration);

      switch (action.kind) {
        case 'move': {
          const wps = action.waypoints;
          if (wps && wps.length >= 2) {
            const totalSegs = wps.length - 1;
            const eased = easeInOutQuad(t);
            const scaled = eased * totalSegs;
            const segIdx = Math.min(totalSegs - 1, Math.floor(scaled));
            const localT = scaled - segIdx;
            const a = wps[segIdx];
            const b = wps[segIdx + 1];

            rootX = THREE.MathUtils.lerp(a.x, b.x, localT);
            rootZ = THREE.MathUtils.lerp(a.z, b.z, localT);

            const dx = b.x - a.x;
            const dz = b.z - a.z;
            if (Math.hypot(dx, dz) > 0.01) {
              entry.desiredFacing = Math.atan2(dx, dz);
            }
            entry.currentFacing = lerpAngle(entry.currentFacing, entry.desiredFacing, dt * 18);

            if (rig.flying) {
              const swoop = Math.sin(t * Math.PI);
              modelGroup.position.y += swoop * 0.44;
              modelGroup.rotation.x += 0.20 * swoop;
              const angleDiff = ((entry.desiredFacing - entry.currentFacing + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
              modelGroup.rotation.z += THREE.MathUtils.clamp(-angleDiff * 0.45, -0.35, 0.35);
              wingFreq = 8.4;
              wingAmp = 0.62;
              wingBias = 0.14;
            } else {
              const stridePhase = t * totalSegs * Math.PI * 2.2;
              const hop = Math.abs(Math.sin(stridePhase)) * 0.11;
              modelGroup.position.y += hop;
              if (parts.torso) {
                parts.torso.rotation.x += 0.16;
                parts.torso.rotation.z += Math.sin(stridePhase) * 0.06;
              }
              if (parts.legs) {
                const swing = Math.sin(stridePhase) * (isQuad ? 0.52 : 0.46);
                for (let i = 0; i < parts.legs.length; i++) {
                  const sign = i % 2 === 0 ? 1 : -1;
                  const backFlip = isQuad && i >= 2 ? -1 : 1;
                  parts.legs[i].rotation.x += swing * sign * backFlip;
                }
              }
              if (parts.leftArm && !isQuad) parts.leftArm.rotation.x -= Math.sin(stridePhase) * 0.42;
              if (parts.rightArm && !isQuad) parts.rightArm.rotation.x += Math.sin(stridePhase) * 0.42;
            }
          }

          if (t >= 1 && !action.doneFired) {
            action.doneFired = true;
            const cb = action.onDone;
            entry.action = null;
            entry.desiredFacing = entry.defaultFacing;
            cb?.();
          }
          break;
        }

        case 'strike': {
          entry.currentFacing = lerpAngle(entry.currentFacing, action.targetFacing, dt * 22);
          if (t < 0.28) {
            const k = smoothstep(t / 0.28);
            rootX -= action.lungeDirX * 0.10 * k;
            rootZ -= action.lungeDirZ * 0.10 * k;
            if (parts.torso) {
              parts.torso.rotation.x -= 0.26 * k;
              parts.torso.rotation.y -= 0.48 * k;
            }
            if (parts.rightArm) {
              parts.rightArm.rotation.x -= 1.48 * k;
              parts.rightArm.rotation.z -= 0.22 * k;
            }
            if (parts.leftArm) {
              parts.leftArm.rotation.x -= 0.25 * k;
            }
            if (parts.jaw) parts.jaw.rotation.x += 0.35 * k;
            wingBias += 0.32 * k;
          } else if (t < 0.60) {
            const k = easeOutCubic((t - 0.28) / 0.32);
            const lunge = Math.sin(k * Math.PI * 0.65);
            rootX += action.lungeDirX * 0.42 * lunge;
            rootZ += action.lungeDirZ * 0.42 * lunge;
            if (parts.torso) {
              parts.torso.rotation.x += -0.26 + 0.68 * k;
              parts.torso.rotation.y += -0.48 + 0.96 * k;
            }
            if (parts.rightArm) {
              parts.rightArm.rotation.x += -1.48 + 2.38 * k;
              parts.rightArm.rotation.z += -0.22 + 0.42 * k;
            }
            if (parts.leftArm) {
              parts.leftArm.rotation.x += -0.25 + 0.65 * k;
            }
            if (parts.weapon) {
              parts.weapon.rotation.x += 0.32 * k;
            }
            if (parts.jaw) parts.jaw.rotation.x += 0.55 * (1 - k * 0.4);
          } else {
            const k = 1 - smoothstep((t - 0.60) / 0.40);
            rootX += action.lungeDirX * 0.36 * k;
            rootZ += action.lungeDirZ * 0.36 * k;
            if (parts.torso) {
              parts.torso.rotation.x += 0.42 * k;
              parts.torso.rotation.y += 0.48 * k;
            }
            if (parts.rightArm) {
              parts.rightArm.rotation.x += 0.90 * k;
              parts.rightArm.rotation.z += 0.20 * k;
            }
          }
          if (t >= 1) {
            entry.action = null;
            entry.desiredFacing = entry.defaultFacing;
          }
          break;
        }

        case 'shoot': {
          entry.currentFacing = lerpAngle(entry.currentFacing, action.targetFacing, dt * 22);
          if (t < 0.40) {
            const k = smoothstep(t / 0.40);
            if (parts.torso) {
              parts.torso.rotation.y += 0.28 * k;
              parts.torso.rotation.x -= 0.08 * k;
            }
            if (parts.leftArm) {
              parts.leftArm.rotation.x -= 0.55 * k;
            }
            if (parts.rightArm) {
              parts.rightArm.rotation.x -= 0.48 * k;
              parts.rightArm.rotation.z -= 0.35 * k;
              parts.rightArm.position.z -= 0.06 * k;
            }
          } else if (t < 0.66) {
            const k = easeOutCubic((t - 0.40) / 0.26);
            const recoil = Math.sin(k * Math.PI);
            rootX -= action.lungeDirX * 0.14 * recoil;
            rootZ -= action.lungeDirZ * 0.14 * recoil;
            if (parts.torso) {
              parts.torso.rotation.y += 0.28 * (1 - k);
              parts.torso.rotation.x -= 0.18 * recoil;
            }
            if (parts.leftArm) parts.leftArm.rotation.x -= 0.55 * (1 - k * 0.5);
            if (parts.rightArm) parts.rightArm.rotation.x += 0.35 * recoil;
          } else {
            const k = 1 - smoothstep((t - 0.66) / 0.34);
            if (parts.leftArm) parts.leftArm.rotation.x -= 0.27 * k;
          }
          if (t >= 1) {
            entry.action = null;
            entry.desiredFacing = entry.defaultFacing;
          }
          break;
        }

        case 'breath': {
          entry.currentFacing = lerpAngle(entry.currentFacing, action.targetFacing, dt * 22);
          if (t < 0.22) {
            const k = smoothstep(t / 0.22);
            modelGroup.position.y += 0.18 * k;
            if (parts.torso) parts.torso.rotation.x -= 0.34 * k;
            if (parts.head) parts.head.rotation.x -= 0.26 * k;
            if (parts.jaw) parts.jaw.rotation.x += 0.18 * k;
            wingBias += 0.46 * k;
            wingFreq = 6.2;
          } else if (t < 0.76) {
            const k = Math.min(1, (t - 0.22) / 0.12);
            const shake = Math.sin(elapsed * 42) * 0.032;
            modelGroup.position.y += 0.12;
            rootX += action.lungeDirX * 0.24 * k;
            rootZ += action.lungeDirZ * 0.24 * k;
            if (parts.torso) {
              parts.torso.rotation.x += -0.34 + 0.64 * k + shake * 0.4;
              parts.torso.rotation.y += shake;
            }
            if (parts.head) {
              parts.head.rotation.x += -0.26 + 0.40 * k + shake * 0.6;
            }
            if (parts.jaw) {
              parts.jaw.rotation.x += 0.78 * k + Math.abs(shake) * 1.4;
            }
            wingBias += 0.24;
            wingAmp = 0.26;
            wingFreq = 7.2;
            entry.castGlowStrength = 0.38 * k;
          } else {
            const k = 1 - smoothstep((t - 0.76) / 0.24);
            modelGroup.position.y += 0.12 * k;
            rootX += action.lungeDirX * 0.24 * k;
            rootZ += action.lungeDirZ * 0.24 * k;
            if (parts.torso) parts.torso.rotation.x += 0.30 * k;
            if (parts.head) parts.head.rotation.x += 0.14 * k;
            if (parts.jaw) parts.jaw.rotation.x += 0.78 * k;
            wingBias += 0.24 * k;
            entry.castGlowStrength = 0.38 * k;
          }
          if (t >= 1) {
            entry.action = null;
            entry.desiredFacing = entry.defaultFacing;
          }
          break;
        }

        case 'cast': {
          entry.currentFacing = lerpAngle(entry.currentFacing, action.targetFacing, dt * 20);
          const lift = t < 0.65 ? smoothstep(t / 0.32) : 1 - smoothstep((t - 0.65) / 0.35);
          modelGroup.position.y += 0.22 * lift;
          if (parts.torso) parts.torso.rotation.x -= 0.14 * lift;
          if (parts.leftArm) parts.leftArm.rotation.x -= 1.25 * lift;
          if (parts.rightArm) parts.rightArm.rotation.x -= 1.38 * lift;
          if (parts.head) parts.head.rotation.x -= 0.18 * lift;
          auraSpinSpeed = 0.72 + 4.2 * lift;
          entry.castGlowStrength = 0.62 * lift;
          if (parts.auraGroup) {
            parts.auraGroup.scale.setScalar(1 + 0.32 * lift);
          }
          if (t >= 1) {
            if (parts.auraGroup) parts.auraGroup.scale.setScalar(1);
            entry.action = null;
            entry.desiredFacing = entry.defaultFacing;
          }
          break;
        }

        case 'death': {
          if (t < 0.24) {
            const k = smoothstep(t / 0.24);
            rootX += action.lungeDirX * 0.22 * k;
            rootZ += action.lungeDirZ * 0.22 * k;
            if (parts.torso) parts.torso.rotation.x -= 0.42 * k;
            if (parts.leftArm) parts.leftArm.rotation.x -= 1.15 * k;
            if (parts.rightArm) parts.rightArm.rotation.x -= 1.25 * k;
            if (parts.jaw) parts.jaw.rotation.x += 0.65 * k;
          } else {
            const k = easeOutCubic((t - 0.24) / 0.54);
            rootX += action.lungeDirX * 0.22;
            rootZ += action.lungeDirZ * 0.22;
            modelGroup.rotation.x += Math.PI * 0.46 * k;
            modelGroup.position.y = THREE.MathUtils.lerp(
              rest.modelPos.y + entry.hoverBase,
              rest.modelPos.y - 0.18,
              k,
            );
            if (t > 0.60) {
              const s = Math.max(0.05, 1 - smoothstep((t - 0.60) / 0.40) * 0.92);
              modelGroup.scale.set(
                rest.modelScale.x * s,
                rest.modelScale.y * s,
                rest.modelScale.z * s,
              );
              rootY -= 0.22 * smoothstep((t - 0.60) / 0.40);
            }
          }
          if (t >= 1 && !action.doneFired) {
            action.doneFired = true;
            entry.deadDone = true;
            const cb = action.onDone;
            entry.action = null;
            cb?.();
          }
          break;
        }
      }
    } else {
      // Smoothly ease facing back to default side orientation when idle
      entry.currentFacing = lerpAngle(entry.currentFacing, entry.desiredFacing, dt * 8);
    }

    // Apply defend guard posture smoothly
    if (entry.defendBlend > 0.01) {
      const d = entry.defendBlend;
      if (!rig.flying) {
        modelGroup.position.y -= 0.055 * d;
      }
      if (parts.torso) {
        parts.torso.rotation.x += 0.14 * d;
        parts.torso.rotation.y += 0.22 * d;
      }
      if (parts.leftArm) {
        parts.leftArm.rotation.x -= 0.68 * d;
        parts.leftArm.rotation.y -= 0.36 * d;
      }
      if (parts.shield) {
        parts.shield.rotation.y -= 0.26 * d;
      }
      if (parts.rightArm) {
        parts.rightArm.rotation.x += 0.22 * d;
      }
    }

    // Apply right-handed wing flap (leftWing +X => +Z rotates up; rightWing -X => -Z rotates up)
    if (parts.leftWing || parts.rightWing) {
      const flap = Math.sin(elapsed * wingFreq + p) * wingAmp + wingBias;
      if (parts.leftWing) {
        parts.leftWing.rotation.z += flap;
        parts.leftWing.rotation.y += -flap * 0.16;
      }
      if (parts.rightWing) {
        parts.rightWing.rotation.z += -flap;
        parts.rightWing.rotation.y += flap * 0.16;
      }
    }

    // Orbit T5/T6/Boss aura group
    if (parts.auraGroup) {
      parts.auraGroup.rotation.y += dt * auraSpinSpeed;
      parts.auraGroup.position.y =
        (rest.auraGroup?.pos.y ?? 0) + Math.sin(elapsed * 2.1 + p) * 0.045;
    }

    // Hit flinch knockback + bright crimson-white emissive flash
    let hitFlashStrength = 0;
    if (entry.hitTimer > 0) {
      entry.hitTimer = Math.max(0, entry.hitTimer - dt);
      const hn = entry.hitTimer / entry.hitDuration;
      const knock = Math.sin(hn * Math.PI);
      rootX += entry.hitDirX * 0.19 * knock;
      rootZ += entry.hitDirZ * 0.19 * knock;
      if (parts.torso) {
        parts.torso.rotation.x -= 0.26 * knock;
      }
      hitFlashStrength = Math.pow(hn, 0.72);
    }

    // Update emissive flash or cast glow safely without drifting baseEmissiveColors
    if (hitFlashStrength > 0.005 || entry.castGlowStrength > 0.005) {
      const { hitFlashMaterials, baseEmissiveColors } = rig;
      for (let i = 0; i < hitFlashMaterials.length; i++) {
        const mat = hitFlashMaterials[i];
        const base = baseEmissiveColors[i];
        if (hitFlashStrength > 0.005) {
          _tempColor.lerpColors(_flashColor, _flashPeak, hitFlashStrength * 0.65);
          mat.emissive.copy(base).lerp(_tempColor, Math.min(1, hitFlashStrength * 0.92));
        } else {
          mat.emissive.copy(base).lerp(_castGlow, entry.castGlowStrength * 0.52);
        }
      }
      entry.emissiveDirty = true;
    } else if (entry.emissiveDirty) {
      this.restoreBaseEmissives(entry);
    }

    // Update tactical active / deploy / inspect ground rings
    if (!entry.dying) {
      const showActive = entry.isActive || entry.isDeploySelected;
      activeRing.visible = showActive;
      if (showActive) {
        const mat = activeRing.material as THREE.MeshStandardMaterial;
        const speed = entry.isDeploySelected ? 6.4 : 3.8;
        const pulse = 0.55 + Math.sin(elapsed * speed) * 0.35;
        mat.opacity = entry.isDeploySelected ? Math.min(1, pulse + 0.15) : pulse;
        const sc = 1 + Math.sin(elapsed * speed) * 0.045;
        activeRing.scale.set(sc, sc, 1);
      }

      inspectRing.visible = entry.isInspected;
      if (entry.isInspected) {
        const mat = inspectRing.material as THREE.MeshStandardMaterial;
        mat.opacity = 0.62 + Math.sin(elapsed * 5.0) * 0.28;
        inspectRing.rotation.z = elapsed * 0.9;
      }
    }

    // Final world position & facing write
    root.position.set(rootX, rootY, rootZ);
    root.rotation.set(0, entry.currentFacing, 0);
  }
}
