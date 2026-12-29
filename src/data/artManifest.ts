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
  // V2 Faction Citadel Interiors (16:9)
  citadelObsidian: './art/citadel_obsidian.webp',
  citadelGoblinoid: './art/citadel_goblinoid.webp',
  citadelInfernal: './art/citadel_infernal.webp',
  // V2 Playable Faction Heroes (1:1)
  heroVarek: './art/hero_varek.webp',
  heroGrishnak: './art/hero_grishnak.webp',
  heroAzrath: './art/hero_azrath.webp',
  // V2 New Faction Unit Portraits (1:1)
  unitAshSkeleton: './art/unit_ash_skeleton.webp',
  unitCryptArbalest: './art/unit_crypt_arbalest.webp',
  unitBasaltSentinel: './art/unit_basalt_sentinel.webp',
  unitObsidianTitan: './art/unit_obsidian_titan.webp',
  unitGoblinSlinger: './art/unit_goblin_slinger.webp',
  unitWargRider: './art/unit_warg_rider.webp',
  unitOrcWarbringer: './art/unit_orc_warbringer.webp',
  unitBloodShaman: './art/unit_blood_shaman.webp',
  unitVolcanicBehemoth: './art/unit_volcanic_behemoth.webp',
  unitCinderImp: './art/unit_cinder_imp.webp',
  unitHellhound: './art/unit_hellhound.webp',
  unitBrimstoneSuccubus: './art/unit_brimstone_succubus.webp',
  unitPitFiend: './art/unit_pit_fiend.webp',
  unitArchdevil: './art/unit_archdevil.webp',
} as const;

export type ArtKey = keyof typeof ART;

export const ALL_ART_URLS: string[] = Array.from(new Set(Object.values(ART)));

export const ICON_URLS: string[] = [
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
];
