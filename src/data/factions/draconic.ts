import {
  BuildingDefinition,
  BuildingId,
  FactionDefinition,
  FactionId,
  SpellDefinition,
  SpellId,
  UnitDefinition,
} from '../../types/game';
import { ART } from '../artManifest';

export const FACTIONS: Record<FactionId, FactionDefinition> = {
  draconic: {
    id: 'draconic',
    name: 'Ordre Draconique',
    subtitle: 'Les Bastions de Cendre',
    description:
      'Héritiers d’un serment scellé dans le sang des Wyrms anciens, les seigneurs draconiques tiennent les forteresses d’obsidienne contre les marées de ténèbres.',
    playable: true,
    bannerColor: '#8b1e1e',
    accentColor: '#f59e0b',
    crestIcon: 'flame',
    citadelArt: ART.citadelPanorama,
    themeKey: 'draconic',
    startingHeroId: 'aldric',
    citadelSubtitle: 'Forteresse volcanique des Wyrms anciens',
    unitIds: [
      'kobold_lancer',
      'ember_archer',
      'ash_drake',
      'draconid_knight',
      'flame_priestess',
      'ancient_crimson_dragon',
    ],
  },
  obsidian_legion: {
    id: 'obsidian_legion',
    name: 'Légion d’Obsidienne',
    subtitle: 'Les Gardiens de Basalte et d’Os',
    description:
      'Une armée impitoyable de squelettes cendrés, de golems runiques et de wyvernes nécrotiques forgée dans la pierre noire sous l’autorité de Varek.',
    playable: true,
    bannerColor: '#2d2638',
    accentColor: '#9d7cd8',
    crestIcon: 'shield',
    citadelArt: ART.citadelObsidian,
    themeKey: 'obsidian',
    startingHeroId: 'varek_hero',
    citadelSubtitle: 'Cathédrale de basalte et d’ossements runiques',
    unitIds: [
      'ash_skeleton',
      'crypt_arbalest',
      'basalt_sentinel',
      'obsidian_golem',
      'bone_wyvern',
      'obsidian_titan',
    ],
    buildingOverrides: {
      council_hall: {
        name: 'Chambre du Pacte Noir',
        description:
          'Siège du conseil funéraire de basalte. Augmente les revenus quotidiens de +500 Or.',
      },
      capitol: {
        name: 'Cathédrale d’Obsidienne',
        description:
          'Cœur souverain des terres de pierre et d’os. Accorde un tribut massif de +1500 Or par jour.',
      },
      obsidian_walls: {
        name: 'Muraille de Basalte',
        description:
          'Érige une enceinte de roche volcanique taillée (niveau 1) protégeant la nécropole durant les sièges.',
      },
      citadel: {
        name: 'Bastion des Ossements',
        description:
          'Renforce les remparts au niveau 2 et ajoute une tour de tir gardant le portail funéraire.',
      },
      draconic_keep: {
        name: 'Donjon Sépulcral',
        description:
          'Érige la défense ultime (niveau 3) couronnée de flèches runiques et de herses d’obsidienne.',
      },
      mage_guild_1: {
        name: 'Scriptorium Runique I',
        description:
          'Enseigne les sortilèges de niveau 1 (Trait de Feu, Écaille de Basalte, Hâte Cendrée) aux héros en visite.',
      },
      mage_guild_2: {
        name: 'Scriptorium Runique II',
        description:
          'Ouvre les arcanes de niveau 2 (Souffle de Braises, Entrave de Givre, Résurrection Mineure).',
      },
      mage_guild_3: {
        name: 'Scriptorium Runique III',
        description:
          'Débloque les sorts suprêmes de niveau 3 (Fureur Draconique, Pluie de Météores).',
      },
      flame_tavern: {
        name: 'Caveau des Murmures',
        description:
          'Recueille les rumeurs des nécropoles sur les reliques enfouies et les champions scellés.',
      },
      runic_forge: {
        name: 'Autel des Gravures Noires',
        description:
          'Grave des runes durables sur l’équipement des héros (+1 Attaque, +1 Défense à la première visite).',
      },
      kobold_warren: {
        name: 'Fosse aux Squelettes',
        description:
          'Permet de lever des Squelettes de Cendre (rang 1). Croissance hebdomadaire : +15.',
        dwellingUnitId: 'ash_skeleton',
      },
      ember_archery: {
        name: 'Crypte des Arbalètes',
        description:
          'Permet de recruter des Arbalétriers des Cryptes (rang 2). Croissance hebdomadaire : +8.',
        dwellingUnitId: 'crypt_arbalest',
      },
      ash_roost: {
        name: 'Flèche des Sentinelles',
        description:
          'Permet d’éveiller des Sentinelles de Basalte volantes (rang 3). Croissance hebdomadaire : +5.',
        dwellingUnitId: 'basalt_sentinel',
      },
      draconid_barracks: {
        name: 'Fonderie des Golems',
        description:
          'Permet de façonner des Golems d’Obsidienne (rang 4). Croissance hebdomadaire : +4.',
        dwellingUnitId: 'obsidian_golem',
      },
      flame_sanctum: {
        name: 'Ossuaire des Wyvernes',
        description:
          'Permet d’invoquer des Wyvernes d’Os volantes (rang 5). Croissance hebdomadaire : +3.',
        dwellingUnitId: 'bone_wyvern',
      },
      dragon_eyrie: {
        name: 'Sanctuaire du Titan',
        description:
          'Permet d’éveiller des Titans d’Obsidienne (rang 6). Croissance hebdomadaire : +1.',
        dwellingUnitId: 'obsidian_titan',
      },
    },
  },
  goblinoid: {
    id: 'goblinoid',
    name: 'Hordes Gobelinoïdes',
    subtitle: 'Charognards des Vallées Brûlées',
    description:
      'Clans farouches de gobelins, chevaucheurs de wargs et brutes orques unis sous la bannière sanglante du Ravin Rouge pour conquérir Drakonia.',
    playable: true,
    bannerColor: '#3f5a29',
    accentColor: '#a3b85b',
    crestIcon: 'skull',
    citadelArt: ART.citadelGoblinoid,
    themeKey: 'goblinoid',
    startingHeroId: 'grishnak_hero',
    citadelSubtitle: 'Bastion de guerre du Ravin Rouge',
    unitIds: [
      'goblin_raider',
      'goblin_slinger',
      'warg_rider',
      'orc_warbringer',
      'blood_shaman',
      'volcanic_behemoth',
    ],
    buildingOverrides: {
      council_hall: {
        name: 'Tente des Chefs de Guerre',
        description:
          'Rassemble le butin des clans du Ravin Rouge. Augmente les revenus quotidiens de +500 Or.',
      },
      capitol: {
        name: 'Grand Hall de la Horde',
        description:
          'Cœur de l’empire tribal des canyons. Accorde un tribut massif de +1500 Or par jour.',
      },
      obsidian_walls: {
        name: 'Palissade de Ferraille',
        description:
          'Érige des pieux ferrés et remparts de pierre brute (niveau 1) défendant le campement.',
      },
      citadel: {
        name: 'Bastion du Ravin',
        description:
          'Renforce les murailles au niveau 2 et dresse une tour de guet couvrant l’entrée du canyon.',
      },
      draconic_keep: {
        name: 'Forteresse du Croc Rouge',
        description:
          'Érige la défense ultime (niveau 3) hérissée de balistes de siège et de portes blindées.',
      },
      mage_guild_1: {
        name: 'Cercle des Totems I',
        description:
          'Enseigne les sortilèges de niveau 1 (Trait de Feu, Écaille de Basalte, Hâte Cendrée) aux héros en visite.',
      },
      mage_guild_2: {
        name: 'Cercle des Totems II',
        description:
          'Ouvre les arcanes de niveau 2 (Souffle de Braises, Entrave de Givre, Résurrection Mineure).',
      },
      mage_guild_3: {
        name: 'Cercle des Totems III',
        description:
          'Débloque les sorts suprêmes de niveau 3 (Fureur Draconique, Pluie de Météores).',
      },
      flame_tavern: {
        name: 'Fosse aux Récits',
        description:
          'Rassemble les éclaireurs et charognards échangeant des rumeurs de pillage et de héros captifs.',
      },
      runic_forge: {
        name: 'Forge des Brutes',
        description:
          'Trempe les lames et boucliers des héros de passage (+1 Attaque, +1 Défense à la première visite).',
      },
      kobold_warren: {
        name: 'Cahutes des Pilleurs',
        description:
          'Permet de recruter des Pilleurs Gobelins (rang 1). Croissance hebdomadaire : +15.',
        dwellingUnitId: 'goblin_raider',
      },
      ember_archery: {
        name: 'Fosse des Frondeurs',
        description:
          'Permet de recruter des Frondeurs Gobelins (rang 2). Croissance hebdomadaire : +9.',
        dwellingUnitId: 'goblin_slinger',
      },
      ash_roost: {
        name: 'Chenil des Wargs',
        description:
          'Permet de recruter des Chevaucheurs de Warg (rang 3). Croissance hebdomadaire : +6.',
        dwellingUnitId: 'warg_rider',
      },
      draconid_barracks: {
        name: 'Arène des Porteguerres',
        description:
          'Permet de recruter des Porteguerres Orques (rang 4). Croissance hebdomadaire : +4.',
        dwellingUnitId: 'orc_warbringer',
      },
      flame_sanctum: {
        name: 'Sanctuaire du Sang',
        description:
          'Permet de recruter des Chamans de Sang (rang 5). Croissance hebdomadaire : +3.',
        dwellingUnitId: 'blood_shaman',
      },
      dragon_eyrie: {
        name: 'Antre du Béhémoth',
        description:
          'Permet de recruter des Béhémoths Volcaniques (rang 6). Croissance hebdomadaire : +1.',
        dwellingUnitId: 'volcanic_behemoth',
      },
    },
  },
  infernal: {
    id: 'infernal',
    name: 'Légion Infernale',
    subtitle: 'Les Seigneurs de l’Abîme',
    description:
      'Ost démoniaque né des failles de magma, obéissant à la volonté impitoyable des seigneurs du gouffre et de leurs chevaliers maudits.',
    playable: true,
    bannerColor: '#4c0519',
    accentColor: '#fb7185',
    crestIcon: 'crown',
    citadelArt: ART.citadelInfernal,
    themeKey: 'infernal',
    startingHeroId: 'azrath_hero',
    citadelSubtitle: 'Cathédrale abyssale suspendue au-dessus du magma',
    unitIds: [
      'cinder_imp',
      'hellhound',
      'brimstone_succubus',
      'dread_knight',
      'pit_fiend',
      'archdevil',
    ],
    buildingOverrides: {
      council_hall: {
        name: 'Chambre du Pacte de Soufre',
        description:
          'Perçoit la dîme des terres brûlées. Augmente les revenus quotidiens de +500 Or.',
      },
      capitol: {
        name: 'Trône de la Faille',
        description:
          'Cœur incandescent de la domination abyssale. Accorde un tribut massif de +1500 Or par jour.',
      },
      obsidian_walls: {
        name: 'Remparts de Magma',
        description:
          'Érige une muraille veinée de lave figée (niveau 1) défendant la cathédrale abyssale.',
      },
      citadel: {
        name: 'Citadelle de Soufre',
        description:
          'Renforce les défenses au niveau 2 et dresse une flèche de feu couvrant la porte infernale.',
      },
      draconic_keep: {
        name: 'Donjon des Abîmes',
        description:
          'Érige la défense ultime (niveau 3) gardée par des tours de flamme noire et des herses de fer.',
      },
      mage_guild_1: {
        name: 'Sanctum du Soufre I',
        description:
          'Enseigne les sortilèges de niveau 1 (Trait de Feu, Écaille de Basalte, Hâte Cendrée) aux héros en visite.',
      },
      mage_guild_2: {
        name: 'Sanctum du Soufre II',
        description:
          'Ouvre les arcanes de niveau 2 (Souffle de Braises, Entrave de Givre, Résurrection Mineure).',
      },
      mage_guild_3: {
        name: 'Sanctum du Soufre III',
        description:
          'Débloque les sorts suprêmes de niveau 3 (Fureur Draconique, Pluie de Météores).',
      },
      flame_tavern: {
        name: 'Salle des Pactes',
        description:
          'Relaye les rumeurs démoniaques sur les reliques du volcan et les héros emprisonnés.',
      },
      runic_forge: {
        name: 'Creuset Abyssal',
        description:
          'Infuse le feu du gouffre dans l’armement des héros (+1 Attaque, +1 Défense à la première visite).',
      },
      kobold_warren: {
        name: 'Fosse des Diablotins',
        description:
          'Permet d’invoquer des Diablotins de Cendre volants (rang 1). Croissance hebdomadaire : +14.',
        dwellingUnitId: 'cinder_imp',
      },
      ember_archery: {
        name: 'Chenil de Lave',
        description:
          'Permet de dresser des Cerbères des Braises (rang 2). Croissance hebdomadaire : +8.',
        dwellingUnitId: 'hellhound',
      },
      ash_roost: {
        name: 'Pavillon de Soufre',
        description:
          'Permet d’appeler des Succubes de Soufre à distance (rang 3). Croissance hebdomadaire : +5.',
        dwellingUnitId: 'brimstone_succubus',
      },
      draconid_barracks: {
        name: 'Citadelle d’Effroi',
        description:
          'Permet de recruter des Chevaliers d’Effroi (rang 4). Croissance hebdomadaire : +2.',
        dwellingUnitId: 'dread_knight',
      },
      flame_sanctum: {
        name: 'Gouffre des Démons',
        description:
          'Permet d’arracher des Démons des Fosses aux profondeurs (rang 5). Croissance hebdomadaire : +3.',
        dwellingUnitId: 'pit_fiend',
      },
      dragon_eyrie: {
        name: 'Portail des Archidiables',
        description:
          'Permet d’invoquer des Archidiables Abyssaux (rang 6). Croissance hebdomadaire : +1.',
        dwellingUnitId: 'archdevil',
      },
    },
  },
  neutral: {
    id: 'neutral',
    name: 'Créatures Indépendantes',
    subtitle: 'Gardiens Oubliés des Terres de Feu',
    description:
      'Sentinelles ancestrales, pillards errants et monstres sans maître qui veillent sur les ruines, les cryptes et les filons de Drakonia.',
    playable: false,
    bannerColor: '#44403c',
    accentColor: '#d6d3d1',
    crestIcon: 'compass',
    citadelArt: ART.citadelPanorama,
    themeKey: 'neutral',
    startingHeroId: 'aldric',
    citadelSubtitle: 'Avant-poste des Terres de Cendre',
    unitIds: [
      'goblin_raider',
      'orc_bruiser',
      'obsidian_golem',
      'bone_wyvern',
      'dread_knight',
    ],
  },
};

