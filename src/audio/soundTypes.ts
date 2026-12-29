export type MusicTrack = 'menu' | 'map' | 'citadel' | 'combat' | 'none';

export type SfxId =
  | 'click'
  | 'march'
  | 'build'
  | 'recruit'
  | 'sword'
  | 'arrow'
  | 'fire_spell'
  | 'dragon_breath'
  | 'heal'
  | 'hit'
  | 'victory'
  | 'defeat'
  | 'legendary_loot'
  | 'level_up';

export interface SoundEngineApi {
  unlock(): void;
  setMusic(track: MusicTrack): void;
  playSfx(sfx: SfxId): void;
  applySettings(opts: {
    masterVolume: number;
    musicEnabled: boolean;
    sfxEnabled: boolean;
    muted: boolean;
  }): void;
}
