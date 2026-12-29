import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Crown,
  Flame,
  Footprints,
  Shield,
  Sparkles,
  Split,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { GameIcon } from './GameIcon';
import {
  ARTIFACT_SETS,
  ARTIFACTS,
  getArtifact,
  getHeroDef,
  getSpell,
  getUnit,
  RARITY_LABELS,
  SLOT_LABELS,
  TALENTS,
} from '../data';
import { computeEffectiveStats, countTotalArmyPower } from '../engine/heroLogic';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import type { ArtifactSlot, HeroTalentId, Rarity } from '../types/game';

const SLOT_ORDER: ArtifactSlot[] = ['weapon', 'armor', 'helm', 'ring', 'amulet', 'relic'];

const RARITY_RANK: Record<Rarity, number> = {
  legendary: 4,
  epic: 3,
  rare: 2,
  common: 1,
};

const RARITY_TEXT: Record<Rarity, string> = {
  common: 'text-stone-300',
  rare: 'text-sky-300',
  epic: 'text-purple-300',
  legendary: 'text-amber-300',
};

const SCHOOL_STYLES: Record<string, string> = {
  fire: 'border-ember-500/60 bg-orange-950/60 text-orange-300',
  frost: 'border-sky-400/60 bg-sky-950/60 text-sky-300',
  light: 'border-gold-400/60 bg-amber-950/60 text-gold-300',
  earth: 'border-emerald-500/60 bg-emerald-950/60 text-emerald-300',
  air: 'border-cyan-400/60 bg-cyan-950/60 text-cyan-300',
};

type SheetTab = 'artifacts' | 'army' | 'spells';

