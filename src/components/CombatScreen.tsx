import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bot,
  Camera,
  Check,
  Clock,
  Coins,
  Crown,
  Eye,
  Feather,
  Flag,
  Flame,
  Footprints,
  Heart,
  RotateCcw,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { ART } from '../data/artManifest';
import { GameIcon } from './GameIcon';
import {
  getArtifact,
  getFaction,
  getHeroDef,
  getSpell,
  getUnit,
  RARITY_LABELS,
  RESOURCE_LABELS,
} from '../data';
import { HEX_COLS, HEX_ROWS, hexKey } from '../engine/hexGrid';
import {
  getActionPreview,
  getEnemyReachableHexes,
  getReachableMoveHexes,
  getValidTargetHexes,
} from '../engine/combatEngine';
import { computeEffectiveStats } from '../engine/heroLogic';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { BattleVfxCanvas } from './vfx/BattleVfxCanvas';
import { CombatArena3D } from './combat3d/CombatArena3D';
import type { CombatActionPreview, CombatUnit, HexCoord, SpellId } from '../types/game';

// Pointy-top odd-r hex geometry in SVG viewBox units
const HEX_R = 46;
const HEX_W = Math.sqrt(3) * HEX_R;
const HEX_H = 2 * HEX_R;
const VERT_STEP = 1.5 * HEX_R;
const PAD_X = 22;
const PAD_Y = 22;

const VB_WIDTH = PAD_X * 2 + HEX_COLS * HEX_W + HEX_W / 2;
const VB_HEIGHT = PAD_Y * 2 + (HEX_ROWS - 1) * VERT_STEP + HEX_H;

function getHexCenterVb(coord: HexCoord): { x: number; y: number } {
  const oddOffset = (coord.row & 1) === 1 ? HEX_W / 2 : 0;
  return {
    x: PAD_X + coord.col * HEX_W + HEX_W / 2 + oddOffset,
    y: PAD_Y + coord.row * VERT_STEP + HEX_R,
  };
}

function getHexPolygonPoints(cx: number, cy: number, radius = HEX_R - 1.5): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    const px = cx + radius * Math.cos(angle);
    const py = cy + radius * Math.sin(angle);
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  return pts.join(' ');
}

const ALL_HEXES: HexCoord[] = (() => {
  const list: HexCoord[] = [];
  for (let row = 0; row < HEX_ROWS; row++) {
    for (let col = 0; col < HEX_COLS; col++) {
      list.push({ col, row });
    }
  }
  return list;
})();

const ABILITY_LABELS: Record<string, string> = {
  pack_tactics: 'Tactique de meute',
  ranged: 'Tir à distance',
  incendiary_arrows: 'Flèches incendiaires',
  short_flight: 'Vol rasant',
  armor_pierce: 'Perce-armure',
  heavy_retaliation: 'Riposte lourde',
  battle_heal: 'Soin du Brasier',
  fireball_cast: 'Boule de Feu',
  dragon_flight: 'Vol draconique',
  flame_breath: 'Souffle enflammé',
  fire_immune: 'Immunité au feu',
  undead_drain: 'Siphon d’âmes',
  boss_cleave: 'Frappe faucheuse',
  poison_strike: 'Frappe venimeuse',
  stone_skin: 'Peau de basalte',
  siege_breaker: 'Brise-siège',
};

