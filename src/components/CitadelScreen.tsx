import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Anvil,
  ArrowLeft,
  ArrowLeftRight,
  Castle,
  CheckCircle2,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gem,
  Hammer,
  MessageSquareQuote,
  Minus,
  Pickaxe,
  Plus,
  Shield,
  Sparkles,
  Swords,
  Trees,
  Users,
  X,
} from 'lucide-react';
import { ART } from '../data/artManifest';
import { GameIcon } from './GameIcon';
import { EmberBackground } from './vfx/EmberBackground';
import {
  BUILDING_ORDER,
  getFaction,
  getFactionBuildingMeta,
  getFactionUnitForDwelling,
  getFactionUnitOrder,
  getHeroDef,
  getSpell,
  getUnit,
  RESOURCE_LABELS,
} from '../data';
import {
  canBuildBuilding,
  computeDailyIncome,
  getSpellIdsForGuildLevel,
  getTownMageGuildLevel,
  getTownWallLevel,
} from '../engine/townLogic';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import type { BuildingDefinition, BuildingId, FactionDefinition, Resources } from '../types/game';

type CitadelTab = 'buildings' | 'recruit' | 'garrison' | 'guild';

interface FactionThemeStyle {
  badgeClass: string;
  glowClass: string;
  cornerStroke: string;
  radialTint: string;
  emberFilter: string;
  burstGradient: string;
  accentText: string;
  accentBorder: string;
  blueprintRing: string;
}

const FACTION_THEMES: Record<FactionDefinition['themeKey'], FactionThemeStyle> = {
  draconic: {
    badgeClass: 'border-amber-400/60 bg-amber-950/80 text-amber-200',
    glowClass: 'citadel-glow-draconic',
    cornerStroke: '#f3d284',
    radialTint: 'radial-gradient(ellipse at 50% 42%, rgba(245, 130, 38, 0.22) 0%, rgba(139, 30, 30, 0.14) 44%, transparent 72%)',
    emberFilter: 'none',
    burstGradient: 'radial-gradient(circle, rgba(255,243,196,0.95) 0%, rgba(245,158,11,0.75) 36%, rgba(232,93,38,0.35) 62%, transparent 78%)',
    accentText: 'text-gold-300',
    accentBorder: 'border-gold-400/75',
    blueprintRing: 'border-gold-300/65',
  },
  obsidian: {
    badgeClass: 'border-violet-400/60 bg-violet-950/80 text-violet-200',
    glowClass: 'citadel-glow-obsidian',
    cornerStroke: '#c4b5fd',
    radialTint: 'radial-gradient(ellipse at 50% 42%, rgba(139, 92, 246, 0.24) 0%, rgba(30, 27, 75, 0.22) 48%, transparent 74%)',
    emberFilter: 'hue-rotate(235deg) saturate(1.15)',
    burstGradient: 'radial-gradient(circle, rgba(237,233,254,0.95) 0%, rgba(167,139,250,0.78) 38%, rgba(91,33,182,0.35) 64%, transparent 80%)',
    accentText: 'text-violet-200',
    accentBorder: 'border-violet-400/75',
    blueprintRing: 'border-violet-300/65',
  },
  goblinoid: {
    badgeClass: 'border-lime-400/60 bg-stone-900/85 text-lime-200',
    glowClass: 'citadel-glow-goblinoid',
    cornerStroke: '#bef264',
    radialTint: 'radial-gradient(ellipse at 50% 45%, rgba(234, 88, 12, 0.22) 0%, rgba(101, 163, 13, 0.16) 46%, transparent 74%)',
    emberFilter: 'hue-rotate(36deg) saturate(1.05)',
    burstGradient: 'radial-gradient(circle, rgba(254,240,138,0.95) 0%, rgba(163,230,53,0.7) 36%, rgba(234,88,12,0.38) 64%, transparent 80%)',
    accentText: 'text-lime-200',
    accentBorder: 'border-lime-400/70',
    blueprintRing: 'border-lime-300/60',
  },
  infernal: {
    badgeClass: 'border-rose-400/65 bg-rose-950/85 text-rose-200',
    glowClass: 'citadel-glow-infernal',
    cornerStroke: '#fda4af',
    radialTint: 'radial-gradient(ellipse at 50% 40%, rgba(244, 63, 94, 0.26) 0%, rgba(153, 27, 27, 0.22) 48%, transparent 74%)',
    emberFilter: 'hue-rotate(-14deg) saturate(1.35)',
    burstGradient: 'radial-gradient(circle, rgba(255,228,230,0.95) 0%, rgba(251,113,133,0.8) 34%, rgba(225,29,72,0.4) 62%, transparent 80%)',
    accentText: 'text-rose-200',
    accentBorder: 'border-rose-400/75',
    blueprintRing: 'border-rose-300/65',
  },
  neutral: {
    badgeClass: 'border-stone-400/55 bg-stone-900/80 text-stone-200',
    glowClass: 'citadel-glow-draconic',
    cornerStroke: '#d4a853',
    radialTint: 'radial-gradient(ellipse at 50% 42%, rgba(212, 168, 83, 0.16) 0%, transparent 70%)',
    emberFilter: 'none',
    burstGradient: 'radial-gradient(circle, rgba(255,243,196,0.95) 0%, rgba(212,168,83,0.65) 45%, transparent 78%)',
    accentText: 'text-gold-300',
    accentBorder: 'border-gold-400/70',
    blueprintRing: 'border-stone-300/60',
  },
};

const SECONDARY_RESOURCES = [
  { key: 'wood' as const, icon: Trees, color: 'text-amber-500' },
  { key: 'ore' as const, icon: Pickaxe, color: 'text-slate-300' },
  { key: 'crystals' as const, icon: Gem, color: 'text-fuchsia-400' },
];

const ALL_RESOURCE_ICONS = [
  { key: 'gold' as const, icon: Coins, color: 'text-gold-400' },
  ...SECONDARY_RESOURCES,
];

const ROMAN_TIER = ['', 'I', 'II', 'III'];