export const HeroSheetModal: React.FC = () => {
  const chapter = useGameStore((s) => s.chapter);
  const setHeroSheetOpen = useGameStore((s) => s.setHeroSheetOpen);
  const equipArtifact = useGameStore((s) => s.equipArtifact);
  const unequipArtifact = useGameStore((s) => s.unequipArtifact);
  const swapArmySlots = useGameStore((s) => s.swapArmySlots);
  const splitHeroStack = useGameStore((s) => s.splitHeroStack);
  const dismissHeroStack = useGameStore((s) => s.dismissHeroStack);

  const [tab, setTab] = useState<SheetTab>('artifacts');
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [confirmDismissSlot, setConfirmDismissSlot] = useState<number | null>(null);

  const hero = useMemo(
    () => chapter?.heroes.find((h) => h.id === chapter.activeHeroId) ?? null,
    [chapter],
  );

  const heroDef = hero ? getHeroDef(hero.definitionId) : null;
  const stats = useMemo(() => (hero ? computeEffectiveStats(hero) : null), [hero]);
  const armyPower = useMemo(() => (hero ? countTotalArmyPower(hero.army) : 0), [hero]);

  const sortedInventory = useMemo(() => {
    if (!hero) return [];
    return [...hero.inventory]
      .filter((id) => Boolean(ARTIFACTS[id]))
      .sort((a, b) => {
        const artA = getArtifact(a);
        const artB = getArtifact(b);
        return RARITY_RANK[artB.rarity] - RARITY_RANK[artA.rarity];
      });
  }, [hero]);

  if (!hero || !heroDef || !stats) {
    return null;
  }

  const xpPct = Math.min(100, Math.round((hero.xp / Math.max(1, hero.nextLevelXp)) * 100));
  const manaPct = Math.min(100, Math.round((hero.mana / Math.max(1, stats.maxMana)) * 100));
  const movePct = Math.min(100, Math.round((hero.movement / Math.max(1, stats.maxMovement)) * 100));

  const inspectedArtifact = selectedArtifactId ? ARTIFACTS[selectedArtifactId] : null;
  const isInspectedEquipped = inspectedArtifact
    ? hero.equipped[inspectedArtifact.slot] === inspectedArtifact.id
    : false;

  const hasEmptyArmySlot = hero.army.some((s) => s === null);

  const handleArmySlotClick = (idx: number) => {
    soundEngine.playSfx('click');
    setConfirmDismissSlot(null);
    if (selectedSlot === null) {
      if (hero.army[idx]) setSelectedSlot(idx);
      return;
    }
    if (selectedSlot === idx) {
      setSelectedSlot(null);
      return;
    }
    swapArmySlots(hero.id, selectedSlot, idx);
    setSelectedSlot(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => setHeroSheetOpen(false)}
    >
      <motion.div
        initial={{ y: 30, opacity: 0, scale: 0.97 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 24, opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.22 }}
        className="panel-gold w-full max-w-4xl max-h-[94dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hero Header */}
        <header className="relative p-4 sm:p-5 border-b border-gold-500/25 bg-gradient-to-r from-obsidian-900 via-obsidian-800/80 to-obsidian-900 shrink-0">
          <div className="flex items-start gap-3.5 sm:gap-4">
            <div className="relative shrink-0">
              <div
                className={`h-16 w-16 sm:h-20 sm:w-20 rounded-full overflow-hidden border-2 ${
                  heroDef.isLegendary
                    ? 'border-amber-300 shadow-[0_0_22px_rgba(245,158,11,0.5)]'
                    : 'border-gold-400/80 shadow-gold'
                }`}
              >
                <img
                  src={heroDef.portrait}
                  alt={heroDef.name}
                  className="h-full w-full object-cover"
                />
              </div>
              {heroDef.isLegendary && (
                <div
                  className="absolute -top-1 -right-1 rounded-full bg-amber-500 border border-gold-300 p-1 shadow"
                  title="Héros Légendaire"
                >
                  <Crown className="h-3.5 w-3.5 text-obsidian-950" />
                </div>
              )}
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-gold-400/70 bg-obsidian-950 px-2 py-0.5 text-[10px] font-bold text-gold-300">
                Niv. {hero.level}
              </span>
            </div>

            <div className="flex-1 min-w-0 pr-8">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg sm:text-2xl text-gold-300 leading-tight truncate">
                  {heroDef.name}
                </h2>
                {heroDef.isLegendary && (
                  <span className="rounded-full border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-200 font-semibold">
                    Légendaire
                  </span>
                )}
              </div>
              <p className="text-xs text-parchment-300">{heroDef.title}</p>

              {/* Specialty pill */}
              <div className="mt-1.5 inline-flex items-start gap-1.5 rounded-lg border border-gold-500/25 bg-obsidian-950/65 px-2.5 py-1 text-[11px] text-parchment-200 max-w-full">
                <Sparkles className="h-3.5 w-3.5 text-gold-400 shrink-0 mt-0.5" />
                <span className="leading-snug">
                  <strong className="text-gold-300">{heroDef.specialty.name} :</strong>{' '}
                  {heroDef.specialty.description}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setHeroSheetOpen(false)}
              className="absolute top-3 right-3 btn-obsidian rounded-lg p-2 min-h-[38px] min-w-[38px] flex items-center justify-center"
              aria-label="Fermer la fiche du héros"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Core Stats & Bars */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Attaque', value: stats.attack, bonus: stats.bonusAttack, icon: Swords, color: 'text-ember-400' },
                { label: 'Défense', value: stats.defense, bonus: stats.bonusDefense, icon: Shield, color: 'text-sky-400' },
                { label: 'Puissance', value: stats.spellPower, bonus: stats.bonusSpellPower, icon: Flame, color: 'text-amber-400' },
                { label: 'Savoir', value: stats.knowledge, bonus: stats.bonusKnowledge, icon: Sparkles, color: 'text-purple-400' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-gold-500/25 bg-obsidian-950/75 px-2 py-2 text-center"
                >
                  <stat.icon className={`h-3.5 w-3.5 mx-auto mb-0.5 ${stat.color}`} />
                  <div className="text-sm sm:text-base font-bold text-parchment-100 leading-none">
                    {stat.value}
                    {stat.bonus > 0 && (
                      <span className="ml-0.5 text-[10px] text-emerald-400 font-semibold">
                        +{stat.bonus}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-parchment-400 mt-0.5 truncate">{stat.label}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-col justify-center gap-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-12 text-parchment-400 shrink-0">XP</span>
                <div className="flex-1 h-2.5 rounded-full bg-obsidian-950 border border-gold-500/25 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-600 to-gold-300 transition-all"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
                <span className="w-24 text-right text-gold-300 tabular-nums shrink-0">
                  {hero.xp}/{hero.nextLevelXp}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 text-parchment-400 shrink-0">Mana</span>
                <div className="flex-1 h-2.5 rounded-full bg-obsidian-950 border border-sky-500/25 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-700 to-cyan-400 transition-all"
                    style={{ width: `${manaPct}%` }}
                  />
                </div>
                <span className="w-24 text-right text-sky-300 tabular-nums shrink-0">
                  {hero.mana}/{stats.maxMana}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 text-parchment-400 shrink-0 inline-flex items-center gap-1">
                  <Footprints className="h-3 w-3 text-emerald-400" /> PM
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-obsidian-950 border border-emerald-500/25 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-700 to-emerald-400 transition-all"
                    style={{ width: `${movePct}%` }}
                  />
                </div>
                <span className="w-24 text-right text-emerald-300 tabular-nums shrink-0">
                  {hero.movement}/{stats.maxMovement}
                </span>
              </div>
            </div>
          </div>

          {/* Secondary Bonus Pills */}
          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap text-[10px]">
            {stats.fireDamagePct > 0 && (
              <span className="rounded-md border border-ember-500/40 bg-orange-950/50 px-2 py-0.5 text-orange-200">
                Dégâts Feu +{stats.fireDamagePct}%
              </span>
            )}
            {(stats.allUnitAttack > 0 || stats.allUnitDefense > 0) && (
              <span className="rounded-md border border-gold-500/40 bg-obsidian-950/70 px-2 py-0.5 text-gold-300">
                Troupes +{stats.allUnitAttack}/+{stats.allUnitDefense}
              </span>
            )}
            {(stats.dragonAttack > 0 || stats.dragonDefense > 0 || stats.dragonHpPct > 0) && (
              <span className="rounded-md border border-amber-400/50 bg-amber-950/50 px-2 py-0.5 text-amber-200">
                Dragons +{stats.dragonAttack}/+{stats.dragonDefense}
                {stats.dragonHpPct > 0 ? ` · PV +${stats.dragonHpPct}%` : ''}
              </span>
            )}
            {stats.dailyGold > 0 && (
              <span className="rounded-md border border-gold-400/50 bg-amber-950/50 px-2 py-0.5 text-gold-300">
                Or/jour +{stats.dailyGold}
              </span>
            )}
            {stats.armySpeedBonus > 0 && (
              <span className="rounded-md border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-emerald-300">
                Vitesse +{stats.armySpeedBonus}
              </span>
            )}
            {stats.xpBonusPct > 0 && (
              <span className="rounded-md border border-purple-500/40 bg-purple-950/50 px-2 py-0.5 text-purple-200">
                XP +{stats.xpBonusPct}%
              </span>
            )}
            {stats.unlimitedRetaliation && (
              <span className="rounded-md border border-red-400/50 bg-crimson-900/60 px-2 py-0.5 text-red-200">
                Ripostes illimitées
              </span>
            )}
          </div>
        </header>

        {/* Tabs */}
        <nav className="flex border-b border-gold-500/20 bg-obsidian-950/80 px-2 sm:px-4 shrink-0">
          {[
            { id: 'artifacts' as const, label: 'Artefacts & Sets' },
            { id: 'army' as const, label: `Armée (${armyPower})` },
            { id: 'spells' as const, label: `Sorts & Talents` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setTab(t.id);
              }}
              className={`flex-1 sm:flex-initial px-3 sm:px-5 py-3 min-h-[44px] font-display text-xs sm:text-sm uppercase tracking-wider border-b-2 transition ${
                tab === t.id
                  ? 'border-gold-400 text-gold-300 bg-gold-500/5'
                  : 'border-transparent text-parchment-400 hover:text-parchment-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 pb-safe space-y-5">
          {tab === 'artifacts' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Equipment Slots & Set Tracker */}
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400 mb-2.5">
                    Équipement (6 emplacements)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {SLOT_ORDER.map((slot) => {
                      const artId = hero.equipped[slot];
                      const art = artId ? ARTIFACTS[artId] : null;
                      const isSelected = Boolean(art && selectedArtifactId === art.id);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => {
                            if (art) {
                              soundEngine.playSfx('click');
                              setSelectedArtifactId(art.id);
                            }
                          }}
                          className={`rounded-xl p-2.5 text-left transition min-h-[82px] flex flex-col justify-between ${
                            art
                              ? `rarity-${art.rarity} ${isSelected ? 'ring-2 ring-gold-300' : 'hover:brightness-110'}`
                              : 'border border-dashed border-gold-500/25 bg-obsidian-950/50 opacity-75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] uppercase tracking-wider text-parchment-400">
                              {SLOT_LABELS[slot]}
                            </span>
                            {art && (
                              <GameIcon name={art.icon} className="h-4 w-4 text-gold-300 shrink-0" />
                            )}
                          </div>
                          {art ? (
                            <div className="mt-1">
                              <div className={`font-display text-xs leading-snug line-clamp-2 ${RARITY_TEXT[art.rarity]}`}>
                                {art.name}
                              </div>
                              <div className="text-[10px] text-parchment-300/80 mt-0.5 line-clamp-1">
                                {RARITY_LABELS[art.rarity]}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] italic text-parchment-400/60 mt-2">
                              Vide
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Set Bonuses */}
                <div>
                  <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400 mb-2.5">
                    Bonus de Panoplie
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {Object.values(ARTIFACT_SETS).map((setDef) => {
                      const equippedIds = Object.values(hero.equipped).filter(Boolean) as string[];
                      const count = setDef.pieces.filter((pid) => equippedIds.includes(pid)).length;
                      const active2 = count >= 2;
                      const active3 = count >= 3;
                      return (
                        <div
                          key={setDef.id}
                          className={`rounded-xl p-3 border ${
                            active3
                              ? 'rarity-legendary'
                              : active2
                                ? 'border-emerald-400/55 bg-emerald-950/30'
                                : 'border-gold-500/20 bg-obsidian-950/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <h4 className="font-display text-xs sm:text-sm text-gold-300">
                              {setDef.name}
                            </h4>
                            <span className="rounded-full border border-gold-500/35 bg-obsidian-950/80 px-2 py-0.5 text-[10px] font-bold text-gold-300 whitespace-nowrap shrink-0">
                              {count} / {setDef.pieces.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1 mb-2">
                            {setDef.pieces.map((pid) => {
                              const piece = ARTIFACTS[pid];
                              const worn = equippedIds.includes(pid);
                              return (
                                <span
                                  key={pid}
                                  className={`rounded px-1.5 py-0.5 text-[10px] border ${
                                    worn
                                      ? 'border-gold-400/60 bg-gold-500/15 text-gold-200'
                                      : 'border-obsidian-600 bg-obsidian-900/70 text-parchment-400/70'
                                  }`}
                                >
                                  {piece?.name ?? pid}
                                </span>
                              );
                            })}
                          </div>
                          <div className="space-y-1 text-[11px] leading-snug">
                            <p className={active2 ? 'text-emerald-300 font-medium' : 'text-parchment-400/75'}>
                              (2) {setDef.bonus2Text}
                            </p>
                            <p className={active3 ? 'text-amber-300 font-medium' : 'text-parchment-400/75'}>
                              (3) {setDef.bonus3Text}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Artifact Inspector & Inventory Bag */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                {/* Selected Artifact Tooltip Panel */}
                {inspectedArtifact ? (
                  <div className={`rounded-xl p-4 space-y-2.5 rarity-${inspectedArtifact.rarity}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {inspectedArtifact.art ? (
                          <img
                            src={inspectedArtifact.art}
                            alt={inspectedArtifact.name}
                            className="h-12 w-12 rounded-lg object-cover border border-gold-400/50 shrink-0"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-lg bg-obsidian-950/80 border border-gold-500/35 flex items-center justify-center shrink-0">
                            <GameIcon name={inspectedArtifact.icon} className="h-6 w-6 text-gold-300" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <h4 className={`font-display text-sm sm:text-base leading-tight ${RARITY_TEXT[inspectedArtifact.rarity]}`}>
                            {inspectedArtifact.name}
                          </h4>
                          <p className="text-[11px] text-parchment-300">
                            {RARITY_LABELS[inspectedArtifact.rarity]} · {SLOT_LABELS[inspectedArtifact.slot]}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedArtifactId(null)}
                        className="text-parchment-400 hover:text-gold-300 p-1"
                        aria-label="Fermer les détails"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="text-xs font-medium text-emerald-300 leading-snug">
                      {inspectedArtifact.effectText}
                    </p>
                    <p className="text-xs italic text-parchment-300/85 leading-relaxed">
                      « {inspectedArtifact.lore} »
                    </p>

                    <div className="pt-1">
                      {isInspectedEquipped ? (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            unequipArtifact(hero.id, inspectedArtifact.slot);
                            setSelectedArtifactId(null);
                          }}
                          className="btn-obsidian w-full rounded-lg py-2.5 text-xs font-display uppercase tracking-wider"
                        >
                          Retirer vers le sac
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            equipArtifact(hero.id, inspectedArtifact.id);
                          }}
                          className="btn-gilded w-full rounded-lg py-2.5 text-xs font-display uppercase tracking-wider"
                        >
                          Équiper ({SLOT_LABELS[inspectedArtifact.slot]})
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-gold-500/20 bg-obsidian-950/60 p-4 text-center text-xs text-parchment-400">
                    Touchez un artefact équipé ou dans le sac pour lire sa légende et l&apos;équiper.
                  </div>
                )}

                {/* Inventory Bag */}
                <div>
                  <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400 mb-2">
                    Sac à reliques ({sortedInventory.length})
                  </h3>
                  {sortedInventory.length === 0 ? (
                    <div className="rounded-xl border border-obsidian-600/80 bg-obsidian-950/50 p-4 text-center text-xs text-parchment-400">
                      Aucun autre artefact dans votre besace.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                      {sortedInventory.map((artId, idx) => {
                        const art = getArtifact(artId);
                        const selected = selectedArtifactId === artId;
                        return (
                          <button
                            key={`${artId}_${idx}`}
                            type="button"
                            onClick={() => {
                              soundEngine.playSfx('click');
                              setSelectedArtifactId(artId);
                            }}
                            className={`rounded-xl p-2.5 text-left transition rarity-${art.rarity} ${
                              selected ? 'ring-2 ring-gold-300' : 'hover:brightness-110'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] text-parchment-400">
                                {SLOT_LABELS[art.slot]}
                              </span>
                              <GameIcon name={art.icon} className="h-3.5 w-3.5 text-gold-300 shrink-0" />
                            </div>
                            <div className={`font-display text-[11px] leading-snug mt-1 line-clamp-2 ${RARITY_TEXT[art.rarity]}`}>
                              {art.name}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'army' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="text-xs text-parchment-300">
                  Touchez deux emplacements pour intervertir vos troupes.
                </p>
                <span className="rounded-full border border-gold-500/40 bg-obsidian-950/80 px-3 py-1 text-xs text-gold-300">
                  Puissance totale : <strong>{armyPower}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {hero.army.map((stack, idx) => {
                  const unit = stack ? getUnit(stack.unitId) : null;
                  const isSelected = selectedSlot === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleArmySlotClick(idx)}
                      className={`rounded-xl p-3 text-left transition min-h-[120px] flex flex-col justify-between ${
                        stack && unit
                          ? `panel-obsidian ${
                              isSelected
                                ? 'ring-2 ring-ember-400 border-ember-400'
                                : 'hover:border-gold-400/70'
                            }`
                          : `border border-dashed border-gold-500/25 bg-obsidian-950/45 ${
                              selectedSlot !== null ? 'hover:border-gold-400 hover:bg-gold-500/10' : ''
                            }`
                      }`}
                    >
                      {stack && unit ? (
                        <>
                          <div className="flex items-center gap-2.5">
                            <img
                              src={unit.portrait}
                              alt={unit.name}
                              className="h-12 w-12 rounded-lg object-cover border border-gold-500/50 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-display text-xs sm:text-sm text-gold-300 leading-tight line-clamp-2">
                                {unit.name}
                              </div>
                              <div className="text-xs font-bold text-parchment-100 mt-0.5">
                                × {stack.count}
                              </div>
                            </div>
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-[10px] text-parchment-300 border-t border-gold-500/15 pt-1.5">
                            <span>PV {unit.hp}</span>
                            <span>
                              Atq {unit.attack}/Déf {unit.defense}
                            </span>
                            <span>Vit {unit.speed}</span>
                          </div>
                        </>
                      ) : (
                        <div className="m-auto text-center text-xs text-parchment-400/60">
                          {selectedSlot !== null ? (
                            <span className="text-gold-300 inline-flex items-center gap-1">
                              <ArrowLeftRight className="h-3.5 w-3.5" /> Placer ici
                            </span>
                          ) : (
                            `Emplacement ${idx + 1} vide`
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedSlot !== null && hero.army[selectedSlot] && (
                <div className="panel-obsidian rounded-xl p-3.5 flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-xs text-parchment-200">
                    Sélectionné :{' '}
                    <strong className="text-gold-300">
                      {getUnit(hero.army[selectedSlot]!.unitId).name} ×{hero.army[selectedSlot]!.count}
                    </strong>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={hero.army[selectedSlot]!.count < 2 || !hasEmptyArmySlot}
                      onClick={() => {
                        soundEngine.playSfx('click');
                        splitHeroStack(hero.id, selectedSlot);
                        setSelectedSlot(null);
                      }}
                      className="btn-obsidian rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5 min-h-[38px]"
                    >
                      <Split className="h-3.5 w-3.5 text-gold-400" /> Diviser
                    </button>

                    {confirmDismissSlot === selectedSlot ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playSfx('hit');
                          dismissHeroStack(hero.id, selectedSlot);
                          setSelectedSlot(null);
                          setConfirmDismissSlot(null);
                        }}
                        className="rounded-lg border border-red-400 bg-crimson-700 hover:bg-crimson-600 px-3 py-2 text-xs text-white font-semibold inline-flex items-center gap-1.5 min-h-[38px]"
                      >
                        Confirmer le renvoi
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDismissSlot(selectedSlot)}
                        className="rounded-lg border border-crimson-500/50 bg-crimson-900/50 hover:bg-crimson-900/80 px-3 py-2 text-xs text-red-200 inline-flex items-center gap-1.5 min-h-[38px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Renvoyer
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'spells' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Known Spells */}
              <div className="space-y-2.5">
                <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400">
                  Grimoire ({hero.spells.length} sort{hero.spells.length > 1 ? 's' : ''})
                </h3>
                {hero.spells.length === 0 ? (
                  <p className="text-xs text-parchment-400 italic">
                    Aucun sort connu. Construisez la Guilde des Mages dans votre bastion.
                  </p>
                ) : (
                  hero.spells.map((spellId) => {
                    const spell = getSpell(spellId);
                    return (
                      <div
                        key={spellId}
                        className={`rounded-xl border p-3 ${SCHOOL_STYLES[spell.school] ?? 'border-gold-500/30 bg-obsidian-950/70'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <GameIcon name={spell.icon} className="h-5 w-5 text-gold-200 shrink-0" />
                            <div>
                              <div className="font-display text-sm text-parchment-100">
                                {spell.name}
                              </div>
                              <div className="text-[10px] uppercase tracking-wider opacity-80">
                                Cercle {spell.level}
                              </div>
                            </div>
                          </div>
                          <span className="rounded-full border border-sky-400/50 bg-sky-950/80 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 shrink-0">
                            {Math.max(1, spell.manaCost - stats.spellCostReduction)} Mana
                          </span>
                        </div>
                        <p className="text-xs text-parchment-200/90 mt-1.5 leading-snug">
                          {spell.description}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Talents */}
              <div className="space-y-2.5">
                <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400">
                  Talents martiaux &amp; arcaniques
                </h3>
                {Object.entries(hero.talents).filter(([, rank]) => (rank ?? 0) > 0).length === 0 ? (
                  <div className="rounded-xl border border-gold-500/20 bg-obsidian-950/60 p-4 text-xs text-parchment-400">
                    Gagnez de l&apos;expérience pour débloquer des talents à chaque montée de niveau.
                  </div>
                ) : (
                  (Object.entries(hero.talents) as [HeroTalentId, number | undefined][])
                    .filter(([, rank]) => typeof rank === 'number' && rank > 0)
                    .map(([talentId, rank]) => {
                      const def = TALENTS[talentId];
                      if (!def || !rank) return null;
                      return (
                        <div key={talentId} className="panel-obsidian rounded-xl p-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <GameIcon name={def.icon} className="h-5 w-5 text-gold-300 shrink-0" />
                              <span className="font-display text-sm text-gold-300">{def.name}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              {Array.from({ length: def.maxRank }, (_, i) => (
                                <span
                                  key={i}
                                  className={`h-2.5 w-2.5 rounded-full border ${
                                    i < rank
                                      ? 'border-gold-300 bg-gold-400'
                                      : 'border-obsidian-500 bg-obsidian-900'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                          <p className="text-xs text-parchment-300 mt-1.5 leading-snug">
                            {def.description}
                          </p>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
