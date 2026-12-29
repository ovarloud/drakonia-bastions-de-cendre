import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen,
  Download,
  Flame,
  Play,
  RotateCcw,
  Save,
  ScrollText,
  Share,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ART } from '../data/artManifest';
import { useGameStore } from '../store/gameStore';
import { soundEngine } from '../audio/soundEngine';
import { EmberBackground } from './vfx/EmberBackground';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const TitleScreen: React.FC = () => {
  const hasAutosave = useGameStore((s) => s.hasAutosave);
  const settings = useGameStore((s) => s.settings);
  const continueLastGame = useGameStore((s) => s.continueLastGame);
  const startNewCampaign = useGameStore((s) => s.startNewCampaign);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSaveModalOpen = useGameStore((s) => s.setSaveModalOpen);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);
  const updateSettings = useGameStore((s) => s.updateSettings);

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosHint, setShowIosHint] = useState(false);
  const [showVolumePopover, setShowVolumePopover] = useState(false);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !('MSStream' in window);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone);
    setIsInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    soundEngine.playSfx('click');
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowIosHint(true);
  };

  const handleToggleMute = () => {
    soundEngine.unlock();
    const nextMuted = !settings.muted;
    updateSettings({ muted: nextMuted });
    if (!nextMuted) soundEngine.playSfx('click');
  };

  const canShowInstallButton = !isInstalled && (Boolean(deferredPrompt) || isIos);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-obsidian-950 flex flex-col">
      {/* Full-bleed dark fantasy artwork */}
      <img
        src={ART.titleBanner}
        alt="Drakonia, citadelle de cendre et dragons"
        className="absolute inset-0 h-full w-full object-cover object-center scale-[1.03] select-none pointer-events-none"
      />

      {/* Atmospheric vignettes & lighting */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, rgba(232,93,38,0.12) 0%, rgba(11,9,12,0.52) 48%, rgba(11,9,12,0.94) 100%)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(11,9,12,0.72) 0%, rgba(11,9,12,0.22) 32%, rgba(11,9,12,0.58) 68%, rgba(11,9,12,0.96) 100%)',
        }}
      />

      {/* Drifting embers */}
      <EmberBackground intensity="medium" className="absolute inset-0 pointer-events-none" />

      {/* Top utility bar */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 sm:px-6 pt-safe pb-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-gold-500/30 bg-obsidian-950/70 px-3 py-1.5 backdrop-blur-md">
          <Flame className="h-3.5 w-3.5 text-ember-400" />
          <span className="text-[11px] uppercase tracking-[0.2em] text-gold-300/90 font-semibold">
            Stratégie Dark Fantasy
          </span>
        </div>

        <div className="relative flex items-center gap-2">
          {canShowInstallButton && (
            <button
              type="button"
              onClick={handleInstall}
              className="btn-obsidian inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium min-h-[40px]"
              aria-label="Installer l'application"
            >
              <Download className="h-4 w-4 text-gold-400" />
              <span className="hidden sm:inline">Installer</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowVolumePopover((v) => !v)}
            className="btn-obsidian inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs min-h-[40px] min-w-[40px] justify-center"
            aria-label="Réglages audio"
            title="Volume & Audio"
          >
            {settings.muted ? (
              <VolumeX className="h-4 w-4 text-crimson-500" />
            ) : (
              <Volume2 className="h-4 w-4 text-gold-400" />
            )}
          </button>

          <AnimatePresence>
            {showVolumePopover && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                className="panel-obsidian absolute right-0 top-12 w-60 rounded-xl p-3.5 z-40"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <span className="font-display text-xs uppercase tracking-widest text-gold-300">
                    Ambiance Audio
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowVolumePopover(false)}
                    className="text-parchment-400 hover:text-gold-300 p-0.5"
                    aria-label="Fermer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2.5 mb-3">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="btn-obsidian rounded-lg p-2"
                    aria-label={settings.muted ? 'Activer le son' : 'Couper le son'}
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
                      updateSettings({
                        masterVolume: Number(e.target.value) / 100,
                        muted: false,
                      })
                    }
                    className="w-full accent-amber-500"
                    aria-label="Volume principal"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => updateSettings({ musicEnabled: !settings.musicEnabled })}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      settings.musicEnabled
                        ? 'border-gold-500/60 bg-gold-500/15 text-gold-300'
                        : 'border-obsidian-600 bg-obsidian-900/60 text-parchment-400'
                    }`}
                  >
                    Musique : {settings.musicEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ sfxEnabled: !settings.sfxEnabled })}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      settings.sfxEnabled
                        ? 'border-gold-500/60 bg-gold-500/15 text-gold-300'
                        : 'border-obsidian-600 bg-obsidian-900/60 text-parchment-400'
                    }`}
                  >
                    Effets : {settings.sfxEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Main monumental title & action stack */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-10 text-center">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="flex flex-col items-center max-w-2xl w-full"
        >
          {/* Ornamental crest */}
          <div className="flex items-center gap-3 mb-2 w-full max-w-xs">
            <div className="rune-divider flex-1" />
            <Flame className="h-5 w-5 text-ember-400 drop-shadow-[0_0_10px_rgba(245,110,40,0.8)]" />
            <div className="rune-divider flex-1" />
          </div>

          <h1 className="font-display gilded-text font-bold tracking-[0.14em] leading-none text-5xl sm:text-7xl md:text-8xl select-none">
            DRAKONIA
          </h1>

          <p className="mt-2 sm:mt-3 font-display text-lg sm:text-2xl tracking-[0.22em] uppercase text-gold-300 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            Les Bastions de Cendre
          </p>

          <div className="rune-divider w-48 sm:w-72 my-4" />

          <p className="text-xs sm:text-sm text-parchment-200/85 max-w-md leading-relaxed drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] mb-7 sm:mb-9">
            Rebâtissez l&apos;Ordre draconique, rassemblez les Héros Légendaires et brisez
            la Légion d&apos;Obsidienne au cœur des terres volcaniques.
          </p>

          {/* Action Menu */}
          <div className="w-full max-w-xs sm:max-w-sm flex flex-col gap-2.5 sm:gap-3">
            {hasAutosave && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  continueLastGame();
                }}
                className="btn-ember w-full rounded-xl px-5 py-3.5 min-h-[50px] flex items-center justify-center gap-2.5 font-display tracking-[0.12em] uppercase text-sm sm:text-base font-semibold"
              >
                <Play className="h-4 w-4 fill-current" />
                Continuer
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                startNewCampaign();
              }}
              className={`${
                hasAutosave ? 'btn-gilded' : 'btn-ember'
              } w-full rounded-xl px-5 py-3.5 min-h-[48px] flex items-center justify-center gap-2.5 font-display tracking-[0.12em] uppercase text-sm font-semibold`}
            >
              {hasAutosave ? (
                <RotateCcw className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              Nouvelle Campagne
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setScreen('campaign');
              }}
              className="btn-obsidian w-full rounded-xl px-5 py-3 min-h-[46px] flex items-center justify-center gap-2.5 font-display tracking-[0.1em] uppercase text-xs sm:text-sm"
            >
              <ScrollText className="h-4 w-4 text-gold-400" />
              Chapitres
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setSaveModalOpen(true);
                }}
                className="btn-obsidian rounded-xl px-3 py-3 min-h-[46px] flex items-center justify-center gap-2 font-display tracking-[0.06em] uppercase text-[11px] sm:text-xs"
              >
                <Save className="h-4 w-4 text-gold-400 shrink-0" />
                Sauvegardes
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('click');
                  setCodexOpen(true);
                }}
                className="btn-obsidian rounded-xl px-3 py-3 min-h-[46px] flex items-center justify-center gap-2 font-display tracking-[0.06em] uppercase text-[11px] sm:text-xs"
              >
                <BookOpen className="h-4 w-4 text-gold-400 shrink-0" />
                Codex Draconique
              </button>
            </div>
          </div>
        </motion.div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 px-4 pb-safe pt-2 text-center text-[11px] text-parchment-400/75 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-3">
        <span>Chroniques de Cendre · v1.0</span>
        <span className="hidden sm:inline text-gold-600/60">•</span>
        <span>PC, iPhone &amp; Android (hors-ligne)</span>
      </footer>

      {/* iOS / Manual PWA Install Hint */}
      <AnimatePresence>
        {showIosHint && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowIosHint(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="panel-gold max-w-sm w-full rounded-2xl p-5 text-left"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <h3 className="font-display text-lg text-gold-300">
                  Installer Drakonia
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIosHint(false)}
                  className="text-parchment-400 hover:text-gold-300 p-1"
                  aria-label="Fermer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm text-parchment-200 leading-relaxed mb-3">
                Pour jouer en plein écran hors-ligne sur votre appareil :
              </p>
              <ol className="space-y-2 text-xs text-parchment-300 list-decimal list-inside mb-4">
                <li className="leading-relaxed">
                  Touchez l&apos;icône <Share className="inline h-3.5 w-3.5 text-gold-400 mx-0.5" />{' '}
                  <strong>Partager</strong> dans Safari (ou le menu de votre navigateur).
                </li>
                <li className="leading-relaxed">
                  Sélectionnez <strong>« Sur l&apos;écran d&apos;accueil »</strong> puis confirmez.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIosHint(false)}
                className="btn-gilded w-full rounded-xl py-2.5 text-xs font-display uppercase tracking-widest"
              >
                Compris
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