export const DRACONIC_UNIT_ORDER: string[] = [
  'kobold_lancer',
  'ember_archer',
  'ash_drake',
  'draconid_knight',
  'flame_priestess',
  'ancient_crimson_dragon',
];

export const UNITS: Record<string, UnitDefinition> = {
  kobold_lancer: {
    id: 'kobold_lancer',
    name: 'Lancier Kobold',
    factionId: 'draconic',
    tier: 1,
    cost: { gold: 45 },
    growth: 14,
    hp: 10,
    attack: 5,
    defense: 4,
    damageMin: 2,
    damageMax: 4,
    speed: 5,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['pack_tactics'],
    abilityDescriptions: {
      pack_tactics:
        'Tactique de meute : inflige +20 % de dégâts lorsqu’un allié draconique est adjacent à la cible.',
    },
    lore: 'Vifs, rusés et fanatiquement dévoués à leurs maîtres dragons, les lanciers kobolds submergent l’ennemi sous une forêt de piques de basalte.',
    portrait: ART.unitKobold,
  },
  ember_archer: {
    id: 'ember_archer',
    name: 'Archer des Braises',
    factionId: 'draconic',
    tier: 2,
    cost: { gold: 130 },
    growth: 8,
    hp: 18,
    attack: 7,
    defense: 5,
    damageMin: 4,
    damageMax: 7,
    speed: 5,
    range: 11,
    ammo: 12,
    flying: false,
    abilities: ['ranged', 'incendiary_arrows'],
    abilityDescriptions: {
      ranged: 'Tir à distance : peut attaquer jusqu’à 11 hexagones (12 flèches).',
      incendiary_arrows:
        'Flèches incendiaires : les tirs infligent des dégâts de feu bonus qui percent les protections légères.',
    },
    lore: 'Enduisant leurs pointes de poix volcanique, ces tireurs d’élite emplissent le ciel de cendre d’arcs brûlants avant même que l’ennemi n’atteigne les remparts.',
    portrait: ART.unitEmberArcher,
  },
  ash_drake: {
    id: 'ash_drake',
    name: 'Drake des Cendres',
    factionId: 'draconic',
    tier: 3,
    cost: { gold: 260 },
    growth: 5,
    hp: 38,
    attack: 10,
    defense: 8,
    damageMin: 7,
    damageMax: 11,
    speed: 7,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['short_flight'],
    abilityDescriptions: {
      short_flight:
        'Vol rasant : traverse obstacles et lignes ennemies grâce à ses ailes membraneuses rapides.',
    },
    lore: 'Parents agiles des grands wyrms, ces reptiles ailés nichent dans les flèches fumantes du bastion et fondent en silence sur les archers adverses.',
    portrait: ART.unitAshDrake,
    isDragon: true,
  },
  draconid_knight: {
    id: 'draconid_knight',
    name: 'Chevalier Draconide',
    factionId: 'draconic',
    tier: 4,
    cost: { gold: 480 },
    growth: 4,
    hp: 72,
    attack: 14,
    defense: 14,
    damageMin: 12,
    damageMax: 18,
    speed: 6,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['armor_pierce', 'heavy_retaliation'],
    abilityDescriptions: {
      armor_pierce:
        'Perce-armure : ignore 25 % de la défense adverse lors de ses frappes de mêlée.',
      heavy_retaliation:
        'Riposte lourde : ses contre-attaques infligent des dégâts renforcés et brisent l’élan des assaillants.',
    },
    lore: 'Guerriers sang-dragon forgés dans les casernes de lave, ils avancent comme un mur d’acier rougeoyant que nul siège ne parvient à fendre.',
    portrait: ART.unitDraconidKnight,
  },
  flame_priestess: {
    id: 'flame_priestess',
    name: 'Prêtresse des Flammes',
    factionId: 'draconic',
    tier: 5,
    cost: { gold: 680, crystals: 1 },
    growth: 3,
    hp: 64,
    attack: 13,
    defense: 11,
    damageMin: 14,
    damageMax: 22,
    speed: 6,
    range: 11,
    ammo: 10,
    flying: false,
    abilities: ['ranged', 'battle_heal', 'fireball_cast'],
    abilityDescriptions: {
      ranged: 'Tir sacré : projette des éclats solaires jusqu’à 11 hexagones (10 charges).',
      battle_heal:
        'Soin du Brasier : peut restaurer les points de vie d’un allié blessé sur le champ de bataille.',
      fireball_cast:
        'Boule de Feu : libère une déflagration de zone carbonisant l’hexagone ciblé et ses voisins.',
    },
    lore: 'Gardiennes de la Flamme Éternelle, elles chantent des litanies qui recousent la chair des fidèles tout en réduisant en cendres les rangs profanes.',
    portrait: ART.unitFlamePriestess,
  },
  ancient_crimson_dragon: {
    id: 'ancient_crimson_dragon',
    name: 'Dragon Pourpre Ancien',
    factionId: 'draconic',
    tier: 6,
    cost: { gold: 2200, crystals: 2 },
    growth: 1,
    hp: 260,
    attack: 22,
    defense: 21,
    damageMin: 38,
    damageMax: 55,
    speed: 9,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['dragon_flight', 'flame_breath', 'fire_immune'],
    abilityDescriptions: {
      dragon_flight:
        'Vol draconique : fend l’intégralité du champ de bataille par-dessus remparts et obstacles.',
      flame_breath:
        'Souffle enflammé : traverse sa cible et brûle également l’hexagone situé immédiatement derrière elle.',
      fire_immune:
        'Immunité au feu : insensible à tous les sorts et attaques élémentaires de feu.',
    },
    lore: 'Souverain vivant des hautes aires volcaniques, le Dragon Pourpre Ancien n’obéit qu’aux héros dignes de la Couronne du Premier Wyrm.',
    portrait: ART.unitAncientDragon,
    isDragon: true,
  },

  // --- Enemy / Neutral / Boss Units ---
  goblin_raider: {
    id: 'goblin_raider',
    name: 'Pilleur Gobelin',
    factionId: 'goblinoid',
    tier: 1,
    cost: { gold: 40 },
    growth: 15,
    hp: 9,
    attack: 4,
    defense: 3,
    damageMin: 1,
    damageMax: 3,
    speed: 5,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['pack_tactics'],
    abilityDescriptions: {
      pack_tactics:
        'Meute sournoise : profite du surnombre pour harceler les flancs exposés.',
    },
    lore: 'Vêtus de cuir brûlé et armés de lames ébréchées, les pilleurs gobelins suivent les cendres encore chaudes en quête de butin.',
    portrait: ART.enemyGoblinRaider,
  },
  orc_bruiser: {
    id: 'orc_bruiser',
    name: 'Brute Orque',
    factionId: 'goblinoid',
    tier: 2,
    cost: { gold: 115 },
    growth: 9,
    hp: 22,
    attack: 7,
    defense: 6,
    damageMin: 4,
    damageMax: 8,
    speed: 5,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['heavy_retaliation'],
    abilityDescriptions: {
      heavy_retaliation:
        'Riposte brutale : rend coup pour coup avec une férocité aveugle.',
    },
    lore: 'Colosses balafrés au service des chefs de guerre gobelinoïdes, ils chargent haches hautes pour enfoncer les lignes draconiques.',
    portrait: ART.enemyGoblinRaider,
  },
  obsidian_golem: {
    id: 'obsidian_golem',
    name: 'Golem d’Obsidienne',
    factionId: 'obsidian_legion',
    tier: 4,
    cost: { gold: 420, ore: 1 },
    growth: 4,
    hp: 88,
    attack: 12,
    defense: 16,
    damageMin: 11,
    damageMax: 16,
    speed: 4,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['stone_skin'],
    abilityDescriptions: {
      stone_skin:
        'Peau de pierre : réduit les dégâts physiques subis grâce à son corps de verre volcanique massif.',
    },
    lore: 'Sculpté dans les veines les plus dures du volcan et animé par des runes noires, ce colosse ignore la fatigue et la douleur.',
    portrait: ART.enemyObsidianGolem,
  },
  bone_wyvern: {
    id: 'bone_wyvern',
    name: 'Wyverne d’Os',
    factionId: 'obsidian_legion',
    tier: 5,
    cost: { gold: 540 },
    growth: 3,
    hp: 76,
    attack: 14,
    defense: 11,
    damageMin: 13,
    damageMax: 20,
    speed: 8,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['poison_strike', 'undead_drain'],
    abilityDescriptions: {
      poison_strike:
        'Frappe venimeuse : injecte une toxine nécrotique aggravant les blessures de la cible.',
      undead_drain:
        'Drain vital : régénère une fraction de ses points de vie à partir des dégâts infligés.',
    },
    lore: 'Cadavres ailés relevés par la magie des cryptes de basalte, leurs griffes suintent un venin qui fige le sang des dragons vivants.',
    portrait: ART.enemyBoneWyvern,
  },
  dread_knight: {
    id: 'dread_knight',
    name: 'Chevalier d’Effroi',
    factionId: 'infernal',
    tier: 4,
    cost: { gold: 850, ore: 1 },
    growth: 2,
    hp: 115,
    attack: 17,
    defense: 16,
    damageMin: 18,
    damageMax: 28,
    speed: 6,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['siege_breaker', 'armor_pierce'],
    abilityDescriptions: {
      siege_breaker:
        'Brise-siège : inflige des dégâts accrus aux portes et remparts des forteresses.',
      armor_pierce:
        'Perce-armure : traverse les plaques enchantées avec sa lame d’acier noir.',
    },
    lore: 'Anciens paladins déchus liés au serment des abîmes, ils marchent dans le silence des cendres en traînant leurs espadons runiques.',
    portrait: ART.enemyDreadLord,
  },
  malvorn_avatar: {
    id: 'malvorn_avatar',
    name: 'Avatar de Malvorn',
    factionId: 'infernal',
    tier: 6,
    cost: { gold: 3500, crystals: 3 },
    growth: 1,
    hp: 420,
    attack: 24,
    defense: 22,
    damageMin: 42,
    damageMax: 62,
    speed: 8,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['boss_cleave', 'undead_drain', 'fire_immune'],
    abilityDescriptions: {
      boss_cleave:
        'Fauche volcanique : ses frappes titanesques blessent également les unités adjacentes à la cible.',
      undead_drain:
        'Siphon d’âmes : absorbe la vitalité des vaincus pour reformer son armure de cendre.',
      fire_immune:
        'Immunité au feu : forgé au cœur du cratère, il ne craint aucune flamme mortelle.',
    },
    lore: 'Incarnation colossale de la volonté de Malvorn, cette entité ailée couronnée de braises froides veille sur le Trône des Cendres Mortes.',
    portrait: ART.enemyDreadLord,
    isBossUnit: true,
  },

  // --- V2 Obsidian Legion Units ---
  ash_skeleton: {
    id: 'ash_skeleton',
    name: 'Squelette de Cendre',
    factionId: 'obsidian_legion',
    tier: 1,
    cost: { gold: 40 },
    growth: 15,
    hp: 9,
    attack: 4,
    defense: 5,
    damageMin: 1,
    damageMax: 3,
    speed: 5,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['pack_tactics'],
    abilityDescriptions: {
      pack_tactics:
        'Tactique de meute : inflige +20 % de dégâts lorsqu’un allié est adjacent à la cible.',
    },
    lore: 'Fantassins relevés des champs de bataille refroidis, leurs ossements noircis tiennent la ligne sans jamais connaître la panique ni la fatigue.',
    portrait: ART.unitAshSkeleton,
  },
  crypt_arbalest: {
    id: 'crypt_arbalest',
    name: 'Arbalétrier des Cryptes',
    factionId: 'obsidian_legion',
    tier: 2,
    cost: { gold: 135 },
    growth: 8,
    hp: 16,
    attack: 7,
    defense: 6,
    damageMin: 4,
    damageMax: 8,
    speed: 5,
    range: 11,
    ammo: 12,
    flying: false,
    abilities: ['ranged', 'armor_pierce'],
    abilityDescriptions: {
      ranged: 'Tir à distance : peut attaquer jusqu’à 11 hexagones (12 carreaux).',
      armor_pierce:
        'Perce-armure : ses carreaux d’acier noir ignorent 25 % de la défense adverse.',
    },
    lore: 'Tireurs silencieux veillant du haut des galeries souterraines, ils bandent leurs lourdes arbalètes à treuil pour transpercer cuirasses et écailles.',
    portrait: ART.unitCryptArbalest,
  },
  basalt_sentinel: {
    id: 'basalt_sentinel',
    name: 'Sentinelle de Basalte',
    factionId: 'obsidian_legion',
    tier: 3,
    cost: { gold: 255 },
    growth: 5,
    hp: 42,
    attack: 9,
    defense: 11,
    damageMin: 6,
    damageMax: 10,
    speed: 6,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['stone_skin', 'heavy_retaliation'],
    abilityDescriptions: {
      stone_skin:
        'Peau de pierre : réduit les dégâts physiques subis grâce à son corps de roche volcanique.',
      heavy_retaliation:
        'Riposte lourde : ses contre-attaques broient l’élan des assaillants téméraires.',
    },
    lore: 'Gargouilles ailées détachées des flèches de la cathédrale d’obsidienne, elles fondent sur les flancs ennemis comme un orage de pierre noire.',
    portrait: ART.unitBasaltSentinel,
  },
  obsidian_titan: {
    id: 'obsidian_titan',
    name: 'Titan d’Obsidienne',
    factionId: 'obsidian_legion',
    tier: 6,
    cost: { gold: 2300, ore: 2, crystals: 1 },
    growth: 1,
    hp: 290,
    attack: 21,
    defense: 24,
    damageMin: 36,
    damageMax: 52,
    speed: 6,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['stone_skin', 'boss_cleave', 'armor_pierce'],
    abilityDescriptions: {
      stone_skin:
        'Peau de pierre : son corps de basalte runique atténue lourdement les coups reçus.',
      boss_cleave:
        'Fauche sismique : ses frappes balaient la cible ainsi que les unités adjacentes.',
      armor_pierce:
        'Perce-armure : son maillet gravé de runes brise les remparts et ignore 25 % de défense.',
    },
    lore: 'Chef-d’œuvre interdit des nécromants-sculpteurs, le Titan d’Obsidienne marche lentement vers l’ennemi en faisant trembler la cendre sous chacun de ses pas.',
    portrait: ART.unitObsidianTitan,
  },

  // --- V2 Goblinoid Clans Units ---
  goblin_slinger: {
    id: 'goblin_slinger',
    name: 'Frondeur Gobelin',
    factionId: 'goblinoid',
    tier: 2,
    cost: { gold: 115 },
    growth: 9,
    hp: 15,
    attack: 6,
    defense: 4,
    damageMin: 3,
    damageMax: 7,
    speed: 6,
    range: 10,
    ammo: 14,
    flying: false,
    abilities: ['ranged', 'incendiary_arrows'],
    abilityDescriptions: {
      ranged: 'Tir à distance : peut harceler jusqu’à 10 hexagones (14 projectiles).',
      incendiary_arrows:
        'Pierres brûlantes : projette des escarbilles soufrées infligeant des dégâts de feu bonus.',
    },
    lore: 'Juchés sur les corniches du Ravin Rouge, ces frondeurs caquettent en faisant tournoyer des boules de poix enflammée au-dessus des lignes adverses.',
    portrait: ART.unitGoblinSlinger,
  },
  warg_rider: {
    id: 'warg_rider',
    name: 'Chevaucheur de Warg',
    factionId: 'goblinoid',
    tier: 3,
    cost: { gold: 235 },
    growth: 6,
    hp: 34,
    attack: 11,
    defense: 7,
    damageMin: 7,
    damageMax: 12,
    speed: 8,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['pack_tactics'],
    abilityDescriptions: {
      pack_tactics:
        'Tactique de meute : inflige +20 % de dégâts lorsqu’un allié encercle la même cible.',
    },
    lore: 'Juchés sur des loups géants à la crinière roussie par la braise, ces éclaireurs fondent à toute allure sur les tireurs isolés.',
    portrait: ART.unitWargRider,
  },
  orc_warbringer: {
    id: 'orc_warbringer',
    name: 'Porteguerre Orque',
    factionId: 'goblinoid',
    tier: 4,
    cost: { gold: 460 },
    growth: 4,
    hp: 78,
    attack: 15,
    defense: 12,
    damageMin: 13,
    damageMax: 20,
    speed: 6,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['heavy_retaliation', 'siege_breaker'],
    abilityDescriptions: {
      heavy_retaliation:
        'Riposte lourde : rend coup pour coup avec une fureur implacable.',
      siege_breaker:
        'Brise-siège : sa masse dentelée inflige des dégâts accrus aux portes et remparts.',
    },
    lore: 'Vétérans couverts de peintures d’ocre et de ferraille rivetée, les Porteguerres ouvrent la brèche dans les phalanges les plus solides.',
    portrait: ART.unitOrcWarbringer,
  },
  blood_shaman: {
    id: 'blood_shaman',
    name: 'Chaman de Sang',
    factionId: 'goblinoid',
    tier: 5,
    cost: { gold: 660, crystals: 1 },
    growth: 3,
    hp: 60,
    attack: 13,
    defense: 10,
    damageMin: 13,
    damageMax: 21,
    speed: 6,
    range: 11,
    ammo: 10,
    flying: false,
    abilities: ['ranged', 'battle_heal', 'fireball_cast'],
    abilityDescriptions: {
      ranged: 'Maléfice ardent : lance des éclairs de braise jusqu’à 11 hexagones (10 charges).',
      battle_heal:
        'Soin tribal : panse les blessures d’un allié grâce aux totems du Ravin Rouge.',
      fireball_cast:
        'Boule de Feu : invoque une éruption brûlant la cible et ses hexagones voisins.',
    },
    lore: 'Orateurs frénétiques drapés d’ossements et de braises, les Chamans de Sang canalisent la colère tellurique du canyon pour soutenir la horde.',
    portrait: ART.unitBloodShaman,
  },
  volcanic_behemoth: {
    id: 'volcanic_behemoth',
    name: 'Béhémoth Volcanique',
    factionId: 'goblinoid',
    tier: 6,
    cost: { gold: 2150, ore: 2, crystals: 1 },
    growth: 1,
    hp: 310,
    attack: 23,
    defense: 19,
    damageMin: 40,
    damageMax: 58,
    speed: 7,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['armor_pierce', 'siege_breaker', 'fire_immune'],
    abilityDescriptions: {
      armor_pierce:
        'Perce-armure : ses griffes d’obsidienne traversent 25 % des armures ennemies.',
      siege_breaker:
        'Brise-siège : éventre les murailles et les portes fortifiées à grands coups de poing.',
      fire_immune:
        'Immunité au feu : sa carapace croûtée de lave résiste aux flammes les plus ardentes.',
    },
    lore: 'Bête titanesque vénérée des clans orques, le Béhémoth Volcanique dort dans les crevasses brûlantes jusqu’à ce que résonnent les tambours de guerre.',
    portrait: ART.unitVolcanicBehemoth,
  },

  // --- V2 Infernal Legion Units ---
  cinder_imp: {
    id: 'cinder_imp',
    name: 'Diablotin de Cendre',
    factionId: 'infernal',
    tier: 1,
    cost: { gold: 50 },
    growth: 14,
    hp: 8,
    attack: 5,
    defense: 3,
    damageMin: 2,
    damageMax: 4,
    speed: 6,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['short_flight', 'fire_immune'],
    abilityDescriptions: {
      short_flight:
        'Vol rasant : survole obstacles et tranchées pour harceler les rangs arrière.',
      fire_immune:
        'Immunité au feu : né au cœur de la braise, il ignore les brûlures et sorts ignés.',
    },
    lore: 'Nuée de créatures ricanantes aux ailes de suie, elles surgissent des cheminées magmatiques pour dévorer la concentration des archers adverses.',
    portrait: ART.unitCinderImp,
  },
  hellhound: {
    id: 'hellhound',
    name: 'Cerbère des Braises',
    factionId: 'infernal',
    tier: 2,
    cost: { gold: 140 },
    growth: 8,
    hp: 20,
    attack: 8,
    defense: 5,
    damageMin: 4,
    damageMax: 8,
    speed: 7,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['pack_tactics', 'fire_immune'],
    abilityDescriptions: {
      pack_tactics:
        'Tactique de meute : inflige +20 % de dégâts lorsque d’autres alliés encerclent sa proie.',
      fire_immune:
        'Immunité au feu : ses crocs et son pelage brûlant ne craignent aucune flamme.',
    },
    lore: 'Molosses abyssaux bavant des flammèches sulfureuses, les Cerbères traquent leurs cibles à la vitesse de l’éclair sur la roche fondue.',
    portrait: ART.unitHellhound,
  },
  brimstone_succubus: {
    id: 'brimstone_succubus',
    name: 'Succube de Soufre',
    factionId: 'infernal',
    tier: 3,
    cost: { gold: 270 },
    growth: 5,
    hp: 32,
    attack: 10,
    defense: 7,
    damageMin: 7,
    damageMax: 11,
    speed: 6,
    range: 11,
    ammo: 12,
    flying: false,
    abilities: ['ranged', 'incendiary_arrows', 'fire_immune'],
    abilityDescriptions: {
      ranged: 'Tir infernal : projette des dards de soufre jusqu’à 11 hexagones (12 tirs).',
      incendiary_arrows:
        'Traits ardents : ses projectiles embrasent la cible et percent les protections légères.',
      fire_immune:
        'Immunité au feu : baigne dans le magma sans subir la moindre brûlure.',
    },
    lore: 'Enchanteresses cruelles de la cour d’Azrath, elles tissent des lances de feu liquide qu’elles lancent avec une précision moqueuse.',
    portrait: ART.unitBrimstoneSuccubus,
  },
  pit_fiend: {
    id: 'pit_fiend',
    name: 'Démon des Fosses',
    factionId: 'infernal',
    tier: 5,
    cost: { gold: 740, crystals: 1 },
    growth: 3,
    hp: 95,
    attack: 16,
    defense: 13,
    damageMin: 16,
    damageMax: 25,
    speed: 7,
    range: 0,
    ammo: 0,
    flying: false,
    abilities: ['fire_immune', 'armor_pierce', 'heavy_retaliation'],
    abilityDescriptions: {
      fire_immune:
        'Immunité au feu : son épiderme incandescent repousse tous les sorts de flamme.',
      armor_pierce:
        'Perce-armure : son fouet ardent ignore 25 % de la défense de l’ennemi.',
      heavy_retaliation:
        'Riposte lourde : punit sauvagement chaque assaut rapproché.',
    },
    lore: 'Gardiens cornus des crevasses sans fond, les Démons des Fosses mènent les assauts abyssaux avec un fouet de feu et une lame barbelée.',
    portrait: ART.unitPitFiend,
  },
  archdevil: {
    id: 'archdevil',
    name: 'Archidiable Abyssal',
    factionId: 'infernal',
    tier: 6,
    cost: { gold: 2400, crystals: 2 },
    growth: 1,
    hp: 250,
    attack: 24,
    defense: 20,
    damageMin: 40,
    damageMax: 56,
    speed: 10,
    range: 0,
    ammo: 0,
    flying: true,
    abilities: ['dragon_flight', 'flame_breath', 'fire_immune', 'undead_drain'],
    abilityDescriptions: {
      dragon_flight:
        'Vol abyssal : traverse tout le champ de bataille par-dessus remparts et obstacles.',
      flame_breath:
        'Souffle infernal : sa faux de feu calcine sa cible et l’hexagone situé juste derrière.',
      fire_immune:
        'Immunité au feu : maître des enfers, aucune flamme ne peut l’entamer.',
      undead_drain:
        'Drain vital : dévore l’essence des victimes pour régénérer ses propres blessures.',
    },
    lore: 'Prince ailé des gouffres éternels, l’Archidiable Abyssal s’abat à une vitesse terrifiante et déchire la réalité à coups de faux enflammée.',
    portrait: ART.unitArchdevil,
  },
};

