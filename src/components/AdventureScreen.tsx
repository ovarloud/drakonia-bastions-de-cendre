import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  Map as MapIcon,
  Menu,
  Minus,
  Pickaxe,
  Plus,
  Save,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trees,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ARTIFACTS,
  getFaction,
  getFactionBuildingMeta,
  getHeroDef,
  getUnit,
  HERO_DEFINITIONS,
  RESOURCE_LABELS,
} from '../data';
import { BASE_TOWN_GOLD_INCOME, computeDailyIncome, getTownWallLevel } from '../engine/townLogic';
import { computeEffectiveStats, countTotalArmyPower } from '../engine/heroLogic';
import { isTerrainWalkable } from '../engine/adventureMap';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { GameIcon } from './GameIcon';
import type {
  FactionId,
  HeroState,
  MapObject,
  OwnerId,
  Rarity,
  TerrainType,
  TownState,
  UnitStack,
} from '../types/game';

const TILE_SIZE = 56;
const MIN_ZOOM = 0.52;
const MAX_ZOOM = 1.75;

const SECONDARY_RESOURCE_META = [
  { key: 'wood' as const, icon: Trees, color: 'text-amber-500' },
  { key: 'ore' as const, icon: Pickaxe, color: 'text-slate-300' },
  { key: 'crystals' as const, icon: Gem, color: 'text-fuchsia-400' },
];

const RARITY_GLOW: Record<Rarity, { ring: string; beam: string; fill: string }> = {
  common: { ring: '#d6d3d1', beam: 'rgba(214,211,209,0.22)', fill: '#57534e' },
  rare: { ring: '#60a5fa', beam: 'rgba(96,165,250,0.34)', fill: '#1d4ed8' },
  epic: { ring: '#c084fc', beam: 'rgba(192,132,252,0.42)', fill: '#7e22ce' },
  legendary: { ring: '#fcd34d', beam: 'rgba(252,211,77,0.5)', fill: '#b45309' },
};

const MINIMAP_TERRAIN_COLORS: Record<TerrainType, string> = {
  ash_plain: '#3d3339',
  obsidian_road: '#9d8154',
  lava: '#e85d26',
  mountain: '#625468',
  volcanic_ridge: '#63282a',
  scorched_forest: '#30231c',
  ruins_ground: '#54473d',
};

const OBJECT_TYPE_LABELS: Record<MapObject['type'], string> = {
  town: 'Bastion',
  mine: 'Mine',
  chest: 'Trésor',
  shrine: 'Sanctuaire',
  guard: 'Garde hostile',
  dungeon: 'Donjon',
  prison: 'Prison scellée',
  runic_stele: 'Stèle runique',
  forge_altar: 'Autel de Forge',
  artifact_pickup: 'Relique',
};

type InspectedTarget =
  | { kind: 'hero'; id: string }
  | { kind: 'town'; id: string }
  | { kind: 'object'; id: string };

function getThreatRating(playerPower: number, enemyPower: number): {
  label: string;
  className: string;
} {
  if (enemyPower <= 0) {
    return {
      label: 'Sans défense',
      className: 'border-emerald-400/60 bg-emerald-950/80 text-emerald-300',
    };
  }
  const ratio = enemyPower / Math.max(1, playerPower);
  if (ratio < 0.65) {
    return {
      label: 'Faible',
      className: 'border-emerald-400/60 bg-emerald-950/80 text-emerald-300',
    };
  }
  if (ratio <= 1.15) {
    return {
      label: 'Équilibré',
      className: 'border-amber-400/60 bg-amber-950/80 text-amber-200',
    };
  }
  if (ratio <= 1.65) {
    return {
      label: 'Redoutable',
      className: 'border-orange-400/65 bg-orange-950/80 text-orange-200',
    };
  }
  return {
    label: 'Mortel',
    className: 'border-crimson-500/75 bg-crimson-900/90 text-red-200',
  };
}

function getWallTowerLabel(wallLevel: 0 | 1 | 2 | 3): string {
  if (wallLevel === 0) return 'Aucune muraille';
  if (wallLevel === 1) return 'Remparts Niv. 1 (muraille simple)';
  if (wallLevel === 2) return 'Citadelle Niv. 2 (1 tour de tir)';
  return 'Donjon Niv. 3 (2 tours de feu)';
}

function renderRoadTileSvg(
  x: number,
  y: number,
  terrain: TerrainType[][],
  width: number,
  height: number,
) {
  const isRoad = (tx: number, ty: number) =>
    tx >= 0 && ty >= 0 && tx < width && ty < height && terrain[ty]?.[tx] === 'obsidian_road';
  const n = isRoad(x, y - 1);
  const s = isRoad(x, y + 1);
  const e = isRoad(x + 1, y);
  const w = isRoad(x - 1, y);
  const count = (n ? 1 : 0) + (s ? 1 : 0) + (e ? 1 : 0) + (w ? 1 : 0);

  return (
    <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full pointer-events-none">
      {/* Outer gilded edge trim */}
      {n && <rect x="15" y="0" width="26" height="29" fill="#9c7838" opacity="0.52" />}
      {s && <rect x="15" y="27" width="26" height="29" fill="#9c7838" opacity="0.52" />}
      {w && <rect x="0" y="15" width="29" height="26" fill="#9c7838" opacity="0.52" />}
      {e && <rect x="27" y="15" width="29" height="26" fill="#9c7838" opacity="0.52" />}
      <circle cx="28" cy="28" r="13.5" fill="#9c7838" opacity="0.52" />

      {/* Inner carved obsidian stone bed */}
      {n && <rect x="18" y="0" width="20" height="29" fill="#463d44" />}
      {s && <rect x="18" y="27" width="20" height="29" fill="#463d44" />}
      {w && <rect x="0" y="18" width="29" height="20" fill="#463d44" />}
      {e && <rect x="27" y="18" width="29" height="20" fill="#463d44" />}
      <circle cx="28" cy="28" r="11" fill="#4d424b" />

      {/* Subtle cobble paver flagstones */}
      {n && (
        <>
          <rect x="21" y="4" width="6" height="5" rx="1" fill="#5e525c" opacity="0.7" />
          <rect x="29" y="10" width="6" height="5" rx="1" fill="#5a4e57" opacity="0.65" />
        </>
      )}
      {s && (
        <>
          <rect x="29" y="46" width="6" height="5" rx="1" fill="#5e525c" opacity="0.7" />
          <rect x="21" y="39" width="6" height="5" rx="1" fill="#5a4e57" opacity="0.65" />
        </>
      )}
      {w && (
        <>
          <rect x="5" y="21" width="6" height="6" rx="1" fill="#5e525c" opacity="0.7" />
          <rect x="12" y="29" width="5" height="6" rx="1" fill="#584c56" opacity="0.65" />
        </>
      )}
      {e && (
        <>
          <rect x="44" y="29" width="6" height="6" rx="1" fill="#5e525c" opacity="0.7" />
          <rect x="38" y="21" width="5" height="6" rx="1" fill="#584c56" opacity="0.65" />
        </>
      )}

      {/* Gold inlaid dashed seam */}
      {n && <line x1="28" y1="0" x2="28" y2="28" stroke="#d4a853" strokeWidth="1" strokeDasharray="3 5" opacity="0.32" />}
      {s && <line x1="28" y1="28" x2="28" y2="56" stroke="#d4a853" strokeWidth="1" strokeDasharray="3 5" opacity="0.32" />}
      {w && <line x1="0" y1="28" x2="28" y2="28" stroke="#d4a853" strokeWidth="1" strokeDasharray="3 5" opacity="0.32" />}
      {e && <line x1="28" y1="28" x2="56" y2="28" stroke="#d4a853" strokeWidth="1" strokeDasharray="3 5" opacity="0.32" />}

      {/* Crossroads ornament */}
      {count >= 3 && (
        <polygon points="28,22 34,28 28,34 22,28" fill="#d4a853" opacity="0.35" stroke="#f8e3a8" strokeWidth="0.6" />
      )}
    </svg>
  );
}

