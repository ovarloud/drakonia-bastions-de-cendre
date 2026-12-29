import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Shield } from 'lucide-react';
import { getUnit } from '../../data';
import { HEX_ROWS, hexKey } from '../../engine/hexGrid';
import {
  BOARD_DEPTH_3D,
  BOARD_WIDTH_3D,
  hexToWorld3D,
  world3DToHex,
} from './hex3dMath';
import { buildCreatureFigurine, type CreatureFigurineRig } from './creatureModels';
import { FigurineAnimController } from './creatureAnimator';
import {
  buildBattlefieldEnvironment,
  type BattlefieldEnvironment,
  type HexHighlightSets,
} from './terrainBuilder';
import { Vfx3DManager } from './vfx3d';
import type { CombatState, CombatUnit, HexCoord } from '../../types/game';

export interface CombatArena3DProps {
  combat: CombatState;
  reachableKeys: Map<string, number>;
  targetKeys: Set<string>;
  enemyReachableKeys: Map<string, number>;
  deployCols: number[];
  hoverHex: HexCoord | null;
  mobileConfirmHex: HexCoord | null;
  selectedDeployUid: string | null;
  inspectedUnitUid: string | null;
  cameraMode: 'cinematic' | 'tactical';
  onHoverHex: (coord: HexCoord | null) => void;
  onClickHex: (coord: HexCoord) => void;
  onWebGlFallback: () => void;
}

interface FloatingPopup {
  id: string;
  text: string;
  color: string;
  isKill?: boolean;
  isHeal?: boolean;
  isBuff?: boolean;
  coord: HexCoord;
  createdAt: number;
  durationMs: number;
  worldOffsetY: number;
}

interface RigEntry {
  rig: CreatureFigurineRig;
  unitId: string;
}

const FOV_DEG = 38;
const FOV_RAD = (FOV_DEG * Math.PI) / 180;
const TAN_HALF_FOV = Math.tan(FOV_RAD / 2);

const FOG_COLORS = {
  ash_plains: 0x160f16,
  volcanic_siege: 0x1c1012,
} as const;

function computeCameraPose(
  width: number,
  height: number,
  mode: 'cinematic' | 'tactical',
): { position: THREE.Vector3; target: THREE.Vector3; dist: number } {
  const aspect = Math.max(0.35, width / Math.max(1, height));
  const isCinematic = mode === 'cinematic';
  // ~41 deg heroic 3/4 showcase vs ~58 deg high tactical hex overview
  const pitch = isCinematic ? 0.72 : 1.01;
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);

  const halfW = BOARD_WIDTH_3D * 0.5 + (isCinematic ? 0.55 : 1.05);
  const halfD = BOARD_DEPTH_3D * 0.5 + (isCinematic ? 0.35 : 0.85);
  const tallUnitH = isCinematic ? 1.75 : 1.35;
  const lookY = isCinematic ? 0.35 : 0.10;

  // Front-edge horizontal fit (closest row to camera)
  const distW = halfW / (TAN_HALF_FOV * aspect) + halfD * cosP;
  // Front-bottom vertical fit
  const distBottom =
    (halfD * sinP + lookY * cosP) / TAN_HALF_FOV + halfD * cosP - lookY * sinP;
  // Back-top vertical fit including towering dragons/bosses
  const hAbove = tallUnitH - lookY;
  const distTop =
    (halfD * sinP + hAbove * cosP) / TAN_HALF_FOV - (halfD * cosP - hAbove * sinP);

  const pad = aspect < 0.8 ? 0.98 : 0.91;
  const dist = Math.max(distW, distBottom, distTop) * pad;

  return {
    position: new THREE.Vector3(0, lookY + dist * sinP, dist * cosP),
    target: new THREE.Vector3(0, lookY, 0),
    dist,
  };
}

function resolveUnitCoordFromRigOrState(
  unit: CombatUnit,
  anim: FigurineAnimController,
  outVec: THREE.Vector3,
): void {
  const wp = anim.getWorldPosition(unit.uid);
  if (wp) {
    outVec.set(wp.x, wp.y, wp.z);
    return;
  }
  const world = hexToWorld3D({ col: unit.col, row: unit.row });
  outVec.set(world.x, 0, world.z);
}

