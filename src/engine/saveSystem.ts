import type {
  CampaignProgress,
  ChapterRuntimeState,
  GameSettings,
  SavePayload,
  SaveSlotMeta,
} from '../types/game';

const STORAGE_PREFIX = 'drakonia_bastions_v1_';
const AUTOSAVE_KEY = `${STORAGE_PREFIX}autosave`;
const SLOTS_INDEX_KEY = `${STORAGE_PREFIX}slots_index`;
const SLOT_PREFIX = `${STORAGE_PREFIX}slot_`;
const SETTINGS_KEY = `${STORAGE_PREFIX}settings`;

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.7,
  musicEnabled: true,
  sfxEnabled: true,
  muted: false,
  combatSpeed: 'normal',
};

const memoryFallback = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fallback below if storage is unavailable (private mode / quota / Node tests).
  }
  return memoryFallback.get(key) ?? null;
}

function writeRaw(key: string, value: string): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // Fallback below.
  }
  memoryFallback.set(key, value);
  return true;
}

function removeRaw(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
      return;
    }
  } catch {
    // Fallback below.
  }
  memoryFallback.delete(key);
}

function buildMeta(
  slotId: string,
  label: string,
  chapterState: ChapterRuntimeState,
  chapterTitle: string,
  heroName: string,
): SaveSlotMeta {
  const activeHero =
    chapterState.heroes.find((h) => h.id === chapterState.activeHeroId) ??
    chapterState.heroes.find((h) => h.owner === 'player');

  return {
    slotId,
    label,
    savedAt: new Date().toISOString(),
    chapterId: chapterState.chapterId,
    chapterTitle,
    day: chapterState.day,
    week: chapterState.week,
    heroName,
    heroLevel: activeHero?.level ?? 1,
  };
}

function buildPayload(
  slotId: string,
  label: string,
  campaign: CampaignProgress,
  chapterState: ChapterRuntimeState,
  settings: GameSettings,
  chapterTitle: string,
  heroName: string,
): SavePayload {
  return {
    version: 1,
    meta: buildMeta(slotId, label, chapterState, chapterTitle, heroName),
    campaign,
    chapterState,
    settings,
  };
}

function writeSlotIndex(slots: SaveSlotMeta[]): void {
  writeRaw(SLOTS_INDEX_KEY, JSON.stringify(slots));
}

export function listSaveSlots(): SaveSlotMeta[] {
  const raw = readRaw(SLOTS_INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SaveSlotMeta[];
  } catch {
    return [];
  }
}

export function hasAutosave(): boolean {
  return readRaw(AUTOSAVE_KEY) !== null;
}

export function saveAutosave(
  campaign: CampaignProgress,
  chapterState: ChapterRuntimeState,
  settings: GameSettings,
  chapterTitle = `Chapitre ${chapterState.chapterId}`,
  heroName = 'Seigneur Draconique',
): SavePayload {
  const payload = buildPayload(
    'autosave',
    'Sauvegarde automatique',
    campaign,
    chapterState,
    settings,
    chapterTitle,
    heroName,
  );
  writeRaw(AUTOSAVE_KEY, JSON.stringify(payload));
  return payload;
}

export function loadAutosave(): SavePayload | null {
  const raw = readRaw(AUTOSAVE_KEY);
  if (!raw) return null;
  const result = parseImportedJson(raw);
  return result.ok ? result.payload : null;
}

export function saveGameSlot(
  slotId: string,
  label: string,
  campaign: CampaignProgress,
  chapterState: ChapterRuntimeState,
  settings: GameSettings,
  chapterTitle = `Chapitre ${chapterState.chapterId}`,
  heroName = 'Seigneur Draconique',
): SaveSlotMeta {
  const payload = buildPayload(
    slotId,
    label,
    campaign,
    chapterState,
    settings,
    chapterTitle,
    heroName,
  );
  writeRaw(`${SLOT_PREFIX}${slotId}`, JSON.stringify(payload));

  const slots = listSaveSlots().filter((s) => s.slotId !== slotId);
  slots.unshift(payload.meta);
  writeSlotIndex(slots);
  return payload.meta;
}

export function loadGameSlot(slotId: string): SavePayload | null {
  const raw = readRaw(`${SLOT_PREFIX}${slotId}`);
  if (!raw) return null;
  const result = parseImportedJson(raw);
  return result.ok ? result.payload : null;
}

export function deleteSaveSlot(slotId: string): SaveSlotMeta[] {
  removeRaw(`${SLOT_PREFIX}${slotId}`);
  const slots = listSaveSlots().filter((s) => s.slotId !== slotId);
  writeSlotIndex(slots);
  return slots;
}

export function loadSettings(): GameSettings {
  const raw = readRaw(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.masterVolume))
          : DEFAULT_SETTINGS.masterVolume,
      musicEnabled:
        typeof parsed.musicEnabled === 'boolean'
          ? parsed.musicEnabled
          : DEFAULT_SETTINGS.musicEnabled,
      sfxEnabled:
        typeof parsed.sfxEnabled === 'boolean'
          ? parsed.sfxEnabled
          : DEFAULT_SETTINGS.sfxEnabled,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      combatSpeed: parsed.combatSpeed === 'fast' ? 'fast' : 'normal',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  writeRaw(SETTINGS_KEY, JSON.stringify(settings));
}

export function exportPayloadToJson(payload: SavePayload): string {
  return JSON.stringify(payload, null, 2);
}

export function parseImportedJson(
  rawJson: string,
): { ok: true; payload: SavePayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'JSON invalide ou corrompu.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Structure de sauvegarde invalide.' };
  }

  const candidate = parsed as Partial<SavePayload>;
  if (candidate.version !== 1) {
    return { ok: false, error: 'Version de sauvegarde non prise en charge.' };
  }

  if (!candidate.meta || typeof candidate.meta !== 'object') {
    return { ok: false, error: 'Métadonnées de sauvegarde manquantes.' };
  }

  if (
    !candidate.campaign ||
    typeof candidate.campaign !== 'object' ||
    typeof candidate.campaign.highestUnlockedChapter !== 'number' ||
    !Array.isArray(candidate.campaign.completedChapters) ||
    !Array.isArray(candidate.campaign.unlockedLegendaryHeroIds)
  ) {
    return { ok: false, error: 'Progression de campagne invalide.' };
  }

  if (
    !candidate.chapterState ||
    typeof candidate.chapterState !== 'object' ||
    typeof candidate.chapterState.chapterId !== 'number' ||
    !Array.isArray(candidate.chapterState.terrain) ||
    !Array.isArray(candidate.chapterState.revealed) ||
    !Array.isArray(candidate.chapterState.towns) ||
    !Array.isArray(candidate.chapterState.heroes) ||
    !Array.isArray(candidate.chapterState.objects) ||
    !Array.isArray(candidate.chapterState.quests)
  ) {
    return { ok: false, error: 'État de chapitre invalide.' };
  }

  const mergedSettings: GameSettings = {
    ...DEFAULT_SETTINGS,
    ...(candidate.settings && typeof candidate.settings === 'object' ? candidate.settings : {}),
  };

  return {
    ok: true,
    payload: {
      version: 1,
      meta: candidate.meta as SaveSlotMeta,
      campaign: candidate.campaign as CampaignProgress,
      chapterState: candidate.chapterState as ChapterRuntimeState,
      settings: mergedSettings,
    },
  };
}
