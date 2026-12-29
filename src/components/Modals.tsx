import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Download,
  Flame,
  Lock,
  Save,
  ScrollText,
  Skull,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GameIcon } from './GameIcon';
import {
  ARTIFACT_SETS,
  ARTIFACTS,
  DRACONIC_UNIT_ORDER,
  FACTIONS,
  getArtifact,
  getHeroDef,
  HERO_DEFINITIONS,
  PLAYABLE_FACTIONS,
  RARITY_LABELS,
  SLOT_LABELS,
  TALENTS,
  UNITS,
} from '../data';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { EmberBackground } from './vfx/EmberBackground';
import type { FactionId, Rarity } from '../types/game';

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

const CATEGORY_BADGE = {
  main: { label: 'Principale', className: 'border-ember-500/60 bg-orange-950/70 text-orange-200' },
  side: { label: 'Secondaire', className: 'border-gold-500/50 bg-amber-950/60 text-gold-300' },
  legendary: { label: 'Légendaire', className: 'border-amber-300/75 bg-amber-900/60 text-amber-100' },
} as const;

export const ActiveGameModal: React.FC = () => {
  const modal = useGameStore((s) => s.modals[0]);
  const chapter = useGameStore((s) => s.chapter);
  const dismissModal = useGameStore((s) => s.dismissModal);
  const resolveChestChoice = useGameStore((s) => s.resolveChestChoice);
  const chooseLevelUpTalent = useGameStore((s) => s.chooseLevelUpTalent);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);

  if (!modal) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
    >
      {modal.type === 'chest_choice' && (
        <motion.div
          initial={{ scale: 0.92, y: 14 }}
          animate={{ scale: 1, y: 0 }}
          className="panel-gold max-w-md w-full rounded-2xl p-5 sm:p-6 text-center space-y-5"
        >
          <div className="mx-auto h-14 w-14 rounded-full border border-gold-400/70 bg-amber-950/70 flex items-center justify-center shadow-gold">
            <Coins className="h-7 w-7 text-gold-300" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-gold-400 font-semibold">
              Butin de cendre
            </p>
            <h2 className="font-display text-2xl text-gold-300 mt-1">{modal.title}</h2>
            <p className="text-xs sm:text-sm text-parchment-300 mt-2">
              Choisissez comment employer ce trésor ancien :
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('recruit');
                resolveChestChoice('gold');
              }}
              className="btn-gilded rounded-xl p-4 flex flex-col items-center gap-1.5"
            >
              <Coins className="h-6 w-6 text-gold-300" />
              <span className="font-display text-lg">+{modal.gold} Or</span>
              <span className="text-[11px] opacity-85">Financer le bastion</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('level_up');
                resolveChestChoice('xp');
              }}
              className="btn-ember rounded-xl p-4 flex flex-col items-center gap-1.5"
            >
              <Sparkles className="h-6 w-6 text-orange-100" />
              <span className="font-display text-lg">+{modal.xp} XP</span>
              <span className="text-[11px] opacity-85">Élever le héros</span>
            </button>
          </div>
        </motion.div>
      )}

      {modal.type === 'level_up' && (() => {
        const hero = chapter?.heroes.find((h) => h.id === modal.heroId);
        const heroDef = hero ? getHeroDef(hero.definitionId) : null;
        return (
          <motion.div
            initial={{ scale: 0.92, y: 14 }}
            animate={{ scale: 1, y: 0 }}
            className="panel-gold max-w-2xl w-full rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="text-center space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/60 bg-gold-500/15 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-gold-300 font-semibold">
                <Sparkles className="h-3.5 w-3.5" /> Montée de niveau
              </div>
              <h2 className="font-display text-2xl sm:text-3xl gilded-text">
                Niveau {modal.newLevel} !
              </h2>
              <p className="text-xs sm:text-sm text-parchment-200">
                {heroDef ? `${heroDef.name} ` : 'Votre héros '}gagne{' '}
                <strong className="text-emerald-300">+1 {modal.statGained}</strong>. Choisissez un talent :
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {modal.talentChoices.map((talentId) => {
                const talent = TALENTS[talentId];
                const currentRank = hero?.talents[talentId] ?? 0;
                return (
                  <button
                    key={talentId}
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('level_up');
                      chooseLevelUpTalent(modal.heroId, talentId);
                    }}
                    className="panel-obsidian hover:border-gold-400 hover:shadow-gold rounded-xl p-4 text-left flex flex-col justify-between gap-3 transition group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gold-500/35 bg-obsidian-950/80">
                          <GameIcon name={talent.icon} className="h-5 w-5 text-gold-300" />
                        </span>
                        <span className="rounded-full border border-gold-500/40 bg-obsidian-950 px-2 py-0.5 text-[10px] text-gold-300">
                          Rang {currentRank} → {currentRank + 1}/{talent.maxRank}
                        </span>
                      </div>
                      <h3 className="font-display text-sm sm:text-base text-gold-300 group-hover:text-amber-200">
                        {talent.name}
                      </h3>
                      <p className="text-xs text-parchment-300 mt-1.5 leading-relaxed">
                        {talent.description}
                      </p>
                    </div>
                    <span className="btn-gilded rounded-lg py-2 text-center font-display text-[11px] uppercase tracking-wider">
                      Choisir
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        );
      })()}

      {modal.type === 'legendary_unlock' && (() => {
        const heroDef = getHeroDef(modal.heroId);
        return (
          <motion.div
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="relative panel-gold rarity-legendary max-w-lg w-full rounded-2xl p-6 text-center space-y-4 overflow-hidden"
          >
            <EmberBackground intensity="high" className="absolute inset-0 pointer-events-none opacity-65" />
            <div className="relative z-10 space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-950/80 px-3 py-1 text-[10px] uppercase tracking-[0.2em] text-amber-200 font-bold">
                <Crown className="h-3.5 w-3.5" /> Héros Légendaire Débloqué
              </div>

              <div className="mx-auto h-28 w-28 sm:h-32 sm:w-32 rounded-full overflow-hidden border-[3px] border-amber-300 shadow-[0_0_32px_rgba(245,158,11,0.55)]">
                <img
                  src={heroDef.portrait}
                  alt={heroDef.name}
                  className="h-full w-full object-cover"
                />
              </div>

              <div>
                <h2 className="font-display text-2xl sm:text-3xl gilded-text">{heroDef.name}</h2>
                <p className="text-xs text-amber-200/90 mt-0.5">{heroDef.title}</p>
              </div>

              <p className="text-xs text-parchment-200/90 leading-relaxed">{modal.reason}</p>

              <div className="rounded-xl border border-gold-400/40 bg-obsidian-950/75 p-3 text-left space-y-1">
                <div className="text-xs font-display text-gold-300">
                  Spécialité : {heroDef.specialty.name}
                </div>
                <p className="text-[11px] text-parchment-300">{heroDef.specialty.description}</p>
              </div>

              <p className="text-[11px] italic text-parchment-300/85">« {heroDef.lore} »</p>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  dismissModal();
                }}
                className="btn-gilded w-full rounded-xl py-3 font-display uppercase tracking-widest text-xs"
              >
                Accueillir la Légende
              </button>
            </div>
          </motion.div>
        );
      })()}

      {modal.type === 'artifact_found' && (() => {
        const art = getArtifact(modal.artifactId);
        const setDef = art.setId ? ARTIFACT_SETS[art.setId] : null;
        return (
          <motion.div
            initial={{ scale: 0.9, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            className={`max-w-md w-full rounded-2xl p-5 sm:p-6 text-center space-y-4 rarity-${art.rarity}`}
          >
            <div className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/50 bg-obsidian-950/80 px-3 py-1 text-[10px] uppercase tracking-[0.18em] text-gold-300">
              <Sparkles className="h-3.5 w-3.5" /> Relique découverte
            </div>

            {art.art ? (
              <img
                src={art.art}
                alt={art.name}
                className="mx-auto h-28 w-28 rounded-xl object-cover border-2 border-gold-400/70 shadow-gold"
              />
            ) : (
              <div className="mx-auto h-20 w-20 rounded-2xl border border-gold-400/50 bg-obsidian-950/80 flex items-center justify-center">
                <GameIcon name={art.icon} className="h-10 w-10 text-gold-300" />
              </div>
            )}

            <div>
              <h2 className={`font-display text-2xl ${RARITY_TEXT[art.rarity]}`}>{art.name}</h2>
              <p className="text-xs text-parchment-300 mt-0.5">
                {RARITY_LABELS[art.rarity]} · {SLOT_LABELS[art.slot]}
              </p>
              {modal.sourceTitle && modal.sourceTitle.trim() !== art.name.trim() && (
                <p className="text-[11px] text-parchment-400 mt-0.5">{modal.sourceTitle}</p>
              )}
            </div>

            <div className="rounded-xl border border-gold-500/25 bg-obsidian-950/75 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-300">{art.effectText}</p>
              <p className="text-xs italic text-parchment-300/85">« {art.lore} »</p>
            </div>

            {setDef && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-950/35 p-2.5 text-[11px] text-amber-200">
                Membre de la panoplie <strong>{setDef.name}</strong> ({setDef.pieces.length} pièces)
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                dismissModal();
              }}
              className="btn-gilded w-full rounded-xl py-3 font-display uppercase tracking-widest text-xs"
            >
              Réclamer la relique
            </button>
          </motion.div>
        );
      })()}

      {modal.type === 'narrative' && (
        <motion.div
          initial={{ scale: 0.94, y: 12 }}
          animate={{ scale: 1, y: 0 }}
          className="panel-gold max-w-lg w-full rounded-2xl p-6 space-y-4"
        >
          <div className="text-center space-y-1">
            {modal.subtitle && (
              <p className="text-[10px] uppercase tracking-[0.2em] text-gold-400 font-semibold">
                {modal.subtitle}
              </p>
            )}
            <h2 className="font-display text-2xl gilded-text">{modal.title}</h2>
          </div>
          <div className="rune-divider" />
          <div className="space-y-3 text-sm text-parchment-200 leading-relaxed max-h-[55dvh] overflow-y-auto pr-1">
            {modal.paragraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              dismissModal();
            }}
            className="btn-ember w-full rounded-xl py-3 font-display uppercase tracking-widest text-xs"
          >
            {modal.ctaLabel ?? 'Continuer'}
          </button>
        </motion.div>
      )}

      {modal.type === 'quest_complete' && (
        <motion.div
          initial={{ scale: 0.92, y: 12 }}
          animate={{ scale: 1, y: 0 }}
          className="panel-gold max-w-md w-full rounded-2xl p-6 text-center space-y-4"
        >
          <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto" />
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-300 font-semibold">
              Quête accomplie
            </p>
            <h2 className="font-display text-2xl text-gold-300 mt-1">{modal.questTitle}</h2>
          </div>
          <p className="text-xs sm:text-sm text-parchment-200">{modal.rewardText}</p>
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              dismissModal();
            }}
            className="btn-gilded w-full rounded-xl py-3 font-display uppercase tracking-widest text-xs"
          >
            Fermer
          </button>
        </motion.div>
      )}

      {modal.type === 'chapter_victory' && (
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="relative panel-gold rarity-legendary max-w-xl w-full rounded-2xl p-6 text-center space-y-4 overflow-hidden"
        >
          <EmberBackground intensity="medium" className="absolute inset-0 pointer-events-none opacity-60" />
          <div className="relative z-10 space-y-4">
            <Crown className="h-12 w-12 text-amber-300 mx-auto drop-shadow-[0_0_16px_rgba(245,158,11,0.7)]" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-amber-200 font-bold">
                Chapitre {modal.chapterId} accompli !
              </p>
              <h2 className="font-display text-2xl sm:text-3xl gilded-text mt-1">
                {modal.title}
              </h2>
            </div>
            <div className="rune-divider" />
            <div className="space-y-2.5 text-sm text-parchment-200 leading-relaxed max-h-[40dvh] overflow-y-auto pr-1 text-left">
              {modal.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              {modal.nextChapterId && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('victory');
                    dismissModal();
                    startChapter(modal.nextChapterId!);
                  }}
                  className="btn-ember flex-1 rounded-xl py-3 font-display uppercase tracking-widest text-xs"
                >
                  Chapitre suivant
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  dismissModal();
                  setScreen('campaign');
                }}
                className="btn-gilded flex-1 rounded-xl py-3 font-display uppercase tracking-widest text-xs"
              >
                Retour aux chapitres
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {modal.type === 'game_over' && (
        <motion.div
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="panel-ember max-w-md w-full rounded-2xl p-6 text-center space-y-4 border-crimson-500/80"
        >
          <Skull className="h-12 w-12 text-crimson-500 mx-auto" />
          <h2 className="font-display text-2xl sm:text-3xl text-red-200">
            Les Cendres l&apos;emportent
          </h2>
          <p className="text-sm text-parchment-200 leading-relaxed">{modal.reason}</p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            {chapter && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  dismissModal();
                  startChapter(chapter.chapterId);
                }}
                className="btn-ember flex-1 rounded-xl py-3 font-display uppercase tracking-wider text-xs"
              >
                Recommencer le chapitre
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                dismissModal();
                setScreen('title');
              }}
              className="btn-obsidian flex-1 rounded-xl py-3 font-display uppercase tracking-wider text-xs"
            >
              Menu principal
            </button>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
};