function CostPills({ cost, pool }: { cost: Partial<Resources>; pool: Resources }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ALL_RESOURCE_ICONS.filter(({ key }) => (cost[key] ?? 0) > 0).map(({ key, icon: Icon, color }) => {
        const needed = cost[key] ?? 0;
        const ok = pool[key] >= needed;
        return (
          <span
            key={key}
            title={RESOURCE_LABELS[key]}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
              ok
                ? 'border-gold-500/30 bg-obsidian-950/80 text-parchment-200'
                : 'border-crimson-500/60 bg-crimson-900/60 text-red-200'
            }`}
          >
            <Icon className={`h-3 w-3 ${color}`} />
            {needed}
          </span>
        );
      })}
    </div>
  );
}

function GothicCorner({ className, stroke }: { className: string; stroke: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`pointer-events-none h-10 w-10 sm:h-14 sm:w-14 opacity-55 ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <path d="M4 60V12C4 7.5 7.5 4 12 4H60" stroke={stroke} strokeWidth="2" />
      <path d="M10 48V16C10 12.7 12.7 10 16 10H48" stroke={stroke} strokeWidth="1" opacity="0.65" />
      <path d="M4 22L22 4" stroke={stroke} strokeWidth="1.2" opacity="0.7" />
      <polygon points="10,10 16,10 10,16" fill={stroke} opacity="0.6" />
      <circle cx="22" cy="10" r="1.6" fill={stroke} />
      <circle cx="10" cy="22" r="1.6" fill={stroke} />
    </svg>
  );
}

function getCategoryLabel(cat: BuildingDefinition['category'], factionName: string): string {
  switch (cat) {
    case 'economy':
      return 'Économie';
    case 'defense':
      return 'Défense';
    case 'magic':
      return 'Magie & Arcanes';
    case 'utility':
      return 'Utilitaires';
    case 'dwelling':
      return `Demeures · ${factionName}`;
  }
}

export const CitadelScreen: React.FC = () => {
  const chapter = useGameStore((s) => s.chapter);
  const closeCitadel = useGameStore((s) => s.closeCitadel);
  const buildInTown = useGameStore((s) => s.buildInTown);
  const recruitInTown = useGameStore((s) => s.recruitInTown);
  const transferUnitStack = useGameStore((s) => s.transferUnitStack);
  const swapTownSlots = useGameStore((s) => s.swapTownSlots);
  const setHeroSheetOpen = useGameStore((s) => s.setHeroSheetOpen);

  const [tab, setTab] = useState<CitadelTab>('buildings');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [selectedTownSlot, setSelectedTownSlot] = useState<number | null>(null);
  const [hoveredPinId, setHoveredPinId] = useState<BuildingId | null>(null);
  const [tappedPinId, setTappedPinId] = useState<BuildingId | null>(null);
  const [showBlueprints, setShowBlueprints] = useState(false);
  const [justBuiltId, setJustBuiltId] = useState<BuildingId | null>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const buildFlashTimerRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (buildFlashTimerRef.current !== null) {
        window.clearTimeout(buildFlashTimerRef.current);
      }
    };
  }, []);

  const town = useMemo(() => {
    if (!chapter) return null;
    return (
      chapter.towns.find((t) => t.id === chapter.activeTownId) ??
      chapter.towns.find((t) => t.owner === 'player') ??
      null
    );
  }, [chapter]);

  const activeHero = useMemo(
    () => chapter?.heroes.find((h) => h.id === chapter.activeHeroId) ?? null,
    [chapter],
  );

  const visitingHero = useMemo(() => {
    if (!chapter || !town) return null;
    const playerHeroes = chapter.heroes.filter((h) => h.owner === 'player' && !h.defeated);
    return (
      playerHeroes.find(
        (h) => Math.max(Math.abs(h.x - town.x), Math.abs(h.y - town.y)) <= 1,
      ) ?? null
    );
  }, [chapter, town]);

  const income = useMemo(() => {
    if (!chapter) return { gold: 0, wood: 0, ore: 0, crystals: 0 };
    return computeDailyIncome(chapter.towns, chapter.heroes, chapter.objects, 'player');
  }, [chapter]);

  if (!chapter || !town) return null;

  const faction = getFaction(town.factionId);
  const theme = FACTION_THEMES[faction.themeKey ?? 'draconic'] ?? FACTION_THEMES.draconic;
  const citadelArtUrl = faction.citadelArt || ART.citadelPanorama;
  const factionUnitOrder = getFactionUnitOrder(town.factionId);

  const wallLevel = getTownWallLevel(town);
  const guildLevel = getTownMageGuildLevel(town);
  const guildSpellIds = getSpellIdsForGuildLevel(guildLevel);

  const allBuildings = BUILDING_ORDER.map((id) => getFactionBuildingMeta(town.factionId, id));
  const pinnedBuildings = allBuildings.filter(
    (b) => typeof b.pinX === 'number' && typeof b.pinY === 'number',
  );
  const unbuiltCount = allBuildings.filter((b) => !town.buildings.includes(b.id)).length;

  const activePinId = hoveredPinId ?? tappedPinId;
  const activePin = activePinId ? getFactionBuildingMeta(town.factionId, activePinId) : null;

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setParallax({ x: -nx * 14, y: -ny * 9 });
  };

  const handleStageMouseLeave = () => {
    setParallax({ x: 0, y: 0 });
    setHoveredPinId(null);
  };

  const triggerBuildFlash = (buildingId: BuildingId) => {
    setJustBuiltId(buildingId);
    if (buildFlashTimerRef.current !== null) {
      window.clearTimeout(buildFlashTimerRef.current);
    }
    buildFlashTimerRef.current = window.setTimeout(() => {
      setJustBuiltId(null);
    }, 1600);
  };

  const handleBuild = (buildingId: BuildingId) => {
    const ok = buildInTown(town.id, buildingId);
    if (ok) {
      soundEngine.playSfx('build');
      triggerBuildFlash(buildingId);
      setTappedPinId(null);
      if (window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const getMaxAffordable = (unitId: string) => {
    const unit = getUnit(unitId);
    const stock = town.availableUnits[unitId] ?? 0;
    if (stock <= 0) return 0;
    let maxQty = stock;
    for (const key of ['gold', 'wood', 'ore', 'crystals'] as const) {
      const unitCost = unit.cost[key] ?? 0;
      if (unitCost > 0) {
        maxQty = Math.min(maxQty, Math.floor(chapter.resources[key] / unitCost));
      }
    }
    return Math.max(0, maxQty);
  };

  const getQty = (unitId: string) => {
    const max = town.availableUnits[unitId] ?? 0;
    if (max === 0) return 0;
    return Math.max(1, Math.min(max, quantities[unitId] ?? 1));
  };

  const setQty = (unitId: string, val: number) => {
    const stock = town.availableUnits[unitId] ?? 0;
    setQuantities((prev) => ({ ...prev, [unitId]: Math.max(1, Math.min(stock, val)) }));
  };

  const handleTownSlotClick = (idx: number) => {
    soundEngine.playSfx('click');
    if (selectedTownSlot === null) {
      if (town.garrison[idx]) setSelectedTownSlot(idx);
      return;
    }
    if (selectedTownSlot === idx) {
      setSelectedTownSlot(null);
      return;
    }
    swapTownSlots(town.id, selectedTownSlot, idx);
    setSelectedTownSlot(null);
  };

  const navigateFromPin = (b: BuildingDefinition) => {
    if (b.category === 'dwelling') setTab('recruit');
    else if (b.category === 'magic') setTab('guild');
    else setTab('buildings');
  };

  const renderPinCrestContent = (b: BuildingDefinition, built: boolean) => {
    const dwellingUnitId = getFactionUnitForDwelling(town.factionId, b.id) ?? b.dwellingUnitId;
    if (b.category === 'dwelling' && dwellingUnitId) {
      const unit = getUnit(dwellingUnitId);
      const stock = town.availableUnits[dwellingUnitId] ?? 0;
      return (
        <div className="relative">
          <div
            className={`h-9 w-9 sm:h-11 sm:w-11 rounded-full overflow-hidden border-2 bg-obsidian-950 transition-transform group-hover:scale-110 ${
              built
                ? `border-gold-300 ${theme.glowClass}`
                : 'border-dashed border-gold-400/50 opacity-65 grayscale'
            }`}
          >
            <img src={unit.portrait} alt={unit.name} className="h-full w-full object-cover" />
          </div>
          {built && (
            <span
              className={`absolute -bottom-1 -right-1.5 rounded-full border px-1.5 py-0 text-[9px] font-extrabold tabular-nums leading-tight shadow ${
                stock > 0
                  ? 'border-emerald-300 bg-emerald-950 text-emerald-200'
                  : 'border-stone-500 bg-obsidian-950 text-stone-400'
              }`}
            >
              ×{stock}
            </span>
          )}
        </div>
      );
    }

    if (b.category === 'economy') {
      return (
        <div className="relative">
          <div
            className={`h-9 w-9 sm:h-11 sm:w-11 rounded-full border-2 flex items-center justify-center transition-transform group-hover:scale-110 ${
              built
                ? 'border-gold-300 bg-gradient-to-b from-amber-800/95 to-obsidian-950 shadow-gold'
                : 'border-dashed border-gold-400/55 bg-obsidian-950/70 opacity-75'
            }`}
          >
            <Crown className={`h-4 w-4 sm:h-5 sm:w-5 ${built ? 'text-gold-300' : 'text-gold-400/70'}`} />
          </div>
          {built && b.goldIncomeBonus && (
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-gold-300/80 bg-amber-950 px-1.5 py-0 text-[8px] sm:text-[9px] font-extrabold text-gold-200 tabular-nums shadow">
              +{b.goldIncomeBonus}/j
            </span>
          )}
        </div>
      );
    }

    if (b.category === 'defense') {
      const tierLabel = b.defenseWallLevel ? ROMAN_TIER[b.defenseWallLevel] : 'I';
      return (
        <div className="relative">
          <div
            className={`h-9 w-9 sm:h-11 sm:w-11 rounded-xl border-2 flex items-center justify-center transition-transform group-hover:scale-110 ${
              built
                ? 'border-sky-300 bg-gradient-to-b from-sky-900/90 to-obsidian-950 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
                : 'border-dashed border-sky-400/50 bg-obsidian-950/70 opacity-75'
            }`}
          >
            <Shield className={`h-4 w-4 sm:h-5 sm:w-5 ${built ? 'text-sky-200' : 'text-sky-300/70'}`} />
          </div>
          {built && (
            <span className="absolute -bottom-1 -right-1 rounded-full border border-sky-300 bg-sky-950 px-1.5 py-0 text-[9px] font-bold text-sky-200 shadow">
              {tierLabel}
            </span>
          )}
        </div>
      );
    }

    if (b.category === 'magic') {
      const tierLabel = b.mageGuildLevel ? ROMAN_TIER[b.mageGuildLevel] : 'I';
      return (
        <div className="relative">
          <div
            className={`h-9 w-9 sm:h-11 sm:w-11 rounded-full border-2 flex items-center justify-center transition-transform group-hover:scale-110 ${
              built
                ? 'border-purple-300 bg-gradient-to-b from-purple-900/95 to-obsidian-950 shadow-[0_0_18px_rgba(192,132,252,0.5)]'
                : 'border-dashed border-purple-400/50 bg-obsidian-950/70 opacity-75'
            }`}
          >
            <Sparkles className={`h-4 w-4 sm:h-5 sm:w-5 ${built ? 'text-purple-200' : 'text-purple-300/70'}`} />
          </div>
          {built && (
            <span className="absolute -bottom-1 -right-1 rounded-full border border-purple-300 bg-purple-950 px-1.5 py-0 text-[9px] font-bold text-purple-200 shadow">
              {tierLabel}
            </span>
          )}
        </div>
      );
    }

    const isForge = b.unlocksForge;
    return (
      <div
        className={`h-9 w-9 sm:h-10 sm:w-10 rounded-xl border-2 flex items-center justify-center transition-transform group-hover:scale-110 ${
          built
            ? 'border-ember-400 bg-gradient-to-b from-orange-900/90 to-obsidian-950 shadow-ember'
            : 'border-dashed border-amber-400/50 bg-obsidian-950/70 opacity-75'
        }`}
      >
        {isForge ? (
          <Anvil className={`h-4 w-4 ${built ? 'text-amber-300' : 'text-amber-400/70'}`} />
        ) : (
          <Flame className={`h-4 w-4 ${built ? 'text-ember-400' : 'text-ember-400/70'}`} />
        )}
      </div>
    );
  };

  const CATEGORY_ORDER: BuildingDefinition['category'][] = [
    'economy',
    'defense',
    'magic',
    'utility',
    'dwelling',
  ];

  return (
    <div className="min-h-[100dvh] w-full bg-obsidian-950 flex flex-col overflow-x-hidden">
      {/* Monumental HoMM-Style Citadel Interior Stage */}
      <div
        ref={stageRef}
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
        className="relative w-full h-[46vh] min-h-[290px] sm:h-[54vh] sm:min-h-[390px] max-h-[540px] shrink-0 border-b border-gold-500/45 overflow-hidden bg-obsidian-950"
      >
        {/* Parallax Faction Citadel Background */}
        <img
          src={citadelArtUrl}
          alt={town.name}
          style={{
            transform: `translate3d(${parallax.x}px, ${parallax.y}px, 0) scale(1.06)`,
          }}
          className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 ease-out pointer-events-none select-none"
        />

        {/* Deep Atmospheric Layered Vignettes */}
        <div className="absolute inset-0 pointer-events-none" style={{ background: theme.radialTint }} />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,9,12,0.88) 0%, rgba(11,9,12,0.22) 28%, rgba(11,9,12,0.18) 54%, rgba(11,9,12,0.92) 92%, rgba(11,9,12,0.98) 100%)',
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, transparent 38%, rgba(11,9,12,0.68) 100%)',
          }}
        />

        {/* Faction-Tinted Ambient Embers */}
        <div
          className="absolute inset-0 pointer-events-none opacity-75"
          style={{ filter: theme.emberFilter }}
        >
          <EmberBackground intensity="low" />
        </div>

        {/* Ornate Gothic Corner Framing */}
        <GothicCorner className="absolute top-12 sm:top-14 left-2 z-10" stroke={theme.cornerStroke} />
        <GothicCorner className="absolute top-12 sm:top-14 right-2 z-10 -scale-x-100" stroke={theme.cornerStroke} />
        <GothicCorner className="absolute bottom-2 left-2 z-10 -scale-y-100 hidden sm:block" stroke={theme.cornerStroke} />
        <GothicCorner className="absolute bottom-2 right-2 z-10 -scale-x-100 -scale-y-100 hidden sm:block" stroke={theme.cornerStroke} />

        {/* Top Navigation, Enlarged Gold Focal Badge & Plans Toggle */}
        <header className="absolute top-0 left-0 right-0 z-30 px-2.5 sm:px-5 pt-safe pb-2">
          <div className="max-w-7xl mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                closeCitadel();
              }}
              className="order-1 btn-obsidian rounded-xl px-2.5 sm:px-3.5 py-2 min-h-[38px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wider shrink-0"
            >
              <ArrowLeft className="h-4 w-4 text-gold-400" />
              <span className="hidden sm:inline">Carte d&apos;aventure</span>
              <span className="sm:hidden">Carte</span>
            </button>

            {/* Enlarged Focal Gold + Compact Secondary Resources */}
            <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-between sm:justify-center gap-1.5 sm:gap-2 min-w-0 sm:flex-1">
              <div
                title={`Or (+${income.gold}/jour)`}
                className="gold-pill-hero flex items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-1 sm:py-1.5 shrink-0"
              >
                <Coins className="h-4 w-4 sm:h-5 sm:w-5 text-gold-300 shrink-0 drop-shadow-[0_0_8px_rgba(245,158,11,0.75)]" />
                <span className="text-base sm:text-xl font-extrabold text-gold-300 tabular-nums leading-none">
                  {chapter.resources.gold}
                </span>
                {income.gold > 0 && (
                  <span className="rounded-md bg-emerald-950/85 border border-emerald-400/50 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[11px] font-bold text-emerald-300 tabular-nums leading-none shrink-0">
                    <span className="hidden sm:inline">+{income.gold}/j</span>
                    <span className="sm:hidden">+{income.gold}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                {SECONDARY_RESOURCES.map(({ key, icon: Icon, color }) => (
                  <div
                    key={key}
                    title={`${RESOURCE_LABELS[key]} (+${income[key]}/jour)`}
                    className="flex items-center gap-1 rounded-lg border border-gold-500/35 bg-obsidian-950/85 backdrop-blur-sm px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-bold tabular-nums text-parchment-100 shrink-0"
                  >
                    <Icon className={`h-3.5 w-3.5 ${color} shrink-0`} />
                    <span>{chapter.resources[key]}</span>
                    {income[key] > 0 && (
                      <span className="hidden md:inline text-[10px] font-semibold text-emerald-400">
                        +{income[key]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Plans Blueprints Toggle */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setShowBlueprints((v) => !v);
              }}
              className={`order-2 sm:order-3 rounded-xl px-2.5 sm:px-3 py-2 min-h-[38px] flex items-center gap-1.5 text-[11px] sm:text-xs font-display uppercase tracking-wider shrink-0 transition border ${
                showBlueprints
                  ? 'border-gold-300 bg-amber-950/90 text-gold-200 shadow-gold'
                  : 'btn-obsidian'
              }`}
              title="Afficher les emplacements des bâtiments non construits"
            >
              {showBlueprints ? (
                <Eye className="h-3.5 w-3.5 text-gold-300 shrink-0" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-parchment-300 shrink-0" />
              )}
              <span>Plans ({unbuiltCount})</span>
            </button>
          </div>
        </header>

        {/* Interactive Constructed Buildings & Optional Blueprints on Panorama */}
        <div
          className="absolute top-20 sm:top-16 bottom-24 left-0 right-0 z-20 pointer-events-none"
          onClick={() => setTappedPinId(null)}
        >
          {pinnedBuildings.map((b) => {
            const built = town.buildings.includes(b.id);
            if (!built && !showBlueprints) return null;
            const check = !built ? canBuildBuilding(town, b.id, chapter.resources) : null;
            const isFlashing = justBuiltId === b.id;
            const isActivePin = activePinId === b.id;

            return (
              <div
                key={b.id}
                style={{ left: `${b.pinX}%`, top: `${b.pinY}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto ${
                  isActivePin || isFlashing ? 'z-30' : 'z-10'
                }`}
              >
                {/* Dramatic Build Flash Burst */}
                {isFlashing && (
                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 rounded-full animate-build-burst"
                    style={{ background: theme.burstGradient }}
                  />
                )}

                <button
                  type="button"
                  onMouseEnter={() => setHoveredPinId(b.id)}
                  onMouseLeave={() => setHoveredPinId((prev) => (prev === b.id ? null : prev))}
                  onClick={(e) => {
                    e.stopPropagation();
                    soundEngine.playSfx('click');
                    if (window.matchMedia('(hover: hover)').matches) {
                      navigateFromPin(b);
                    } else {
                      if (tappedPinId === b.id) {
                        navigateFromPin(b);
                      } else {
                        setTappedPinId(b.id);
                      }
                    }
                  }}
                  aria-label={b.name}
                  className={`group relative flex flex-col items-center focus:outline-none ${
                    isFlashing ? 'scale-110' : ''
                  } ${
                    !built && check?.ok ? 'animate-beacon' : ''
                  }`}
                >
                  {!built && check?.ok && (
                    <span className="pointer-events-none absolute -inset-1.5 rounded-full border border-emerald-400/75 animate-active-ring" />
                  )}
                  {renderPinCrestContent(b, built)}
                  <span
                    className={`hidden md:inline-block mt-1 max-w-[128px] truncate rounded-md border px-1.5 py-0.5 text-[9px] font-display tracking-wide shadow transition ${
                      built
                        ? 'border-gold-500/45 bg-obsidian-950/90 text-gold-200 group-hover:border-gold-300'
                        : 'border-dashed border-white/25 bg-obsidian-950/75 text-parchment-400 group-hover:text-gold-200'
                    }`}
                  >
                    {b.name}
                  </span>
                </button>
              </div>
            );
          })}

          {/* Hover / Tap Building Tooltip Card */}
          <AnimatePresence>
            {activePin && (() => {
              const built = town.buildings.includes(activePin.id);
              const dwellingUnitId =
                getFactionUnitForDwelling(town.factionId, activePin.id) ?? activePin.dwellingUnitId;
              const dwellingUnit = dwellingUnitId ? getUnit(dwellingUnitId) : null;
              const stock = dwellingUnitId ? town.availableUnits[dwellingUnitId] ?? 0 : 0;
              const check = !built ? canBuildBuilding(town, activePin.id, chapter.resources) : null;
              const placeLeft = (activePin.pinX ?? 50) > 54;

              return (
                <motion.div
                  key={activePin.id}
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.97 }}
                  transition={{ duration: 0.14 }}
                  onClick={(e) => e.stopPropagation()}
                  className={`pointer-events-auto tooltip-obsidian absolute z-40 rounded-xl p-3 w-[calc(100%-1.5rem)] max-w-[300px] sm:w-72 bottom-1 left-3 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 ${
                    placeLeft ? 'sm:left-5 sm:right-auto' : 'sm:right-5 sm:left-auto'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-bold ${
                            built
                              ? 'border-emerald-400/60 bg-emerald-950/80 text-emerald-300'
                              : check?.ok
                                ? 'border-gold-400/65 bg-amber-950/80 text-gold-200'
                                : 'border-stone-500/50 bg-obsidian-950/80 text-parchment-400'
                          }`}
                        >
                          {built ? 'Construit' : 'Plan'}
                        </span>
                        <span className="text-[9px] uppercase tracking-wider text-parchment-400">
                          {getCategoryLabel(activePin.category, faction.name)}
                        </span>
                      </div>
                      <h3 className={`font-display text-sm sm:text-base mt-1 leading-tight ${theme.accentText}`}>
                        {activePin.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTappedPinId(null);
                        setHoveredPinId(null);
                      }}
                      className="sm:hidden text-parchment-400 hover:text-gold-300 p-1"
                      aria-label="Fermer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="text-[11px] text-parchment-200 mt-1.5 leading-snug">
                    {activePin.description}
                  </p>

                  {/* Specific Bonuses */}
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                    {activePin.goldIncomeBonus && (
                      <span className="rounded-md border border-gold-400/50 bg-amber-950/60 px-1.5 py-0.5 text-gold-200 font-semibold">
                        +{activePin.goldIncomeBonus} Or / jour
                      </span>
                    )}
                    {activePin.defenseWallLevel && (
                      <span className="rounded-md border border-sky-400/50 bg-sky-950/60 px-1.5 py-0.5 text-sky-200 font-semibold">
                        Remparts Niv. {activePin.defenseWallLevel}
                      </span>
                    )}
                    {activePin.mageGuildLevel && (
                      <span className="rounded-md border border-purple-400/50 bg-purple-950/60 px-1.5 py-0.5 text-purple-200 font-semibold">
                        Sorts Cercle {activePin.mageGuildLevel}
                      </span>
                    )}
                    {dwellingUnit && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/45 bg-emerald-950/60 px-1.5 py-0.5 text-emerald-200 font-semibold">
                        {dwellingUnit.name} · Stock : {stock} (+{dwellingUnit.growth}/sem.)
                      </span>
                    )}
                  </div>

                  {!built && (
                    <div className="mt-2 pt-2 border-t border-gold-500/20 space-y-1.5">
                      <CostPills cost={activePin.cost} pool={chapter.resources} />
                      {activePin.requires.length > 0 && (
                        <p className="text-[10px] text-parchment-400 leading-snug">
                          Requiert :{' '}
                          {activePin.requires
                            .map((reqId) => getFactionBuildingMeta(town.factionId, reqId).name)
                            .join(', ')}
                        </p>
                      )}
                      {check?.ok && (
                        <button
                          type="button"
                          onClick={() => handleBuild(activePin.id)}
                          className="btn-gilded w-full rounded-lg py-1.5 text-[10px] font-display uppercase tracking-wider font-bold"
                        >
                          Construire maintenant
                        </button>
                      )}
                    </div>
                  )}

                  {built && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        navigateFromPin(activePin);
                        setTappedPinId(null);
                      }}
                      className="btn-obsidian w-full mt-2 rounded-lg py-1.5 text-[10px] font-display uppercase tracking-wider"
                    >
                      {activePin.category === 'dwelling'
                        ? 'Ouvrir Recrutement'
                        : activePin.category === 'magic'
                          ? 'Ouvrir Guilde'
                          : 'Voir dans Bâtiments'}
                    </button>
                  )}
                </motion.div>
              );
            })()}
          </AnimatePresence>
        </div>

        {/* Citadel Name, Faction Crest & Status */}
        <div className="absolute bottom-3 left-3 sm:left-6 right-3 sm:right-6 z-20 flex items-end justify-between gap-3 pointer-events-none">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] uppercase tracking-wider font-semibold ${theme.badgeClass}`}
              >
                <GameIcon name={faction.crestIcon} className="h-3 w-3 shrink-0" />
                {faction.name}
              </span>
              {wallLevel > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/55 bg-sky-950/85 px-2 py-0.5 text-[10px] text-sky-200 font-semibold">
                  <Shield className="h-3 w-3" /> Remparts {ROMAN_TIER[wallLevel]}
                </span>
              )}
              {guildLevel > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/55 bg-purple-950/85 px-2 py-0.5 text-[10px] text-purple-200 font-semibold">
                  <Sparkles className="h-3 w-3" /> Guilde {ROMAN_TIER[guildLevel]}
                </span>
              )}
            </div>
            <h1 className="font-display gilded-text text-2xl sm:text-4xl mt-1 leading-tight truncate">
              {town.name}
            </h1>
            <p className="text-[11px] sm:text-xs text-parchment-300 truncate drop-shadow">
              {faction.citadelSubtitle || faction.subtitle}
            </p>
          </div>

          <div className="hidden md:flex flex-col items-end text-right text-xs text-parchment-300 shrink-0 rounded-xl border border-gold-500/25 bg-obsidian-950/75 px-3 py-2 backdrop-blur-sm">
            <div className="inline-flex items-center gap-1.5 text-parchment-100 font-display text-xs">
              <Castle className="h-3.5 w-3.5 text-gold-400" />
              Jour {chapter.day} · Semaine {chapter.week}
            </div>
            <div className={town.builtToday ? 'text-amber-300 text-[11px]' : 'text-emerald-300 text-[11px]'}>
              {town.builtToday ? 'Construction du jour effectuée' : '1 construction disponible'}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav className="sticky top-0 z-30 flex border-b border-gold-500/30 bg-obsidian-950/95 backdrop-blur-md px-1 sm:px-6 overflow-x-auto no-scrollbar shrink-0">
        {[
          { id: 'buildings' as const, label: 'Bâtiments', shortLabel: 'Bâtiments', icon: Hammer },
          { id: 'recruit' as const, label: 'Recrutement', shortLabel: 'Recruter', icon: Swords },
          { id: 'garrison' as const, label: 'Garnison', shortLabel: 'Garnison', icon: Users },
          { id: 'guild' as const, label: 'Guilde & Taverne', shortLabel: 'Guilde', icon: Sparkles },
        ].map(({ id, label, shortLabel, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              setTab(id);
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-5 py-3 min-h-[46px] font-display text-[10px] sm:text-xs uppercase tracking-wide sm:tracking-wider border-b-2 transition whitespace-nowrap ${
              tab === id
                ? `${theme.accentBorder} ${theme.accentText} bg-gold-500/5`
                : 'border-transparent text-parchment-400 hover:text-parchment-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{label}</span>
            <span className="sm:hidden">{shortLabel}</span>
          </button>
        ))}
      </nav>

      {/* Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-safe space-y-6">
        {tab === 'buildings' && (
          <div className="space-y-5">
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-2 ${
                town.builtToday
                  ? 'border-amber-500/45 bg-amber-950/35 text-amber-200'
                  : 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
              }`}
            >
              <span>
                {town.builtToday
                  ? 'Vous avez déjà érigé un édifice aujourd’hui. Passez au jour suivant pour bâtir à nouveau.'
                  : 'Construction quotidienne disponible : vous pouvez ériger 1 bâtiment aujourd’hui.'}
              </span>
              <span className="text-[11px] font-bold shrink-0 tabular-nums">
                {town.buildings.length}/{BUILDING_ORDER.length}
              </span>
            </div>

            {CATEGORY_ORDER.map((key) => {
              const items = allBuildings.filter((b) => b.category === key);
              if (items.length === 0) return null;
              return (
                <section key={key} className="space-y-2.5">
                  <h2 className={`font-display text-sm uppercase tracking-[0.18em] border-b border-gold-500/20 pb-1 ${theme.accentText}`}>
                    {getCategoryLabel(key, faction.name)}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {items.map((b) => {
                      const built = town.buildings.includes(b.id);
                      const check = canBuildBuilding(town, b.id, chapter.resources);
                      const dwellingUnitId =
                        getFactionUnitForDwelling(town.factionId, b.id) ?? b.dwellingUnitId;
                      const dwellingUnit = dwellingUnitId ? getUnit(dwellingUnitId) : null;

                      return (
                        <article
                          key={b.id}
                          className={`rounded-xl p-4 flex flex-col justify-between gap-3 transition ${
                            built
                              ? 'border border-emerald-500/45 bg-emerald-950/20'
                              : check.ok
                                ? 'panel-gold'
                                : 'panel-obsidian opacity-85'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {dwellingUnit && (
                                  <img
                                    src={dwellingUnit.portrait}
                                    alt={dwellingUnit.name}
                                    className="h-10 w-10 rounded-lg object-cover border border-gold-400/50 shrink-0"
                                  />
                                )}
                                <h3 className="font-display text-sm sm:text-base text-gold-300 leading-snug">
                                  {b.name}
                                </h3>
                              </div>
                              {built && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-950/80 px-2 py-0.5 text-[10px] text-emerald-300 shrink-0">
                                  <CheckCircle2 className="h-3 w-3" /> Construit
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-parchment-300 leading-relaxed">
                              {b.description}
                            </p>
                            {b.goldIncomeBonus && (
                              <p className="text-[11px] text-gold-300 font-semibold">
                                +{b.goldIncomeBonus} Or / jour
                              </p>
                            )}
                            {b.requires.length > 0 && !built && (
                              <p className="text-[10px] text-parchment-400">
                                Requiert :{' '}
                                {b.requires
                                  .map((reqId) => getFactionBuildingMeta(town.factionId, reqId).name)
                                  .join(', ')}
                              </p>
                            )}
                          </div>

                          {built && dwellingUnit ? (
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playSfx('click');
                                setTab('recruit');
                              }}
                              className="btn-obsidian w-full rounded-lg py-1.5 text-[11px] font-display uppercase tracking-wider text-emerald-300 border-emerald-500/40"
                            >
                              Recruter : {dwellingUnit.name} ({town.availableUnits[dwellingUnit.id] ?? 0})
                            </button>
                          ) : !built ? (
                            <div className="space-y-2 pt-1 border-t border-gold-500/15">
                              <CostPills cost={b.cost} pool={chapter.resources} />
                              <button
                                type="button"
                                disabled={!check.ok}
                                onClick={() => handleBuild(b.id)}
                                className={`${
                                  check.ok ? 'btn-gilded' : 'btn-obsidian'
                                } w-full rounded-lg py-2 min-h-[40px] text-xs font-display uppercase tracking-wider font-semibold`}
                              >
                                {check.ok ? 'Construire' : check.reason ?? 'Indisponible'}
                              </button>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {tab === 'recruit' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {factionUnitOrder.map((unitId) => {
              const unit = getUnit(unitId);
              const stock = town.availableUnits[unitId] ?? 0;
              const qty = getQty(unitId);
              const maxAfford = getMaxAffordable(unitId);
              const dwellingBuilt = town.buildings.some(
                (bId) => getFactionUnitForDwelling(town.factionId, bId) === unitId,
              );
              const totalCost: Partial<Resources> = {
                gold: (unit.cost.gold ?? 0) * qty,
                wood: (unit.cost.wood ?? 0) * qty,
                ore: (unit.cost.ore ?? 0) * qty,
                crystals: (unit.cost.crystals ?? 0) * qty,
              };
              const canRecruit = stock > 0 && qty > 0 && qty <= maxAfford;

              return (
                <article
                  key={unitId}
                  className={`rounded-2xl p-4 flex flex-col justify-between gap-3 ${
                    stock > 0 ? 'panel-gold' : 'panel-obsidian opacity-80'
                  }`}
                >
                  <div className="flex gap-3">
                    <img
                      src={unit.portrait}
                      alt={unit.name}
                      className={`h-20 w-20 sm:h-24 sm:w-24 rounded-xl object-cover border shrink-0 ${theme.accentBorder}`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base text-gold-300 leading-tight">
                          {unit.name}
                        </h3>
                        <span className="rounded-full border border-gold-500/40 bg-obsidian-950 px-2 py-0.5 text-[10px] text-parchment-200 shrink-0">
                          Rang {unit.tier}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-parchment-200">
                        <span>PV {unit.hp}</span>
                        <span>Atq {unit.attack}</span>
                        <span>Déf {unit.defense}</span>
                        <span>Dég {unit.damageMin}-{unit.damageMax}</span>
                        <span>Vit {unit.speed}</span>
                        {unit.range > 1 && <span className="text-amber-300">Tir ({unit.range})</span>}
                        {unit.flying && <span className="text-sky-300">Vol</span>}
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <span
                          className={`text-xs font-semibold ${
                            stock > 0 ? 'text-emerald-300' : 'text-parchment-400'
                          }`}
                        >
                          Stock : {stock}
                        </span>
                        <span className="text-[10px] text-parchment-400">
                          (+{unit.growth}/sem.)
                        </span>
                      </div>
                      <CostPills cost={unit.cost} pool={chapter.resources} />
                    </div>
                  </div>

                  {!dwellingBuilt && stock === 0 ? (
                    <div className="rounded-lg border border-obsidian-600 bg-obsidian-950/60 px-3 py-2 text-xs text-parchment-400">
                      Construisez la demeure correspondante pour débloquer le recrutement.
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 flex-wrap border-t border-gold-500/15 pt-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={stock <= 0 || qty <= 1}
                          onClick={() => setQty(unitId, qty - 1)}
                          className="btn-obsidian rounded-lg h-9 w-9 flex items-center justify-center"
                          aria-label="Moins"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-8 text-center text-sm font-bold tabular-nums text-gold-300">
                          {qty}
                        </span>
                        <button
                          type="button"
                          disabled={stock <= 0 || qty >= stock}
                          onClick={() => setQty(unitId, qty + 1)}
                          className="btn-obsidian rounded-lg h-9 w-9 flex items-center justify-center"
                          aria-label="Plus"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={maxAfford <= 0}
                          onClick={() => setQty(unitId, Math.max(1, maxAfford))}
                          className="btn-obsidian rounded-lg px-2.5 h-9 text-[11px] font-semibold"
                        >
                          Max ({maxAfford})
                        </button>
                      </div>

                      <div className="flex items-center gap-2 ml-auto">
                        <CostPills cost={totalCost} pool={chapter.resources} />
                        <button
                          type="button"
                          disabled={!canRecruit}
                          onClick={() => {
                            const ok = recruitInTown(town.id, unitId, qty);
                            if (ok) soundEngine.playSfx('recruit');
                          }}
                          className="btn-ember rounded-lg px-4 h-10 text-xs font-display uppercase tracking-wider font-semibold"
                        >
                          Recruter
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {tab === 'garrison' && (
          <div className="space-y-5">
            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-display text-base text-gold-300">
                  Garnison de {town.name}
                </h2>
                <span className="text-xs text-parchment-400">
                  Touchez deux cases pour réorganiser
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {town.garrison.map((stack, idx) => {
                  const unit = stack ? getUnit(stack.unitId) : null;
                  const isSelected = selectedTownSlot === idx;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl p-2.5 flex flex-col gap-2 min-h-[118px] ${
                        stack && unit
                          ? `bg-obsidian-950/80 border ${
                              isSelected ? 'border-ember-400 ring-2 ring-ember-400/60' : 'border-gold-500/35'
                            }`
                          : 'border border-dashed border-gold-500/20 bg-obsidian-950/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleTownSlotClick(idx)}
                        className="flex-1 flex flex-col items-center justify-center text-center gap-1"
                      >
                        {stack && unit ? (
                          <>
                            <img
                              src={unit.portrait}
                              alt={unit.name}
                              className="h-12 w-12 rounded-lg object-cover border border-gold-500/50"
                            />
                            <div className="text-[11px] font-display text-gold-200 leading-tight line-clamp-1">
                              {unit.name}
                            </div>
                            <div className="text-xs font-bold text-parchment-100">×{stack.count}</div>
                          </>
                        ) : (
                          <span className="text-[10px] text-parchment-400/60">
                            {selectedTownSlot !== null ? 'Placer ici' : 'Vide'}
                          </span>
                        )}
                      </button>
                      {stack && visitingHero && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            transferUnitStack(town.id, 'town', idx, visitingHero.id);
                          }}
                          className="btn-gilded rounded-md py-1 text-[10px] font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <ArrowLeftRight className="h-3 w-3" /> Vers Héros
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              {visitingHero ? (
                <>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={getHeroDef(visitingHero.definitionId).portrait}
                        alt=""
                        className="h-10 w-10 rounded-full border border-gold-400 object-cover"
                      />
                      <div>
                        <h2 className="font-display text-base text-gold-300">
                          {getHeroDef(visitingHero.definitionId).name}
                        </h2>
                        <p className="text-[11px] text-emerald-300">En visite au bastion</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHeroSheetOpen(true)}
                      className="btn-obsidian rounded-lg px-3 py-2 text-xs"
                    >
                      Fiche complète
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {visitingHero.army.map((stack, idx) => {
                      const unit = stack ? getUnit(stack.unitId) : null;
                      return (
                        <div
                          key={idx}
                          className={`rounded-xl p-2.5 flex flex-col gap-2 min-h-[118px] ${
                            stack && unit
                              ? 'bg-obsidian-950/80 border border-emerald-500/40'
                              : 'border border-dashed border-gold-500/20 bg-obsidian-950/40'
                          }`}
                        >
                          <div className="flex-1 flex flex-col items-center justify-center text-center gap-1">
                            {stack && unit ? (
                              <>
                                <img
                                  src={unit.portrait}
                                  alt={unit.name}
                                  className="h-12 w-12 rounded-lg object-cover border border-emerald-400/50"
                                />
                                <div className="text-[11px] font-display text-gold-200 leading-tight line-clamp-1">
                                  {unit.name}
                                </div>
                                <div className="text-xs font-bold text-parchment-100">
                                  ×{stack.count}
                                </div>
                              </>
                            ) : (
                              <span className="text-[10px] text-parchment-400/60">Vide</span>
                            )}
                          </div>
                          {stack && (
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playSfx('click');
                                transferUnitStack(town.id, 'hero', idx, visitingHero.id);
                              }}
                              className="btn-obsidian rounded-md py-1 text-[10px] font-semibold inline-flex items-center justify-center gap-1"
                            >
                              <ArrowLeftRight className="h-3 w-3" /> Garnison
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="text-center py-4 space-y-3">
                  <p className="text-sm text-parchment-300">
                    {activeHero
                      ? `${getHeroDef(activeHero.definitionId).name} est trop éloigné(e) du bastion pour échanger des troupes.`
                      : 'Aucun héros présent aux portes de la citadelle.'}
                  </p>
                  {activeHero && (
                    <button
                      type="button"
                      onClick={() => setHeroSheetOpen(true)}
                      className="btn-obsidian rounded-xl px-4 py-2.5 text-xs font-display uppercase tracking-wider"
                    >
                      Gérer l&apos;armée du héros
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'guild' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base sm:text-lg text-gold-300 inline-flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-purple-400" />{' '}
                  {getFactionBuildingMeta(town.factionId, 'mage_guild_1').name.replace(/\s*I$/, '')}
                </h2>
                <span className="rounded-full border border-purple-400/50 bg-purple-950/60 px-2.5 py-0.5 text-[11px] text-purple-200 shrink-0">
                  Niveau {guildLevel} / 3
                </span>
              </div>

              {guildLevel === 0 ? (
                <p className="text-xs text-parchment-400 leading-relaxed">
                  Construisez la {getFactionBuildingMeta(town.factionId, 'mage_guild_1').name} dans
                  l&apos;onglet Bâtiments pour enseigner automatiquement de nouveaux sorts à vos héros
                  de passage.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {guildSpellIds.map((spellId) => {
                    const spell = getSpell(spellId);
                    return (
                      <div
                        key={spellId}
                        className="rounded-xl border border-purple-500/35 bg-obsidian-950/75 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm text-gold-200 inline-flex items-center gap-1.5">
                            <GameIcon name={spell.icon} className="h-4 w-4 text-ember-400 shrink-0" />
                            {spell.name}
                          </span>
                          <span className="text-[10px] rounded-full border border-sky-400/40 bg-sky-950/70 px-2 py-0.5 text-sky-200 shrink-0">
                            Cercle {spell.level} · {spell.manaCost} Mana
                          </span>
                        </div>
                        <p className="text-xs text-parchment-300 mt-1">{spell.description}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              <h2 className="font-display text-base sm:text-lg text-gold-300 inline-flex items-center gap-2">
                <MessageSquareQuote className="h-4 w-4 text-ember-400" /> Rumeurs ·{' '}
                {getFactionBuildingMeta(town.factionId, 'flame_tavern').name}
              </h2>
              <div className="space-y-2.5">
                {town.tavernRumors.length === 0 ? (
                  <p className="text-xs text-parchment-400 italic">
                    Les voyageurs restent silencieux pour le moment.
                  </p>
                ) : (
                  town.tavernRumors.map((rumor, idx) => (
                    <blockquote
                      key={idx}
                      className="rounded-xl border border-gold-500/25 bg-obsidian-950/65 p-3.5 text-xs sm:text-sm italic text-parchment-200 leading-relaxed"
                    >
                      {rumor.startsWith('«') ? rumor : `« ${rumor} »`}
                    </blockquote>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