export const BUILDING_ORDER: BuildingId[] = [
  'council_hall',
  'capitol',
  'obsidian_walls',
  'citadel',
  'draconic_keep',
  'mage_guild_1',
  'mage_guild_2',
  'mage_guild_3',
  'flame_tavern',
  'runic_forge',
  'kobold_warren',
  'ember_archery',
  'ash_roost',
  'draconid_barracks',
  'flame_sanctum',
  'dragon_eyrie',
];

export const BUILDINGS: Record<BuildingId, BuildingDefinition> = {
  council_hall: {
    id: 'council_hall',
    name: 'Salle du Conseil',
    category: 'economy',
    description:
      'Siège administratif du bastion. Augmente les revenus quotidiens de +500 Or.',
    cost: { gold: 1000, wood: 2, ore: 2, crystals: 0 },
    requires: [],
    goldIncomeBonus: 500,
    pinX: 48,
    pinY: 58,
  },
  capitol: {
    id: 'capitol',
    name: 'Capitole de Cendre',
    category: 'economy',
    description:
      'Cœur souverain des terres draconiques. Accorde un tribut massif de +1500 Or par jour.',
    cost: { gold: 4500, wood: 5, ore: 5, crystals: 3 },
    requires: ['council_hall', 'citadel'],
    goldIncomeBonus: 1500,
    pinX: 50,
    pinY: 36,
  },
  obsidian_walls: {
    id: 'obsidian_walls',
    name: 'Remparts d’Obsidienne',
    category: 'defense',
    description:
      'Érige une muraille volcanique de niveau 1 protégeant la garnison durant les sièges.',
    cost: { gold: 1200, wood: 0, ore: 5, crystals: 0 },
    requires: [],
    defenseWallLevel: 1,
    pinX: 30,
    pinY: 60,
  },
  citadel: {
    id: 'citadel',
    name: 'Citadelle Fortifiée',
    category: 'defense',
    description:
      'Renforce les défenses au niveau 2 et ajoute une tour de tir couvrant la porte principale.',
    cost: { gold: 2200, wood: 2, ore: 6, crystals: 0 },
    requires: ['obsidian_walls'],
    defenseWallLevel: 2,
    pinX: 36,
    pinY: 44,
  },
  draconic_keep: {
    id: 'draconic_keep',
    name: 'Donjon Draconique',
    category: 'defense',
    description:
      'Érige la défense ultime (niveau 3) hérissée de tours incendiaires et de herses d’acier.',
    cost: { gold: 3500, wood: 4, ore: 8, crystals: 2 },
    requires: ['citadel'],
    defenseWallLevel: 3,
    pinX: 41,
    pinY: 26,
  },
  mage_guild_1: {
    id: 'mage_guild_1',
    name: 'Guilde des Mages I',
    category: 'magic',
    description:
      'Enseigne les sortilèges de niveau 1 (Trait de Feu, Écaille de Basalte, Hâte Cendrée) aux héros en visite.',
    cost: { gold: 1200, wood: 4, ore: 2, crystals: 2 },
    requires: [],
    mageGuildLevel: 1,
    pinX: 68,
    pinY: 50,
  },
  mage_guild_2: {
    id: 'mage_guild_2',
    name: 'Guilde des Mages II',
    category: 'magic',
    description:
      'Ouvre les arcanes de niveau 2 (Souffle de Braises, Entrave de Givre, Résurrection Mineure).',
    cost: { gold: 2000, wood: 3, ore: 3, crystals: 4 },
    requires: ['mage_guild_1'],
    mageGuildLevel: 2,
    pinX: 80,
    pinY: 36,
  },
  mage_guild_3: {
    id: 'mage_guild_3',
    name: 'Guilde des Mages III',
    category: 'magic',
    description:
      'Débloque les sorts suprêmes de niveau 3 (Fureur Draconique, Pluie de Météores).',
    cost: { gold: 3200, wood: 4, ore: 4, crystals: 7 },
    requires: ['mage_guild_2'],
    mageGuildLevel: 3,
    pinX: 78,
    pinY: 18,
  },
  flame_tavern: {
    id: 'flame_tavern',
    name: 'Taverne de la Flamme',
    category: 'utility',
    description:
      'Recueille les rumeurs des terres de cendre sur les héros légendaires et reliques enfouies.',
    cost: { gold: 600, wood: 3, ore: 1, crystals: 0 },
    requires: [],
    unlocksTavern: true,
    pinX: 16,
    pinY: 79,
  },
  runic_forge: {
    id: 'runic_forge',
    name: 'Forge Runique',
    category: 'utility',
    description:
      'Améliore définitivement les armes des héros de passage (+1 Attaque, +1 Défense à la première visite).',
    cost: { gold: 1500, wood: 2, ore: 5, crystals: 1 },
    requires: ['council_hall'],
    unlocksForge: true,
    heroAttackBonusOnVisit: 1,
    heroDefenseBonusOnVisit: 1,
    pinX: 62,
    pinY: 68,
  },
  kobold_warren: {
    id: 'kobold_warren',
    name: 'Terrier des Kobolds',
    category: 'dwelling',
    description:
      'Permet de recruter des Lanciers Kobolds (rang 1). Croissance hebdomadaire : +14.',
    cost: { gold: 500, wood: 3, ore: 1, crystals: 0 },
    requires: [],
    dwellingUnitId: 'kobold_lancer',
    initialGrowth: 14,
    pinX: 35,
    pinY: 79,
  },
  ember_archery: {
    id: 'ember_archery',
    name: 'Stand des Braises',
    category: 'dwelling',
    description:
      'Permet de recruter des Archers des Braises (rang 2). Croissance hebdomadaire : +8.',
    cost: { gold: 1000, wood: 5, ore: 2, crystals: 0 },
    requires: ['kobold_warren'],
    dwellingUnitId: 'ember_archer',
    initialGrowth: 8,
    pinX: 18,
    pinY: 47,
  },
  ash_roost: {
    id: 'ash_roost',
    name: 'Perchoir de Cendre',
    category: 'dwelling',
    description:
      'Permet de recruter des Drakes des Cendres volants (rang 3). Croissance hebdomadaire : +5.',
    cost: { gold: 1800, wood: 4, ore: 4, crystals: 1 },
    requires: ['ember_archery'],
    dwellingUnitId: 'ash_drake',
    initialGrowth: 5,
    pinX: 24,
    pinY: 27,
  },
  draconid_barracks: {
    id: 'draconid_barracks',
    name: 'Caserne Draconide',
    category: 'dwelling',
    description:
      'Permet de recruter des Chevaliers Draconides (rang 4). Croissance hebdomadaire : +4.',
    cost: { gold: 2500, wood: 4, ore: 7, crystals: 2 },
    requires: ['obsidian_walls', 'ember_archery'],
    dwellingUnitId: 'draconid_knight',
    initialGrowth: 4,
    pinX: 54,
    pinY: 78,
  },
  flame_sanctum: {
    id: 'flame_sanctum',
    name: 'Sanctuaire des Flammes',
    category: 'dwelling',
    description:
      'Permet de recruter des Prêtresses des Flammes (rang 5). Croissance hebdomadaire : +3.',
    cost: { gold: 3200, wood: 4, ore: 4, crystals: 5 },
    requires: ['mage_guild_1', 'draconid_barracks'],
    dwellingUnitId: 'flame_priestess',
    initialGrowth: 3,
    pinX: 83,
    pinY: 62,
  },
  dragon_eyrie: {
    id: 'dragon_eyrie',
    name: 'Aire des Dragons',
    category: 'dwelling',
    description:
      'Permet de recruter des Dragons Pourpres Anciens (rang 6). Croissance hebdomadaire : +1.',
    cost: { gold: 6000, wood: 6, ore: 10, crystals: 8 },
    requires: ['draconic_keep', 'mage_guild_2', 'flame_sanctum'],
    dwellingUnitId: 'ancient_crimson_dragon',
    initialGrowth: 1,
    pinX: 60,
    pinY: 18,
  },
};