export const QuestJournalModal: React.FC = () => {
  const chapter = useGameStore((s) => s.chapter);
  const setQuestJournalOpen = useGameStore((s) => s.setQuestJournalOpen);

  if (!chapter) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={() => setQuestJournalOpen(false)}
    >
      <motion.div
        initial={{ scale: 0.95, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        className="panel-gold max-w-xl w-full max-h-[88dvh] rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between p-4 sm:p-5 border-b border-gold-500/25">
          <div className="flex items-center gap-2.5">
            <ScrollText className="h-5 w-5 text-gold-400" />
            <h2 className="font-display text-lg sm:text-xl text-gold-300">
              Journal des Quêtes
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setQuestJournalOpen(false)}
            className="btn-obsidian rounded-lg p-2"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 pb-safe">
          {chapter.quests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.targetCount)) * 100));
            const cat = CATEGORY_BADGE[q.category];
            return (
              <div
                key={q.id}
                className={`rounded-xl p-4 border ${
                  q.completed
                    ? 'border-emerald-500/50 bg-emerald-950/25'
                    : 'panel-obsidian'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider font-semibold ${cat.className}`}>
                        {cat.label}
                      </span>
                      {q.completed && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Accomplie
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-sm sm:text-base text-gold-300">
                      {q.title}
                    </h3>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-parchment-200 shrink-0">
                    {q.progress}/{q.targetCount}
                  </span>
                </div>
                <p className="text-xs text-parchment-300 mt-1.5 leading-relaxed">
                  {q.description}
                </p>
                <div className="mt-2.5 h-2 rounded-full bg-obsidian-950 border border-gold-500/20 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      q.completed
                        ? 'bg-emerald-400'
                        : 'bg-gradient-to-r from-ember-600 to-gold-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-gold-300/90 mt-2">
                  Récompense : {q.rewardText}
                </p>
              </div>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
};

const CODEX_FACTION_FILTERS: { id: 'all' | FactionId; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'draconic', label: 'Draconique' },
  { id: 'obsidian_legion', label: 'Obsidienne' },
  { id: 'goblinoid', label: 'Gobelinoïdes' },
  { id: 'infernal', label: 'Infernale' },
];

