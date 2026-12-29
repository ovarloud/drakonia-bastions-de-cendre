import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Crown,
  Flame,
  Lock,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
} from 'lucide-react';
import { ART } from '../data/artManifest';
import {
  CHAPTERS,
  getFaction,
  getFactionUnitOrder,
  getUnit,
  HERO_DEFINITIONS,
  PLAYABLE_FACTIONS,
} from '../data';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { EmberBackground } from './vfx/EmberBackground';
import { GameIcon } from './GameIcon';
import type { ChapterDefinition, FactionId } from '../types/game';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

const DIFFICULTY_STYLES = {
  Accessible: 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300',
  Intermédiaire: 'border-amber-500/50 bg-amber-950/60 text-amber-300',
  Épique: 'border-crimson-500/60 bg-crimson-900/70 text-red-200',
} as const;

const FACTION_CARD_ACCENTS: Record<string, string> = {
  draconic: 'border-amber-400/75 bg-amber-950/35 shadow-gold',
  obsidian: 'border-violet-400/75 bg-violet-950/35 shadow-[0_0_20px_rgba(167,139,250,0.28)]',
  goblinoid: 'border-lime-400/75 bg-stone-900/70 shadow-[0_0_20px_rgba(132,204,22,0.25)]',
  infernal: 'border-rose-400/75 bg-rose-950/35 shadow-[0_0_20px_rgba(244,63,94,0.3)]',
};

function getChapterCover(chapter: ChapterDefinition): string {
  if (chapter.coverArt) return chapter.coverArt;
  if (chapter.playerFactionId) {
    const f = getFaction(chapter.playerFactionId);
    if (f?.citadelArt) return f.citadelArt;
  }
  if (chapter.id === 1) return ART.citadelPanorama;
  if (chapter.id === 2) return ART.arenaAshPlains;
  return ART.arenaVolcanicSiege;
}