function renderTerrainDecor(
  terrainType: TerrainType,
  x: number,
  y: number,
  terrainGrid: TerrainType[][],
  width: number,
  height: number,
) {
  if (terrainType === 'obsidian_road') {
    return renderRoadTileSvg(x, y, terrainGrid, width, height);
  }
  const seed = (x * 73 + y * 137) % 19;

  switch (terrainType) {
    case 'mountain':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full pointer-events-none">
          <ellipse cx="28" cy="49" rx="22" ry="5" fill="#0d0a10" opacity="0.55" />
          <polygon points="6,48 22,12 38,48" fill="#3a303d" stroke="#75657d" strokeWidth="1" />
          <polygon points="22,12 38,48 23,48" fill="#231c26" opacity="0.72" />
          <polygon points="21,49 36,18 52,49" fill="#2f2734" stroke="#64556b" strokeWidth="1" />
          <polygon points="36,18 52,49 37,49" fill="#1d1720" opacity="0.75" />
          <polygon points="22,12 27,23 22,20 17,24" fill="#dfd1b7" opacity="0.34" />
          <polygon points="36,18 40,26 36,24 33,27" fill="#dfd1b7" opacity="0.22" />
        </svg>
      );
    case 'volcanic_ridge':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full pointer-events-none">
          <ellipse cx="28" cy="50" rx="24" ry="5" fill="#1c0806" opacity="0.65" />
          <polygon points="4,50 21,10 38,50" fill="#2f1719" stroke="#8a3228" strokeWidth="1" />
          <polygon points="21,10 38,50 22,50" fill="#1c0d0f" opacity="0.7" />
          <polygon points="24,50 39,16 54,50" fill="#251113" stroke="#6d231e" strokeWidth="1" />
          <path d="M21 12 L25 24 L20 34 L24 44" stroke="#ff8b3d" strokeWidth="1.6" fill="none" opacity="0.82" />
          <path d="M39 18 L36 30 L41 42" stroke="#e85d26" strokeWidth="1.2" fill="none" opacity="0.68" />
          <circle cx="19" cy="14" r="1.4" fill="#fcd34d" opacity="0.75" />
          <circle cx="34" cy="22" r="1" fill="#ff8b3d" opacity="0.65" />
        </svg>
      );
    case 'scorched_forest':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full pointer-events-none">
          <ellipse cx="28" cy="44" rx="20" ry="6" fill="#0d0808" opacity="0.45" />
          {/* Left charred pine */}
          <path d="M15 44 L15 24 M15 24 L9 32 M15 24 L21 32 M15 30 L8 38 M15 30 L22 38" stroke="#5d3f32" strokeWidth="1.8" strokeLinecap="round" />
          {/* Back-mid charred pine */}
          <path d="M28 38 L28 19 M28 19 L22 27 M28 19 L34 27 M28 25 L21 33 M28 25 L35 33" stroke="#3c261f" strokeWidth="1.7" strokeLinecap="round" />
          {/* Right charred pine */}
          <path d="M41 45 L41 26 M41 26 L35 34 M41 26 L47 34 M41 32 L34 40 M41 32 L48 40" stroke="#4d3228" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="24" cy="17" r="1.3" fill="#ff8b3d" opacity="0.7" />
          <circle cx="36" cy="22" r="1" fill="#fcd34d" opacity="0.5" />
        </svg>
      );
    case 'lava':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-80 pointer-events-none">
          <path d="M0 16 Q16 8 30 20 T56 14" stroke="#ffd27d" strokeWidth="2" fill="none" opacity="0.72" />
          <path d="M0 32 Q18 22 34 36 T56 28" stroke="#ff8b3d" strokeWidth="1.6" fill="none" opacity="0.65" />
          <path d="M0 46 Q20 38 38 50 T56 44" stroke="#fde68a" strokeWidth="1.1" fill="none" opacity="0.45" />
        </svg>
      );
    case 'ruins_ground':
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-60 pointer-events-none">
          <rect x="7" y="12" width="16" height="8" rx="1" fill="#524645" stroke="#d4a853" strokeWidth="0.9" opacity="0.75" />
          <rect x="29" y="34" width="18" height="9" rx="1" fill="#463c3e" stroke="#a87f32" strokeWidth="0.9" opacity="0.7" />
          <line x1="12" y1="38" x2="22" y2="33" stroke="#d4a853" strokeWidth="1.4" opacity="0.45" />
          <circle cx="39" cy="18" r="3" fill="none" stroke="#a87f32" strokeWidth="1" opacity="0.55" />
        </svg>
      );
    case 'ash_plain':
    default:
      if (seed > 11) return null;
      return (
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full opacity-35 pointer-events-none">
          <circle cx={10 + (seed * 3) % 34} cy={14 + (seed * 5) % 28} r="1.4" fill="#8b7d82" />
          <circle cx={18 + (seed * 7) % 30} cy={22 + (seed * 4) % 24} r="0.9" fill="#d4a853" opacity="0.5" />
          {seed % 3 === 0 && (
            <path d="M12 42 L20 39 L27 43" stroke="#5a4f55" strokeWidth="0.9" fill="none" />
          )}
        </svg>
      );
  }
}

function renderLavaBorders(
  x: number,
  y: number,
  terrain: TerrainType[][],
  width: number,
  height: number,
) {
  const isLava = (tx: number, ty: number) =>
    tx >= 0 && ty >= 0 && tx < width && ty < height && terrain[ty]?.[tx] === 'lava';
  const n = isLava(x, y - 1);
  const s = isLava(x, y + 1);
  const e = isLava(x + 1, y);
  const w = isLava(x - 1, y);
  if (!n && !s && !e && !w) return null;

  return (
    <div className="absolute inset-0 pointer-events-none animate-pulse">
      {n && (
        <div
          className="absolute top-0 left-0 right-0 h-2.5"
          style={{ background: 'linear-gradient(180deg, rgba(255,139,61,0.58) 0%, transparent 100%)' }}
        />
      )}
      {s && (
        <div
          className="absolute bottom-0 left-0 right-0 h-2.5"
          style={{ background: 'linear-gradient(0deg, rgba(255,139,61,0.58) 0%, transparent 100%)' }}
        />
      )}
      {w && (
        <div
          className="absolute top-0 bottom-0 left-0 w-2.5"
          style={{ background: 'linear-gradient(90deg, rgba(255,139,61,0.58) 0%, transparent 100%)' }}
        />
      )}
      {e && (
        <div
          className="absolute top-0 bottom-0 right-0 w-2.5"
          style={{ background: 'linear-gradient(270deg, rgba(255,139,61,0.58) 0%, transparent 100%)' }}
        />
      )}
    </div>
  );
}

