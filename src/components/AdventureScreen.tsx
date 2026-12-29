import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Anvil,
  BookOpen,
  Castle,
  Coins,
  Compass,
  Crown,
  Flame,
  Footprints,
  Gem,
  Hourglass,
  Menu,
  Minus,
  Pickaxe,
  Plus,
  Save,
  ScrollText,
  Skull,
  Sparkles,
  Swords,
  Trees,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getHeroDef, RESOURCE_LABELS } from '../data';
import { computeDailyIncome } from '../engine/townLogic';
import { computeEffectiveStats } from '../engine/heroLogic';
import { isTerrainWalkable } from '../engine/adventureMap';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import type { MapObject, TerrainType } from '../types/game';

const TILE_SIZE = 56;
const MIN_ZOOM = 0.52;
const MAX_ZOOM = 1.75;

const RESOURCE_META = [
  { key: 'gold' as const, icon: Coins, color: 'text-gold-400' },
  { key: 'wood' as const, icon: Trees, color: 'text-amber-500' },
  { key: 'ore' as const, icon: Pickaxe, color: 'text-slate-300' },
  { key: 'crystals' as const, icon: Gem, color: 'text-fuchsia-400' },
];

function renderTerrainDecor(terrain: TerrainType) {
  switch (terrain) {
    case 'mountain':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-75 pointer-events-none">
          <polygon points="8,48 24,14 40,48" fill="#3a303d" stroke="#6d5d73" strokeWidth="1" />
          <polygon points="22,48 36,20 50,48" fill="#2c2430" stroke="#5b4d61" strokeWidth="1" />
          <polygon points="24,14 29,24 24,22 20,25" fill="#d1be9a" opacity="0.28" />
        </svg>
      );
    case 'volcanic_ridge':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-80 pointer-events-none">
          <polygon points="6,50 22,12 40,50" fill="#2f1719" stroke="#85312a" strokeWidth="1" />
          <polygon points="24,50 38,18 52,50" fill="#221012" stroke="#69231f" strokeWidth="1" />
          <path d="M22 14 L25 26 L21 34" stroke="#ff8b3d" strokeWidth="1.5" fill="none" opacity="0.7" />
        </svg>
      );
    case 'scorched_forest':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-65 pointer-events-none">
          <path d="M16 42 L16 26 M16 26 L11 33 M16 26 L21 33 M16 32 L10 38 M16 32 L22 38" stroke="#5e4033" strokeWidth="1.8" />
          <path d="M38 40 L38 22 M38 22 L32 30 M38 22 L44 30 M38 28 L31 35 M38 28 L45 35" stroke="#472f26" strokeWidth="1.8" />
          <circle cx="28" cy="18" r="1.4" fill="#ff8b3d" opacity="0.55" />
        </svg>
      );
    case 'lava':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-75 pointer-events-none">
          <path d="M0 24 Q14 14 28 28 T56 22" stroke="#ffd27d" strokeWidth="1.8" fill="none" opacity="0.65" />
          <path d="M0 42 Q20 34 38 46 T56 38" stroke="#ff8b3d" strokeWidth="1.4" fill="none" opacity="0.55" />
        </svg>
      );
    case 'ruins_ground':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-40 pointer-events-none">
          <rect x="10" y="16" width="12" height="5" fill="none" stroke="#d4a853" strokeWidth="1" />
          <rect x="30" y="34" width="16" height="6" fill="none" stroke="#a87f32" strokeWidth="1" />
        </svg>
      );
    default:
      return null;
  }
}