export const CodexModal: React.FC = () => {
  const campaign = useGameStore((s) => s.campaign);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);
  const [tab, setTab] = useState<'creatures' | 'heroes' | 'artifacts'>('creatures');
  const [factionFilter, setFactionFilter] = useState<'all' | FactionId>('all');

  const orderedUnits = useMemo(() => {
    const seen = new Set<string>();
    const list: (typeof UNITS)[string][] = [];

    const pushUnit = (id: string) => {
      if (seen.has(id)) return;
      const u = UNITS[id];
      if (!u) return;
      seen.add(id);
      list.push(u);
    };

    for (const id of DRACONIC_UNIT_ORDER) pushUnit(id);
    for (const f of PLAYABLE_FACTIONS) {
      for (const id of f.unitIds) pushUnit(id);
    }
    const extras = Object.values(UNITS)
      .filter((u) => !seen.has(u.id))
      .sort((a, b) => a.tier - b.tier);
    return [...list, ...extras];
  }, []);

  const filteredUnits = useMemo(() => {
    if (factionFilter === 'all') return orderedUnits;
    return orderedUnits.filter((u) => u.factionId === factionFilter);
  }, [orderedUnits, factionFilter]);

  const heroes = useMemo(() => Object.values(HERO_DEFINITIONS), []);
  const sortedArtifacts = useMemo(
    () =>
      Object.values(ARTIFACTS).sort((a, b) => RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity]),
    [],
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4"
      onClick={() => setCodexOpen(false)}
    >
      <motion.div
        initial={{ scale: 0.95, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        className="panel-gold max-w-4xl w-full max-h-[92dvh] rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between p-4 border-b border-gold-500/25">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-gold-400" />
            <h2 className="font-display text-lg sm:text-xl text-gold-300">
              Codex Draconique
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setCodexOpen(false)}
            className="btn-obsidian rounded-lg p-2"
            aria-label="Fermer le Codex"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <nav className="flex border-b border-gold-500/20 bg-obsidian-950/80 px-2 sm:px-4 shrink-0 overflow-x-auto no-scrollbar">
          {[
            { id: 'creatures' as const, label: 'Créatures' },
            { id: 'heroes' as const, label: 'Héros & Légendes' },
            { id: 'artifacts' as const, label: 'Artefacts & Sets' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setTab(t.id);
              }}
              className={`flex-1 sm:flex-initial px-3 sm:px-5 py-3 min-h-[44px] font-display text-xs uppercase tracking-wider border-b-2 transition whitespace-nowrap ${
                tab === t.id
                  ? 'border-gold-400 text-gold-300 bg-gold-500/5'
                  : 'border-transparent text-parchment-400 hover:text-parchment-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 pb-safe">
          {tab === 'creatures' && (
            <div className="space-y-4">
              {/* Faction Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {CODEX_FACTION_FILTERS.map((f) => {
                  const active = factionFilter === f.id;
                  const count =
                    f.id === 'all'
                      ? orderedUnits.length
                      : orderedUnits.filter((u) => u.factionId === f.id).length;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('click');
                        setFactionFilter(f.id);
                      }}
                      className={`rounded-full border px-3 py-1.5 text-[11px] font-display uppercase tracking-wide whitespace-nowrap shrink-0 transition ${
                        active
                          ? 'border-gold-300 bg-amber-950/90 text-gold-200 shadow-gold'
                          : 'border-gold-500/25 bg-obsidian-950/75 text-parchment-300 hover:border-gold-400/60 hover:text-gold-200'
                      }`}
                    >
                      {f.label}{' '}
                      <span className="text-[10px] opacity-80 tabular-nums">({count})</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredUnits.map((unit) => {
                  const faction = FACTIONS[unit.factionId];
                  return (
                    <article key={unit.id} className="panel-obsidian rounded-xl p-3.5 flex gap-3">
                      <img
                        src={unit.portrait}
                        alt={unit.name}
                        className="h-16 w-16 sm:h-20 sm:w-20 rounded-xl object-cover border border-gold-500/45 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm sm:text-base text-gold-300 truncate">
                            {unit.name}
                          </h3>
                          <span className="text-[10px] rounded-full border border-gold-500/35 bg-obsidian-950 px-2 py-0.5 text-parchment-300 shrink-0">
                            Rang {unit.tier}
                          </span>
                        </div>
                        <p className="text-[11px] text-parchment-400 inline-flex items-center gap-1">
                          {faction?.crestIcon && (
                            <GameIcon name={faction.crestIcon} className="h-3 w-3 text-gold-400 shrink-0" />
                          )}
                          <span>{faction?.name ?? unit.factionId}</span>
                        </p>
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-parchment-200">
                          <span>PV {unit.hp}</span>
                          <span>Atq {unit.attack}</span>
                          <span>Déf {unit.defense}</span>
                          <span>Dég {unit.damageMin}-{unit.damageMax}</span>
                          <span>Vit {unit.speed}</span>
                          {unit.range > 1 && <span className="text-amber-300">Tir ({unit.range})</span>}
                          {unit.flying && <span className="text-sky-300">Vol</span>}
                        </div>
                        <p className="text-[11px] text-parchment-300/90 leading-snug">{unit.lore}</p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'heroes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {heroes.map((hero) => {
                const faction = FACTIONS[hero.factionId];
                const isLockedLegendary =
                  hero.isLegendary &&
                  !hero.isEnemyBoss &&
                  !campaign.unlockedLegendaryHeroIds.includes(hero.id);
                return (
                  <article
                    key={hero.id}
                    className={`rounded-xl p-4 flex gap-3.5 ${
                      hero.isLegendary && !hero.isEnemyBoss
                        ? 'rarity-legendary'
                        : hero.isEnemyBoss
                          ? 'panel-ember'
                          : 'panel-obsidian'
                    }`}
                  >
                    <div className="relative h-16 w-16 sm:h-20 sm:w-20 rounded-full overflow-hidden border-2 border-gold-400/60 shrink-0">
                      <img
                        src={hero.portrait}
                        alt={hero.name}
                        className={`h-full w-full object-cover ${isLockedLegendary ? 'grayscale brightness-50' : ''}`}
                      />
                      {isLockedLegendary && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                          <Lock className="h-5 w-5 text-gold-300" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display text-sm sm:text-base text-gold-300">
                          {hero.name}
                        </h3>
                        {hero.isLegendary && !hero.isEnemyBoss && (
                          <Crown className="h-3.5 w-3.5 text-amber-300" />
                        )}
                        {hero.isEnemyBoss && (
                          <span className="rounded-full border border-crimson-500/60 bg-crimson-900/70 px-2 py-0.5 text-[10px] text-red-200">
                            Boss
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-parchment-300">
                        {hero.title}
                        {faction ? (
                          <span className="text-gold-400/90"> · {faction.name}</span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-emerald-300/90 leading-snug">
                        <strong>{hero.specialty.name} :</strong> {hero.specialty.description}
                      </p>
                      {isLockedLegendary ? (
                        <p className="text-[11px] italic text-amber-200/85">
                          Indice : {hero.unlockHint}
                        </p>
                      ) : (
                        <p className="text-[11px] text-parchment-400 leading-snug">{hero.lore}</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tab === 'artifacts' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.values(ARTIFACT_SETS).map((setDef) => (
                  <div key={setDef.id} className="panel-gold rounded-xl p-4 space-y-2">
                    <h3 className="font-display text-base text-gold-300">{setDef.name}</h3>
                    <p className="text-xs italic text-parchment-300">{setDef.lore}</p>
                    <div className="text-[11px] text-emerald-300">(2) {setDef.bonus2Text}</div>
                    <div className="text-[11px] text-amber-300">(3) {setDef.bonus3Text}</div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {setDef.pieces.map((pid) => (
                        <span
                          key={pid}
                          className="rounded border border-gold-500/35 bg-obsidian-950/70 px-2 py-0.5 text-[10px] text-parchment-200"
                        >
                          {getArtifact(pid).name}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sortedArtifacts.map((art) => {
                  const discovered = campaign.discoveredArtifactIds.includes(art.id);
                  return (
                    <div key={art.id} className={`rounded-xl p-3 space-y-1 rarity-${art.rarity}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-display text-sm inline-flex items-center gap-1.5 ${RARITY_TEXT[art.rarity]}`}>
                          <GameIcon name={art.icon} className="h-4 w-4 shrink-0" />
                          {art.name}
                        </span>
                        <span className="text-[10px] text-parchment-300 shrink-0">
                          {RARITY_LABELS[art.rarity]}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-300/90">{art.effectText}</p>
                      <p className="text-[11px] text-parchment-400 leading-snug">
                        {discovered ? art.lore : `Source : ${art.sourceHint}`}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

export const SaveLoadModal: React.FC = () => {
  const chapter = useGameStore((s) => s.chapter);
  const saveSlots = useGameStore((s) => s.saveSlots);
  const hasAutosave = useGameStore((s) => s.hasAutosave);
  const settings = useGameStore((s) => s.settings);
  const setSaveModalOpen = useGameStore((s) => s.setSaveModalOpen);
  const saveToSlot = useGameStore((s) => s.saveToSlot);
  const loadFromSlot = useGameStore((s) => s.loadFromSlot);
  const deleteSlot = useGameStore((s) => s.deleteSlot);
  const exportSaveJson = useGameStore((s) => s.exportSaveJson);
  const importSaveJson = useGameStore((s) => s.importSaveJson);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const continueLastGame = useGameStore((s) => s.continueLastGame);

  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const slotIds = ['slot-1', 'slot-2', 'slot-3'];

  const handleDownload = () => {
    const raw = exportSaveJson();
    if (!raw) {
      setImportMsg({ ok: false, text: 'Aucune sauvegarde à exporter.' });
      return;
    }
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drakonia-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    soundEngine.playSfx('click');
  };

  const handleCopy = async () => {
    const raw = exportSaveJson();
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setImportText(raw);
      setImportMsg({ ok: true, text: 'JSON placé dans la zone ci-dessous.' });
    }
  };

  const handleImport = (raw: string) => {
    if (!raw.trim()) {
      setImportMsg({ ok: false, text: 'Collez un JSON de sauvegarde valide.' });
      return;
    }
    const res = importSaveJson(raw);
    if (res.ok) {
      soundEngine.playSfx('recruit');
      setImportMsg({ ok: true, text: 'Sauvegarde importée avec succès !' });
      setImportText('');
    } else {
      setImportMsg({ ok: false, text: res.error ?? 'Format de sauvegarde invalide.' });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleImport(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => setSaveModalOpen(false)}
    >
      <motion.div
        initial={{ scale: 0.95, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        className="panel-gold max-w-2xl w-full max-h-[92dvh] rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between p-4 border-b border-gold-500/25">
          <div className="flex items-center gap-2.5">
            <Save className="h-5 w-5 text-gold-400" />
            <h2 className="font-display text-lg sm:text-xl text-gold-300">
              Sauvegardes &amp; Options
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSaveModalOpen(false)}
            className="btn-obsidian rounded-lg p-2"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 pb-safe">
          {/* Audio & Gameplay Settings */}
          <section className="panel-obsidian rounded-xl p-4 space-y-3">
            <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400">
              Réglages Audio &amp; Combat
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => updateSettings({ muted: !settings.muted })}
                className="btn-obsidian rounded-lg p-2.5 min-h-[42px] min-w-[42px] flex items-center justify-center"
                aria-label="Couper / activer le son"
              >
                {settings.muted ? (
                  <VolumeX className="h-4 w-4 text-crimson-500" />
                ) : (
                  <Volume2 className="h-4 w-4 text-gold-400" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.masterVolume * 100)}
                onChange={(e) =>
                  updateSettings({ masterVolume: Number(e.target.value) / 100, muted: false })
                }
                className="flex-1 accent-amber-500"
              />
              <span className="text-xs text-gold-300 w-10 text-right tabular-nums">
                {settings.muted ? 'OFF' : `${Math.round(settings.masterVolume * 100)}%`}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <button
                type="button"
                onClick={() => updateSettings({ musicEnabled: !settings.musicEnabled })}
                className={`rounded-lg border py-2 min-h-[40px] ${
                  settings.musicEnabled
                    ? 'border-gold-400/60 bg-gold-500/15 text-gold-300'
                    : 'border-obsidian-600 bg-obsidian-950/60 text-parchment-400'
                }`}
              >
                Musique {settings.musicEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ sfxEnabled: !settings.sfxEnabled })}
                className={`rounded-lg border py-2 min-h-[40px] ${
                  settings.sfxEnabled
                    ? 'border-gold-400/60 bg-gold-500/15 text-gold-300'
                    : 'border-obsidian-600 bg-obsidian-950/60 text-parchment-400'
                }`}
              >
                Effets {settings.sfxEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    combatSpeed: settings.combatSpeed === 'fast' ? 'normal' : 'fast',
                  })
                }
                className="rounded-lg border border-ember-500/50 bg-orange-950/40 text-orange-200 py-2 min-h-[40px]"
              >
                Vitesse : {settings.combatSpeed === 'fast' ? 'Rapide' : 'Normale'}
              </button>
            </div>
          </section>

          {/* Autosave notice */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-gold-500/30 bg-obsidian-950/70 p-3.5">
            <div className="flex items-center gap-2.5 text-xs text-parchment-200">
              <Flame className="h-4 w-4 text-ember-400 shrink-0" />
              <span>
                {hasAutosave
                  ? 'Sauvegarde automatique présente sur cet appareil.'
                  : 'Aucune sauvegarde automatique pour le moment.'}
              </span>
            </div>
            {hasAutosave && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  continueLastGame();
                  setSaveModalOpen(false);
                }}
                className="btn-gilded rounded-lg px-3 py-2 text-xs shrink-0"
              >
                Charger
              </button>
            )}
          </section>

          {/* 3 Manual Slots */}
          <section className="space-y-2.5">
            <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400">
              Emplacements manuels
            </h3>
            {slotIds.map((slotId, index) => {
              const meta = saveSlots.find((s) => s.slotId === slotId);
              return (
                <div
                  key={slotId}
                  className="panel-obsidian rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display text-sm text-gold-300">
                      {meta?.label || `Emplacement ${index + 1}`}
                    </div>
                    {meta ? (
                      <p className="text-[11px] text-parchment-300 mt-0.5 leading-snug">
                        {meta.chapterTitle} · Sem. {meta.week}, Jour {meta.day} · {meta.heroName} (Niv.{' '}
                        {meta.heroLevel})
                        <br />
                        <span className="text-parchment-400">
                          {new Date(meta.savedAt).toLocaleString('fr-FR')}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] italic text-parchment-400 mt-0.5">Vide</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {chapter && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playSfx('click');
                          saveToSlot(slotId, `Emplacement ${index + 1}`);
                        }}
                        className="btn-obsidian rounded-lg px-3 py-2 text-xs min-h-[38px]"
                      >
                        Sauvegarder
                      </button>
                    )}
                    {meta && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            if (loadFromSlot(slotId)) setSaveModalOpen(false);
                          }}
                          className="btn-gilded rounded-lg px-3 py-2 text-xs min-h-[38px]"
                        >
                          Charger
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSfx('click');
                            deleteSlot(slotId);
                          }}
                          className="rounded-lg border border-crimson-500/45 bg-crimson-900/40 hover:bg-crimson-900/75 p-2 text-red-200 min-h-[38px]"
                          aria-label="Supprimer cette sauvegarde"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </section>

          {/* JSON Export / Import */}
          <section className="panel-obsidian rounded-xl p-4 space-y-3">
            <h3 className="font-display text-xs uppercase tracking-[0.18em] text-gold-400">
              Export / Import JSON
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="btn-obsidian rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Download className="h-3.5 w-3.5 text-gold-400" /> Télécharger .json
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="btn-obsidian rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Copy className="h-3.5 w-3.5 text-gold-400" /> {copied ? 'Copié !' : 'Copier JSON'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-obsidian rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Upload className="h-3.5 w-3.5 text-gold-400" /> Importer fichier
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Ou collez ici le contenu d'une sauvegarde JSON..."
              rows={3}
              className="w-full rounded-lg border border-gold-500/25 bg-obsidian-950 px-3 py-2 text-xs text-parchment-200 placeholder:text-parchment-400/50 focus:outline-none focus:border-gold-400"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleImport(importText)}
                className="btn-gilded rounded-lg px-4 py-2 text-xs font-display uppercase tracking-wider min-h-[38px]"
              >
                Importer le texte
              </button>
              {importMsg && (
                <span className={`text-xs ${importMsg.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                  {importMsg.text}
                </span>
              )}
            </div>
          </section>
        </div>
      </motion.div>
    </motion.div>
  );
};
