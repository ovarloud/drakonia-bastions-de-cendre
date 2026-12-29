import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Castle,
  CheckCircle2,
  Coins,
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
} from 'lucide-react';
import { ART } from '../data/artManifest';
import { GameIcon } from './GameIcon';
import {
  BUILDING_ORDER,
  BUILDINGS,
  DRACONIC_UNIT_ORDER,
  getHeroDef,
  getSpell,
  getUnit,
  RESOURCE_LABELS,
} from '../data';
import {
  canBuildBuilding,
  getSpellIdsForGuildLevel,
  getTownMageGuildLevel,
  getTownWallLevel,
} from '../engine/townLogic';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import type { BuildingDefinition, Resources } from '../types/game';

type CitadelTab = 'buildings' | 'recruit' | 'garrison' | 'guild';

const CATEGORY_ORDER: { key: BuildingDefinition['category']; label: string }[] = [
  { key: 'economy', label: 'Économie' },
  { key: 'defense', label: 'Défense' },
  { key: 'magic', label: 'Magie & Arcanes' },
  { key: 'utility', label: 'Utilitaires' },
  { key: 'dwelling', label: 'Demeures draconiques' },
];

const RESOURCE_ICONS = [
  { key: 'gold' as const, icon: Coins, color: 'text-gold-400' },
  { key: 'wood' as const, icon: Trees, color: 'text-amber-500' },
  { key: 'ore' as const, icon: Pickaxe, color: 'text-slate-300' },
  { key: 'crystals' as const, icon: Gem, color: 'text-fuchsia-400' },
];