export const CombatScreen: React.FC = () => {
  const combat = useGameStore((s) => s.combat);
  const chapter = useGameStore((s) => s.chapter);
  const settings = useGameStore((s) => s.settings);
  const canReplayCombat = useGameStore((s) => s.canReplayCombat);

  const combatSwapDeployment = useGameStore((s) => s.combatSwapDeployment);
  const combatMoveDeployment = useGameStore((s) => s.combatMoveDeployment);
  const combatStartBattle = useGameStore((s) => s.combatStartBattle);
  const combatSelectSpell = useGameStore((s) => s.combatSelectSpell);
  const combatActOnHex = useGameStore((s) => s.combatActOnHex);
  const combatWait = useGameStore((s) => s.combatWait);
  const combatDefend = useGameStore((s) => s.combatDefend);
  const combatToggleAuto = useGameStore((s) => s.combatToggleAuto);
  const combatStepAuto = useGameStore((s) => s.combatStepAuto);
  const combatFlee = useGameStore((s) => s.combatFlee);
  const combatReplayManual = useGameStore((s) => s.combatReplayManual);
  const combatCloseResult = useGameStore((s) => s.combatCloseResult);
  const clearVfx = useGameStore((s) => s.clearVfx);

  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const [boardSize, setBoardSize] = useState({ width: 800, height: 420 });

  const [selectedDeployUid, setSelectedDeployUid] = useState<string | null>(null);
  const [hoverHex, setHoverHex] = useState<HexCoord | null>(null);
  const [hoveredInitUid, setHoveredInitUid] = useState<string | null>(null);
  const [pinnedInspectUid, setPinnedInspectUid] = useState<string | null>(null);
  const [inspectRangeMode, setInspectRangeMode] = useState(false);
  const [mobileConfirmHex, setMobileConfirmHex] = useState<HexCoord | null>(null);
  const [spellMenuOpen, setSpellMenuOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [confirmFlee, setConfirmFlee] = useState(false);
  const [lastPointerType, setLastPointerType] = useState<string>('mouse');
  const [cameraMode, setCameraMode] = useState<'cinematic' | 'tactical'>('cinematic');
  const [webglFailed, setWebglFailed] = useState(false);

  const handleWebGlFallback = useCallback(() => {
    setWebglFailed(true);
  }, []);

  const handleHoverHex = useCallback((coord: HexCoord | null) => {
    setHoverHex((prev) => {
      if (!prev && !coord) return prev;
      if (prev && coord && prev.col === coord.col && prev.row === coord.row) return prev;
      return coord;
    });
  }, []);

  const playerHero = useMemo(() => {
    if (!chapter || !combat) return null;
    const heroId = combat.playerIsAttacker ? combat.attackerHeroId : combat.defenderHeroId;
    return chapter.heroes.find((h) => h.id === heroId) ?? null;
  }, [chapter, combat]);

  const playerHeroStats = useMemo(
    () => (playerHero ? computeEffectiveStats(playerHero) : null),
    [playerHero],
  );

  useEffect(() => {
    if (!webglFailed) return;
    const el = arenaContainerRef.current;
    if (!el) return;

    const update = () => {
      const availW = Math.max(240, el.clientWidth - 8);
      const availH = Math.max(180, el.clientHeight - 8);
      const aspect = VB_WIDTH / VB_HEIGHT;
      let width = availW;
      let height = width / aspect;
      if (height > availH) {
        height = availH;
        width = height * aspect;
      }
      setBoardSize({ width: Math.floor(width), height: Math.floor(height) });
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [combat?.phase, webglFailed]);

  useEffect(() => {
    if (!combat || combat.vfxQueue.length === 0) return;
    const timer = window.setTimeout(() => {
      clearVfx();
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [combat?.vfxQueue, clearVfx]);

  const activeUnit = useMemo(() => {
    if (!combat || !combat.activeUnitId) return null;
    return combat.units.find((u) => u.uid === combat.activeUnitId && u.count > 0) ?? null;
  }, [combat]);

  useEffect(() => {
    if (!combat || combat.phase !== 'active' || !activeUnit) return;
    const shouldAuto = combat.autoCombat || activeUnit.side === 'enemy';
    if (!shouldAuto) return;

    const delay = settings.combatSpeed === 'fast' ? 520 : 920;
    const timer = window.setTimeout(() => {
      combatStepAuto();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    combat?.phase,
    combat?.autoCombat,
    combat?.activeUnitId,
    combat?.round,
    activeUnit?.side,
    settings.combatSpeed,
    combatStepAuto,
  ]);

  useEffect(() => {
    setMobileConfirmHex(null);
    setHoverHex(null);
    setConfirmFlee(false);
    setHoveredInitUid(null);
  }, [combat?.activeUnitId, combat?.phase, combat?.selectedSpellId]);

  // Clear pinned inspect if that unit died
  useEffect(() => {
    if (!combat || !pinnedInspectUid) return;
    const alive = combat.units.some((u) => u.uid === pinnedInspectUid && u.count > 0);
    if (!alive) setPinnedInspectUid(null);
  }, [combat, pinnedInspectUid]);

  const getHexCenterPx = useCallback(
    (coord: HexCoord) => {
      const vb = getHexCenterVb(coord);
      return {
        x: (vb.x / VB_WIDTH) * boardSize.width,
        y: (vb.y / VB_HEIGHT) * boardSize.height,
      };
    },
    [boardSize.width, boardSize.height],
  );

  const reachableKeys = useMemo(() => {
    if (!combat || combat.phase !== 'active' || !activeUnit || activeUnit.side !== 'player') {
      return new Map<string, number>();
    }
    if (combat.selectedSpellId) return new Map<string, number>();
    return getReachableMoveHexes(combat, activeUnit);
  }, [combat, activeUnit]);

  const targetKeys = useMemo(() => {
    const set = new Set<string>();
    if (!combat || combat.phase !== 'active' || !activeUnit || activeUnit.side !== 'player') {
      return set;
    }
    if (combat.selectedSpellId) return set;
    for (const c of getValidTargetHexes(combat, activeUnit)) {
      set.add(hexKey(c));
    }
    return set;
  }, [combat, activeUnit]);

  const obstacleSet = useMemo(() => {
    const set = new Set<string>();
    if (!combat) return set;
    for (const o of combat.obstacles) set.add(hexKey(o));
    return set;
  }, [combat]);

  const wallMap = useMemo(() => {
    const map = new Map<string, { isGate: boolean; hp: number; maxHp: number; destroyed: boolean }>();
    if (!combat?.siege) return map;
    for (const w of combat.siege.walls) {
      map.set(hexKey({ col: w.col, row: w.row }), w);
    }
    return map;
  }, [combat?.siege]);

  const unitMap = useMemo(() => {
    const map = new Map<string, CombatUnit>();
    if (!combat) return map;
    for (const u of combat.units) {
      if (u.count > 0) map.set(hexKey({ col: u.col, row: u.row }), u);
    }
    return map;
  }, [combat]);

  const hoveredUnit = hoverHex ? unitMap.get(hexKey(hoverHex)) ?? null : null;
  const mobileConfirmUnit = mobileConfirmHex ? unitMap.get(hexKey(mobileConfirmHex)) ?? null : null;

  const inspectedUnitUid =
    hoveredInitUid ??
    hoveredUnit?.uid ??
    mobileConfirmUnit?.uid ??
    pinnedInspectUid;

  const inspectedUnit = useMemo(() => {
    if (!combat || !inspectedUnitUid) return null;
    return combat.units.find((u) => u.uid === inspectedUnitUid && u.count > 0) ?? null;
  }, [combat, inspectedUnitUid]);

  const enemyReachableKeys = useMemo(() => {
    if (!combat || !inspectedUnit || inspectedUnit.side !== 'enemy' || inspectedUnit.count <= 0) {
      return new Map<string, number>();
    }
    if (combat.phase === 'victory' || combat.phase === 'defeat') {
      return new Map<string, number>();
    }
    return getEnemyReachableHexes(combat, inspectedUnit);
  }, [combat, inspectedUnit]);

  const previewCoord = mobileConfirmHex ?? hoverHex;
  const preview: CombatActionPreview | null = useMemo(() => {
    if (!combat || combat.phase !== 'active' || !previewCoord || !activeUnit || activeUnit.side !== 'player') {
      return null;
    }
    const p = getActionPreview(combat, previewCoord, playerHero);
    return p.kind === 'blocked' ? null : p;
  }, [combat, previewCoord, activeUnit, playerHero]);

  if (!combat) return null;

  const isPlayerTurn = combat.phase === 'active' && activeUnit?.side === 'player' && !combat.autoCombat;
  const deployCols = combat.playerIsAttacker ? [0, 1] : [HEX_COLS - 2, HEX_COLS - 1];
  const arenaBg = combat.arenaTheme === 'volcanic_siege' ? ART.arenaVolcanicSiege : ART.arenaAshPlains;

  const handleHexClick = (coord: HexCoord) => {
    soundEngine.unlock();
    const key = hexKey(coord);
    const clickedUnit = unitMap.get(key);

    // Explicit Inspect Range Mode ("Portée") lets mobile/desktop tap any unit to lock its zone & tooltip
    if (inspectRangeMode && clickedUnit) {
      soundEngine.playSfx('click');
      setPinnedInspectUid((prev) => (prev === clickedUnit.uid ? null : clickedUnit.uid));
      setMobileConfirmHex(null);
      return;
    }

    if (combat.phase === 'deployment') {
      if (clickedUnit && clickedUnit.side === 'player') {
        soundEngine.playSfx('click');
        if (!selectedDeployUid) {
          setSelectedDeployUid(clickedUnit.uid);
        } else if (selectedDeployUid === clickedUnit.uid) {
          setSelectedDeployUid(null);
        } else {
          combatSwapDeployment(selectedDeployUid, clickedUnit.uid);
          setSelectedDeployUid(null);
        }
        return;
      }
      if (clickedUnit && clickedUnit.side === 'enemy') {
        soundEngine.playSfx('click');
        setPinnedInspectUid((prev) => (prev === clickedUnit.uid ? null : clickedUnit.uid));
        return;
      }
      if (selectedDeployUid && deployCols.includes(coord.col) && !obstacleSet.has(key) && !clickedUnit) {
        soundEngine.playSfx('click');
        combatMoveDeployment(selectedDeployUid, coord);
        setSelectedDeployUid(null);
      }
      return;
    }

    if (!isPlayerTurn) {
      if (clickedUnit) {
        soundEngine.playSfx('click');
        setPinnedInspectUid((prev) => (prev === clickedUnit.uid ? null : clickedUnit.uid));
      }
      return;
    }

    const isTouch = lastPointerType === 'touch';
    const isSameConfirm =
      mobileConfirmHex && mobileConfirmHex.col === coord.col && mobileConfirmHex.row === coord.row;

    const actionPreview = getActionPreview(combat, coord, playerHero);
    if (actionPreview.kind === 'blocked') {
      if (clickedUnit) {
        soundEngine.playSfx('click');
        setPinnedInspectUid((prev) => (prev === clickedUnit.uid ? null : clickedUnit.uid));
      } else {
        setPinnedInspectUid(null);
      }
      setMobileConfirmHex(null);
      return;
    }

    if (isTouch && !isSameConfirm) {
      soundEngine.playSfx('click');
      setMobileConfirmHex(coord);
      return;
    }

    setMobileConfirmHex(null);
    setSpellMenuOpen(false);
    setPinnedInspectUid(null);
    combatActOnHex(coord);
  };

  const handleSelectSpell = (spellId: SpellId) => {
    soundEngine.playSfx('click');
    if (combat.selectedSpellId === spellId) {
      combatSelectSpell(null);
    } else {
      combatSelectSpell(spellId);
    }
    setSpellMenuOpen(false);
    setMobileConfirmHex(null);
    setInspectRangeMode(false);
  };

  const turnUnits = combat.turnOrder
    .map((uid) => combat.units.find((u) => u.uid === uid && u.count > 0))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const previewTargetUnit = preview ? unitMap.get(hexKey(preview.targetHex)) ?? null : null;
  const integratePreviewIntoUnitCard =
    Boolean(inspectedUnit && preview && previewTargetUnit?.uid === inspectedUnit.uid);
  const showStandalonePreviewBar = Boolean(preview && !integratePreviewIntoUnitCard);

  return (
    <div className="relative h-[100dvh] w-full flex flex-col overflow-hidden bg-obsidian-950 select-none">
      {/* Arena Background */}
      <img
        src={arenaBg}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none select-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            combat.arenaTheme === 'volcanic_siege'
              ? 'radial-gradient(circle at center, rgba(28,16,18,0.44) 0%, rgba(11,9,12,0.88) 100%)'
              : 'radial-gradient(circle at center, rgba(22,15,22,0.38) 0%, rgba(11,9,12,0.85) 100%)',
        }}
      />

      {/* Top Initiative & Status Bar */}
      <header className="relative z-30 border-b border-gold-500/30 bg-obsidian-950/90 backdrop-blur-md px-2 sm:px-4 pt-safe pb-2 shrink-0">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Round & Mana */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div className="rounded-lg border border-gold-500/40 bg-obsidian-900/90 px-2 sm:px-2.5 py-1 text-center leading-tight">
              <div className="text-[9px] uppercase tracking-widest text-parchment-400">Tour</div>
              <div className="font-display text-xs sm:text-sm font-bold text-gold-300">
                {combat.round}
              </div>
            </div>
            {playerHero && playerHeroStats && (
              <div className="rounded-lg border border-sky-500/40 bg-sky-950/60 px-2 py-1 text-center leading-tight">
                <div className="text-[9px] uppercase tracking-widest text-sky-300/80">Mana</div>
                <div className="text-xs sm:text-sm font-bold text-sky-200 tabular-nums">
                  {playerHero.mana}/{playerHeroStats.maxMana}
                </div>
              </div>
            )}
          </div>

          {/* Ordered Initiative Pips (Hover/Tap to Inspect & Show Enemy Range) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-1 flex-1 justify-start sm:justify-center min-w-0">
            {turnUnits.slice(0, 12).map((u, idx) => {
              const def = getUnit(u.unitId);
              const isAct = u.uid === combat.activeUnitId;
              const isInspected = u.uid === inspectedUnitUid;
              const isPlayer = u.side === 'player';
              return (
                <button
                  key={`${u.uid}_${idx}`}
                  type="button"
                  onMouseEnter={() => setHoveredInitUid(u.uid)}
                  onMouseLeave={() => setHoveredInitUid((prev) => (prev === u.uid ? null : prev))}
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setPinnedInspectUid((prev) => (prev === u.uid ? null : u.uid));
                  }}
                  aria-label={`${def.name} (×${u.count})`}
                  className={`relative rounded-full overflow-hidden border-2 shrink-0 transition focus:outline-none ${
                    isAct
                      ? 'h-9 w-9 sm:h-11 sm:w-11 border-gold-300 shadow-gold'
                      : 'h-7 w-7 sm:h-9 sm:w-9 opacity-85 hover:opacity-100'
                  } ${
                    isInspected ? 'ring-2 ring-rose-400 scale-105 opacity-100' : ''
                  } ${
                    isPlayer
                      ? isAct ? '' : 'border-emerald-400/80'
                      : isAct ? '' : 'border-crimson-500/85'
                  }`}
                >
                  <img src={def.portrait} alt={def.name} className="h-full w-full object-cover" />
                  <span className="absolute bottom-0 right-0 bg-obsidian-950/90 px-1 text-[8px] font-bold text-parchment-100 leading-tight">
                    {u.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Controls: Range Inspect Toggle, 3D Camera Angle & Combat Log */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setInspectRangeMode((v) => !v);
              }}
              className={`rounded-lg px-2 py-2 min-h-[38px] flex items-center gap-1 text-[11px] font-display uppercase tracking-wide border transition ${
                inspectRangeMode
                  ? 'border-rose-400 bg-rose-950/85 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.4)]'
                  : 'btn-obsidian text-parchment-200'
              }`}
              aria-label="Inspecter portée ennemie"
              title="Inspecter la portée et les capacités"
            >
              <Eye className="h-4 w-4 text-rose-300 shrink-0" />
              <span className="hidden md:inline">Portée</span>
            </button>

            {!webglFailed && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setCameraMode((m) => (m === 'cinematic' ? 'tactical' : 'cinematic'));
                }}
                className={`rounded-lg px-2 py-2 min-h-[38px] flex items-center gap-1 text-[11px] font-display uppercase tracking-wide border transition ${
                  cameraMode === 'tactical'
                    ? 'border-gold-400 bg-obsidian-900/95 text-gold-200 shadow-[0_0_12px_rgba(243,210,132,0.3)]'
                    : 'btn-obsidian text-parchment-200'
                }`}
                aria-label="Changer l'angle de caméra 3D"
                title="Basculer entre vue 3D cinéma et vue haute tactique"
              >
                <Camera className="h-4 w-4 text-gold-300 shrink-0" />
                <span className="hidden md:inline">{cameraMode === 'cinematic' ? '3D' : 'Haute'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLogOpen((v) => !v)}
              className="btn-obsidian rounded-lg p-2 min-h-[38px] min-w-[38px] flex items-center justify-center shrink-0"
              aria-label="Journal du combat"
              title="Journal du combat"
            >
              <ScrollText className="h-4 w-4 text-gold-400" />
            </button>
          </div>
        </div>
      </header>

      {/* Deployment Banner */}
      {combat.phase === 'deployment' && (
        <div className="relative z-20 px-3 pt-2 flex justify-center shrink-0">
          <div className="panel-gold rounded-2xl px-4 py-2 flex items-center gap-3 flex-wrap justify-center">
            <span className="text-xs text-parchment-200 text-center">
              <strong className="text-gold-300">Déploiement :</strong> touchez deux unités pour échanger ou une case dorée.
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('sword');
                setSelectedDeployUid(null);
                combatStartBattle();
              }}
              className="btn-ember rounded-xl px-4 py-2 min-h-[38px] font-display text-xs uppercase tracking-wider font-bold inline-flex items-center gap-1.5"
            >
              <Swords className="h-4 w-4" /> Lancer la Bataille
            </button>
          </div>
        </div>
      )}

      {/* Selected Spell Banner */}
      {combat.phase === 'active' && combat.selectedSpellId && (
        <div className="relative z-20 px-3 pt-2 flex justify-center shrink-0">
          <div className="panel-ember rounded-xl px-3.5 py-1.5 flex items-center gap-2 text-xs">
            <Sparkles className="h-4 w-4 text-amber-300" />
            <span>
              Sort actif : <strong>{getSpell(combat.selectedSpellId).name}</strong> — touchez une cible
            </span>
            <button
              type="button"
              onClick={() => combatSelectSpell(null)}
              className="ml-1 rounded bg-obsidian-950/70 px-1.5 py-0.5 text-[10px] hover:bg-obsidian-900"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Center Responsive Hex Arena */}
      <div
        ref={arenaContainerRef}
        className={`relative z-10 flex-1 w-full flex items-center justify-center min-h-0 ${
          webglFailed ? 'p-1 sm:p-2' : 'p-0'
        }`}
        onPointerDown={(e) => setLastPointerType(e.pointerType || 'mouse')}
      >
        {/* Enemy Zone Active Legend Badge */}
        <AnimatePresence>
          {enemyReachableKeys.size > 0 && inspectedUnit && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="pointer-events-none absolute top-2 left-2.5 z-30 inline-flex items-center gap-1.5 rounded-full border border-rose-400/80 bg-obsidian-950/90 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-rose-200 shadow-[0_0_14px_rgba(220,38,92,0.45)]"
            >
              <Footprints className="h-3.5 w-3.5 text-rose-300 shrink-0" />
              <span>Zone ennemie : {enemyReachableKeys.size} hex</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inspect Range Mode Indicator */}
        {inspectRangeMode && enemyReachableKeys.size === 0 && (
          <div className="pointer-events-none absolute top-2 left-2.5 z-30 inline-flex items-center gap-1.5 rounded-full border border-rose-400/60 bg-obsidian-950/90 px-2.5 py-1 text-[10px] text-rose-200">
            <Eye className="h-3.5 w-3.5" /> Touchez une créature pour inspecter
          </div>
        )}

        {!webglFailed ? (
          <div className="relative flex-1 w-full h-full min-h-0">
            <CombatArena3D
              key={`${combat.arenaTheme}_${combat.isSiege ? combat.siege?.wallLevel ?? 1 : 0}_${combat.obstacles.map((o) => `${o.col}-${o.row}`).join(',')}`}
              combat={combat}
              reachableKeys={reachableKeys}
              targetKeys={targetKeys}
              enemyReachableKeys={enemyReachableKeys}
              deployCols={deployCols}
              hoverHex={hoverHex}
              mobileConfirmHex={mobileConfirmHex}
              selectedDeployUid={selectedDeployUid}
              inspectedUnitUid={inspectedUnitUid}
              cameraMode={cameraMode}
              onHoverHex={handleHoverHex}
              onClickHex={handleHexClick}
              onWebGlFallback={handleWebGlFallback}
            />
          </div>
        ) : (
        <div
          className="relative shrink-0"
          style={{ width: boardSize.width, height: boardSize.height }}
        >
          <svg
            viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
            className="w-full h-full block drop-shadow-[0_10px_28px_rgba(0,0,0,0.75)]"
            role="img"
            aria-label="Champ de bataille hexagonal 11x7"
          >
            <defs>
              <clipPath id="unit-hex-clip">
                <circle cx="0" cy="0" r={HEX_R * 0.62} />
              </clipPath>
              <radialGradient id="active-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(243,210,132,0.55)" />
                <stop offset="100%" stopColor="rgba(243,210,132,0)" />
              </radialGradient>
              <radialGradient id="inspect-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(251,113,133,0.48)" />
                <stop offset="100%" stopColor="rgba(251,113,133,0)" />
              </radialGradient>
            </defs>

            {/* Layer 1: Hex Tiles */}
            {ALL_HEXES.map((coord) => {
              const key = hexKey(coord);
              const { x: cx, y: cy } = getHexCenterVb(coord);
              const isObs = obstacleSet.has(key);
              const wall = wallMap.get(key);
              const isReachable = reachableKeys.has(key);
              const isTarget = targetKeys.has(key);
              const isEnemyReach = enemyReachableKeys.has(key);
              const isDeployHex = combat.phase === 'deployment' && deployCols.includes(coord.col) && !isObs;
              const isSpellMode = Boolean(combat.selectedSpellId);
              const isHovered = hoverHex?.col === coord.col && hoverHex?.row === coord.row;
              const isMobileLocked = mobileConfirmHex?.col === coord.col && mobileConfirmHex?.row === coord.row;

              let fill = 'rgba(28, 22, 31, 0.42)';
              let stroke = 'rgba(212, 168, 83, 0.24)';
              let strokeWidth = 1.4;
              let strokeDash: string | undefined;

              if (isDeployHex) {
                fill = 'rgba(212, 168, 83, 0.16)';
                stroke = 'rgba(243, 210, 132, 0.72)';
                strokeDash = '6 4';
              } else if (isSpellMode && isHovered) {
                fill = 'rgba(245, 110, 40, 0.34)';
                stroke = '#ff8b3d';
                strokeWidth = 2.6;
              } else if (isTarget) {
                fill = 'rgba(199, 44, 54, 0.30)';
                stroke = '#ff6b6b';
                strokeWidth = 2.5;
              } else if (isReachable) {
                fill = 'rgba(243, 210, 132, 0.17)';
                stroke = 'rgba(243, 210, 132, 0.56)';
                strokeWidth = 1.8;
              } else if (isObs) {
                fill = 'rgba(18, 14, 21, 0.85)';
                stroke = 'rgba(120, 100, 115, 0.45)';
              }

              if (isMobileLocked) {
                stroke = '#fff6df';
                strokeWidth = 3.2;
              }

              return (
                <g
                  key={key}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverHex(coord)}
                  onMouseLeave={() => setHoverHex((prev) => (prev && hexKey(prev) === key ? null : prev))}
                  onClick={() => handleHexClick(coord)}
                >
                  <polygon
                    points={getHexPolygonPoints(cx, cy)}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeDasharray={strokeDash}
                  />

                  {/* Distinct Enemy Movement Threat Zone Overlay */}
                  {isEnemyReach && (
                    <polygon
                      points={getHexPolygonPoints(cx, cy, isTarget || isReachable ? HEX_R - 6 : HEX_R - 2.5)}
                      fill="rgba(220, 38, 92, 0.22)"
                      stroke="#fb7185"
                      strokeWidth="2.1"
                      strokeDasharray="6 4"
                      className="animate-enemy-zone-dash pointer-events-none"
                    />
                  )}

                  {/* Obstacle boulder silhouette */}
                  {isObs && (
                    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
                      <polygon
                        points="-22,12 -14,-14 4,-20 18,-8 22,14 0,20"
                        fill="#2d2530"
                        stroke="#6b5c6e"
                        strokeWidth="2"
                      />
                      <polygon points="-12,-12 4,-18 10,-2 -6,6" fill="#46394a" opacity="0.7" />
                    </g>
                  )}

                  {/* Siege wall / Destructible Gate */}
                  {wall && !wall.destroyed && (
                    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
                      {wall.isGate ? (
                        <>
                          <rect
                            x="-22"
                            y="-24"
                            width="44"
                            height="48"
                            rx="6"
                            fill="#4d2619"
                            stroke="#d4a853"
                            strokeWidth="2.5"
                          />
                          <line x1="-10" y1="-22" x2="-10" y2="22" stroke="#1a0d0a" strokeWidth="3" />
                          <line x1="10" y1="-22" x2="10" y2="22" stroke="#1a0d0a" strokeWidth="3" />
                          <line x1="-22" y1="0" x2="22" y2="0" stroke="#a87f32" strokeWidth="3" />
                          <rect x="-20" y="16" width="40" height="6" rx="2" fill="#0b090c" stroke="#f3d284" strokeWidth="0.8" />
                          <rect
                            x="-19"
                            y="17"
                            width={Math.max(0, (wall.hp / Math.max(1, wall.maxHp)) * 38)}
                            height="4"
                            rx="1.5"
                            fill="#e85d26"
                          />
                        </>
                      ) : (
                        <>
                          <rect
                            x="-25"
                            y="-27"
                            width="50"
                            height="54"
                            rx="3"
                            fill="#261f2b"
                            stroke="#6e5a70"
                            strokeWidth="2"
                          />
                          <path
                            d="M-25 -10 H25 M-25 8 H25 M-8 -27 V-10 M10 -10 V8 M-5 8 V27"
                            stroke="#120e15"
                            strokeWidth="2"
                          />
                        </>
                      )}
                    </g>
                  )}
                </g>
              );
            })}

            {/* Layer 2: Units */}
            {combat.units.map((u) => {
              if (u.count <= 0) return null;
              const def = getUnit(u.unitId);
              const { x: cx, y: cy } = getHexCenterVb({ col: u.col, row: u.row });
              const isAct = combat.phase === 'active' && u.uid === combat.activeUnitId;
              const isInspected = u.uid === inspectedUnitUid;
              const isPlayer = u.side === 'player';
              const isDeploySelected = selectedDeployUid === u.uid;
              const hpPct = Math.max(0, Math.min(1, u.currentHp / Math.max(1, u.maxHp)));

              return (
                <g
                  key={u.uid}
                  transform={`translate(${cx}, ${cy})`}
                  className="pointer-events-none"
                >
                  {isAct && <circle r={HEX_R * 0.92} fill="url(#active-glow)" />}
                  {isInspected && !isAct && (
                    <circle r={HEX_R * 0.88} fill={isPlayer ? 'url(#active-glow)' : 'url(#inspect-glow)'} />
                  )}
                  {(isAct || isDeploySelected || isInspected) && (
                    <circle
                      r={HEX_R * 0.72}
                      fill="none"
                      stroke={
                        isDeploySelected
                          ? '#ff8b3d'
                          : isInspected && !isPlayer
                            ? '#fb7185'
                            : '#f8e3a8'
                      }
                      strokeWidth="3.5"
                      strokeDasharray={isInspected && !isAct && !isDeploySelected ? '6 4' : undefined}
                    />
                  )}

                  <circle
                    r={HEX_R * 0.65}
                    fill="#120e15"
                    stroke={isPlayer ? '#34d399' : '#c72c36'}
                    strokeWidth="3"
                  />
                  <image
                    href={def.portrait}
                    x={-HEX_R * 0.62}
                    y={-HEX_R * 0.62}
                    width={HEX_R * 1.24}
                    height={HEX_R * 1.24}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath="url(#unit-hex-clip)"
                  />

                  {u.defending && (
                    <g transform="translate(-20, -20)">
                      <circle r="9" fill="#0b090c" stroke="#38bdf8" strokeWidth="1.6" />
                      <text textAnchor="middle" dominantBaseline="central" fontSize="10" fill="#7dd3fc">🛡</text>
                    </g>
                  )}
                  {u.retaliationsLeft > 0 && !u.defending && (
                    <circle cx="-22" cy="-18" r="4.5" fill="#fbbf24" stroke="#0b090c" strokeWidth="1.2" />
                  )}

                  {u.buffs.iceShackleRounds > 0 && (
                    <circle cx="22" cy="-18" r="5" fill="#38bdf8" stroke="#0b090c" strokeWidth="1.2" />
                  )}
                  {u.buffs.furyRounds > 0 && (
                    <circle cx="22" cy="-8" r="5" fill="#f97316" stroke="#0b090c" strokeWidth="1.2" />
                  )}
                  {u.buffs.scaleArmorRounds > 0 && (
                    <circle cx="14" cy="-24" r="4.5" fill="#facc15" stroke="#0b090c" strokeWidth="1.2" />
                  )}

                  <g transform="translate(18, 17)">
                    <rect
                      x="-17"
                      y="-9"
                      width="34"
                      height="18"
                      rx="6"
                      fill={isPlayer ? '#064e3b' : '#741219'}
                      stroke={isPlayer ? '#6ee7b7' : '#fca5a5'}
                      strokeWidth="1.4"
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="12"
                      fontWeight="700"
                      fill="#fff"
                    >
                      {u.count}
                    </text>
                  </g>

                  <rect
                    x="-22"
                    y="28"
                    width="44"
                    height="5"
                    rx="2.5"
                    fill="#0b090c"
                    stroke="rgba(255,255,255,0.25)"
                    strokeWidth="0.8"
                  />
                  <rect
                    x="-21"
                    y="29"
                    width={Math.max(1, hpPct * 42)}
                    height="3"
                    rx="1.5"
                    fill={hpPct > 0.5 ? '#34d399' : hpPct > 0.25 ? '#fbbf24' : '#ef4444'}
                  />
                </g>
              );
            })}
          </svg>

          {/* 1:1 Pixel-Exact VFX Overlay */}
          <div className="absolute inset-0 pointer-events-none">
            <BattleVfxCanvas
              events={combat.vfxQueue}
              cols={HEX_COLS}
              rows={HEX_ROWS}
              getHexCenter={getHexCenterPx}
              width={boardSize.width}
              height={boardSize.height}
            />
          </div>
        </div>
        )}

        {/* Unified Rich Creature Stats & Abilities Hover/Inspect Tooltip (with integrated attack preview!) */}
        <AnimatePresence>
          {inspectedUnit && (() => {
            const def = getUnit(inspectedUnit.unitId);
            const faction = getFaction(def.factionId);
            const isPlayer = inspectedUnit.side === 'player';
            const hpPct = Math.max(0, Math.min(100, Math.round((inspectedUnit.currentHp / Math.max(1, inspectedUnit.maxHp)) * 100)));

            return (
              <motion.aside
                key={inspectedUnit.uid}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className={`tooltip-obsidian absolute z-30 rounded-xl p-3 w-[calc(100%-1rem)] max-w-[340px] sm:w-80 bottom-2 inset-x-0 mx-auto sm:mx-0 sm:inset-x-auto sm:bottom-auto sm:top-2.5 ${
                  logOpen ? 'sm:right-[19rem]' : 'sm:right-2.5'
                } ${mobileConfirmHex || pinnedInspectUid ? 'pointer-events-auto' : 'pointer-events-none'}`}
              >
                {/* Integrated Tactical Action Preview Banner */}
                {integratePreviewIntoUnitCard && preview && (
                  <div className="mb-2 rounded-lg border border-ember-400/70 bg-orange-950/75 px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                      {preview.estimatedMinDamage !== undefined && (
                        <span className="text-ember-400 font-extrabold">
                          {preview.estimatedMinDamage}–{preview.estimatedMaxDamage} dég.
                        </span>
                      )}
                      {preview.estimatedMaxKills !== undefined && preview.estimatedMaxKills > 0 && (
                        <span className="text-red-200 font-semibold">
                          ({preview.estimatedMinKills}–{preview.estimatedMaxKills} morts)
                        </span>
                      )}
                      {preview.healAmount !== undefined && (
                        <span className="text-emerald-300 font-bold inline-flex items-center gap-0.5">
                          <Heart className="h-3 w-3" /> +{preview.healAmount} PV
                        </span>
                      )}
                      {preview.willRetaliate === true && (
                        <span className="rounded bg-crimson-900/90 border border-crimson-500/70 px-1.5 py-0 text-[9px] text-red-200 font-bold">
                          Riposte !
                        </span>
                      )}
                      {preview.willRetaliate === false && (preview.kind === 'melee' || preview.kind === 'ranged') && (
                        <span className="rounded bg-emerald-950/90 border border-emerald-500/60 px-1.5 py-0 text-[9px] text-emerald-300 font-bold">
                          Sans riposte
                        </span>
                      )}
                    </div>
                    {mobileConfirmHex && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            combatActOnHex(mobileConfirmHex);
                            setMobileConfirmHex(null);
                          }}
                          className="btn-ember flex-1 rounded-lg px-3 py-1.5 text-[11px] font-display uppercase font-bold inline-flex items-center justify-center gap-1 min-h-[34px]"
                        >
                          <Check className="h-3.5 w-3.5" /> Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileConfirmHex(null)}
                          className="btn-obsidian rounded-lg p-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center"
                          aria-label="Annuler"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Creature Header */}
                <div className="flex items-start gap-2.5">
                  <img
                    src={def.portrait}
                    alt={def.name}
                    className={`h-11 w-11 rounded-lg object-cover border-2 shrink-0 ${
                      isPlayer ? 'border-emerald-400' : 'border-crimson-500'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`rounded-full border px-1.5 py-0 text-[9px] uppercase tracking-wider font-bold ${
                          isPlayer
                            ? 'border-emerald-400/60 bg-emerald-950/80 text-emerald-300'
                            : 'border-crimson-500/70 bg-crimson-900/80 text-red-200'
                        }`}
                      >
                        {isPlayer ? 'Allié' : 'Ennemi'}
                      </span>
                      <span className="rounded-full border border-gold-500/35 bg-obsidian-950/80 px-1.5 py-0 text-[9px] text-parchment-300">
                        Rang {def.tier}
                      </span>
                      {inspectedUnit.flying && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-400/50 bg-sky-950/75 px-1.5 py-0 text-[9px] text-sky-200">
                          <Feather className="h-2.5 w-2.5" /> Volant
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-sm text-gold-300 leading-tight mt-0.5 truncate">
                      {def.name} <span className="text-parchment-100 font-bold">×{inspectedUnit.count}</span>
                    </h3>
                    <p className="text-[10px] text-parchment-400 truncate">{faction.name}</p>
                  </div>

                  {pinnedInspectUid === inspectedUnit.uid && (
                    <button
                      type="button"
                      onClick={() => setPinnedInspectUid(null)}
                      className="text-parchment-400 hover:text-gold-300 p-0.5"
                      aria-label="Fermer fiche créature"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* HP Bar */}
                <div className="mt-2 flex items-center gap-2 text-[10px]">
                  <span className="text-parchment-400">PV</span>
                  <div className="flex-1 h-2 rounded-full bg-obsidian-950 border border-white/10 overflow-hidden">
                    <div
                      className={`h-full ${hpPct > 50 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-red-500'}`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                  <span className="font-bold text-parchment-100 tabular-nums">
                    {inspectedUnit.currentHp}/{inspectedUnit.maxHp}
                  </span>
                </div>

                {/* Core Stats Grid */}
                <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-parchment-200">
                  <div className="rounded border border-gold-500/20 bg-obsidian-950/70 px-1.5 py-1 flex justify-between">
                    <span className="text-parchment-400">Atq</span>
                    <strong className="text-ember-400 tabular-nums">{inspectedUnit.attack}</strong>
                  </div>
                  <div className="rounded border border-gold-500/20 bg-obsidian-950/70 px-1.5 py-1 flex justify-between">
                    <span className="text-parchment-400">Déf</span>
                    <strong className="text-sky-300 tabular-nums">{inspectedUnit.defense}</strong>
                  </div>
                  <div className="rounded border border-gold-500/20 bg-obsidian-950/70 px-1.5 py-1 flex justify-between">
                    <span className="text-parchment-400">Vit</span>
                    <strong className="text-emerald-300 tabular-nums">{inspectedUnit.speed} hex</strong>
                  </div>
                  <div className="rounded border border-gold-500/20 bg-obsidian-950/70 px-1.5 py-1 flex justify-between col-span-2">
                    <span className="text-parchment-400">Dégâts</span>
                    <strong className="text-gold-300 tabular-nums">
                      {inspectedUnit.damageMin}–{inspectedUnit.damageMax}
                    </strong>
                  </div>
                  <div className="rounded border border-gold-500/20 bg-obsidian-950/70 px-1.5 py-1 flex justify-between">
                    <span className="text-parchment-400">Rip.</span>
                    <strong className="text-amber-300 tabular-nums">
                      {inspectedUnit.retaliationsLeft}/{inspectedUnit.maxRetaliations}
                    </strong>
                  </div>
                </div>

                {inspectedUnit.range > 1 && (
                  <div className="mt-1.5 text-[10px] text-amber-200 flex items-center justify-between rounded border border-amber-500/30 bg-amber-950/40 px-2 py-0.5">
                    <span>Portée de tir : {inspectedUnit.range} hex</span>
                    <span className="font-bold tabular-nums">Munitions : {inspectedUnit.ammo}</span>
                  </div>
                )}

                {/* Active Buffs / Debuffs */}
                {(inspectedUnit.defending ||
                  inspectedUnit.buffs.scaleArmorRounds > 0 ||
                  inspectedUnit.buffs.hasteRounds > 0 ||
                  inspectedUnit.buffs.furyRounds > 0 ||
                  inspectedUnit.buffs.iceShackleRounds > 0) && (
                  <div className="mt-1.5 flex flex-wrap gap-1 text-[9px]">
                    {inspectedUnit.defending && (
                      <span className="rounded border border-sky-400/50 bg-sky-950/70 px-1.5 py-0.5 text-sky-200">
                        En défense
                      </span>
                    )}
                    {inspectedUnit.buffs.scaleArmorRounds > 0 && (
                      <span className="rounded border border-amber-400/50 bg-amber-950/70 px-1.5 py-0.5 text-amber-200">
                        Écaille ({inspectedUnit.buffs.scaleArmorRounds}t)
                      </span>
                    )}
                    {inspectedUnit.buffs.hasteRounds > 0 && (
                      <span className="rounded border border-emerald-400/50 bg-emerald-950/70 px-1.5 py-0.5 text-emerald-200">
                        Hâte ({inspectedUnit.buffs.hasteRounds}t)
                      </span>
                    )}
                    {inspectedUnit.buffs.furyRounds > 0 && (
                      <span className="rounded border border-orange-400/50 bg-orange-950/70 px-1.5 py-0.5 text-orange-200">
                        Fureur ({inspectedUnit.buffs.furyRounds}t)
                      </span>
                    )}
                    {inspectedUnit.buffs.iceShackleRounds > 0 && (
                      <span className="rounded border border-cyan-400/50 bg-cyan-950/70 px-1.5 py-0.5 text-cyan-200">
                        Entrave ({inspectedUnit.buffs.iceShackleRounds}t)
                      </span>
                    )}
                  </div>
                )}

                {/* All Special Abilities with French Explanations */}
                {def.abilities.length > 0 && (
                  <div className="mt-2 pt-1.5 border-t border-gold-500/20 space-y-1 max-h-28 overflow-y-auto pr-0.5">
                    {def.abilities.map((ab) => (
                      <div key={ab} className="text-[10px] leading-snug">
                        <span className="font-semibold text-gold-300">
                          {ABILITY_LABELS[ab] ?? ab}
                        </span>
                        {def.abilityDescriptions[ab] ? (
                          <span className="text-parchment-300">
                            {' '}— {def.abilityDescriptions[ab].replace(/^[^:]+:\s*/, '')}
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </motion.aside>
            );
          })()}
        </AnimatePresence>

        {/* Standalone Compact Move / Gate Action Preview (when not pointing at a unit) */}
        <AnimatePresence>
          {showStandalonePreviewBar && preview && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="fixed sm:absolute bottom-24 sm:bottom-3 inset-x-0 mx-auto w-fit z-30 panel-gold rounded-xl px-3.5 py-2 flex items-center gap-3 max-w-[94vw] shadow-obsidian"
            >
              <div className="text-xs leading-snug">
                <div className="font-display text-gold-300 font-semibold">{preview.label}</div>
                {preview.estimatedMinDamage !== undefined && (
                  <div className="text-[11px] text-ember-400 font-bold">
                    {preview.estimatedMinDamage}–{preview.estimatedMaxDamage} dég.
                  </div>
                )}
              </div>

              {mobileConfirmHex && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      combatActOnHex(mobileConfirmHex);
                      setMobileConfirmHex(null);
                    }}
                    className="btn-ember rounded-lg px-3 py-2 text-[11px] font-display uppercase font-bold inline-flex items-center gap-1 min-h-[38px]"
                  >
                    <Check className="h-3.5 w-3.5" /> Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileConfirmHex(null)}
                    className="btn-obsidian rounded-lg p-2 min-h-[38px]"
                    aria-label="Annuler"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Toggleable Combat Log Drawer */}
        <AnimatePresence>
          {logOpen && (
            <motion.aside
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              className="absolute top-2 right-2 bottom-2 w-72 max-w-[85vw] panel-obsidian rounded-2xl z-40 flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between p-3 border-b border-gold-500/20">
                <span className="font-display text-xs uppercase tracking-widest text-gold-300">
                  Chronique du Combat
                </span>
                <button
                  type="button"
                  onClick={() => setLogOpen(false)}
                  className="text-parchment-400 hover:text-gold-300 p-1"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5 text-[11px] text-parchment-200">
                {[...combat.log].reverse().map((line, i) => (
                  <p key={i} className="border-b border-white/5 pb-1 leading-snug">
                    {line}
                  </p>
                ))}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Action Bar */}
      <footer className="relative z-30 border-t border-gold-500/35 bg-obsidian-950/95 backdrop-blur-md px-2 sm:px-4 pt-2 pb-safe shrink-0">
        <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-1.5 sm:gap-2.5 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-1.5 flex-1 justify-start">
            <button
              type="button"
              disabled={!isPlayerTurn}
              onClick={() => {
                soundEngine.playSfx('click');
                combatWait();
              }}
              aria-label="Attendre"
              title="Attendre"
              className="btn-obsidian rounded-xl px-2.5 sm:px-4 py-2 min-h-[44px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wide"
            >
              <Clock className="h-4 w-4 text-gold-400" />
              <span className="hidden sm:inline">Attendre</span>
            </button>

            <button
              type="button"
              disabled={!isPlayerTurn}
              onClick={() => {
                soundEngine.playSfx('click');
                combatDefend();
              }}
              aria-label="Défendre"
              title="Défendre"
              className="btn-obsidian rounded-xl px-2.5 sm:px-4 py-2 min-h-[44px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wide"
            >
              <Shield className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Défendre</span>
            </button>

            {/* Spells Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                disabled={!isPlayerTurn || combat.spellCastThisRound || !playerHero || playerHero.spells.length === 0}
                onClick={() => {
                  soundEngine.playSfx('click');
                  setSpellMenuOpen((v) => !v);
                }}
                aria-label="Sorts"
                title="Livre de sorts"
                className={`${
                  combat.selectedSpellId ? 'btn-ember' : 'btn-gilded'
                } rounded-xl px-3 sm:px-4 py-2 min-h-[44px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wide font-semibold`}
              >
                <Sparkles className="h-4 w-4" />
                <span>Sorts</span>
              </button>

              <AnimatePresence>
                {spellMenuOpen && playerHero && playerHeroStats && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.96 }}
                    className="panel-gold absolute bottom-14 left-0 w-72 max-w-[88vw] rounded-2xl p-3 space-y-2 z-50 max-h-72 overflow-y-auto"
                  >
                    <div className="flex items-center justify-between pb-1 border-b border-gold-500/20">
                      <span className="font-display text-xs uppercase tracking-widest text-gold-300">
                        Grimoire
                      </span>
                      <button
                        type="button"
                        onClick={() => setSpellMenuOpen(false)}
                        aria-label="Fermer le grimoire"
                        className="text-parchment-400 hover:text-gold-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {playerHero.spells.map((spellId) => {
                      const spell = getSpell(spellId);
                      const cost = Math.max(1, spell.manaCost - playerHeroStats.spellCostReduction);
                      const affordable = playerHero.mana >= cost;
                      const active = combat.selectedSpellId === spellId;
                      return (
                        <button
                          key={spellId}
                          type="button"
                          disabled={!affordable}
                          onClick={() => handleSelectSpell(spellId)}
                          className={`w-full rounded-xl border p-2.5 text-left transition ${
                            active
                              ? 'border-ember-400 bg-orange-950/70'
                              : affordable
                                ? 'border-gold-500/30 bg-obsidian-950/80 hover:border-gold-400'
                                : 'border-obsidian-700 bg-obsidian-950/50 opacity-45'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-xs text-gold-200 inline-flex items-center gap-1.5">
                              <GameIcon name={spell.icon} className="h-3.5 w-3.5 text-ember-400 shrink-0" />
                              {spell.name}
                            </span>
                            <span className="text-[10px] font-bold text-sky-300 shrink-0">
                              {cost} Mana
                            </span>
                          </div>
                          <p className="text-[10px] text-parchment-300 mt-0.5 leading-snug">
                            {spell.description}
                          </p>
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={combat.phase !== 'active'}
              onClick={() => {
                soundEngine.playSfx('click');
                combatToggleAuto();
              }}
              className={`rounded-xl px-3 sm:px-4 py-2 min-h-[44px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wide border transition ${
                combat.autoCombat
                  ? 'btn-ember border-amber-300'
                  : 'btn-obsidian'
              }`}
            >
              <Bot className="h-4 w-4" />
              <span>{combat.autoCombat ? 'Auto ON' : 'Auto'}</span>
            </button>

            {confirmFlee ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('defeat');
                    combatFlee();
                  }}
                  className="rounded-xl border border-red-400 bg-crimson-700 hover:bg-crimson-600 px-3 py-2 min-h-[44px] text-[11px] font-bold text-white"
                >
                  Fuir ?
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmFlee(false)}
                  className="btn-obsidian rounded-xl p-2 min-h-[44px]"
                  aria-label="Annuler fuite"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={combat.phase !== 'active'}
                onClick={() => setConfirmFlee(true)}
                aria-label="Fuir le combat"
                title="Fuir le combat"
                className="rounded-xl border border-crimson-500/50 bg-crimson-900/50 hover:bg-crimson-900/80 px-2.5 sm:px-3.5 py-2 min-h-[44px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wide text-red-200 disabled:opacity-40"
              >
                <Flag className="h-4 w-4" />
                <span className="hidden sm:inline">Fuir</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Dramatic Combat Result Overlay (with Manual Replay!) */}
      <AnimatePresence>
        {(combat.phase === 'victory' || combat.phase === 'defeat') && combat.result && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ scale: 0.9, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              className={`max-w-lg w-full rounded-2xl p-5 sm:p-6 text-center space-y-4 ${
                combat.result.outcome === 'victory' ? 'panel-gold rarity-legendary' : 'panel-ember border-crimson-500/80'
              }`}
            >
              <div className="space-y-1.5">
                {combat.usedAutoCombat && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-950/75 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                    <Bot className="h-3 w-3" /> Combat résolu en Auto
                  </div>
                )}
                {combat.result.outcome === 'victory' ? (
                  <Crown className="h-12 w-12 text-amber-300 mx-auto drop-shadow-[0_0_16px_rgba(245,158,11,0.75)]" />
                ) : (
                  <Skull className="h-12 w-12 text-crimson-500 mx-auto" />
                )}
                <h2 className="font-display text-2xl sm:text-3xl gilded-text">
                  {combat.result.outcome === 'victory'
                    ? 'Victoire Éclatante !'
                    : combat.result.outcome === 'fled'
                      ? 'Retraite'
                      : 'Défaite'}
                </h2>
                <p className="text-xs sm:text-sm text-parchment-200">{combat.result.summary}</p>
              </div>

              {combat.result.outcome === 'victory' && (
                <div className="flex items-center justify-center gap-2.5 flex-wrap text-xs">
                  <span className="rounded-lg border border-gold-400/50 bg-obsidian-950/75 px-3 py-1.5 text-gold-300 font-bold inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" /> +{combat.result.xpEarned} XP
                  </span>
                  {combat.result.goldEarned > 0 && (
                    <span className="rounded-lg border border-gold-400/50 bg-obsidian-950/75 px-3 py-1.5 text-amber-300 font-bold inline-flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5" /> +{combat.result.goldEarned} Or
                    </span>
                  )}
                  {Object.entries(combat.result.resourcesEarned).map(([key, val]) =>
                    val && val > 0 && key !== 'gold' ? (
                      <span
                        key={key}
                        className="rounded-lg border border-gold-500/35 bg-obsidian-950/75 px-2.5 py-1.5 text-parchment-200"
                      >
                        +{val} {RESOURCE_LABELS[key as keyof typeof RESOURCE_LABELS] ?? key}
                      </span>
                    ) : null,
                  )}
                </div>
              )}

              {combat.result.capturedTownName && (
                <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/45 px-3 py-2 text-xs text-emerald-200">
                  Bastion conquis : <strong>{combat.result.capturedTownName}</strong>
                </div>
              )}

              {combat.result.lootedArtifactId && (() => {
                const art = getArtifact(combat.result.lootedArtifactId);
                return (
                  <div className={`rounded-xl p-3 text-left flex items-center gap-3 rarity-${art.rarity}`}>
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gold-500/35 bg-obsidian-950/80 shrink-0">
                      <GameIcon name={art.icon} className="h-5 w-5 text-gold-300" />
                    </span>
                    <div className="text-xs">
                      <div className="font-display text-gold-300">{art.name}</div>
                      <div className="text-[11px] text-parchment-300">
                        {RARITY_LABELS[art.rarity]} · {art.effectText}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {combat.result.unlockedHeroId && (() => {
                const heroDef = getHeroDef(combat.result.unlockedHeroId);
                return (
                  <div className="rounded-xl border border-amber-300/70 bg-amber-950/50 p-3 flex items-center gap-3 text-left">
                    <img
                      src={heroDef.portrait}
                      alt={heroDef.name}
                      className="h-12 w-12 rounded-full border-2 border-amber-300 object-cover"
                    />
                    <div className="text-xs">
                      <div className="text-[10px] uppercase tracking-wider text-amber-200 font-bold">
                        Légende Libérée !
                      </div>
                      <div className="font-display text-sm text-gold-200">{heroDef.name}</div>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3 text-left text-[11px]">
                <div className="rounded-xl border border-gold-500/20 bg-obsidian-950/70 p-2.5">
                  <div className="font-display text-[10px] uppercase tracking-wider text-emerald-300 mb-1">
                    Pertes alliées
                  </div>
                  {combat.result.playerLosses.length === 0 ? (
                    <span className="text-parchment-400">Aucune</span>
                  ) : (
                    combat.result.playerLosses.map((l) => (
                      <div key={l.unitId} className="text-parchment-200">
                        {getUnit(l.unitId).name} : −{l.lost}
                      </div>
                    ))
                  )}
                </div>
                <div className="rounded-xl border border-gold-500/20 bg-obsidian-950/70 p-2.5">
                  <div className="font-display text-[10px] uppercase tracking-wider text-red-300 mb-1">
                    Pertes ennemies
                  </div>
                  {combat.result.enemyLosses.length === 0 ? (
                    <span className="text-parchment-400">Aucune</span>
                  ) : (
                    combat.result.enemyLosses.map((l) => (
                      <div key={l.unitId} className="text-parchment-200">
                        {getUnit(l.unitId).name} : −{l.lost}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className={`flex flex-col sm:flex-row gap-2.5 ${canReplayCombat ? '' : ''}`}>
                {canReplayCombat && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('sword');
                      combatReplayManual();
                    }}
                    className={`${
                      combat.usedAutoCombat ? 'btn-gilded' : 'btn-obsidian'
                    } flex-1 rounded-xl py-3 px-4 font-display uppercase tracking-wider text-xs font-bold inline-flex items-center justify-center gap-2`}
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" />
                    Rejouer le combat (manuel)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    combatCloseResult();
                  }}
                  className={`${
                    canReplayCombat && combat.usedAutoCombat ? 'btn-obsidian' : 'btn-gilded'
                  } flex-1 rounded-xl py-3 px-4 font-display uppercase tracking-widest text-xs font-bold inline-flex items-center justify-center gap-2`}
                >
                  <Flame className="h-4 w-4 shrink-0" /> Continuer
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
