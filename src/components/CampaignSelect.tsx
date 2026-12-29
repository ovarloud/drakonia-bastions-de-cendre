import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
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
import { CHAPTERS, HERO_DEFINITIONS } from '../data';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { EmberBackground } from './vfx/EmberBackground';

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

const DIFFICULTY_STYLES = {
  Accessible: 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300',
  Intermédiaire: 'border-amber-500/50 bg-amber-950/60 text-amber-300',
  Épique: 'border-crimson-500/60 bg-crimson-900/70 text-red-200',
} as const;

export const CampaignSelect: React.FC = () => {
  const campaign = useGameStore((s) => s.campaign);
  const setScreen = useGameStore((s) => s.setScreen);
  const startChapter = useGameStore((s) => s.startChapter);

  const legendaryHeroes = Object.values(HERO_DEFINITIONS).filter(
    (h) => h.isLegendary && !h.isEnemyBoss,
  );
  const mainSnapshot = campaign.mainHeroSnapshot;
  const mainHeroDef = mainSnapshot ? HERO_DEFINITIONS[mainSnapshot.definitionId] : null;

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

          <div className="text-right sm:text-center flex-1">
            <h1 className="font-display gilded-text text-xl sm:text-3xl tracking-[0.12em] uppercase">
              Chroniques de Drakonia
            </h1>
            <p className="text-[11px] sm:text-xs text-parchment-400 tracking-wide">
              Choisissez un chapitre de la campagne des Bastions de Cendre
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

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-5 sm:py-8 pb-safe flex flex-col gap-6">
        {/* Carried-over Hero & Legendary Roster Banner */}
        <section className="panel-obsidian rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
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
                    {Object.keys(mainSnapshot.equipped).length} relique(s) équipée(s)
                  </span>
                </div>
              ) : (
                <p className="text-xs text-parchment-400 mt-0.5">
                  Votre niveau, vos sorts, vos talents et vos artefacts seront conservés entre les chapitres.
                </p>
              )}
            </div>
          </div>

          <div className="border-t lg:border-t-0 lg:border-l border-gold-500/20 pt-3 lg:pt-0 lg:pl-5">
            <p className="text-[10px] uppercase tracking-[0.18em] text-gold-400 font-semibold mb-2">
              Héros Légendaires ({campaign.unlockedLegendaryHeroIds.length} / {legendaryHeroes.length})
            </p>
            <div className="flex items-center gap-2.5 flex-wrap">
              {legendaryHeroes.map((hero) => {
                const unlocked = campaign.unlockedLegendaryHeroIds.includes(hero.id);
                return (
                  <div
                    key={hero.id}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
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
                        {unlocked ? 'Débloqué' : 'Quête secrète'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Chapter Cards Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {CHAPTERS.map((chapter, idx) => {
            const isUnlocked = chapter.id <= campaign.highestUnlockedChapter;
            const isCompleted = campaign.completedChapters.includes(chapter.id);
            const coverArt =
              chapter.id === 1
                ? ART.citadelPanorama
                : chapter.id === 2
                  ? ART.arenaAshPlains
                  : ART.arenaVolcanicSiege;

            return (
              <motion.article
                key={chapter.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.08, duration: 0.45 }}
                className={`flex flex-col rounded-2xl overflow-hidden ${
                  isCompleted
                    ? 'panel-gold'
                    : isUnlocked
                      ? 'panel-obsidian border-gold-500/50'
                      : 'panel-obsidian opacity-75'
                }`}
              >
                {/* Chapter Artwork Header */}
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
                        'linear-gradient(180deg, rgba(11,9,12,0.25) 0%, rgba(11,9,12,0.5) 55%, rgba(18,14,21,0.98) 100%)',
                    }}
                  />

                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="rounded-lg border border-gold-400/60 bg-obsidian-950/85 px-2.5 py-1 font-display text-xs font-bold tracking-widest text-gold-300">
                      CHAP. {ROMAN[idx] ?? chapter.id}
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
                    ) : null}
                  </div>

                  <div className="absolute bottom-3 left-4 right-4">
                    <h3 className="font-display text-lg sm:text-xl text-gold-300 leading-tight drop-shadow">
                      {chapter.title}
                    </h3>
                    <p className="text-xs text-parchment-300/90 mt-0.5">{chapter.subtitle}</p>
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <p className="text-xs sm:text-sm text-parchment-200/90 leading-relaxed">
                      {chapter.summary}
                    </p>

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
                      startChapter(chapter.id);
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
          })}
        </section>
      </main>
    </div>
  );
};