function getObjectVisual(obj: MapObject) {
  const ownerRing =
    obj.owner === 'player'
      ? 'border-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.5)]'
      : obj.owner === 'enemy'
        ? 'border-crimson-500 shadow-[0_0_12px_rgba(199,44,54,0.55)]'
        : 'border-gold-400/70';

  switch (obj.type) {
    case 'mine': {
      const color =
        obj.mineResource === 'gold'
          ? 'text-gold-300'
          : obj.mineResource === 'crystals'
            ? 'text-fuchsia-300'
            : obj.mineResource === 'wood'
              ? 'text-amber-400'
              : 'text-slate-200';
      return {
        bg: 'bg-obsidian-950/85',
        border: ownerRing,
        icon: obj.mineResource === 'crystals' ? <Gem className={`h-5 w-5 ${color}`} /> : <Pickaxe className={`h-5 w-5 ${color}`} />,
        badge: obj.owner === 'player' ? '★' : obj.owner === 'enemy' ? '!' : null,
      };
    }
    case 'chest':
      return {
        bg: 'bg-amber-950/90',
        border: 'border-gold-300 shadow-[0_0_14px_rgba(243,210,132,0.55)]',
        icon: <Coins className="h-5 w-5 text-gold-300" />,
        badge: null,
      };
    case 'shrine':
      return {
        bg: obj.visited ? 'bg-obsidian-900/70 opacity-65' : 'bg-purple-950/85',
        border: obj.visited
          ? 'border-purple-500/30'
          : 'border-purple-400 shadow-[0_0_14px_rgba(192,132,252,0.6)]',
        icon: <Sparkles className="h-5 w-5 text-purple-300" />,
        badge: obj.visited ? '✓' : null,
      };
    case 'dungeon':
      return {
        bg: obj.cleared ? 'bg-obsidian-900/65 opacity-60' : 'bg-crimson-900/90',
        border: obj.cleared
          ? 'border-obsidian-500'
          : 'border-crimson-500 shadow-[0_0_16px_rgba(199,44,54,0.65)]',
        icon: <Skull className="h-5 w-5 text-red-200" />,
        badge: obj.isBoss && !obj.cleared ? 'BOSS' : null,
      };
    case 'prison':
      return {
        bg: obj.cleared ? 'bg-obsidian-900/65 opacity-60' : 'bg-amber-950/90',
        border: obj.cleared
          ? 'border-gold-500/30'
          : 'border-amber-300 shadow-[0_0_18px_rgba(252,211,77,0.75)]',
        icon: <Crown className="h-5 w-5 text-amber-300" />,
        badge: obj.cleared ? '✓' : '★',
      };
    case 'runic_stele':
      return {
        bg: obj.visited ? 'bg-cyan-950/90' : 'bg-slate-900/85',
        border: obj.visited
          ? 'border-cyan-300 shadow-[0_0_16px_rgba(103,232,249,0.75)]'
          : 'border-amber-400/80 shadow-[0_0_12px_rgba(251,191,36,0.5)]',
        icon: <Flame className={`h-5 w-5 ${obj.visited ? 'text-cyan-300' : 'text-amber-300'}`} />,
        badge: obj.steleIndex ? `${obj.steleIndex}` : null,
      };
    case 'forge_altar':
      return {
        bg: obj.visited ? 'bg-obsidian-900/75 opacity-80' : 'bg-orange-950/90',
        border: obj.visited
          ? 'border-ember-500/40'
          : 'border-ember-400 shadow-[0_0_16px_rgba(255,139,61,0.7)]',
        icon: <Anvil className="h-5 w-5 text-ember-400" />,
        badge: obj.visited ? '✓' : null,
      };
    case 'artifact_pickup':
      return {
        bg: 'bg-amber-950/90',
        border: 'border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.75)]',
        icon: <Sparkles className="h-5 w-5 text-amber-200" />,
        badge: '✦',
      };
    case 'guard':
    default:
      return {
        bg: obj.isBoss ? 'bg-crimson-900/90' : 'bg-obsidian-950/90',
        border: obj.isBoss
          ? 'border-ember-400 shadow-[0_0_18px_rgba(232,93,38,0.75)]'
          : 'border-crimson-500/85 shadow-[0_0_12px_rgba(199,44,54,0.45)]',
        icon: obj.isBoss ? <Skull className="h-5 w-5 text-amber-200" /> : <Swords className="h-5 w-5 text-red-300" />,
        badge: obj.isBoss ? 'BOSS' : null,
      };
  }
}