function CostPills({ cost, pool }: { cost: Partial<Resources>; pool: Resources }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {RESOURCE_ICONS.filter(({ key }) => (cost[key] ?? 0) > 0).map(({ key, icon: Icon, color }) => {
        const needed = cost[key] ?? 0;
        const ok = pool[key] >= needed;
        return (
          <span
            key={key}
            title={RESOURCE_LABELS[key]}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
              ok
                ? 'border-gold-500/30 bg-obsidian-950/75 text-parchment-200'
                : 'border-crimson-500/60 bg-crimson-900/55 text-red-200'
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
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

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
    const onSite = playerHeroes.find(
      (h) => Math.max(Math.abs(h.x - town.x), Math.abs(h.y - town.y)) <= 1,
    );
    return onSite ?? null;
  }, [chapter, town]);

  if (!chapter || !town) return null;

  const wallLevel = getTownWallLevel(town);
  const guildLevel = getTownMageGuildLevel(town);
  const guildSpellIds = getSpellIdsForGuildLevel(guildLevel);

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

  const pinnedBuildings = BUILDING_ORDER.map((id) => BUILDINGS[id]).filter(
    (b) => typeof b.pinX === 'number' && typeof b.pinY === 'number',
  );

  return (
    <div className="min-h-[100dvh] w-full bg-obsidian-950 flex flex-col overflow-x-hidden">
      {/* Top Panorama Header */}
      <div className="relative w-full h-48 sm:h-64 shrink-0 border-b border-gold-500/40 overflow-hidden">
        <img
          src={ART.citadelPanorama}
          alt={town.name}
          className="h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,9,12,0.78) 0%, rgba(11,9,12,0.18) 42%, rgba(11,9,12,0.92) 100%)',
          }}
        />

        {/* Top Navigation & Resources */}
        <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-6 pt-safe pb-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              closeCitadel();
            }}
            className="btn-obsidian rounded-xl px-3 py-2 min-h-[40px] flex items-center gap-1.5 text-xs font-display uppercase tracking-wider shrink-0"
          >
            <ArrowLeft className="h-4 w-4 text-gold-400" />
            <span className="hidden sm:inline">Carte d&apos;aventure</span>
            <span className="sm:hidden">Carte</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar">
            {RESOURCE_ICONS.map(({ key, icon: Icon, color }) => (
              <div
                key={key}
                className="flex items-center gap-1 rounded-lg border border-gold-500/35 bg-obsidian-950/80 backdrop-blur-sm px-2 py-1 text-[11px] font-bold tabular-nums shrink-0"
              >
                <Icon className={`h-3.5 w-3.5 ${color}`} />
                {chapter.resources[key]}
              </div>
            ))}
          </div>
        </header>

        {/* Interactive Structure Pins */}
        <div className="absolute top-12 bottom-20 left-0 right-0 z-10 pointer-events-none hidden sm:block">
          {pinnedBuildings.map((b) => {
            const built = town.buildings.includes(b.id);
            const isSelected = selectedPinId === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setSelectedPinId(isSelected ? null : b.id);
                  if (b.category === 'dwelling') setTab('recruit');
                  else if (b.category === 'magic') setTab('guild');
                  else setTab('buildings');
                }}
                style={{ left: `${b.pinX}%`, top: `${b.pinY}%` }}
                className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-2 py-1 text-[10px] font-display transition backdrop-blur-sm ${
                  built
                    ? 'border-gold-300 bg-amber-950/80 text-gold-200 shadow-gold'
                    : 'border-white/25 bg-obsidian-950/60 text-parchment-400 hover:border-gold-400/70'
                }`}
                title={b.name}
              >
                <span className={`inline-block h-1.5 w-1.5 rounded-full mr-1 ${built ? 'bg-emerald-400' : 'bg-stone-500'}`} />
                {b.name}
              </button>
            );
          })}
        </div>

        {/* Citadel Name & Status */}
        <div className="absolute bottom-3 left-4 right-4 z-10 flex items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-400/60 bg-obsidian-950/80 px-2 py-0.5 text-[10px] uppercase tracking-widest text-gold-300">
                <Castle className="h-3 w-3" /> Bastion draconique
              </span>
              {wallLevel > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/50 bg-sky-950/80 px-2 py-0.5 text-[10px] text-sky-200">
                  <Shield className="h-3 w-3" /> Remparts Niv. {wallLevel}
                </span>
              )}
            </div>
            <h1 className="font-display gilded-text text-2xl sm:text-4xl mt-1 leading-tight">
              {town.name}
            </h1>
          </div>
          <div className="hidden md:block text-right text-xs text-parchment-300">
            <div>Jour {chapter.day} · Semaine {chapter.week}</div>
            <div className={town.builtToday ? 'text-amber-300' : 'text-emerald-300'}>
              {town.builtToday ? 'Construction du jour effectuée' : '1 construction disponible'}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav className="sticky top-0 z-20 flex border-b border-gold-500/25 bg-obsidian-950/95 backdrop-blur-md px-1 sm:px-6 overflow-x-auto no-scrollbar shrink-0">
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
                ? 'border-gold-400 text-gold-300 bg-gold-500/5'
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
              <span className="text-[11px] font-bold shrink-0">
                {town.buildings.length}/{BUILDING_ORDER.length}
              </span>
            </div>

            {CATEGORY_ORDER.map(({ key, label }) => {
              const items = BUILDING_ORDER.map((id) => BUILDINGS[id]).filter(
                (b) => b.category === key,
              );
              if (items.length === 0) return null;
              return (
                <section key={key} className="space-y-2.5">
                  <h2 className="font-display text-sm uppercase tracking-[0.18em] text-gold-400 border-b border-gold-500/20 pb-1">
                    {label}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {items.map((b) => {
                      const built = town.buildings.includes(b.id);
                      const check = canBuildBuilding(town, b.id, chapter.resources);
                      return (
                        <article
                          key={b.id}
                          className={`rounded-xl p-4 flex flex-col justify-between gap-3 ${
                            built
                              ? 'border border-emerald-500/45 bg-emerald-950/20'
                              : check.ok
                                ? 'panel-gold'
                                : 'panel-obsidian opacity-85'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-display text-sm sm:text-base text-gold-300 leading-snug">
                                {b.name}
                              </h3>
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
                              <p className="text-[11px] text-gold-300">
                                +{b.goldIncomeBonus} Or / jour
                              </p>
                            )}
                            {b.requires.length > 0 && !built && (
                              <p className="text-[10px] text-parchment-400">
                                Requiert :{' '}
                                {b.requires.map((reqId) => BUILDINGS[reqId]?.name ?? reqId).join(', ')}
                              </p>
                            )}
                          </div>

                          {!built && (
                            <div className="space-y-2 pt-1 border-t border-gold-500/15">
                              <CostPills cost={b.cost} pool={chapter.resources} />
                              <button
                                type="button"
                                disabled={!check.ok}
                                onClick={() => {
                                  const ok = buildInTown(town.id, b.id);
                                  if (ok) soundEngine.playSfx('build');
                                }}
                                className={`${
                                  check.ok ? 'btn-gilded' : 'btn-obsidian'
                                } w-full rounded-lg py-2 min-h-[40px] text-xs font-display uppercase tracking-wider font-semibold`}
                              >
                                {check.ok ? 'Construire' : check.reason ?? 'Indisponible'}
                              </button>
                            </div>
                          )}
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
            {DRACONIC_UNIT_ORDER.map((unitId) => {
              const unit = getUnit(unitId);
              const stock = town.availableUnits[unitId] ?? 0;
              const qty = getQty(unitId);
              const maxAfford = getMaxAffordable(unitId);
              const dwellingBuilt = town.buildings.some(
                (bId) => BUILDINGS[bId]?.dwellingUnitId === unitId,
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
                      className="h-20 w-20 sm:h-24 sm:w-24 rounded-xl object-cover border border-gold-400/60 shrink-0"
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
            {/* Town Garrison */}
            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-display text-base text-gold-300">Garnison du Bastion</h2>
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

            {/* Visiting Hero Army */}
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
            {/* Mage Guild */}
            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base sm:text-lg text-gold-300 inline-flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-purple-400" /> Guilde des Mages
                </h2>
                <span className="rounded-full border border-purple-400/50 bg-purple-950/60 px-2.5 py-0.5 text-[11px] text-purple-200">
                  Niveau {guildLevel} / 3
                </span>
              </div>

              {guildLevel === 0 ? (
                <p className="text-xs text-parchment-400 leading-relaxed">
                  Construisez la Guilde des Mages (Niv. 1) dans l&apos;onglet Bâtiments pour
                  enseigner automatiquement de nouveaux sorts à vos héros de passage.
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
                          <span className="text-[10px] rounded-full border border-sky-400/40 bg-sky-950/70 px-2 py-0.5 text-sky-200">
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

            {/* Tavern Rumors */}
            <section className="panel-obsidian rounded-2xl p-4 sm:p-5 space-y-3">
              <h2 className="font-display text-base sm:text-lg text-gold-300 inline-flex items-center gap-2">
                <MessageSquareQuote className="h-4 w-4 text-ember-400" /> Rumeurs de la Taverne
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
