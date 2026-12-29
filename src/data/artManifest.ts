export const ART = {
  titleBanner: './art/title_banner.webp',
  citadelPanorama: './art/citadel_panorama.webp',
  arenaAshPlains: './art/arena_ash_plains.webp',
  arenaVolcanicSiege: './art/arena_volcanic_siege.webp',
  heroAldric: './art/hero_aldric.webp',
  heroKaelen: './art/hero_kaelen.webp',
  heroVaelora: './art/hero_vaelora.webp',
  heroIgnisRex: './art/hero_ignis_rex.webp',
  unitKobold: './art/unit_kobold.webp',
  unitEmberArcher: './art/unit_ember_archer.webp',
  unitAshDrake: './art/unit_ash_drake.webp',
  unitDraconidKnight: './art/unit_draconid_knight.webp',
  unitFlamePriestess: './art/unit_flame_priestess.webp',
  unitAncientDragon: './art/unit_ancient_dragon.webp',
  enemyGoblinRaider: './art/enemy_goblin_raider.webp',
  enemyObsidianGolem: './art/enemy_obsidian_golem.webp',
  enemyBoneWyvern: './art/enemy_bone_wyvern.webp',
  enemyDreadLord: './art/enemy_dread_lord.webp',
  relicWyrmCrown: './art/relic_wyrm_crown.webp',
  relicEmberBlade: './art/relic_ember_blade.webp',
} as const;

export type ArtKey = keyof typeof ART;

export const ALL_ART_URLS: string[] = Object.values(ART);

export const ICON_URLS: string[] = [
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
];