export const CombatArena3D: React.FC<CombatArena3DProps> = ({
  combat,
  reachableKeys,
  targetKeys,
  enemyReachableKeys,
  deployCols,
  hoverHex,
  mobileConfirmHex,
  selectedDeployUid,
  inspectedUnitUid,
  cameraMode,
  onHoverHex,
  onClickHex,
  onWebGlFallback,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const [activePopups, setActivePopups] = useState<FloatingPopup[]>([]);

  // Latest-value refs so WebGL animation loop never restarts on React re-renders
  const combatRef = useRef(combat);
  const cameraModeRef = useRef(cameraMode);
  const inspectedUnitUidRef = useRef(inspectedUnitUid);
  const selectedDeployUidRef = useRef(selectedDeployUid);
  const onHoverHexRef = useRef(onHoverHex);
  const onClickHexRef = useRef(onClickHex);
  const onWebGlFallbackRef = useRef(onWebGlFallback);

  combatRef.current = combat;
  cameraModeRef.current = cameraMode;
  inspectedUnitUidRef.current = inspectedUnitUid;
  selectedDeployUidRef.current = selectedDeployUid;
  onHoverHexRef.current = onHoverHex;
  onClickHexRef.current = onClickHex;
  onWebGlFallbackRef.current = onWebGlFallback;

  // Imperative 3D scene handles
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const envRef = useRef<BattlefieldEnvironment | null>(null);
  const animRef = useRef<FigurineAnimController | null>(null);
  const vfxRef = useRef<Vfx3DManager | null>(null);
  const fogRef = useRef<THREE.FogExp2 | null>(null);
  const rigsRef = useRef<Map<string, RigEntry>>(new Map());
  const hitBoxToUidRef = useRef<Map<THREE.Object3D, string>>(new Map());
  const pendingDeathUidsRef = useRef<Set<string>>(new Set());
  const processedVfxIdsRef = useRef<Set<string>>(new Set());

  const desiredCamPosRef = useRef(new THREE.Vector3(0, 14, 18));
  const desiredCamTargetRef = useRef(new THREE.Vector3(0, 0.35, 0));
  const camBasePosRef = useRef(new THREE.Vector3(0, 14, 18));
  const camBaseTargetRef = useRef(new THREE.Vector3(0, 0.35, 0));
  const camDistRef = useRef(22);
  const camSnappedRef = useRef(false);
  const viewportSizeRef = useRef({ width: 800, height: 500 });
  const lastHoverKeyRef = useRef<string | null>(null);

  // Zero-thrash projected DOM overlay refs
  const badgeElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const popupElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const popupsRef = useRef<FloatingPopup[]>([]);
  const popupTimersRef = useRef<number[]>([]);

  // Track siege structural signature so we only call updateSiegeVisuals when changed
  const siegeSignature = useMemo(() => {
    if (!combat.siege) return 'none';
    return `${combat.siege.wallLevel}|${combat.siege.walls
      .map((w) => `${w.col},${w.row}:${w.hp}:${w.destroyed ? 1 : 0}`)
      .join(';')}`;
  }, [combat.siege]);

  const highlightSets = useMemo<HexHighlightSets>(() => {
    const deploy = new Set<string>();
    if (combat.phase === 'deployment') {
      const obsSet = new Set(combat.obstacles.map((o) => hexKey(o)));
      for (const col of deployCols) {
        for (let row = 0; row < HEX_ROWS; row++) {
          const k = hexKey({ col, row });
          if (!obsSet.has(k)) deploy.add(k);
        }
      }
    }

    const reachable = new Set<string>(reachableKeys.keys());
    const enemyReach = new Set<string>(enemyReachableKeys.keys());

    return {
      deploy,
      reachable,
      target: targetKeys,
      enemyReach,
      spell: combat.selectedSpellId ? hoverHex ?? mobileConfirmHex : null,
      hover: hoverHex,
      mobileConfirm: mobileConfirmHex,
    };
  }, [
    combat.phase,
    combat.obstacles,
    combat.selectedSpellId,
    deployCols,
    reachableKeys,
    targetKeys,
    enemyReachableKeys,
    hoverHex,
    mobileConfirmHex,
  ]);
  const highlightSetsRef = useRef<HexHighlightSets>(highlightSets);
  highlightSetsRef.current = highlightSets;

  const pushPopups = (newItems: FloatingPopup[]) => {
    if (newItems.length === 0) return;
    popupsRef.current = [...popupsRef.current, ...newItems];
    setActivePopups([...popupsRef.current]);

    const maxDuration = Math.max(...newItems.map((p) => p.durationMs));
    const timer = window.setTimeout(() => {
      const now = performance.now();
      const remaining = popupsRef.current.filter((p) => now - p.createdAt < p.durationMs + 60);
      if (remaining.length !== popupsRef.current.length) {
        popupsRef.current = remaining;
        setActivePopups([...remaining]);
      }
      popupTimersRef.current = popupTimersRef.current.filter((id) => id !== timer);
    }, maxDuration + 100);
    popupTimersRef.current.push(timer);
  };

  // Helper to spawn or respawn a unit rig
  const ensureUnitRig = (unit: CombatUnit, scene: THREE.Scene, anim: FigurineAnimController) => {
    const existing = rigsRef.current.get(unit.uid);
    if (existing && !pendingDeathUidsRef.current.has(unit.uid) && existing.unitId === unit.unitId) {
      return existing.rig;
    }

    // If previously dying or different unit def, clean up first
    if (existing) {
      hitBoxToUidRef.current.delete(existing.rig.hitBox);
      scene.remove(existing.rig.root);
      anim.unregister(unit.uid);
      existing.rig.dispose();
      rigsRef.current.delete(unit.uid);
      pendingDeathUidsRef.current.delete(unit.uid);
    }

    const def = getUnit(unit.unitId);
    const rig = buildCreatureFigurine(unit, def);
    scene.add(rig.root);
    rigsRef.current.set(unit.uid, { rig, unitId: unit.unitId });
    hitBoxToUidRef.current.set(rig.hitBox, unit.uid);
    anim.register(unit.uid, rig, { col: unit.col, row: unit.row }, unit.side);
    return rig;
  };

  // Helper to remove & dispose a unit rig completely
  const removeUnitRig = (uid: string, scene: THREE.Scene, anim: FigurineAnimController) => {
    const entry = rigsRef.current.get(uid);
    if (!entry) return;
    hitBoxToUidRef.current.delete(entry.rig.hitBox);
    scene.remove(entry.rig.root);
    anim.unregister(uid);
    entry.rig.dispose();
    rigsRef.current.delete(uid);
    pendingDeathUidsRef.current.delete(uid);
  };

  // 1. Initialize Three.js WebGL scene, lights, environment, VFX, camera, raycasting & rAF loop
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      if (!renderer.getContext()) {
        renderer.dispose();
        onWebGlFallbackRef.current();
        return;
      }
    } catch {
      onWebGlFallbackRef.current();
      return;
    }

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'manipulation';
    mount.appendChild(canvas);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onWebGlFallbackRef.current();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    const initialCombat = combatRef.current;
    const scene = new THREE.Scene();
    const fogColor = FOG_COLORS[initialCombat.arenaTheme] ?? FOG_COLORS.ash_plains;
    const fog = new THREE.FogExp2(fogColor, 0.012);
    scene.fog = fog;
    sceneRef.current = scene;
    fogRef.current = fog;

    const camera = new THREE.PerspectiveCamera(FOV_DEG, 16 / 9, 0.5, 160);
    cameraRef.current = camera;

    // Procedural Dark-Fantasy Forge PMREM Environment Map for gleaming PBR armor & scales
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x140d10);
    const panelGeo = new THREE.PlaneGeometry(14, 14);
    const envPanels: Array<{ pos: [number, number, number]; rot: [number, number, number]; color: number; mult: number }> = [
      { pos: [0, 14, 0], rot: [Math.PI / 2, 0, 0], color: 0xffe0b2, mult: 1.5 }, // warm overhead gold
      { pos: [-14, 5, 4], rot: [0, Math.PI / 2, 0], color: 0xff8a4c, mult: 1.35 }, // warm left ember
      { pos: [14, 6, 4], rot: [0, -Math.PI / 2, 0], color: 0x8aa4d6, mult: 1.15 }, // cool right twilight
      { pos: [0, -10, 0], rot: [-Math.PI / 2, 0, 0], color: 0x8f2d14, mult: 1.0 }, // molten floor bounce
      { pos: [0, 7, -14], rot: [0, 0, 0], color: 0xffd199, mult: 1.25 }, // subtle back rim
    ];
    const envMats: THREE.MeshBasicMaterial[] = [];
    for (const p of envPanels) {
      const m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color).multiplyScalar(p.mult),
        side: THREE.DoubleSide,
      });
      envMats.push(m);
      const mesh = new THREE.Mesh(panelGeo, m);
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      envScene.add(mesh);
    }
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    panelGeo.dispose();
    for (const m of envMats) m.dispose();
    pmrem.dispose();

    // Dark Fantasy 3-Point Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xa6b3d9, 0x362024, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffd699, 2.45);
    keyLight.position.set(11, 19, 13);
    keyLight.castShadow = true;
    const shadowSize = window.innerWidth >= 768 ? 2048 : 1024;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 52;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff7a3d, 1.35);
    rimLight.position.set(-8, 11, -16);
    scene.add(rimLight);

    // Environment, Animator & 3D VFX
    const env = buildBattlefieldEnvironment(
      scene,
      initialCombat.arenaTheme,
      initialCombat.obstacles,
      initialCombat.siege,
    );
    envRef.current = env;

    const anim = new FigurineAnimController();
    animRef.current = anim;

    const vfx = new Vfx3DManager(scene);
    vfxRef.current = vfx;

    // Initial unit population
    for (const u of initialCombat.units) {
      if (u.count > 0) {
        ensureUnitRig(u, scene, anim);
        anim.syncUnitState(
          u.uid,
          u,
          initialCombat.phase === 'active' && u.uid === initialCombat.activeUnitId,
          u.uid === inspectedUnitUidRef.current,
          u.uid === selectedDeployUidRef.current,
        );
      }
    }

    // Apply initial hex highlights
    env.updateHexHighlights(highlightSetsRef.current, performance.now() / 1000);

    // Resize & camera framing
    const updateSizeAndCamera = () => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      viewportSizeRef.current = { width: w, height: h };
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();

      const pose = computeCameraPose(w, h, cameraModeRef.current);
      desiredCamPosRef.current.copy(pose.position);
      desiredCamTargetRef.current.copy(pose.target);
      camDistRef.current = pose.dist;

      // Scale FogExp2 density inversely with distance so mobile portrait stays razor crisp
      fog.density = Math.min(0.015, 0.24 / Math.max(16, pose.dist));

      if (!camSnappedRef.current) {
        camBasePosRef.current.copy(pose.position);
        camBaseTargetRef.current.copy(pose.target);
        camera.position.copy(pose.position);
        camera.lookAt(pose.target);
        camSnappedRef.current = true;
      }
    };

    updateSizeAndCamera();
    const ro = new ResizeObserver(updateSizeAndCamera);
    ro.observe(mount);

    // Raycasting helpers (hitBox meshes first -> ground plane y=0 fallback)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const planeHit = new THREE.Vector3();

    const pickHex = (clientX: number, clientY: number): HexCoord | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);

      const liveHitBoxes: THREE.Object3D[] = [];
      const curCombat = combatRef.current;
      const liveUnitByUid = new Map<string, CombatUnit>();
      for (const u of curCombat.units) {
        if (u.count > 0 && !anim.isDying(u.uid)) {
          liveUnitByUid.set(u.uid, u);
          const entry = rigsRef.current.get(u.uid);
          if (entry?.rig.hitBox) {
            liveHitBoxes.push(entry.rig.hitBox);
          }
        }
      }

      if (liveHitBoxes.length > 0) {
        const hits = raycaster.intersectObjects(liveHitBoxes, false);
        for (const h of hits) {
          const uid = hitBoxToUidRef.current.get(h.object);
          if (!uid) continue;
          const unit = liveUnitByUid.get(uid);
          if (unit) return { col: unit.col, row: unit.row };
        }
      }

      if (raycaster.ray.intersectPlane(groundPlane, planeHit)) {
        return world3DToHex(planeHit.x, planeHit.z);
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const hex = pickHex(e.clientX, e.clientY);
      const nextKey = hex ? hexKey(hex) : null;
      if (nextKey === lastHoverKeyRef.current) return;
      lastHoverKeyRef.current = nextKey;
      onHoverHexRef.current(hex);
    };

    const handlePointerLeave = () => {
      if (lastHoverKeyRef.current === null) return;
      lastHoverKeyRef.current = null;
      onHoverHexRef.current(null);
    };

    const handleClick = (e: MouseEvent) => {
      const hex = pickHex(e.clientX, e.clientY);
      if (hex) {
        onClickHexRef.current(hex);
      }
    };

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerleave', handlePointerLeave);
    canvas.addEventListener('click', handleClick);

    // Animation & zero-thrash DOM projection loop
    let rafId = 0;
    let lastTime = performance.now();
    let elapsedSec = 0;
    const projVec = new THREE.Vector3();
    const worldPosScratch = new THREE.Vector3();

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsedSec += dt;

      // Update camera target pose smoothly (handles mode changes & resize)
      const { width: vw, height: vh } = viewportSizeRef.current;
      const targetPose = computeCameraPose(vw, vh, cameraModeRef.current);
      desiredCamPosRef.current.copy(targetPose.position);
      desiredCamTargetRef.current.copy(targetPose.target);
      camDistRef.current = targetPose.dist;
      fog.density = Math.min(0.015, 0.24 / Math.max(16, targetPose.dist));

      const camLerp = 1 - Math.exp(-6.5 * dt);
      camBasePosRef.current.lerp(desiredCamPosRef.current, camLerp);
      camBaseTargetRef.current.lerp(desiredCamTargetRef.current, camLerp);

      // Update animations, pulsing hex highlights, environment & VFX
      anim.update(dt, elapsedSec);
      env.updateHexHighlights(highlightSetsRef.current, elapsedSec);
      env.update(dt, elapsedSec);
      vfx.update(dt, elapsedSec);

      const shake = vfx.getCameraShakeOffset(dt);
      camera.position.set(
        camBasePosRef.current.x + shake.x,
        camBasePosRef.current.y + shake.y,
        camBasePosRef.current.z,
      );
      camera.lookAt(camBaseTargetRef.current);

      renderer.render(scene, camera);

      // Zero-thrash 2D projection for unit badges
      const curUnits = combatRef.current.units;
      for (const u of curUnits) {
        if (u.count <= 0) continue;
        const el = badgeElsRef.current.get(u.uid);
        if (!el) continue;

        resolveUnitCoordFromRigOrState(u, anim, worldPosScratch);
        projVec.set(worldPosScratch.x, 0.04, worldPosScratch.z + 0.54);
        projVec.project(camera);

        if (projVec.z < -1 || projVec.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        const px = (projVec.x * 0.5 + 0.5) * vw;
        const py = (-projVec.y * 0.5 + 0.5) * vh;
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.style.opacity = '1';
      }

      // Zero-thrash 2D projection for floating damage/heal/buff popups
      const curPopups = popupsRef.current;
      for (const p of curPopups) {
        const el = popupElsRef.current.get(p.id);
        if (!el) continue;
        const t = Math.min(1, Math.max(0, (now - p.createdAt) / p.durationMs));
        if (t >= 1) {
          el.style.opacity = '0';
          continue;
        }

        const riseEase = 1 - Math.pow(1 - t, 3);
        const popScale =
          t < 0.14
            ? 0.65 + (t / 0.14) * 0.52
            : t < 0.28
              ? 1.17 - ((t - 0.14) / 0.14) * 0.17
              : 1.0;
        const alpha = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;

        const w = hexToWorld3D(p.coord);
        projVec.set(w.x, 1.12 + p.worldOffsetY + riseEase * 0.95, w.z);
        projVec.project(camera);

        if (projVec.z < -1 || projVec.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        const px = (projVec.x * 0.5 + 0.5) * vw;
        const py = (-projVec.y * 0.5 + 0.5) * vh;
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) scale(${popScale.toFixed(3)})`;
        el.style.opacity = alpha.toFixed(3);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('click', handleClick);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      for (const timer of popupTimersRef.current) {
        window.clearTimeout(timer);
      }
      popupTimersRef.current = [];

      for (const entry of rigsRef.current.values()) {
        scene.remove(entry.rig.root);
      }
      anim.disposeAll();
      rigsRef.current.clear();
      hitBoxToUidRef.current.clear();
      pendingDeathUidsRef.current.clear();
      processedVfxIdsRef.current.clear();

      vfx.dispose();
      env.dispose();
      scene.environment = null;
      envRT.dispose();
      renderer.dispose();
      if (canvas.parentElement === mount) {
        mount.removeChild(canvas);
      }

      sceneRef.current = null;
      cameraRef.current = null;
      envRef.current = null;
      animRef.current = null;
      vfxRef.current = null;
      fogRef.current = null;
      camSnappedRef.current = false;
    };
  }, []);

  // 2. Sync hex highlights immediately whenever tactical state changes
  useEffect(() => {
    envRef.current?.updateHexHighlights(highlightSets, performance.now() / 1000);
  }, [highlightSets]);

  // 2b. Sync figurine ring & posture state whenever active/inspect/deploy selection changes
  useEffect(() => {
    const anim = animRef.current;
    if (!anim) return;
    for (const unit of combat.units) {
      if (unit.count <= 0) continue;
      anim.syncUnitState(
        unit.uid,
        unit,
        combat.phase === 'active' && unit.uid === combat.activeUnitId,
        unit.uid === inspectedUnitUid,
        unit.uid === selectedDeployUid,
      );
    }
  }, [combat.units, combat.phase, combat.activeUnitId, inspectedUnitUid, selectedDeployUid]);

  // 3. Sync siege wall/gate destruction visuals
  useEffect(() => {
    envRef.current?.updateSiegeVisuals(combat.siege);
  }, [siegeSignature, combat.siege]);

  // 4. Sync figurines & execute ordered 3D VFX choreography
  useEffect(() => {
    const scene = sceneRef.current;
    const anim = animRef.current;
    const vfx = vfxRef.current;
    const env = envRef.current;
    if (!scene || !anim || !vfx || !env) return;

    // Reset processed VFX set whenever the queue is emptied (including manual replay)
    if (combat.vfxQueue.length === 0) {
      processedVfxIdsRef.current.clear();
    }

    const presentUids = new Set(combat.units.map((u) => u.uid));
    // Dispose any orphaned rigs that belong to a previous combat instance
    for (const uid of [...rigsRef.current.keys()]) {
      if (!presentUids.has(uid)) {
        removeUnitRig(uid, scene, anim);
      }
    }

    // Ensure every live unit has a rig (handles new battles, resurrections, and manual replays)
    for (const unit of combat.units) {
      if (unit.count > 0) {
        ensureUnitRig(unit, scene, anim);
        anim.syncUnitState(
          unit.uid,
          unit,
          combat.phase === 'active' && unit.uid === combat.activeUnitId,
          unit.uid === inspectedUnitUidRef.current,
          unit.uid === selectedDeployUidRef.current,
        );
      }
    }

    // Process new VFX events strictly once in emission order
    const movedUidsThisBatch = new Set<string>();
    const newPopups: FloatingPopup[] = [];
    const popupCountByHex = new Map<string, number>();
    const now = performance.now();

    const findVictimUid = (evDefenderUid: string | undefined, targetHex: HexCoord): string | undefined => {
      if (evDefenderUid) return evDefenderUid;
      return combat.units.find((u) => u.col === targetHex.col && u.row === targetHex.row)?.uid;
    };

    for (const ev of combat.vfxQueue) {
      if (processedVfxIdsRef.current.has(ev.id)) continue;
      processedVfxIdsRef.current.add(ev.id);

      switch (ev.type) {
        case 'move': {
          if (ev.attackerUid) {
            const path =
              ev.movePath && ev.movePath.length > 0
                ? ev.movePath
                : ev.from
                  ? [ev.from, ev.to]
                  : [ev.to];
            anim.queueMove(ev.attackerUid, path);
            movedUidsThisBatch.add(ev.attackerUid);
          }
          break;
        }
        case 'slash': {
          if (ev.attackerUid) {
            anim.triggerStrike(ev.attackerUid, ev.to);
          }
          vfx.spawnSlash(ev.from ?? ev.to, ev.to, ev.color);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid, ev.from);
          }
          break;
        }
        case 'arrow': {
          if (ev.attackerUid) {
            anim.triggerShoot(ev.attackerUid, ev.to);
          }
          vfx.spawnProjectile(ev.from ?? ev.to, ev.to, false, ev.color);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid, ev.from);
          }
          break;
        }
        case 'tower_shot': {
          const towerIdx = ev.from?.row === 5 ? 1 : ev.from?.row === 1 ? 0 : undefined;
          env.flareTower(towerIdx);
          vfx.spawnProjectile(ev.from ?? ev.to, ev.to, true, ev.color);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid, ev.from);
          }
          break;
        }
        case 'dragon_breath': {
          if (ev.attackerUid) {
            anim.triggerBreath(ev.attackerUid, ev.to);
          }
          vfx.spawnDragonBreath(ev.from ?? ev.to, ev.to, ev.secondary);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid, ev.from);
          }
          break;
        }
        case 'fire_spell': {
          if (ev.attackerUid) {
            const caster = combat.units.find((u) => u.uid === ev.attackerUid);
            if (caster && caster.range > 1) {
              anim.triggerShoot(ev.attackerUid, ev.to);
            } else {
              anim.triggerCast(ev.attackerUid, ev.to);
            }
          }
          vfx.spawnFireSpell(ev.from, ev.to);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid, ev.from);
          }
          break;
        }
        case 'meteor': {
          vfx.spawnMeteor(ev.to);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid);
          }
          break;
        }
        case 'frost': {
          vfx.spawnFrost(ev.to);
          const victimUid = findVictimUid(ev.defenderUid, ev.to);
          if (victimUid) {
            anim.triggerHit(victimUid);
          }
          break;
        }
        case 'heal': {
          if (ev.attackerUid) {
            anim.triggerCast(ev.attackerUid, ev.to);
          }
          vfx.spawnHeal(ev.to);
          break;
        }
        case 'buff': {
          vfx.spawnBuff(ev.to, ev.color);
          if (ev.text) {
            const hk = hexKey(ev.to);
            const count = popupCountByHex.get(hk) ?? 0;
            popupCountByHex.set(hk, count + 1);
            newPopups.push({
              id: ev.id,
              text: ev.text,
              color: ev.color ?? '#fde68a',
              isBuff: true,
              coord: ev.to,
              createdAt: now,
              durationMs: 1050,
              worldOffsetY: count * 0.36,
            });
          }
          break;
        }
        case 'damage_text':
        case 'heal_text': {
          if (ev.text || ev.isKill) {
            const hk = hexKey(ev.to);
            const count = popupCountByHex.get(hk) ?? 0;
            popupCountByHex.set(hk, count + 1);
            newPopups.push({
              id: ev.id,
              text: ev.text ?? '',
              color: ev.color ?? (ev.type === 'heal_text' ? '#4ade80' : '#f8fafc'),
              isKill: ev.isKill,
              isHeal: ev.type === 'heal_text',
              coord: ev.to,
              createdAt: now,
              durationMs: 1200,
              worldOffsetY: count * 0.38,
            });
          }
          break;
        }
      }
    }

    if (newPopups.length > 0) {
      pushPopups(newPopups);
    }

    // Handle deaths & fallback position snaps (deployment reorder or non-event relocations)
    for (const unit of combat.units) {
      if (unit.count <= 0) {
        if (rigsRef.current.has(unit.uid) && !pendingDeathUidsRef.current.has(unit.uid)) {
          pendingDeathUidsRef.current.add(unit.uid);
          const dyingUid = unit.uid;
          anim.triggerDeath(dyingUid, () => {
            if (sceneRef.current && animRef.current) {
              removeUnitRig(dyingUid, sceneRef.current, animRef.current);
            }
          });
        }
        continue;
      }

      if (combat.phase === 'deployment') {
        anim.snapToHex(unit.uid, { col: unit.col, row: unit.row });
      } else if (!movedUidsThisBatch.has(unit.uid) && !anim.isBusy(unit.uid)) {
        const curPos = anim.getWorldPosition(unit.uid);
        const targetWorld = hexToWorld3D({ col: unit.col, row: unit.row });
        if (curPos) {
          const dist = Math.hypot(curPos.x - targetWorld.x, curPos.z - targetWorld.z);
          if (dist > 0.25) {
            anim.snapToHex(unit.uid, { col: unit.col, row: unit.row });
          }
        }
      }
    }
  }, [combat.units, combat.vfxQueue, combat.phase, combat.activeUnitId]);

  const liveUnits = useMemo(
    () => combat.units.filter((u) => u.count > 0),
    [combat.units],
  );

  return (
    <div
      ref={rootRef}
      data-testid="combat-arena-3d"
      aria-label="Champ de bataille 3D hexagonal 11x7"
      className="relative w-full h-full min-h-0 overflow-hidden select-none"
    >
      {/* WebGL Canvas Mount */}
      <div
        ref={canvasMountRef}
        className="w-full h-full cursor-pointer"
      />

      {/* Zero-Thrash Projected 2D Badges & Floating Damage Overlay */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {liveUnits.map((u) => {
          const isPlayer = u.side === 'player';
          const isAct = combat.phase === 'active' && u.uid === combat.activeUnitId;
          const isInspected = u.uid === inspectedUnitUid;
          const isDeploySelected = selectedDeployUid === u.uid;
          const hpPct = Math.max(0, Math.min(100, (u.currentHp / Math.max(1, u.maxHp)) * 100));

          return (
            <div
              key={u.uid}
              ref={(el) => {
                if (el) badgeElsRef.current.set(u.uid, el);
                else badgeElsRef.current.delete(u.uid);
              }}
              style={{
                top: 0,
                left: 0,
                opacity: 0,
                willChange: 'transform, opacity',
              }}
              className="absolute flex flex-col items-center gap-[2px]"
            >
              <div
                className={`flex items-center gap-1 rounded-full border px-1.5 py-[1px] text-[9px] sm:text-[10px] font-bold leading-none tabular-nums shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                  isPlayer
                    ? 'bg-emerald-950/95 border-emerald-400/90 text-emerald-50'
                    : 'bg-[#5c1017]/95 border-rose-400/90 text-rose-50'
                } ${
                  isAct || isDeploySelected
                    ? 'ring-2 ring-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.65)]'
                    : isInspected
                      ? isPlayer
                        ? 'ring-1 ring-emerald-200'
                        : 'ring-2 ring-rose-300 shadow-[0_0_10px_rgba(251,113,133,0.6)]'
                      : ''
                }`}
              >
                {u.defending ? (
                  <Shield className="h-2.5 w-2.5 text-sky-300 shrink-0" />
                ) : u.retaliationsLeft > 0 ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" />
                ) : null}

                <span>×{u.count}</span>

                {u.buffs.scaleArmorRounds > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-yellow-300 shrink-0" />
                )}
                {u.buffs.furyRounds > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400 shrink-0" />
                )}
                {u.buffs.hasteRounds > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shrink-0" />
                )}
                {u.buffs.iceShackleRounds > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shrink-0" />
                )}
              </div>

              <div className="w-10 h-[3px] rounded-full bg-black/90 border border-white/20 overflow-hidden">
                <div
                  className="h-full transition-[width] duration-200"
                  style={{
                    width: `${Math.max(3, hpPct)}%`,
                    backgroundColor:
                      hpPct > 50 ? '#34d399' : hpPct > 25 ? '#fbbf24' : '#ef4444',
                  }}
                />
              </div>
            </div>
          );
        })}

        {activePopups.map((p) => (
          <div
            key={p.id}
            ref={(el) => {
              if (el) popupElsRef.current.set(p.id, el);
              else popupElsRef.current.delete(p.id);
            }}
            style={{
              top: 0,
              left: 0,
              opacity: 0,
              color: p.color,
              willChange: 'transform, opacity',
              textShadow:
                '0 2px 6px rgba(0,0,0,0.96), 0 0 2px #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
            }}
            className="absolute flex flex-col items-center whitespace-nowrap font-display font-black tracking-wide"
          >
            {p.text && (
              <span
                className={
                  p.isBuff
                    ? 'text-[11px] uppercase tracking-widest'
                    : p.isHeal
                      ? 'text-base sm:text-lg'
                      : 'text-lg sm:text-xl'
                }
              >
                {p.text}
              </span>
            )}
            {p.isKill && (
              <span className="mt-0.5 rounded-full border border-amber-300/80 bg-red-950/95 px-1.5 py-[1px] text-[9px] font-sans font-extrabold uppercase tracking-widest text-amber-200 shadow-lg">
                ÉLIMINÉ
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