function CitadelMiniature({
  factionId,
  owner,
  wallLevel,
}: {
  factionId: FactionId;
  owner: OwnerId;
  wallLevel: 0 | 1 | 2 | 3;
}) {
  const isPlayer = owner === 'player';
  const pennant = isPlayer ? '#fbbf24' : owner === 'enemy' ? '#ef4444' : '#a8a29e';

  const palette = useMemo(() => {
    switch (factionId) {
      case 'obsidian_legion':
        return { wall: '#2a2238', tower: '#3b2e52', roof: '#6d28d9', trim: '#c4b5fd', glow: '#a78bfa' };
      case 'goblinoid':
        return { wall: '#3c2e24', tower: '#523b2a', roof: '#65a30d', trim: '#bef264', glow: '#f97316' };
      case 'infernal':
        return { wall: '#3a1219', tower: '#4e1520', roof: '#be123c', trim: '#fda4af', glow: '#fb7185' };
      case 'draconic':
      default:
        return { wall: '#2f242c', tower: '#42313b', roof: '#b83c14', trim: '#f3d284', glow: '#ff8b3d' };
    }
  }, [factionId]);

  return (
    <svg viewBox="0 -4 72 68" className="h-[60px] w-[66px] drop-shadow-[0_6px_10px_rgba(0,0,0,0.88)]">
      {/* Ground aura */}
      <ellipse
        cx="36"
        cy="56"
        rx="29"
        ry="7"
        fill={isPlayer ? 'rgba(245,158,11,0.34)' : 'rgba(220,38,38,0.34)'}
        className="animate-faction-aura"
      />

      {/* Wall Level 1+: Outer crenellated skirt */}
      {wallLevel >= 1 && (
        <g>
          <path
            d="M10 53 L10 42 L15 42 L15 45 L21 45 L21 42 L27 42 L27 45 L45 45 L45 42 L51 42 L51 45 L57 45 L57 42 L62 42 L62 53 Z"
            fill={palette.wall}
            stroke={palette.trim}
            strokeWidth="1"
          />
        </g>
      )}

      {/* Wall Level 2+: Flank defense towers */}
      {wallLevel >= 2 && (
        <g>
          <rect x="6" y="29" width="11" height="25" fill={palette.tower} stroke={palette.trim} strokeWidth="0.9" />
          <polygon points="4,29 11.5,19 19,29" fill={palette.roof} stroke={palette.trim} strokeWidth="0.8" />
          <rect x="55" y="29" width="11" height="25" fill={palette.tower} stroke={palette.trim} strokeWidth="0.9" />
          <polygon points="53,29 60.5,19 68,29" fill={palette.roof} stroke={palette.trim} strokeWidth="0.8" />
        </g>
      )}

      {/* Faction-specific central keep silhouette */}
      {factionId === 'infernal' ? (
        <g>
          {/* Curved demonic horns */}
          <path d="M22 25 Q12 14 19 6 Q20 14 27 21" fill="#1d090e" stroke={palette.trim} strokeWidth="1" />
          <path d="M50 25 Q60 14 53 6 Q52 14 45 21" fill="#1d090e" stroke={palette.trim} strokeWidth="1" />
          <rect x="20" y="22" width="32" height="33" rx="2" fill={palette.tower} stroke={palette.trim} strokeWidth="1.2" />
          <polygon points="18,22 36,6 54,22" fill={palette.roof} stroke={palette.trim} strokeWidth="1" />
        </g>
      ) : factionId === 'obsidian_legion' ? (
        <g>
          <polygon points="19,55 24,18 30,55" fill={palette.tower} stroke={palette.trim} strokeWidth="1" />
          <polygon points="42,55 48,18 53,55" fill={palette.tower} stroke={palette.trim} strokeWidth="1" />
          <rect x="23" y="24" width="26" height="31" fill={palette.wall} stroke={palette.trim} strokeWidth="1.2" />
          <polygon points="27,24 36,5 45,24" fill={palette.roof} stroke={palette.trim} strokeWidth="1.1" />
        </g>
      ) : factionId === 'goblinoid' ? (
        <g>
          <rect x="19" y="26" width="34" height="29" rx="1" fill={palette.tower} stroke={palette.trim} strokeWidth="1.1" />
          <polygon points="15,27 27,16 36,22 45,14 57,27" fill={palette.roof} stroke={palette.trim} strokeWidth="1.1" />
          <path d="M22 14 L26 24 M50 12 L46 24" stroke="#d6d3d1" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          {/* Draconic twin spires & sovereign keep */}
          <rect x="18" y="26" width="9" height="29" fill={palette.tower} stroke={palette.trim} strokeWidth="1" />
          <polygon points="16,26 22.5,12 29,26" fill={palette.roof} stroke={palette.trim} strokeWidth="0.9" />
          <rect x="45" y="26" width="9" height="29" fill={palette.tower} stroke={palette.trim} strokeWidth="1" />
          <polygon points="43,26 49.5,12 56,26" fill={palette.roof} stroke={palette.trim} strokeWidth="0.9" />
          <rect x="25" y="20" width="22" height="35" fill={palette.wall} stroke={palette.trim} strokeWidth="1.2" />
          <polygon points="23,20 36,4 49,20" fill={palette.roof} stroke={palette.trim} strokeWidth="1.1" />
        </g>
      )}

      {/* Glowing archway gate */}
      <path d="M30 55 L30 43 Q36 37 42 43 L42 55 Z" fill="#0b090c" stroke={palette.trim} strokeWidth="1.2" />
      <circle cx="36" cy="48" r="2.2" fill={palette.glow} opacity="0.8" />

      {/* Wall Level 3: Lit flank braziers & pinnacle trim */}
      {wallLevel >= 3 && (
        <g>
          <circle cx="11.5" cy="17.5" r="2.8" fill={palette.glow} />
          <circle cx="60.5" cy="17.5" r="2.8" fill={palette.glow} />
          <circle cx="36" cy="30" r="3" fill={palette.glow} opacity="0.85" />
        </g>
      )}

      {/* Pennant Banner */}
      <line x1="36" y1="6" x2="36" y2="-2" stroke="#f8e3a8" strokeWidth="1.4" />
      <polygon points="36,0 47,3.5 36,7" fill={pennant} stroke="#0b090c" strokeWidth="0.6" />
    </svg>
  );
}

