import type {
  ArtifactSlot,
  BuildingId,
  CampaignProgress,
  ChapterRuntimeState,
  CombatState,
  FactionId,
  GameModal,
  GameSettings,
  HeroTalentId,
  HexCoord,
  SaveSlotMeta,
  ScreenId,
  SpellId,
} from './game';

export interface GameStoreState {
  screen: ScreenId;
  campaign: CampaignProgress;
  chapter: ChapterRuntimeState | null;
  combat: CombatState | null;
  modals: GameModal[];
  settings: GameSettings;
  saveSlots: SaveSlotMeta[];
  hasAutosave: boolean;
  toast: { id: string; text: string; tone: 'info' | 'gold' | 'ember' | 'legendary' | 'danger' | 'success' } | null;
  heroSheetOpen: boolean;
  questJournalOpen: boolean;
  codexOpen: boolean;
  saveModalOpen: boolean;
  canReplayCombat: boolean;
}

export interface GameStoreActions {
  setScreen(screen: ScreenId): void;
  startNewCampaign(): void;
  startChapter(chapterId: number, factionOverride?: FactionId): void;
  continueLastGame(): void;
  selectHero(heroId: string): void;
  previewPathTo(x: number, y: number): void;
  moveSelectedHeroTo(x: number, y: number): void;
  clearPendingPath(): void;
  endDay(): void;
  openCitadel(townId: string): void;
  closeCitadel(): void;
  buildInTown(townId: string, buildingId: BuildingId): boolean;
  recruitInTown(townId: string, unitId: string, quantity: number): boolean;
  transferUnitStack(
    townId: string,
    from: 'town' | 'hero',
    slotIndex: number,
    heroId: string,
  ): void;
  swapArmySlots(heroId: string, slotA: number, slotB: number): void;
  swapTownSlots(townId: string, slotA: number, slotB: number): void;
  splitHeroStack(heroId: string, slotIndex: number): void;
  dismissHeroStack(heroId: string, slotIndex: number): void;
  equipArtifact(heroId: string, artifactId: string): void;
  unequipArtifact(heroId: string, slot: ArtifactSlot): void;
  chooseLevelUpTalent(heroId: string, talentId: HeroTalentId): void;
  resolveChestChoice(choice: 'gold' | 'xp'): void;
  dismissModal(): void;
  dismissAllModals(): void;
  setHeroSheetOpen(open: boolean): void;
  setQuestJournalOpen(open: boolean): void;
  setCodexOpen(open: boolean): void;
  setSaveModalOpen(open: boolean): void;
  clearToast(): void;
  combatSwapDeployment(uidA: string, uidB: string): void;
  combatMoveDeployment(uid: string, target: HexCoord): void;
  combatStartBattle(): void;
  combatSelectSpell(spellId: SpellId | null): void;
  combatActOnHex(coord: HexCoord): void;
  combatWait(): void;
  combatDefend(): void;
  combatToggleAuto(): void;
  combatStepAuto(): void;
  combatFlee(): void;
  combatReplayManual(): void;
  combatCloseResult(): void;
  clearVfx(): void;
  saveToSlot(slotId: string, label?: string): void;
  loadFromSlot(slotId: string): boolean;
  deleteSlot(slotId: string): void;
  exportSaveJson(): string | null;
  importSaveJson(rawJson: string): { ok: boolean; error?: string };
  updateSettings(partial: Partial<GameSettings>): void;
}

export type GameStore = GameStoreState & GameStoreActions;