export const SPELLS: Record<SpellId, SpellDefinition> = {
  fire_bolt: {
    id: 'fire_bolt',
    name: 'Trait de Feu',
    school: 'fire',
    level: 1,
    manaCost: 6,
    targetType: 'enemy',
    element: 'fire',
    basePower: 22,
    powerMultiplier: 12,
    description:
      'Projette une lance de braise ardente sur une unité ennemie, infligeant de lourds dégâts de feu.',
    icon: 'flame',
  },
  scale_armor: {
    id: 'scale_armor',
    name: 'Écaille de Basalte',
    school: 'earth',
    level: 1,
    manaCost: 7,
    targetType: 'ally',
    element: 'physical',
    basePower: 4,
    powerMultiplier: 1,
    durationRounds: 3,
    description:
      'Enveloppe un allié d’écailles volcaniques durcies, augmentant nettement sa Défense pendant 3 tours.',
    icon: 'shield',
  },
  haste: {
    id: 'haste',
    name: 'Hâte Cendrée',
    school: 'air',
    level: 1,
    manaCost: 7,
    targetType: 'ally',
    element: 'physical',
    basePower: 2,
    powerMultiplier: 0.5,
    durationRounds: 3,
    description:
      'Un vent brûlant porte un régiment allié, augmentant sa Vitesse de déplacement pendant 3 tours.',
    icon: 'wind',
  },
  cinder_breath: {
    id: 'cinder_breath',
    name: 'Souffle de Braises',
    school: 'fire',
    level: 2,
    manaCost: 12,
    targetType: 'hex_aoe',
    element: 'fire',
    basePower: 32,
    powerMultiplier: 14,
    description:
      'Déclenche un cône de cendres incandescents brûlant la cible et les hexagones adjacents.',
    icon: 'flame-kindling',
  },
  ice_shackle: {
    id: 'ice_shackle',
    name: 'Entrave de Givre',
    school: 'frost',
    level: 2,
    manaCost: 10,
    targetType: 'enemy',
    element: 'frost',
    basePower: 2,
    powerMultiplier: 0.5,
    durationRounds: 2,
    description:
      'Enserre un ennemi de chaînes de givre noir, réduisant sa Vitesse et entravant son avancée pendant 2 tours.',
    icon: 'snowflake',
  },
  minor_resurrection: {
    id: 'minor_resurrection',
    name: 'Résurrection Mineure',
    school: 'light',
    level: 2,
    manaCost: 14,
    targetType: 'ally',
    element: 'light',
    basePower: 45,
    powerMultiplier: 18,
    description:
      'Invoque la Flamme Sacrée pour soigner un régiment allié et ranimer les guerriers tombés.',
    icon: 'heart-pulse',
  },
  dragon_fury: {
    id: 'dragon_fury',
    name: 'Fureur Draconique',
    school: 'fire',
    level: 3,
    manaCost: 18,
    targetType: 'all_allies',
    element: 'fire',
    basePower: 4,
    powerMultiplier: 1,
    durationRounds: 2,
    description:
      'Embrase le sang de toute votre armée, augmentant l’Attaque de tous les alliés pendant 2 tours.',
    icon: 'sparkles',
  },
  meteor_shower: {
    id: 'meteor_shower',
    name: 'Pluie de Météores',
    school: 'fire',
    level: 3,
    manaCost: 22,
    targetType: 'hex_aoe',
    element: 'fire',
    basePower: 55,
    powerMultiplier: 22,
    description:
      'Fait s’abattre des blocs de magma depuis le ciel, ravageant la zone ciblée et tous ses voisins.',
    icon: 'zap',
  },
};