function renderMapObjectVisual(obj: MapObject) {
  switch (obj.type) {
    case 'chest':
      return (
        <div className="relative flex items-center justify-center animate-beacon">
          <svg viewBox="0 0 48 48" className="h-11 w-11 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]">
            <ellipse cx="24" cy="40" rx="16" ry="4" fill="rgba(251,191,36,0.35)" />
            {/* Spilling gold coins */}
            <circle cx="13" cy="36" r="3" fill="#fbbf24" stroke="#78350f" strokeWidth="0.8" />
            <circle cx="34" cy="37" r="3.2" fill="#f59e0b" stroke="#78350f" strokeWidth="0.8" />
            <circle cx="18" cy="38" r="2.6" fill="#fde68a" stroke="#78350f" strokeWidth="0.7" />
            {/* Chest body */}
            <rect x="9" y="20" width="30" height="17" rx="3" fill="#6b3410" stroke="#f3d284" strokeWidth="1.8" />
            {/* Chest arched lid */}
            <path d="M9 21 Q24 10 39 21 Z" fill="#8b4513" stroke="#f3d284" strokeWidth="1.8" />
            {/* Gold straps & clasp */}
            <rect x="15" y="16" width="3.5" height="21" fill="#d4a853" opacity="0.9" />
            <rect x="29.5" y="16" width="3.5" height="21" fill="#d4a853" opacity="0.9" />
            <rect x="21" y="22" width="6" height="7" rx="1.2" fill="#fde68a" stroke="#78350f" strokeWidth="1" />
          </svg>
          <Sparkles className="absolute -top-0.5 right-0.5 h-3.5 w-3.5 text-amber-200 animate-chest-glint" />
        </div>
      );

    case 'artifact_pickup': {
      const art = obj.rewardArtifactId ? ARTIFACTS[obj.rewardArtifactId] : null;
      const glow = RARITY_GLOW[art?.rarity ?? 'rare'];
      return (
        <div className="relative flex flex-col items-center justify-center animate-beacon">
          {/* Vertical radiant light shaft */}
          <div
            className="pointer-events-none absolute bottom-2 w-8 h-12 rounded-full blur-[3px]"
            style={{ background: `linear-gradient(0deg, ${glow.beam} 0%, transparent 100%)` }}
          />
          <div
            className="relative h-9 w-9 rounded-xl border-2 flex items-center justify-center overflow-hidden shadow-obsidian"
            style={{
              borderColor: glow.ring,
              backgroundColor: 'rgba(18,14,21,0.92)',
              boxShadow: `0 0 18px ${glow.beam}`,
            }}
          >
            {art?.art ? (
              <img src={art.art} alt={art.name} className="h-full w-full object-cover" />
            ) : (
              <GameIcon name={art?.icon ?? 'sparkles'} className="h-5 w-5 text-amber-200" />
            )}
          </div>
          <span
            className="mt-0.5 h-1.5 w-8 rounded-full border border-white/25"
            style={{ backgroundColor: glow.fill }}
          />
        </div>
      );
    }

    case 'mine': {
      const flagColor =
        obj.owner === 'player' ? '#34d399' : obj.owner === 'enemy' ? '#ef4444' : '#a8a29e';
      const cartGlow =
        obj.mineResource === 'gold'
          ? '#fbbf24'
          : obj.mineResource === 'crystals'
            ? '#e879f9'
            : obj.mineResource === 'wood'
              ? '#d97706'
              : '#cbd5e1';
      return (
        <div className="relative flex items-center justify-center">
          <svg viewBox="0 0 50 48" className="h-11 w-11 drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)]">
            {/* Ownership flag */}
            <line x1="40" y1="6" x2="40" y2="26" stroke="#f8e3a8" strokeWidth="1.6" />
            <polygon points="40,7 49,11 40,15" fill={flagColor} stroke="#0b090c" strokeWidth="0.7" />
            {/* Stone cavern arch */}
            <path d="M5 42 L10 18 L24 12 L37 19 L41 42 Z" fill="#3a323b" stroke="#6f6070" strokeWidth="1.2" />
            <path d="M13 42 L13 26 Q24 18 33 26 L33 42 Z" fill="#0d0a0f" stroke="#a87f32" strokeWidth="1.6" />
            {/* Glowing ore cart / crystal vein */}
            <rect x="17" y="33" width="12" height="7" rx="1.5" fill="#4b3e36" stroke="#d4a853" strokeWidth="1" />
            <circle cx="20" cy="31" r="2.8" fill={cartGlow} />
            <circle cx="25" cy="30" r="3" fill={cartGlow} />
            <circle cx="28" cy="32" r="2.3" fill={cartGlow} opacity="0.85" />
          </svg>
        </div>
      );
    }

    case 'guard': {
      const lead = obj.guardArmy?.[0];
      const leadUnit = lead ? getUnit(lead.unitId) : null;
      const totalCount = obj.guardArmy?.reduce((acc, s) => acc + s.count, 0) ?? 0;
      return (
        <div className="relative flex items-center justify-center">
          <div className="h-10 w-10 rounded-full overflow-hidden border-2 border-crimson-500 bg-obsidian-950 shadow-[0_0_16px_rgba(199,44,54,0.68)] ring-1 ring-amber-400/50">
            {leadUnit ? (
              <img src={leadUnit.portrait} alt={obj.name} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full flex items-center justify-center">
                <Swords className="h-5 w-5 text-red-300" />
              </div>
            )}
          </div>
          {totalCount > 0 && (
            <span className="absolute -bottom-1 -right-1 rounded-full border border-red-300 bg-crimson-900 px-1.5 py-0 text-[9px] font-extrabold text-red-100 tabular-nums shadow">
              ×{totalCount}
            </span>
          )}
          {obj.isBoss && (
            <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full border border-amber-300 bg-crimson-900 px-1.5 text-[8px] font-bold text-amber-200 tracking-wider">
              BOSS
            </span>
          )}
        </div>
      );
    }

    case 'dungeon':
      return (
        <div className="relative flex items-center justify-center">
          <svg viewBox="0 0 50 50" className={`h-11 w-11 drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)] ${obj.cleared ? 'opacity-50 grayscale' : ''}`}>
            <path d="M8 46 L8 20 Q25 2 42 20 L42 46 Z" fill="#23161e" stroke={obj.cleared ? '#57534e' : '#c72c36'} strokeWidth="2" />
            <path d="M14 46 L14 24 Q25 10 36 24 L36 46 Z" fill="#0b0609" stroke={obj.cleared ? '#44403c' : '#ff8b3d'} strokeWidth="1.2" />
          </svg>
          <Skull className={`absolute top-3.5 h-5 w-5 ${obj.cleared ? 'text-stone-400' : 'text-red-300 animate-pulse'}`} />
          {obj.isBoss && !obj.cleared && (
            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded-full border border-amber-300 bg-crimson-900 px-1.5 py-0 text-[8px] font-extrabold text-amber-200 shadow animate-pulse">
              BOSS
            </span>
          )}
        </div>
      );

    case 'prison': {
      const heroDef = obj.unlocksHeroId ? HERO_DEFINITIONS[obj.unlocksHeroId] : null;
      return (
        <div className={`relative flex items-center justify-center ${obj.cleared ? 'opacity-55' : 'animate-beacon'}`}>
          <div className="relative h-10 w-10 rounded-xl overflow-hidden border-2 border-amber-300 bg-obsidian-950 shadow-[0_0_18px_rgba(252,211,77,0.72)]">
            {heroDef ? (
              <img
                src={heroDef.portrait}
                alt={heroDef.name}
                className={`h-full w-full object-cover ${obj.cleared ? 'grayscale' : ''}`}
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center">
                <Crown className="h-5 w-5 text-amber-300" />
              </div>
            )}
            {!obj.cleared && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(90deg, transparent 0px, transparent 6px, rgba(248,227,168,0.68) 6px, rgba(248,227,168,0.68) 8px)',
                }}
              />
            )}
          </div>
          <span className="absolute -top-1.5 -right-1.5 rounded-full border border-amber-300 bg-amber-950 px-1 text-[9px] font-bold text-amber-200">
            {obj.cleared ? '✓' : '★'}
          </span>
        </div>
      );
    }

    case 'runic_stele':
      return (
        <div className="relative flex items-center justify-center">
          <svg viewBox="0 0 40 50" className="h-11 w-9 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]">
            <ellipse cx="20" cy="45" rx="12" ry="3.5" fill={obj.visited ? 'rgba(56,189,248,0.4)' : 'rgba(251,191,36,0.32)'} />
            <polygon points="11,44 13,12 20,4 27,12 29,44" fill="#1e1b26" stroke={obj.visited ? '#67e8f9' : '#f59e0b'} strokeWidth="1.6" />
            <path d="M20 12 L20 38 M16 20 L24 20 M16 28 L24 28" stroke={obj.visited ? '#67e8f9' : '#fcd34d'} strokeWidth="1.5" opacity="0.9" />
          </svg>
          {obj.steleIndex && (
            <span className="absolute -top-1 -right-1 rounded-full border border-cyan-300 bg-obsidian-950 px-1 text-[9px] font-bold text-cyan-200">
              {obj.steleIndex}
            </span>
          )}
        </div>
      );

    case 'forge_altar':
      return (
        <div className={`relative flex items-center justify-center ${obj.visited ? 'opacity-75' : ''}`}>
          <div className="h-10 w-10 rounded-xl border-2 border-ember-400 bg-gradient-to-b from-orange-900/95 to-obsidian-950 flex items-center justify-center shadow-[0_0_16px_rgba(255,139,61,0.68)]">
            <Anvil className="h-5 w-5 text-amber-300" />
          </div>
          {obj.visited && (
            <span className="absolute -top-1 -right-1 rounded-full border border-emerald-400 bg-emerald-950 px-1 text-[9px] text-emerald-300">
              ✓
            </span>
          )}
        </div>
      );

    case 'shrine':
    default:
      return (
        <div className={`relative flex items-center justify-center ${obj.visited ? 'opacity-65' : 'animate-beacon'}`}>
          <div className="h-10 w-10 rounded-full border-2 border-purple-400 bg-gradient-to-b from-purple-900/90 to-obsidian-950 flex items-center justify-center shadow-[0_0_16px_rgba(192,132,252,0.6)]">
            <Sparkles className="h-5 w-5 text-purple-200" />
          </div>
          {obj.visited && (
            <span className="absolute -top-1 -right-1 rounded-full border border-purple-300 bg-obsidian-950 px-1 text-[9px] text-purple-200">
              ✓
            </span>
          )}
        </div>
      );
  }
}

