import React, { Component, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { useGameStore } from './store/gameStore';
import { soundEngine } from './audio/soundEngine';
import { TitleScreen } from './components/TitleScreen';
import { CampaignSelect } from './components/CampaignSelect';
import { AdventureScreen } from './components/AdventureScreen';
import { CitadelScreen } from './components/CitadelScreen';
import { CombatScreen } from './components/CombatScreen';
import { HeroSheetModal } from './components/HeroSheetModal';
import {
  ActiveGameModal,
  CodexModal,
  QuestJournalModal,
  SaveLoadModal,
} from './components/Modals';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class GameErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Erreur inattendue' };
  }

  componentDidCatch(error: Error) {
    console.error('[Drakonia] Erreur fatale UI:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] w-full bg-obsidian-950 flex items-center justify-center p-6">
          <div className="panel-gold max-w-md w-full rounded-2xl p-6 text-center space-y-4">
            <AlertTriangle className="h-10 w-10 text-ember-400 mx-auto" />
            <h1 className="font-display text-2xl text-gold-300">
              Les Flammes se sont éteintes
            </h1>
            <p className="text-sm text-parchment-300 leading-relaxed">
              Une erreur inattendue est survenue lors du rendu de la chronique :{' '}
              <span className="text-red-300 font-mono text-xs">{this.state.message}</span>
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-ember w-full rounded-xl py-3 px-4 font-display uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Recharger le Bastion
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const TOAST_TONES = {
  info: 'border-gold-500/45 bg-obsidian-900/95 text-parchment-100',
  gold: 'border-gold-400/75 bg-amber-950/90 text-gold-300 shadow-gold',
  ember: 'border-ember-500/75 bg-orange-950/90 text-orange-200 shadow-ember',
  legendary: 'border-amber-300/90 bg-gradient-to-r from-amber-950/95 to-red-950/95 text-amber-200 shadow-gold',
  danger: 'border-crimson-500/80 bg-crimson-900/90 text-red-100',
  success: 'border-emerald-500/70 bg-emerald-950/90 text-emerald-200',
} as const;

export function App() {
  const screen = useGameStore((s) => s.screen);
  const settings = useGameStore((s) => s.settings);
  const toast = useGameStore((s) => s.toast);
  const heroSheetOpen = useGameStore((s) => s.heroSheetOpen);
  const questJournalOpen = useGameStore((s) => s.questJournalOpen);
  const codexOpen = useGameStore((s) => s.codexOpen);
  const saveModalOpen = useGameStore((s) => s.saveModalOpen);
  const modals = useGameStore((s) => s.modals);

  const clearToast = useGameStore((s) => s.clearToast);
  const setHeroSheetOpen = useGameStore((s) => s.setHeroSheetOpen);
  const setQuestJournalOpen = useGameStore((s) => s.setQuestJournalOpen);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);
  const setSaveModalOpen = useGameStore((s) => s.setSaveModalOpen);
  const dismissModal = useGameStore((s) => s.dismissModal);

  // Unlock Web Audio on first user interaction
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Sync audio settings
  useEffect(() => {
    soundEngine.applySettings({
      masterVolume: settings.masterVolume,
      musicEnabled: settings.musicEnabled,
      sfxEnabled: settings.sfxEnabled,
      muted: settings.muted,
    });
  }, [settings.masterVolume, settings.musicEnabled, settings.sfxEnabled, settings.muted]);

  // Switch music track per screen
  useEffect(() => {
    const track =
      screen === 'title' || screen === 'campaign'
        ? 'menu'
        : screen === 'adventure'
          ? 'map'
          : screen === 'citadel'
            ? 'citadel'
            : screen === 'combat'
              ? 'combat'
              : 'none';
    soundEngine.setMusic(track);
  }, [screen]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      clearToast();
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  // Global Escape shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (saveModalOpen) {
        setSaveModalOpen(false);
      } else if (codexOpen) {
        setCodexOpen(false);
      } else if (questJournalOpen) {
        setQuestJournalOpen(false);
      } else if (heroSheetOpen) {
        setHeroSheetOpen(false);
      } else if (modals.length > 0) {
        const top = modals[0];
        if (
          top.type !== 'chest_choice' &&
          top.type !== 'level_up' &&
          top.type !== 'chapter_victory' &&
          top.type !== 'game_over'
        ) {
          dismissModal();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    saveModalOpen,
    codexOpen,
    questJournalOpen,
    heroSheetOpen,
    modals,
    setSaveModalOpen,
    setCodexOpen,
    setQuestJournalOpen,
    setHeroSheetOpen,
    dismissModal,
  ]);

  return (
    <GameErrorBoundary>
      <div className="relative min-h-[100dvh] w-full bg-obsidian-950 text-parchment-200 overflow-x-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={screen}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            className="min-h-[100dvh] w-full"
          >
            {screen === 'title' && <TitleScreen />}
            {screen === 'campaign' && <CampaignSelect />}
            {screen === 'adventure' && <AdventureScreen />}
            {screen === 'citadel' && <CitadelScreen />}
            {screen === 'combat' && <CombatScreen />}
          </motion.div>
        </AnimatePresence>

        {/* Floating Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              className={`fixed left-1/2 -translate-x-1/2 z-[70] max-w-[calc(100vw-2rem)] sm:max-w-md pointer-events-auto ${
                screen === 'combat' ? 'bottom-20 sm:bottom-24' : 'top-16'
              }`}
            >
              <div
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm shadow-obsidian backdrop-blur-md ${
                  TOAST_TONES[toast.tone]
                }`}
              >
                <span className="leading-snug">{toast.text}</span>
                <button
                  type="button"
                  onClick={clearToast}
                  className="opacity-70 hover:opacity-100 shrink-0 p-0.5"
                  aria-label="Fermer la notification"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Overlays & Modals */}
        <AnimatePresence>{heroSheetOpen && <HeroSheetModal />}</AnimatePresence>
        <AnimatePresence>{questJournalOpen && <QuestJournalModal />}</AnimatePresence>
        <AnimatePresence>{codexOpen && <CodexModal />}</AnimatePresence>
        <AnimatePresence>{saveModalOpen && <SaveLoadModal />}</AnimatePresence>
        <AnimatePresence>{modals.length > 0 && <ActiveGameModal />}</AnimatePresence>
      </div>
    </GameErrorBoundary>
  );
}

export default App;