export const CampaignSelect: React.FC = () => {
  const campaign = useGameStore((s) => s.campaign);
  const setScreen = useGameStore((s) => s.setScreen);
  const startChapter = useGameStore((s) => s.startChapter);

  const [selectedFaction, setSelectedFaction] = useState<FactionId | null>(null);

  const legendaryHeroes = useMemo(
    () => Object.values(HERO_DEFINITIONS).filter((h) => h.isLegendary && !h.isEnemyBoss),
    [],
  );
  const mainSnapshot = campaign.mainHeroSnapshot;
  const mainHeroDef = mainSnapshot ? HERO_DEFINITIONS[mainSnapshot.definitionId] : null;

  const draconicChapters = useMemo(
    () => CHAPTERS.filter((c) => c.campaignArc === 'draconic' || (!c.campaignArc && c.id <= 3)),
    [],
  );
  const factionChapters = useMemo(
    () => CHAPTERS.filter((c) => c.campaignArc === 'factions' || (!c.campaignArc && c.id > 3)),
    [],
  );

  const renderChapterCard = (chapter: ChapterDefinition, idx: number) => {
    const isUnlocked = Boolean(chapter.availableFromStart) || chapter.id <= campaign.highestUnlockedChapter;
    const isCompleted = campaign.completedChapters.includes(chapter.id);
    const coverArt = getChapterCover(chapter);
    const canonicalFaction = getFaction(chapter.playerFactionId ?? 'draconic');
    const launchFaction = selectedFaction ? getFaction(selectedFaction) : canonicalFaction;
    const romanLabel = ROMAN[chapter.id - 1] ?? String(chapter.id);

    return (
      <motion.article
        key={chapter.id}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: idx * 0.06, duration: 0.4 }}
        className={`flex flex-col rounded-2xl overflow-hidden ${
          isCompleted
            ? 'panel-gold'
            : isUnlocked
              ? 'panel-obsidian border-gold-500/50'
              : 'panel-obsidian opacity-75'
        }`}
      >
        <div className="relative h-40 sm:h-44 overflow-hidden border-b border-gold-500/25">
          <img
            src={coverArt}
            alt={chapter.title}
            className={`h-full w-full object-cover transition duration-500 ${
              isUnlocked ? 'hover:scale-105' : 'grayscale brightness-50'
            }`}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,9,12,0.28) 0%, rgba(11,9,12,0.5) 55%, rgba(18,14,21,0.98) 100%)',
            }}
          />

          <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
            <span className="rounded-lg border border-gold-400/60 bg-obsidian-950/85 px-2.5 py-1 font-display text-xs font-bold tracking-widest text-gold-300">
              CHAP. {romanLabel}
            </span>
            <span
              className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                DIFFICULTY_STYLES[chapter.difficulty]
              }`}
            >
              {chapter.difficulty}
            </span>
          </div>

          <div className="absolute top-3 right-3">
            {isCompleted ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-950/85 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Accompli
              </span>
            ) : !isUnlocked ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-obsidian-500 bg-obsidian-950/85 px-2.5 py-1 text-[10px] font-semibold text-parchment-400">
                <Lock className="h-3 w-3" /> Verrouillé
              </span>
            ) : chapter.availableFromStart && chapter.id > 3 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-400/60 bg-obsidian-950/85 px-2.5 py-1 text-[10px] font-semibold text-gold-200">
                <Sparkles className="h-3 w-3 text-amber-300" /> Ouvert
              </span>
            ) : null}
          </div>

          <div className="absolute bottom-3 left-4 right-4">
            <h3 className="font-display text-lg sm:text-xl text-gold-300 leading-tight drop-shadow">
              {chapter.title}
            </h3>
            <p className="text-xs text-parchment-300/90 mt-0.5">{chapter.subtitle}</p>
          </div>
        </div>

        <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-parchment-200/90 leading-relaxed">
              {chapter.summary}
            </p>

            {/* Launch Faction Pill */}
            <div className="flex items-center gap-2 text-[11px] rounded-lg border border-gold-500/25 bg-obsidian-950/65 px-2.5 py-1.5">
              <GameIcon name={launchFaction.crestIcon} className="h-3.5 w-3.5 text-gold-300 shrink-0" />
              <span className="text-parchment-300 truncate">
                Faction :{' '}
                <strong className={selectedFaction ? 'text-amber-200' : 'text-gold-300'}>
                  {launchFaction.name}
                </strong>
                {selectedFaction && selectedFaction !== canonicalFaction.id && (
                  <span className="text-[10px] text-parchment-400"> (personnalisée)</span>
                )}
              </span>
            </div>

            <div className="rounded-xl border border-gold-500/20 bg-obsidian-950/60 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-gold-400 font-semibold">
                <Sparkles className="h-3 w-3" />
                Légende cachée
              </div>
              <p className="text-xs text-parchment-300 leading-snug">
                {chapter.legendaryHeroHint}
              </p>
            </div>

            {chapter.bossName && (
              <div className="flex items-center gap-2 text-xs text-red-300/90">
                <Swords className="h-3.5 w-3.5 text-crimson-500 shrink-0" />
                <span>
                  Boss : <strong>{chapter.bossName}</strong>
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!isUnlocked}
            onClick={() => {
              soundEngine.playSfx('click');
              startChapter(chapter.id, selectedFaction ?? undefined);
            }}
            className={`${
              isCompleted ? 'btn-gilded' : isUnlocked ? 'btn-ember' : 'btn-obsidian'
            } w-full rounded-xl px-4 py-3 min-h-[46px] flex items-center justify-center gap-2 font-display uppercase tracking-[0.1em] text-xs font-semibold`}
          >
            {!isUnlocked ? (
              <>
                <Lock className="h-3.5 w-3.5" /> Terminez le chapitre précédent
              </>
            ) : isCompleted ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" /> Rejouer le chapitre
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" /> Lancer le chapitre
              </>
            )}
          </button>
        </div>
      </motion.article>
    );
  };

  return (
    <div className="relative min-h-[100dvh] w-full bg-obsidian-950 flex flex-col overflow-x-hidden">
      {/* Background artwork */}
      <img
        src={ART.titleBanner}
        alt=""
        aria-hidden="true"
        className="fixed inset-0 h-full w-full object-cover opacity-20 blur-[2px] pointer-events-none select-none"
      />
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(11,9,12,0.86) 0%, rgba(18,14,21,0.92) 55%, rgba(11,9,12,0.98) 100%)',
        }}
      />
      <EmberBackground intensity="low" className="fixed inset-0 pointer-events-none" />

      {/* Header */}
      <header className="relative z-10 px-4 sm:px-8 pt-safe pb-4 border-b border-gold-500/20 bg-obsidian-950/60 backdrop-blur-md">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              setScreen('title');
            }}
            className="btn-obsidian inline-flex items-center gap-2 rounded-xl px-3.5 py-2 min-h-[42px] text-xs font-display uppercase tracking-wider shrink-0"
          >
            <ArrowLeft className="h-4 w-4 text-gold-400" />
            <span>Retour</span>
          </button>

          <div className="text-right sm:text-center flex-1 min-w-0">
            <h1 className="font-display gilded-text text-[15px] sm:text-3xl tracking-[0.06em] sm:tracking-[0.12em] uppercase leading-tight">
              Chroniques de Drakonia
            </h1>
            <p className="text-[11px] sm:text-xs text-parchment-400 tracking-wide">
              Choisissez votre faction et lancez un chapitre des Bastions de Cendre
            </p>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-gold-300/90 shrink-0">
            <Crown className="h-4 w-4 text-gold-400" />
            <span>
              {campaign.completedChapters.length} / {CHAPTERS.length} accomplis
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-3 sm:px-8 py-5 sm:py-8 pb-safe flex flex-col gap-7">
        {/* Carried-over Hero & Legendary Roster Banner */}
        <section className="panel-obsidian rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative h-14 w-14 sm:h-16 sm:w-16 rounded-full border-2 border-gold-400/80 overflow-hidden bg-obsidian-800 shrink-0 shadow-gold">
              <img
                src={mainHeroDef ? mainHeroDef.portrait : ART.heroAldric}
                alt={mainHeroDef ? mainHeroDef.name : 'Héros draconique'}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] uppercase tracking-[0.18em] text-gold-400 font-semibold">
                  {mainSnapshot ? 'Héros transféré' : 'Commandant de départ'}
                </span>
                {mainSnapshot && (
                  <span className="rounded-full border border-gold-500/40 bg-gold-500/15 px-2 py-0.5 text-[10px] text-gold-300">
                    Niv. {mainSnapshot.level}
                  </span>
                )}
              </div>
              <h2 className="font-display text-base sm:text-lg text-parchment-100 truncate">
                {mainHeroDef ? mainHeroDef.name : 'Aldric de Cendreval'}
              </h2>
              {mainSnapshot ? (
                <div className="mt-1 flex items-center gap-3 text-[11px] text-parchment-300 flex-wrap">
                  <span className="inline-flex items-center gap-1">
                    <Swords className="h-3 w-3 text-ember-400" /> {mainSnapshot.attack}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Shield className="h-3 w-3 text-sky-400" /> {mainSnapshot.defense}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Flame className="h-3 w-3 text-amber-400" /> {mainSnapshot.spellPower}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-purple-400" /> {mainSnapshot.knowledge}
                  </span>
                  <span className="text-gold-400/90">
                    {Object.keys(mainSnapshot.equipped).length} relique(s)
                  </span>
                </div>
              ) : (
                <p className="text-xs text-parchment-400 mt-0.5">
                  Votre niveau, vos sorts, vos talents et vos artefacts sont conservés entre les chapitres draconiques.
                </p>
              )}
            </div>
          </div>

          <div className="border-t lg:border-t-0 lg:border-l border-gold-500/20 pt-3 lg:pt-0 lg:pl-5">
            <p className="text-[10px] uppercase tracking-[0.18em] text-gold-400 font-semibold mb-2">
              Héros Légendaires ({campaign.unlockedLegendaryHeroIds.length} / {legendaryHeroes.length})
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {legendaryHeroes.map((hero) => {
                const unlocked = campaign.unlockedLegendaryHeroIds.includes(hero.id);
                return (
                  <div
                    key={hero.id}
                    className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${
                      unlocked
                        ? 'border-gold-400/75 bg-gold-500/10 shadow-gold'
                        : 'border-obsidian-600 bg-obsidian-900/70 opacity-65'
                    }`}
                    title={unlocked ? `${hero.name} — Débloqué !` : hero.unlockHint}
                  >
                    <div className="relative h-8 w-8 rounded-full overflow-hidden border border-gold-500/40 shrink-0">
                      <img
                        src={hero.portrait}
                        alt={hero.name}
                        className={`h-full w-full object-cover ${unlocked ? '' : 'grayscale brightness-50'}`}
                      />
                      {!unlocked && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                          <Lock className="h-3.5 w-3.5 text-parchment-300" />
                        </div>
                      )}
                    </div>
                    <div className="leading-tight">
                      <div className="text-[11px] font-display text-parchment-100">
                        {unlocked ? hero.name.split(' ')[0] : 'Scellé'}
                      </div>
                      <div className="text-[10px] text-parchment-400">
                        {unlocked ? 'Débloqué' : 'Quête'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Faction Showcase & Optional Selector */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-display text-base sm:text-lg text-gold-300 uppercase tracking-[0.14em]">
                Factions Jouables
              </h2>
              <p className="text-xs text-parchment-400">
                Choisissez librement une faction pour n&apos;importe quel chapitre ou conservez la faction canonique.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setSelectedFaction(null);
              }}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-display uppercase tracking-wider transition inline-flex items-center gap-1.5 ${
                selectedFaction === null
                  ? 'border-gold-300 bg-amber-950/85 text-gold-200 shadow-gold'
                  : 'btn-obsidian text-parchment-300'
              }`}
            >
              {selectedFaction === null && <Check className="h-3.5 w-3.5 text-gold-300" />}
              Faction du chapitre
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {PLAYABLE_FACTIONS.map((faction) => {
              const isSelected = selectedFaction === faction.id;
              const starterHero = HERO_DEFINITIONS[faction.startingHeroId];
              const unitOrder = getFactionUnitOrder(faction.id).slice(0, 6);
              const accent = FACTION_CARD_ACCENTS[faction.themeKey] ?? FACTION_CARD_ACCENTS.draconic;

              return (
                <button
                  key={faction.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setSelectedFaction((prev) => (prev === faction.id ? null : faction.id));
                  }}
                  className={`text-left rounded-2xl border overflow-hidden flex flex-col transition ${
                    isSelected
                      ? `${accent} ring-1 ring-gold-300/70`
                      : 'panel-obsidian border-gold-500/25 hover:border-gold-400/60'
                  }`}
                >
                  {/* Citadel Thumbnail */}
                  <div className="relative h-24 overflow-hidden border-b border-gold-500/20">
                    <img
                      src={faction.citadelArt || ART.citadelPanorama}
                      alt={faction.name}
                      className="h-full w-full object-cover object-center"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(11,9,12,0.18) 0%, rgba(11,9,12,0.88) 100%)',
                      }}
                    />
                    <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full border border-white/25 bg-obsidian-950/85 px-2 py-0.5 text-[10px] font-semibold text-parchment-100">
                      <GameIcon name={faction.crestIcon} className="h-3 w-3 text-gold-300 shrink-0" />
                      <span className="truncate">{faction.name}</span>
                    </div>
                    {isSelected && (
                      <span className="absolute top-2 right-2 h-5 w-5 rounded-full bg-gold-400 text-obsidian-950 flex items-center justify-center shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                    {starterHero && (
                      <div className="absolute bottom-1.5 left-2 right-2 flex items-center gap-2">
                        <img
                          src={starterHero.portrait}
                          alt={starterHero.name}
                          className="h-8 w-8 rounded-full border border-gold-300 object-cover shrink-0"
                        />
                        <div className="min-w-0 leading-tight">
                          <div className="text-[11px] font-display text-gold-200 truncate">
                            {starterHero.name}
                          </div>
                          <div className="text-[9px] text-parchment-300 truncate">
                            {faction.subtitle}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 6 Unit Mini Portraits */}
                  <div className="p-2.5 flex flex-col gap-1.5">
                    <div className="grid grid-cols-6 gap-1">
                      {unitOrder.map((unitId) => {
                        const unit = getUnit(unitId);
                        return (
                          <div
                            key={unitId}
                            title={`${unit.name} (Rang ${unit.tier})`}
                            className="aspect-square rounded-md overflow-hidden border border-gold-500/35 bg-obsidian-950"
                          >
                            <img
                              src={unit.portrait}
                              alt={unit.name}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-parchment-300 line-clamp-2 leading-snug">
                      {faction.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Arc 1: Campagne Draconique (Chapitres I–III) */}
        <section className="space-y-3">
          <div className="border-b border-gold-500/25 pb-2 flex items-end justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-display text-lg sm:text-xl text-gold-300 uppercase tracking-[0.14em]">
                Campagne Draconique (Chapitres I–III)
              </h2>
              <p className="text-xs text-parchment-400">
                L&apos;épopée d&apos;Aldric de Cendreval et la libération des 3 Héros Légendaires
              </p>
            </div>
            <span className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
              Arc principal
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {draconicChapters.map((ch, idx) => renderChapterCard(ch, idx))}
          </div>
        </section>

        {/* Arc 2: Chroniques des Factions (Chapitres IV–VI) */}
        {factionChapters.length > 0 && (
          <section className="space-y-3">
            <div className="border-b border-gold-500/25 pb-2 flex items-end justify-between gap-2 flex-wrap">
              <div>
                <h2 className="font-display text-lg sm:text-xl text-gold-300 uppercase tracking-[0.14em]">
                  Chroniques des Factions (Chapitres IV–VI)
                </h2>
                <p className="text-xs text-parchment-400">
                  Légion d&apos;Obsidienne, Clans Gobelinoïdes et Légion Infernale — jouables immédiatement !
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300 uppercase tracking-wider">
                <Sparkles className="h-3 w-3" /> Débloqués
              </span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {factionChapters.map((ch, idx) => renderChapterCard(ch, idx))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