export const PLAYABLE_FACTIONS: FactionDefinition[] = [
  FACTIONS.draconic,
  FACTIONS.obsidian_legion,
  FACTIONS.goblinoid,
  FACTIONS.infernal,
];

export function getFaction(id: FactionId): FactionDefinition {
  return FACTIONS[id] ?? FACTIONS.draconic;
}

export function getFactionUnitOrder(factionId: FactionId): string[] {
  const faction = FACTIONS[factionId];
  if (!faction || faction.unitIds.length === 0) {
    return DRACONIC_UNIT_ORDER;
  }
  return faction.unitIds;
}

export function getFactionBuildingMeta(
  factionId: FactionId,
  buildingId: BuildingId,
): BuildingDefinition {
  const base = BUILDINGS[buildingId];
  if (!base) {
    throw new Error(`Bâtiment introuvable : ${buildingId}`);
  }
  const override = FACTIONS[factionId]?.buildingOverrides?.[buildingId];
  if (!override) {
    return base;
  }
  return {
    ...base,
    name: override.name,
    description: override.description,
    dwellingUnitId: override.dwellingUnitId ?? base.dwellingUnitId,
  };
}

export function getFactionUnitForDwelling(
  factionId: FactionId,
  buildingId: BuildingId,
): string | undefined {
  const override = FACTIONS[factionId]?.buildingOverrides?.[buildingId];
  if (override?.dwellingUnitId) {
    return override.dwellingUnitId;
  }
  return BUILDINGS[buildingId]?.dwellingUnitId;
}