function ArmyBreakdown({ army }: { army: (UnitStack | null)[] }) {
  const stacks = army.filter((s): s is UnitStack => Boolean(s && s.count > 0));
  if (stacks.length === 0) {
    return <p className="text-[11px] italic text-parchment-400">Aucune garnison</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {stacks.map((stack, i) => {
        const unit = getUnit(stack.unitId);
        return (
          <div
            key={`${stack.unitId}_${i}`}
            className="flex items-center gap-1.5 rounded-lg border border-gold-500/20 bg-obsidian-950/75 px-1.5 py-1 min-w-0"
          >
            <img
              src={unit.portrait}
              alt={unit.name}
              className="h-6 w-6 rounded object-cover border border-gold-500/40 shrink-0"
            />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[10px] text-parchment-200 truncate">{unit.name}</div>
              <div className="text-[10px] font-bold text-gold-300 tabular-nums">×{stack.count}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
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
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState<InspectedTarget | null>(null);
  const [mobileMinimapOpen, setMobileMinimapOpen] = useState(false);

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
  const activeHeroPower = useMemo(
    () => (activeHero ? countTotalArmyPower(activeHero.army) : 0),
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

  // Draw structured minimap on canvas whenever chapter/pan/zoom/mobile toggle changes
  useEffect(() => {
    if (!chapter) return;
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cellW = w / chapter.width;
    const cellH = h / chapter.height;

    ctx.fillStyle = '#09070b';
    ctx.fillRect(0, 0, w, h);

    // Terrain
    for (let y = 0; y < chapter.height; y++) {
      for (let x = 0; x < chapter.width; x++) {
        if (!(chapter.revealed[y]?.[x] ?? false)) continue;
        const t = chapter.terrain[y][x];
        ctx.fillStyle = MINIMAP_TERRAIN_COLORS[t] ?? '#3b3238';
        ctx.fillRect(Math.floor(x * cellW), Math.floor(y * cellH), Math.ceil(cellW), Math.ceil(cellH));
      }
    }

    // Objects (treasures, dungeons, steles, prisons)
    for (const obj of chapter.objects) {
      if (obj.type === 'town') continue;
      if (obj.cleared && (obj.type === 'chest' || obj.type === 'guard' || obj.type === 'artifact_pickup')) continue;
      if (!(chapter.revealed[obj.y]?.[obj.x] ?? false)) continue;
      if (obj.type === 'chest' || obj.type === 'artifact_pickup' || obj.type === 'prison') {
        ctx.fillStyle = '#fcd34d';
      } else if (obj.type === 'dungeon' || obj.type === 'guard') {
        ctx.fillStyle = obj.isBoss ? '#fb7185' : '#ef4444';
      } else if (obj.type === 'runic_stele') {
        ctx.fillStyle = '#38bdf8';
      } else if (obj.type === 'mine') {
        ctx.fillStyle = obj.owner === 'player' ? '#34d399' : '#d6d3d1';
      } else {
        ctx.fillStyle = '#c084fc';
      }
      ctx.beginPath();
      ctx.arc((obj.x + 0.5) * cellW, (obj.y + 0.5) * cellH, Math.max(1.8, cellW * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }

    // Towns
    for (const town of chapter.towns) {
      if (!(chapter.revealed[town.y]?.[town.x] ?? false) && town.owner !== 'player') continue;
      ctx.fillStyle = town.owner === 'player' ? '#f8e3a8' : '#ef4444';
      const s = Math.max(4.5, cellW * 0.9);
      ctx.fillRect((town.x + 0.5) * cellW - s / 2, (town.y + 0.5) * cellH - s / 2, s, s);
      ctx.strokeStyle = '#0b090c';
      ctx.lineWidth = 1;
      ctx.strokeRect((town.x + 0.5) * cellW - s / 2, (town.y + 0.5) * cellH - s / 2, s, s);
    }

    // Heroes
    for (const hero of chapter.heroes) {
      if (hero.defeated) continue;
      if (!(chapter.revealed[hero.y]?.[hero.x] ?? false) && hero.owner !== 'player') continue;
      ctx.fillStyle = hero.owner === 'player' ? '#34d399' : '#f43f5e';
      ctx.beginPath();
      ctx.arc((hero.x + 0.5) * cellW, (hero.y + 0.5) * cellH, Math.max(2.6, cellW * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = hero.id === chapter.activeHeroId ? 1.4 : 0.7;
      ctx.stroke();
    }

    // Viewport rectangle
    const el = viewportRef.current;
    if (el) {
      const rx = (-pan.x / zoom / (chapter.width * TILE_SIZE)) * w;
      const ry = (-pan.y / zoom / (chapter.height * TILE_SIZE)) * h;
      const rw = (el.clientWidth / zoom / (chapter.width * TILE_SIZE)) * w;
      const rh = (el.clientHeight / zoom / (chapter.height * TILE_SIZE)) * h;
      ctx.strokeStyle = 'rgba(248, 227, 168, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(rx, ry, rw, rh);
    }
  }, [chapter, pan, zoom, mobileMinimapOpen]);

  // Fallback inspection from pendingPath (for mobile/touch & keyboard)
  const inspectedTarget = useMemo<InspectedTarget | null>(() => {
    if (hovered) return hovered;
    if (!chapter?.pendingPath) return null;
    const { targetX: tx, targetY: ty } = chapter.pendingPath;
    const enemyHero = chapter.heroes.find(
      (h) => !h.defeated && h.owner === 'enemy' && h.x === tx && h.y === ty && (chapter.revealed[ty]?.[tx] ?? false),
    );
    if (enemyHero) return { kind: 'hero', id: enemyHero.id };
    const town = chapter.towns.find(
      (t) => t.x === tx && t.y === ty && ((chapter.revealed[ty]?.[tx] ?? false) || t.owner === 'player'),
    );
    if (town) return { kind: 'town', id: town.id };
    const obj = chapter.objects.find(
      (o) =>
        o.type !== 'town' &&
        o.x === tx &&
        o.y === ty &&
        !(o.cleared && (o.type === 'chest' || o.type === 'guard' || o.type === 'artifact_pickup')) &&
        (chapter.revealed[ty]?.[tx] ?? false),
    );
    if (obj) return { kind: 'object', id: obj.id };
    return null;
  }, [hovered, chapter]);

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

    const clickedHero = chapter.heroes.find(
      (h) => h.owner === 'player' && !h.defeated && h.x === x && h.y === y,
    );
    if (clickedHero && clickedHero.id !== chapter.activeHeroId) {
      soundEngine.playSfx('click');
      selectHero(clickedHero.id);
      return;
    }

    const clickedTown = chapter.towns.find((t) => t.x === x && t.y === y);
    if (clickedTown && clickedTown.owner === 'player' && activeHero) {
      const dist = Math.max(Math.abs(activeHero.x - clickedTown.x), Math.abs(activeHero.y - clickedTown.y));
      if (dist <= 1) {
        soundEngine.playSfx('click');
        openCitadel(clickedTown.id);
        return;
      }
    }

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

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    centerOnTile(nx * chapter.width - 0.5, ny * chapter.height - 0.5);
  };

  const mapWidthPx = chapter.width * TILE_SIZE;
  const mapHeightPx = chapter.height * TILE_SIZE;

  const pathPoints =
    chapter.pendingPath && activeHero
      ? [{ x: activeHero.x, y: activeHero.y }, ...chapter.pendingPath.steps]
      : [];
  const pathSvgStr = pathPoints
    .map((p) => `${(p.x + 0.5) * TILE_SIZE},${(p.y + 0.5) * TILE_SIZE}`)
    .join(' ');

  const renderInspectCard = () => {
    if (!inspectedTarget) return null;

    if (inspectedTarget.kind === 'hero') {
      const hero: HeroState | undefined = chapter.heroes.find((h) => h.id === inspectedTarget.id);
      if (!hero) return null;
      const def = getHeroDef(hero.definitionId);
      const stats = computeEffectiveStats(hero);
      const threat = getThreatRating(activeHeroPower, countTotalArmyPower(hero.army));
      const faction = getFaction(def.factionId);
      return (
        <div className="space-y-2.5">
          <div className="flex items-start gap-2.5">
            <img
              src={def.portrait}
              alt={def.name}
              className="h-12 w-12 rounded-full border-2 border-crimson-500 object-cover shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="rounded-full border border-crimson-500/70 bg-crimson-900/80 px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-bold text-red-200">
                  Héros ennemi · Niv. {hero.level}
                </span>
                <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${threat.className}`}>
                  {threat.label}
                </span>
              </div>
              <h3 className="font-display text-sm text-gold-300 leading-tight mt-0.5 truncate">
                {def.name}
              </h3>
              <p className="text-[10px] text-parchment-400 truncate">
                {def.title} · {faction.name}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
            {[
              { label: 'Atq', val: stats.attack, col: 'text-ember-400' },
              { label: 'Déf', val: stats.defense, col: 'text-sky-400' },
              { label: 'Puis', val: stats.spellPower, col: 'text-amber-300' },
              { label: 'Sav', val: stats.knowledge, col: 'text-purple-300' },
            ].map((s) => (
              <div key={s.label} className="rounded-md border border-gold-500/20 bg-obsidian-950/75 py-1">
                <div className={`font-bold tabular-nums ${s.col}`}>{s.val}</div>
                <div className="text-[9px] text-parchment-400">{s.label}</div>
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <div className="text-[9px] uppercase tracking-widest text-parchment-400 font-semibold">
              Armée ennemie
            </div>
            <ArmyBreakdown army={hero.army} />
          </div>
        </div>
      );
    }

    if (inspectedTarget.kind === 'town') {
      const town: TownState | undefined = chapter.towns.find((t) => t.id === inspectedTarget.id);
      if (!town) return null;
      const faction = getFaction(town.factionId);
      const wallLevel = getTownWallLevel(town);
      const isPlayer = town.owner === 'player';
      const townGoldIncome =
        BASE_TOWN_GOLD_INCOME +
        town.buildings.reduce((sum, bId) => {
          return sum + (getFactionBuildingMeta(town.factionId, bId).goldIncomeBonus ?? 0);
        }, 0);
      const garrisonUnits = town.garrison.filter((s): s is UnitStack => Boolean(s));
      const threat = !isPlayer
        ? getThreatRating(
            activeHeroPower,
            countTotalArmyPower(town.siegeBossUnit ? [...town.garrison, town.siegeBossUnit] : town.garrison),
          )
        : null;

      return (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-bold ${
                    isPlayer
                      ? 'border-emerald-400/60 bg-emerald-950/80 text-emerald-300'
                      : 'border-crimson-500/70 bg-crimson-900/80 text-red-200'
                  }`}
                >
                  {isPlayer ? 'Allié' : 'Ennemi'}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-parchment-400">
                  {faction.name}
                </span>
                {threat && (
                  <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${threat.className}`}>
                    {threat.label}
                  </span>
                )}
              </div>
              <h3 className="font-display text-sm sm:text-base text-gold-300 mt-0.5 leading-tight">
                {town.name}
              </h3>
            </div>
            <Castle className={`h-5 w-5 shrink-0 ${isPlayer ? 'text-gold-300' : 'text-red-300'}`} />
          </div>

          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="rounded-md border border-sky-400/40 bg-sky-950/60 px-1.5 py-0.5 text-sky-200 inline-flex items-center gap-1">
              <Shield className="h-3 w-3" /> {getWallTowerLabel(wallLevel)}
            </span>
            {isPlayer && (
              <span className="rounded-md border border-gold-400/50 bg-amber-950/60 px-1.5 py-0.5 text-gold-200 inline-flex items-center gap-1 font-semibold">
                <Coins className="h-3 w-3" /> +{townGoldIncome} Or/j
              </span>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-[9px] uppercase tracking-widest text-parchment-400 font-semibold">
              Garnison ({garrisonUnits.length})
            </div>
            <ArmyBreakdown
              army={town.siegeBossUnit ? [...town.garrison, town.siegeBossUnit] : town.garrison}
            />
          </div>

          <div className="text-[10px] font-display uppercase tracking-wider text-gold-300 border-t border-gold-500/20 pt-1.5 text-center">
            {isPlayer ? 'Cliquer pour entrer dans la citadelle' : 'Assiéger ce bastion !'}
          </div>
        </div>
      );
    }

    const obj = chapter.objects.find((o) => o.id === inspectedTarget.id);
    if (!obj) return null;
    const rewardArt = obj.rewardArtifactId ? ARTIFACTS[obj.rewardArtifactId] : null;
    const guardPower = obj.guardArmy ? countTotalArmyPower(obj.guardArmy) : 0;
    const threat = obj.guardArmy && !obj.cleared ? getThreatRating(activeHeroPower, guardPower) : null;
    const prisonHero = obj.unlocksHeroId ? HERO_DEFINITIONS[obj.unlocksHeroId] : null;

    return (
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="rounded-full border border-gold-500/45 bg-amber-950/75 px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-bold text-gold-200">
                {OBJECT_TYPE_LABELS[obj.type]}
              </span>
              {obj.isBoss && !obj.cleared && (
                <span className="rounded-full border border-amber-300 bg-crimson-900 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-200">
                  BOSS
                </span>
              )}
              {threat && (
                <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${threat.className}`}>
                  {threat.label}
                </span>
              )}
            </div>
            <h3 className="font-display text-sm text-gold-300 mt-0.5 leading-tight">{obj.name}</h3>
          </div>
        </div>

        <p className="text-[11px] text-parchment-200 leading-snug">{obj.description}</p>

        {obj.type === 'mine' && obj.mineResource && (
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="rounded-md border border-emerald-400/50 bg-emerald-950/60 px-2 py-0.5 text-emerald-200 font-semibold">
              +{obj.mineIncome ?? 1} {RESOURCE_LABELS[obj.mineResource]}/jour
            </span>
            <span className="rounded-md border border-gold-500/35 bg-obsidian-950/70 px-2 py-0.5 text-parchment-200">
              Contrôle : {obj.owner === 'player' ? 'Vous' : obj.owner === 'enemy' ? 'Ennemi' : 'Neutre'}
            </span>
          </div>
        )}

        {obj.type === 'chest' && (
          <div className="text-[10px] text-gold-300 font-semibold">
            Contenu estimé : +{obj.chestGold ?? 1000} Or ou +{obj.chestXp ?? 500} XP
          </div>
        )}

        {rewardArt && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-400/45 bg-amber-950/40 p-1.5 text-[10px]">
            {rewardArt.art ? (
              <img src={rewardArt.art} alt="" className="h-7 w-7 rounded object-cover shrink-0" />
            ) : (
              <GameIcon name={rewardArt.icon} className="h-4 w-4 text-amber-300 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-display text-amber-200 truncate">{rewardArt.name}</div>
              <div className="text-parchment-300 truncate">{rewardArt.effectText}</div>
            </div>
          </div>
        )}

        {prisonHero && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-400/45 bg-amber-950/40 p-1.5 text-[10px]">
            <img src={prisonHero.portrait} alt="" className="h-8 w-8 rounded-full border border-amber-300 object-cover shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-amber-200 truncate">{prisonHero.name}</div>
              <div className="text-parchment-300 truncate">{prisonHero.title}</div>
            </div>
          </div>
        )}

        {obj.guardArmy && obj.guardArmy.length > 0 && !obj.cleared && (
          <div className="space-y-1">
            <div className="text-[9px] uppercase tracking-widest text-parchment-400 font-semibold">
              Gardiens
            </div>
            <ArmyBreakdown army={obj.guardArmy} />
          </div>
        )}
      </div>
    );
  };

  const minimapWidth = 152;
  const minimapHeight = Math.max(84, Math.round((chapter.height / Math.max(1, chapter.width)) * minimapWidth));

  return (
    <div className="relative h-[100dvh] w-full flex flex-col bg-obsidian-950 overflow-hidden select-none">
      {/* Top Resource & Utility Bar with Enlarged Focal Gold */}
      <header className="relative z-30 border-b border-gold-500/30 bg-obsidian-950/95 backdrop-blur-md px-2 sm:px-4 pt-safe pb-2 shrink-0">
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-y-1.5 gap-x-2 max-w-[1600px] mx-auto">
          {/* Day / Week badge */}
          <div className="order-1 flex items-center gap-1.5 rounded-lg border border-gold-500/40 bg-obsidian-900/90 px-2 sm:px-3 py-1.5 shrink-0">
            <Flame className="h-3.5 w-3.5 text-ember-400 shrink-0" />
            <span className="font-display text-[11px] sm:text-xs font-bold text-gold-300 whitespace-nowrap">
              S{chapter.week}·J{chapter.day}
            </span>
          </div>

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
              {SECONDARY_RESOURCE_META.map(({ key, icon: Icon, color }) => (
                <div
                  key={key}
                  title={`${RESOURCE_LABELS[key]} (+${income[key]}/jour)`}
                  className="flex items-center justify-center gap-1 rounded-lg border border-gold-500/30 bg-obsidian-900/85 px-1.5 sm:px-2.5 py-1 min-w-0 shrink-0"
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
        onPointerLeave={() => {
          handlePointerUp();
          setHovered(null);
        }}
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
            className="grid border-2 border-gold-500/40 shadow-[0_0_50px_rgba(0,0,0,0.9)]"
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

                // Neighbor revealed check for feathered fog smoke edge
                const isFrontierFog =
                  !isRevealed &&
                  ((chapter.revealed[y - 1]?.[x] ?? false) ||
                    (chapter.revealed[y + 1]?.[x] ?? false) ||
                    (chapter.revealed[y]?.[x - 1] ?? false) ||
                    (chapter.revealed[y]?.[x + 1] ?? false));

                return (
                  <button
                    key={`${x}_${y}`}
                    type="button"
                    onClick={() => handleTileTap(x, y)}
                    className={`relative h-[56px] w-[56px] border border-white/5 overflow-hidden focus:outline-none transition tile-${terrain} ${
                      isRevealed && walkable ? 'hover:brightness-110 cursor-pointer' : 'cursor-default'
                    } ${isTarget ? 'ring-2 ring-inset ring-gold-300 z-10' : ''}`}
                    aria-label={`Case ${x},${y}`}
                  >
                    {isRevealed &&
                      renderTerrainDecor(terrain, x, y, chapter.terrain, chapter.width, chapter.height)}
                    {isRevealed &&
                      walkable &&
                      renderLavaBorders(x, y, chapter.terrain, chapter.width, chapter.height)}
                    {!isRevealed && (
                      <div
                        className="absolute inset-0 z-20 pointer-events-none"
                        style={{
                          background: isFrontierFog
                            ? 'radial-gradient(circle at 50% 50%, rgba(16,12,20,0.92) 48%, rgba(8,6,11,0.72) 100%)'
                            : 'radial-gradient(circle at 50% 50%, rgba(14,10,18,0.97) 58%, rgba(7,5,10,0.99) 100%)',
                          boxShadow: isFrontierFog ? 'inset 0 0 12px rgba(24,18,30,0.85)' : undefined,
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

            return (
              <button
                key={obj.id}
                type="button"
                onMouseEnter={() => setHovered({ kind: 'object', id: obj.id })}
                onMouseLeave={() =>
                  setHovered((prev) => (prev?.kind === 'object' && prev.id === obj.id ? null : prev))
                }
                onClick={(e) => {
                  e.stopPropagation();
                  handleTileTap(obj.x, obj.y);
                }}
                style={{
                  left: obj.x * TILE_SIZE,
                  top: obj.y * TILE_SIZE,
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
                className="absolute z-10 flex items-center justify-center pointer-events-auto transition-transform hover:scale-110"
                aria-label={obj.name}
              >
                {renderMapObjectVisual(obj)}
              </button>
            );
          })}

          {/* Majestic Faction Citadels Layer */}
          {chapter.towns.map((town) => {
            const isRevealed = chapter.revealed[town.y]?.[town.x] ?? false;
            if (!isRevealed && town.owner !== 'player') return null;
            const wallLevel = getTownWallLevel(town);

            return (
              <button
                key={town.id}
                type="button"
                onMouseEnter={() => setHovered({ kind: 'town', id: town.id })}
                onMouseLeave={() =>
                  setHovered((prev) => (prev?.kind === 'town' && prev.id === town.id ? null : prev))
                }
                onClick={(e) => {
                  e.stopPropagation();
                  handleTileTap(town.x, town.y);
                }}
                style={{
                  left: town.x * TILE_SIZE - 8,
                  top: town.y * TILE_SIZE - 12,
                  width: TILE_SIZE + 16,
                  height: TILE_SIZE + 18,
                }}
                className="absolute z-[15] flex flex-col items-center justify-end pointer-events-auto group transition-transform hover:scale-105"
                aria-label={town.name}
              >
                <span className="pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-gold-500/60 bg-obsidian-950/95 px-2 py-0.5 font-display text-[9px] font-bold tracking-wide text-gold-200 shadow z-20 flex items-center gap-1">
                  <span>{town.name}</span>
                  {wallLevel > 0 && (
                    <span className="inline-flex gap-0.5">
                      {Array.from({ length: wallLevel }, (_, i) => (
                        <span key={i} className="h-1 w-1 rounded-full bg-sky-300" />
                      ))}
                    </span>
                  )}
                </span>
                <CitadelMiniature
                  factionId={town.factionId}
                  owner={town.owner}
                  wallLevel={wallLevel}
                />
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
                <circle r="13" fill="rgba(232,93,38,0.92)" stroke="#f8e3a8" strokeWidth="2" />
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
                onMouseEnter={() => !isPlayer && setHovered({ kind: 'hero', id: hero.id })}
                onMouseLeave={() =>
                  setHovered((prev) => (prev?.kind === 'hero' && prev.id === hero.id ? null : prev))
                }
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
                className={`absolute flex flex-col items-center justify-center pointer-events-auto transition-transform hover:scale-105 ${
                  isActive ? 'z-30' : 'z-[25]'
                }`}
                aria-label={`${def.name} (Niv. ${hero.level})`}
              >
                <div className="relative">
                  {isActive && (
                    <span className="absolute -inset-1.5 rounded-full border-2 border-gold-300/80 animate-active-ring" />
                  )}

                  {!isPlayer && (
                    <svg
                      viewBox="0 0 60 60"
                      className="pointer-events-none absolute -inset-2 h-[60px] w-[60px]"
                      aria-hidden="true"
                    >
                      <polygon
                        points="30,2 35,11 46,6 44,17 55,18 48,27 57,34 46,37 50,48 39,44 34,55 30,45 26,55 21,44 10,48 14,37 3,34 12,27 5,18 16,17 14,6 25,11"
                        fill="#741219"
                        stroke="#fb7185"
                        strokeWidth="1.2"
                      />
                    </svg>
                  )}

                  <div
                    className={`relative h-11 w-11 rounded-full overflow-hidden border-2 bg-obsidian-900 shadow-obsidian ${
                      isPlayer
                        ? def.isLegendary
                          ? 'border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.75)]'
                          : 'border-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.55)]'
                        : 'border-red-300 shadow-[0_0_18px_rgba(220,38,38,0.75)]'
                    }`}
                  >
                    <img src={def.portrait} alt={def.name} className="h-full w-full object-cover" />
                  </div>

                  {!isPlayer && (
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-red-300 bg-crimson-900 px-1.5 py-0 text-[8px] font-extrabold text-white shadow whitespace-nowrap">
                      N.{hero.level}
                    </span>
                  )}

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
            className="absolute top-2.5 left-2.5 z-20 max-w-[230px] sm:max-w-xs panel-obsidian rounded-xl px-3 py-2 text-left flex items-center gap-2 hover:border-gold-400 transition"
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

        {/* Zoom, Center & Mobile Minimap Toggle Controls */}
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
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              setMobileMinimapOpen((v) => !v);
            }}
            className={`md:hidden rounded-lg h-9 w-9 flex items-center justify-center border transition ${
              mobileMinimapOpen
                ? 'border-gold-300 bg-amber-950/90 text-gold-200'
                : 'btn-obsidian text-gold-400'
            }`}
            aria-label="Minicarte"
            title="Minicarte"
          >
            <MapIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Rich Entity Hover / Tap Inspect Card */}
        <AnimatePresence>
          {inspectedTarget && (
            <motion.aside
              key={`${inspectedTarget.kind}_${inspectedTarget.id}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.14 }}
              className={`tooltip-obsidian absolute z-20 rounded-xl p-3 max-w-[92vw] w-[300px] sm:w-[320px] pointer-events-none inset-x-0 mx-auto sm:mx-0 sm:inset-x-auto sm:left-3 ${
                chapter.pendingPath ? 'bottom-20 sm:bottom-3' : 'bottom-3'
              }`}
            >
              {renderInspectCard()}
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Ornate Obsidian-and-Gold Minimap (Desktop persistent + Mobile toggleable) */}
        <div
          className={`absolute bottom-3 right-3 z-20 flex-col gap-1 panel-gold rounded-xl p-1.5 ${
            mobileMinimapOpen ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="flex items-center justify-between px-1">
            <span className="font-display text-[9px] uppercase tracking-widest text-gold-300">
              Carte
            </span>
            <button
              type="button"
              onClick={() => setMobileMinimapOpen(false)}
              className="md:hidden text-parchment-400 hover:text-gold-300"
              aria-label="Fermer minicarte"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <canvas
            ref={minimapCanvasRef}
            width={minimapWidth}
            height={minimapHeight}
            onClick={handleMinimapClick}
            className="rounded-lg border border-gold-500/35 cursor-pointer block"
            aria-label="Minicarte tactique interactive"
          />
        </div>

        {/* Floating Move Confirmation Bar when pendingPath is active */}
        {chapter.pendingPath && activeHero && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute bottom-3 inset-x-0 mx-auto w-fit max-w-[94vw] z-30 flex items-center gap-2 panel-gold rounded-2xl p-2 shadow-obsidian"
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