export const AdventureScreen: React.FC = () => {
  const chapter = useGameStore((s) => s.chapter);
  const settings = useGameStore((s) => s.settings);
  const selectHero = useGameStore((s) => s.selectHero);
  const previewPathTo = useGameStore((s) => s.previewPathTo);
  const moveSelectedHeroTo = useGameStore((s) => s.moveSelectedHeroTo);
  const clearPendingPath = useGameStore((s) => s.clearPendingPath);
  const endDay = useGameStore((s) => s.endDay);
  const openCitadel = useGameStore((s) => s.openCitadel);
  const setHeroSheetOpen = useGameStore((s) => s.setHeroSheetOpen);
  const setQuestJournalOpen = useGameStore((s) => s.setQuestJournalOpen);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);
  const setSaveModalOpen = useGameStore((s) => s.setSaveModalOpen);
  const setScreen = useGameStore((s) => s.setScreen);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({ active: false, pointerId: -1, startX: 0, startY: 0, originX: 0, originY: 0, moved: false });

  const playerHeroes = useMemo(
    () => chapter?.heroes.filter((h) => h.owner === 'player' && !h.defeated) ?? [],
    [chapter],
  );
  const activeHero = useMemo(
    () => chapter?.heroes.find((h) => h.id === chapter.activeHeroId) ?? playerHeroes[0] ?? null,
    [chapter, playerHeroes],
  );
  const activeHeroStats = useMemo(
    () => (activeHero ? computeEffectiveStats(activeHero) : null),
    [activeHero],
  );

  const income = useMemo(() => {
    if (!chapter) return { gold: 0, wood: 0, ore: 0, crystals: 0 };
    return computeDailyIncome(chapter.towns, chapter.heroes, chapter.objects, 'player');
  }, [chapter]);

  const playerTowns = useMemo(
    () => chapter?.towns.filter((t) => t.owner === 'player') ?? [],
    [chapter],
  );

  const mainQuest = useMemo(
    () => chapter?.quests.find((q) => q.category === 'main' && !q.completed) ?? chapter?.quests[0] ?? null,
    [chapter],
  );
  const completedQuestCount = useMemo(
    () => chapter?.quests.filter((q) => q.completed).length ?? 0,
    [chapter],
  );

  const centerOnTile = useCallback(
    (tx: number, ty: number, targetZoom?: number) => {
      const el = viewportRef.current;
      if (!el) return;
      const z = targetZoom ?? zoom;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      setPan({
        x: vw / 2 - (tx + 0.5) * TILE_SIZE * z,
        y: vh / 2 - (ty + 0.5) * TILE_SIZE * z,
      });
    },
    [zoom],
  );

  // Center on active hero when entering map or switching hero
  useEffect(() => {
    if (!activeHero || !viewportRef.current) return;
    const isMobile = viewportRef.current.clientWidth < 640;
    const initialZoom = isMobile ? 0.85 : 1.05;
    setZoom(initialZoom);
    const el = viewportRef.current;
    setPan({
      x: el.clientWidth / 2 - (activeHero.x + 0.5) * TILE_SIZE * initialZoom,
      y: el.clientHeight / 2 - (activeHero.y + 0.5) * TILE_SIZE * initialZoom,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.chapterId, activeHero?.id]);

  if (!chapter) {
    return null;
  }

  const handleZoomChange = (delta: number) => {
    const el = viewportRef.current;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((zoom + delta).toFixed(2))));
    if (el && nextZoom !== zoom) {
      const cx = el.clientWidth / 2;
      const cy = el.clientHeight / 2;
      const worldX = (cx - pan.x) / zoom;
      const worldY = (cy - pan.y) / zoom;
      setPan({ x: cx - worldX * nextZoom, y: cy - worldY * nextZoom });
    }
    setZoom(nextZoom);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    handleZoomChange(delta);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 8) {
      d.moved = true;
    }
    if (d.moved) {
      setPan({ x: d.originX + dx, y: d.originY + dy });
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleTileTap = (x: number, y: number) => {
    if (dragRef.current.moved) return;
    soundEngine.unlock();

    // Clicking another player hero selects it
    const clickedHero = chapter.heroes.find(
      (h) => h.owner === 'player' && !h.defeated && h.x === x && h.y === y,
    );
    if (clickedHero && clickedHero.id !== chapter.activeHeroId) {
      soundEngine.playSfx('click');
      selectHero(clickedHero.id);
      return;
    }

    // Clicking a player town while active hero is already on/adjacent opens Citadel
    const clickedTown = chapter.towns.find((t) => t.x === x && t.y === y);
    if (clickedTown && clickedTown.owner === 'player' && activeHero) {
      const dist = Math.max(Math.abs(activeHero.x - clickedTown.x), Math.abs(activeHero.y - clickedTown.y));
      if (dist <= 1) {
        soundEngine.playSfx('click');
        openCitadel(clickedTown.id);
        return;
      }
    }

    // 2nd tap on same pending target moves hero
    if (
      chapter.pendingPath &&
      chapter.pendingPath.targetX === x &&
      chapter.pendingPath.targetY === y
    ) {
      soundEngine.playSfx('march');
      moveSelectedHeroTo(x, y);
      return;
    }

    soundEngine.playSfx('click');
    previewPathTo(x, y);
  };

  const handleOpenCitadelButton = () => {
    soundEngine.playSfx('click');
    if (playerTowns.length === 0) return;
    if (activeHero) {
      const nearby = playerTowns.find(
        (t) => Math.max(Math.abs(activeHero.x - t.x), Math.abs(activeHero.y - t.y)) <= 1,
      );
      if (nearby) {
        openCitadel(nearby.id);
        return;
      }
    }
    openCitadel(playerTowns[0].id);
  };

  const mapWidthPx = chapter.width * TILE_SIZE;
  const mapHeightPx = chapter.height * TILE_SIZE;

  const pathPoints = chapter.pendingPath && activeHero
    ? [
        { x: activeHero.x, y: activeHero.y },
        ...chapter.pendingPath.steps,
      ]
    : [];

  const pathSvgStr = pathPoints
    .map((p) => `${(p.x + 0.5) * TILE_SIZE},${(p.y + 0.5) * TILE_SIZE}`)
    .join(' ');

  return (
    <div className="relative h-[100dvh] w-full flex flex-col bg-obsidian-950 overflow-hidden select-none">
      {/* Top Resource & Utility Bar */}
      <header className="relative z-30 border-b border-gold-500/30 bg-obsidian-950/90 backdrop-blur-md px-2 sm:px-4 pt-safe pb-2 shrink-0">
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-y-1.5 gap-x-2 max-w-[1600px] mx-auto">
          {/* Day / Week badge */}
          <div className="order-1 flex items-center gap-1.5 rounded-lg border border-gold-500/40 bg-obsidian-900/90 px-2 sm:px-3 py-1.5 shrink-0">
            <Flame className="h-3.5 w-3.5 text-ember-400 shrink-0" />
            <span className="font-display text-[11px] sm:text-xs font-bold text-gold-300 whitespace-nowrap">
              S{chapter.week}·J{chapter.day}
            </span>
          </div>

          {/* 4 Resources */}
          <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-between sm:justify-center gap-1 sm:gap-2 min-w-0 sm:flex-1">
            {RESOURCE_META.map(({ key, icon: Icon, color }) => (
              <div
                key={key}
                title={`${RESOURCE_LABELS[key]} (+${income[key]}/jour)`}
                className="flex flex-1 sm:flex-initial items-center justify-center gap-1 rounded-lg border border-gold-500/25 bg-obsidian-900/80 px-1.5 sm:px-2.5 py-1 min-w-0"
              >
                <Icon className={`h-3.5 w-3.5 ${color} shrink-0`} />
                <span className="text-[11px] sm:text-xs font-bold text-parchment-100 tabular-nums">
                  {chapter.resources[key]}
                </span>
                {income[key] > 0 && (
                  <span className="hidden md:inline text-[10px] text-emerald-400 tabular-nums">
                    +{income[key]}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Quick Utility Icons */}
          <div className="order-2 sm:order-3 flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => updateSettings({ muted: !settings.muted })}
              className="btn-obsidian rounded-lg p-1.5 sm:p-2 min-h-[36px] min-w-[36px] flex items-center justify-center"
              aria-label="Audio"
              title="Audio"
            >
              {settings.muted ? (
                <VolumeX className="h-4 w-4 text-crimson-500" />
              ) : (
                <Volume2 className="h-4 w-4 text-gold-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setSaveModalOpen(true);
              }}
              className="btn-obsidian rounded-lg p-1.5 sm:p-2 min-h-[36px] min-w-[36px] flex items-center justify-center"
              aria-label="Sauvegardes"
              title="Sauvegardes & Options"
            >
              <Save className="h-4 w-4 text-gold-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setCodexOpen(true);
              }}
              className="hidden sm:flex btn-obsidian rounded-lg p-2 min-h-[36px] min-w-[36px] items-center justify-center"
              aria-label="Codex"
              title="Codex Draconique"
            >
              <BookOpen className="h-4 w-4 text-gold-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setScreen('campaign');
              }}
              className="btn-obsidian rounded-lg p-1.5 sm:p-2 min-h-[36px] min-w-[36px] flex items-center justify-center"
              aria-label="Menu des chapitres"
              title="Menu"
            >
              <Menu className="h-4 w-4 text-gold-400" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Adventure Map Viewport */}
      <div
        ref={viewportRef}
        className="relative flex-1 w-full overflow-hidden touch-pan cursor-grab active:cursor-grabbing bg-[radial-gradient(circle_at_center,#1b141c_0%,#0b090c_100%)]"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {/* Map Transform Layer */}
        <div
          className="absolute top-0 left-0 origin-top-left will-change-transform"
          style={{
            width: mapWidthPx,
            height: mapHeightPx,
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          }}
        >
          {/* Terrain Tiles */}
          <div
            className="grid border-2 border-gold-500/35 shadow-[0_0_50px_rgba(0,0,0,0.9)]"
            style={{
              gridTemplateColumns: `repeat(${chapter.width}, ${TILE_SIZE}px)`,
              gridTemplateRows: `repeat(${chapter.height}, ${TILE_SIZE}px)`,
            }}
          >
            {chapter.terrain.map((row, y) =>
              row.map((terrain, x) => {
                const isRevealed = chapter.revealed[y]?.[x] ?? false;
                const walkable = isTerrainWalkable(terrain);
                const isTarget =
                  chapter.pendingPath?.targetX === x && chapter.pendingPath?.targetY === y;
                return (
                  <button
                    key={`${x}_${y}`}
                    type="button"
                    onClick={() => handleTileTap(x, y)}
                    className={`relative h-[56px] w-[56px] border border-white/[0.04] overflow-hidden focus:outline-none transition tile-${terrain} ${
                      isRevealed && walkable ? 'hover:brightness-110 cursor-pointer' : 'cursor-default'
                    } ${
                      isTarget ? 'ring-2 ring-inset ring-gold-300 z-10' : ''
                    }`}
                    aria-label={`Case ${x},${y}`}
                  >
                    {isRevealed && renderTerrainDecor(terrain)}
                    {!isRevealed && (
                      <div
                        className="absolute inset-0 z-20"
                        style={{
                          background:
                            'radial-gradient(circle, rgba(16,12,18,0.94) 55%, rgba(8,6,10,0.98) 100%)',
                        }}
                      />
                    )}
                  </button>
                );
              }),
            )}
          </div>

          {/* Map Objects Layer */}
          {chapter.objects.map((obj) => {
            if (obj.type === 'town') return null;
            if (obj.cleared && (obj.type === 'chest' || obj.type === 'guard' || obj.type === 'artifact_pickup')) {
              return null;
            }
            const isRevealed = chapter.revealed[obj.y]?.[obj.x] ?? false;
            if (!isRevealed) return null;
            const visual = getObjectVisual(obj);
            return (
              <button
                key={obj.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTileTap(obj.x, obj.y);
                }}
                title={obj.name}
                style={{
                  left: obj.x * TILE_SIZE,
                  top: obj.y * TILE_SIZE,
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
                className="absolute z-10 flex items-center justify-center pointer-events-auto"
              >
                <div
                  className={`relative flex h-10 w-10 items-center justify-center rounded-xl border-2 backdrop-blur-sm transition-transform hover:scale-110 ${visual.bg} ${visual.border} ${
                    !obj.cleared && !obj.visited ? 'animate-beacon' : ''
                  }`}
                >
                  {visual.icon}
                  {visual.badge && (
                    <span className="absolute -top-2 -right-2 rounded-full border border-gold-300/80 bg-obsidian-950 px-1 text-[9px] font-bold text-gold-200 leading-tight">
                      {visual.badge}
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {/* Towns / Citadels Layer */}
          {chapter.towns.map((town) => {
            const isRevealed = chapter.revealed[town.y]?.[town.x] ?? false;
            if (!isRevealed && town.owner !== 'player') return null;
            const isPlayer = town.owner === 'player';
            return (
              <button
                key={town.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTileTap(town.x, town.y);
                }}
                style={{
                  left: town.x * TILE_SIZE - 8,
                  top: town.y * TILE_SIZE - 10,
                  width: TILE_SIZE + 16,
                  height: TILE_SIZE + 16,
                }}
                className="absolute z-[15] flex flex-col items-center justify-center pointer-events-auto group"
                title={town.name}
              >
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border-2 transition-transform group-hover:scale-110 ${
                    isPlayer
                      ? 'border-gold-300 bg-gradient-to-b from-amber-900/95 to-obsidian-950 shadow-[0_0_22px_rgba(243,210,132,0.65)]'
                      : 'border-crimson-500 bg-gradient-to-b from-crimson-900/95 to-obsidian-950 shadow-[0_0_22px_rgba(199,44,54,0.65)]'
                  }`}
                >
                  <Castle className={`h-6 w-6 ${isPlayer ? 'text-gold-300' : 'text-red-300'}`} />
                </div>
                <span className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-gold-500/45 bg-obsidian-950/95 px-1.5 py-0.5 font-display text-[9px] font-bold tracking-wide text-gold-200 shadow z-20">
                  {town.name}
                </span>
              </button>
            );
          })}

          {/* A* Path Preview Overlay */}
          {chapter.pendingPath && pathPoints.length > 1 && (
            <svg
              width={mapWidthPx}
              height={mapHeightPx}
              className="absolute inset-0 z-20 pointer-events-none"
            >
              <polyline
                points={pathSvgStr}
                fill="none"
                stroke="#f3d284"
                strokeWidth="3.5"
                strokeDasharray="6 6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-path-dash drop-shadow-[0_0_6px_rgba(0,0,0,0.9)]"
              />
              {chapter.pendingPath.steps.slice(0, -1).map((step, idx) => (
                <circle
                  key={idx}
                  cx={(step.x + 0.5) * TILE_SIZE}
                  cy={(step.y + 0.5) * TILE_SIZE}
                  r="3.2"
                  fill="#ff8b3d"
                  stroke="#0b090c"
                  strokeWidth="1"
                />
              ))}
              <g
                transform={`translate(${(chapter.pendingPath.targetX + 0.5) * TILE_SIZE}, ${(chapter.pendingPath.targetY + 0.5) * TILE_SIZE})`}
              >
                <circle r="13" fill="rgba(232,93,38,0.88)" stroke="#f8e3a8" strokeWidth="2" />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#fff"
                  fontSize="10"
                  fontWeight="700"
                >
                  {chapter.pendingPath.daysRequired}j
                </text>
              </g>
            </svg>
          )}

          {/* Hero Tokens Layer */}
          {chapter.heroes.map((hero) => {
            if (hero.defeated) return null;
            const isRevealed = chapter.revealed[hero.y]?.[hero.x] ?? false;
            if (!isRevealed && hero.owner !== 'player') return null;
            const def = getHeroDef(hero.definitionId);
            const isPlayer = hero.owner === 'player';
            const isActive = hero.id === chapter.activeHeroId;
            const pmPct = Math.max(0, Math.min(100, Math.round((hero.movement / Math.max(1, hero.maxMovement)) * 100)));

            return (
              <button
                key={hero.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTileTap(hero.x, hero.y);
                }}
                style={{
                  left: hero.x * TILE_SIZE,
                  top: hero.y * TILE_SIZE,
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
                className={`absolute flex flex-col items-center justify-center pointer-events-auto transition-transform ${
                  isActive ? 'z-30' : 'z-[25]'
                }`}
                title={`${def.name} (Niv. ${hero.level})`}
              >
                <div className="relative">
                  {isActive && (
                    <span className="absolute -inset-1.5 rounded-full border-2 border-gold-300/80 animate-active-ring" />
                  )}
                  <div
                    className={`h-11 w-11 rounded-full overflow-hidden border-2 bg-obsidian-900 shadow-obsidian ${
                      isPlayer
                        ? def.isLegendary
                          ? 'border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.75)]'
                          : 'border-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.55)]'
                        : 'border-crimson-500 shadow-[0_0_14px_rgba(199,44,54,0.65)]'
                    }`}
                  >
                    <img src={def.portrait} alt={def.name} className="h-full w-full object-cover" />
                  </div>
                  {isPlayer && (
                    <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 h-1.5 w-9 rounded-full bg-obsidian-950 border border-gold-500/40 overflow-hidden">
                      <div className="h-full bg-emerald-400" style={{ width: `${pmPct}%` }} />
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Floating Active Objective Pill */}
        {mainQuest && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              setQuestJournalOpen(true);
            }}
            className="absolute top-2.5 left-2.5 z-20 max-w-[240px] sm:max-w-xs panel-obsidian rounded-xl px-3 py-2 text-left flex items-center gap-2 hover:border-gold-400 transition"
          >
            <ScrollText className="h-4 w-4 text-gold-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[9px] uppercase tracking-[0.16em] text-gold-400 font-semibold leading-none">
                Objectif principal
              </div>
              <div className="text-[11px] sm:text-xs text-parchment-100 truncate mt-0.5">
                {mainQuest.title}
              </div>
            </div>
            <span className="text-[10px] font-bold text-gold-300 tabular-nums shrink-0">
              {mainQuest.progress}/{mainQuest.targetCount}
            </span>
          </button>
        )}

        {/* Zoom & Center Controls */}
        <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => handleZoomChange(0.18)}
            className="btn-obsidian rounded-lg h-9 w-9 flex items-center justify-center"
            aria-label="Zoomer"
          >
            <Plus className="h-4 w-4 text-gold-300" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomChange(-0.18)}
            className="btn-obsidian rounded-lg h-9 w-9 flex items-center justify-center"
            aria-label="Dézoomer"
          >
            <Minus className="h-4 w-4 text-gold-300" />
          </button>
          <button
            type="button"
            onClick={() => activeHero && centerOnTile(activeHero.x, activeHero.y)}
            className="btn-obsidian rounded-lg h-9 w-9 flex items-center justify-center"
            aria-label="Centrer sur le héros"
            title="Centrer"
          >
            <Compass className="h-4 w-4 text-ember-400" />
          </button>
        </div>

        {/* Floating Move Confirmation Bar when pendingPath is active */}
        {chapter.pendingPath && activeHero && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 panel-gold rounded-2xl p-2 shadow-obsidian"
          >
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('march');
                moveSelectedHeroTo(chapter.pendingPath!.targetX, chapter.pendingPath!.targetY);
              }}
              className="btn-ember rounded-xl px-4 py-2 min-h-[40px] flex items-center gap-2 font-display text-xs uppercase tracking-wider font-semibold whitespace-nowrap"
            >
              <Footprints className="h-4 w-4" />
              Déplacer ({chapter.pendingPath.daysRequired}j)
            </button>
            <button
              type="button"
              onClick={clearPendingPath}
              className="btn-obsidian rounded-xl p-2 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Annuler le trajet"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </div>

      {/* Bottom Action Dock */}
      <footer className="relative z-30 border-t border-gold-500/35 bg-obsidian-950/95 backdrop-blur-md px-2 sm:px-4 pt-2 pb-safe shrink-0">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-2">
          {/* Hero Avatars Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 max-w-[130px] sm:max-w-none">
            {playerHeroes.map((h) => {
              const def = getHeroDef(h.definitionId);
              const isSelected = h.id === chapter.activeHeroId;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    selectHero(h.id);
                    centerOnTile(h.x, h.y);
                  }}
                  title={`${def.name} (PM: ${h.movement})`}
                  className={`relative h-11 w-11 rounded-full overflow-hidden border-2 shrink-0 transition ${
                    isSelected
                      ? 'border-gold-300 scale-105 shadow-gold'
                      : 'border-obsidian-600 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={def.portrait} alt={def.name} className="h-full w-full object-cover" />
                  <span
                    className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border border-obsidian-950 ${
                      h.movement > 0 ? 'bg-emerald-400' : 'bg-crimson-500'
                    }`}
                  />
                </button>
              );
            })}
            {activeHero && activeHeroStats && (
              <div className="hidden lg:flex flex-col leading-tight ml-1">
                <span className="font-display text-xs text-gold-300">
                  {getHeroDef(activeHero.definitionId).name}
                </span>
                <span className="text-[10px] text-parchment-400">
                  PM {activeHero.movement}/{activeHeroStats.maxMovement} · Mana {activeHero.mana}/{activeHeroStats.maxMana}
                </span>
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setHeroSheetOpen(true);
              }}
              className="btn-obsidian rounded-xl px-2.5 sm:px-3.5 py-2 min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-display uppercase tracking-wide"
            >
              <User className="h-4 w-4 text-gold-400" />
              <span>Héros</span>
            </button>

            <button
              type="button"
              disabled={playerTowns.length === 0}
              onClick={handleOpenCitadelButton}
              className="btn-obsidian rounded-xl px-2.5 sm:px-3.5 py-2 min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-display uppercase tracking-wide"
            >
              <Castle className="h-4 w-4 text-gold-400" />
              <span>Citadelle</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setQuestJournalOpen(true);
              }}
              className="relative btn-obsidian rounded-xl px-2.5 sm:px-3.5 py-2 min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-display uppercase tracking-wide"
            >
              <ScrollText className="h-4 w-4 text-gold-400" />
              <span>Quêtes</span>
              <span className="absolute -top-1.5 -right-1 rounded-full border border-gold-400/70 bg-obsidian-950 px-1 text-[9px] font-bold text-gold-300">
                {completedQuestCount}/{chapter.quests.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                endDay();
              }}
              className="btn-ember rounded-xl px-3 sm:px-5 py-2 min-h-[44px] flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wider font-bold whitespace-nowrap"
            >
              <Hourglass className="h-4 w-4" />
              <span className="hidden sm:inline">Fin du Jour</span>
              <span className="sm:hidden">Tour +</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
