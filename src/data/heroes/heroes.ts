import {
  HeroDefinition,
  HeroTalentDefinition,
  HeroTalentId,
} from '../../types/game';
import { ART } from '../artManifest';

export const TALENTS: Record<HeroTalentId, HeroTalentDefinition> = {
  tactician: {
    id: 'tactician',
    name: 'Tacticien des Cendres',
    maxRank: 3,
    description: '+1 Attaque et +1 Défense pour toutes les unités par rang.',
    icon: 'swords',
  },
  dragon_lord: {
    id: 'dragon_lord',
    name: 'Seigneur des Dragons',
    maxRank: 3,
    description: '+2 Attaque, +2 Défense et +10 % PV pour les Drakes et Dragons par rang.',
    icon: 'crown',
  },
  pyromancer: {
    id: 'pyromancer',
    name: 'Pyromancien',
    maxRank: 3,
    description: '+20 % aux dégâts des sorts et attaques de feu par rang.',
    icon: 'flame',
  },
  iron_bastion: {
    id: 'iron_bastion',
    name: 'Bastion de Fer',
    maxRank: 3,
    description: '+2 Défense au héros et +1 Défense à toute l’armée par rang.',
    icon: 'shield',
  },
  treasure_hunter: {
    id: 'treasure_hunter',
    name: 'Chasseur de Trésors',
    maxRank: 3,
    description: '+200 Or par jour et +15 % d’expérience gagnée par rang.',
    icon: 'coins',
  },
  logistics: {
    id: 'logistics',
    name: 'Logistique de Guerre',
    maxRank: 3,
    description: '+3 points de mouvement quotidiens sur la carte d’aventure par rang.',
    icon: 'compass',
  },
  archmage: {
    id: 'archmage',
    name: 'Archimage Runique',
    maxRank: 3,
    description: '+2 Savoir, +1 Puissance magique et -1 coût en mana des sorts par rang.',
    icon: 'book-open',
  },
  blood_retaliation: {
    id: 'blood_retaliation',
    name: 'Riposte Sanglante',
    maxRank: 2,
    description: 'Accorde +1 contre-attaque supplémentaire par tour aux unités par rang.',
    icon: 'swords',
  },
};

export const HERO_DEFINITIONS: Record<string, HeroDefinition> = {
  aldric: {
    id: 'aldric',
    name: 'Aldric de Cendreval',
    title: 'Commandant du Bastion de Cendre',
    factionId: 'draconic',
    isLegendary: false,
    portrait: ART.heroAldric,
    lore: 'Dernier capitaine de la garde de Cendreval, Aldric porte une armure noire marquée par le feu du dragon. Calme face aux défaites, il rassemble les clans draconiques dispersés pour reconquérir le volcan.',
    unlockHint: 'Héros de départ de la campagne.',
    specialty: {
      name: 'Discipline de Cendreval',
      description: '+1 Attaque et +1 Défense à toutes les unités draconiques.',
      bonuses: {
        allUnitAttack: 1,
        allUnitDefense: 1,
      },
    },
    baseStats: {
      attack: 3,
      defense: 2,
      spellPower: 2,
      knowledge: 3,
    },
    startingSpells: ['fire_bolt'],
    startingArmy: [
      { unitId: 'kobold_lancer', count: 28 },
      { unitId: 'ember_archer', count: 14 },
      { unitId: 'ash_drake', count: 5 },
    ],
  },

  kaelen: {
    id: 'kaelen',
    name: 'Kaelen l’Invaincu',
    title: 'Rempart Vivant du Premier Ordre',
    factionId: 'draconic',
    isLegendary: true,
    portrait: ART.heroKaelen,
    lore: 'Autrefois général du Bastion d’Airain, Kaelen tint seul un pont de basalte pendant trois nuits contre la Légion d’Obsidienne avant d’être trahi et jeté dans une geôle maudite. Sa présence rend toute phalange infranchissable.',
    unlockHint:
      'Libérez la Forteresse-Prison de Kaelen au Chapitre 1 (« La Vallée des Braises »).',
    specialty: {
      name: 'Serment du Mur de Fer',
      description:
        'Contre-attaques illimitées pour toute son armée et +2 Défense à toutes les unités.',
      bonuses: {
        allUnitDefense: 2,
      },
      unlimitedRetaliation: true,
    },
    baseStats: {
      attack: 4,
      defense: 6,
      spellPower: 1,
      knowledge: 2,
    },
    startingSpells: ['scale_armor', 'haste'],
    startingArmy: [
      { unitId: 'kobold_lancer', count: 24 },
      { unitId: 'ember_archer', count: 12 },
      { unitId: 'draconid_knight', count: 6 },
    ],
  },

  vaelora: {
    id: 'vaelora',
    name: 'Vaelora, Sœur des Braises',
    title: 'Oracle du Feu Sacré',
    factionId: 'draconic',
    isLegendary: true,
    portrait: ART.heroVaelora,
    lore: 'Dernière grande prêtresse du Temple d’Obsidienne, Vaelora s’est scellée entre trois stèles runiques afin d’empêcher Varek de corrompre la flamme ancestrale. Son chant calcine les morts et relève les blessés.',
    unlockHint:
      'Activez les 3 Stèles Runiques cachées au Chapitre 2 (« Les Marches d’Obsidienne »).',
    specialty: {
      name: 'Cantique de l’Embrasement',
      description: '+50 % dégâts de feu et -1 coût en mana sur tous les sortilèges.',
      bonuses: {
        fireDamagePct: 50,
        spellCostReduction: 1,
      },
    },
    baseStats: {
      attack: 2,
      defense: 3,
      spellPower: 6,
      knowledge: 5,
    },
    startingSpells: ['fire_bolt', 'cinder_breath', 'minor_resurrection'],
    startingArmy: [
      { unitId: 'ember_archer', count: 14 },
      { unitId: 'ash_drake', count: 5 },
      { unitId: 'flame_priestess', count: 4 },
    ],
  },

  ignis_rex: {
    id: 'ignis_rex',
    name: 'Ignis-Rex, le Chevalier Wyrm',
    title: 'Champion de la Couronne Volcanique',
    factionId: 'draconic',
    isLegendary: true,
    portrait: ART.heroIgnisRex,
    lore: 'Guerrier légendaire que l’on disait disparu dans les profondeurs de la caldeira. Lié par le sang au dernier Dragon Pourpre Ancien, Ignis-Rex attend un souverain ayant restauré la Forge Draconique pour reprendre son envol.',
    unlockHint:
      'Allumez l’Autel de la Forge Draconique puis vainquez le Sanctuaire du Gardien du Volcan au Chapitre 3.',
    specialty: {
      name: 'Sang du Premier Wyrm',
      description:
        '+3 Attaque et +3 Défense aux Dragons et Drakes ; Souffle enflammé gratuit sans pénalité.',
      bonuses: {
        dragonAttack: 3,
        dragonDefense: 3,
      },
      freeDragonBreath: true,
    },
    baseStats: {
      attack: 6,
      defense: 5,
      spellPower: 4,
      knowledge: 3,
    },
    startingSpells: ['dragon_fury', 'cinder_breath', 'meteor_shower'],
    startingArmy: [
      { unitId: 'ash_drake', count: 6 },
      { unitId: 'draconid_knight', count: 5 },
      { unitId: 'ancient_crimson_dragon', count: 1 },
    ],
  },

  // --- Enemy & Boss Heroes ---
  grishnak: {
    id: 'grishnak',
    name: 'Grishnak le Pillard',
    title: 'Chef de Guerre des Hordes Brûlées',
    factionId: 'goblinoid',
    isLegendary: false,
    isEnemyBoss: false,
    portrait: ART.heroGrishnak,
    lore: 'Roi autoproclamé des vallées couvertes de suie, Grishnak profite de l’affaiblissement de l’Ordre Draconique pour rançonner les mines frontalières.',
    unlockHint: 'Ennemi du Chapitre 1.',
    specialty: {
      name: 'Razzia des Cendres',
      description: '+1 Attaque aux pillards gobelinoïdes sous ses ordres.',
      bonuses: {
        allUnitAttack: 1,
      },
    },
    baseStats: {
      attack: 2,
      defense: 2,
      spellPower: 1,
      knowledge: 2,
    },
    startingSpells: ['fire_bolt'],
    startingArmy: [
      { unitId: 'goblin_raider', count: 24 },
      { unitId: 'orc_bruiser', count: 10 },
      { unitId: 'goblin_raider', count: 16 },
    ],
  },

  varek: {
    id: 'varek',
    name: 'Varek d’Obsidienne',
    title: 'Seigneur de Guerre de la Légion Noire',
    factionId: 'obsidian_legion',
    isLegendary: false,
    isEnemyBoss: true,
    portrait: ART.heroVarek,
    lore: 'Général impitoyable au cœur de basalte, Varek commande les golems runiques et les wyvernes d’os des Marches d’Obsidienne. Il traque les stèles scellant Vaelora.',
    unlockHint: 'Seigneur rival des Chapitres 2 et 5.',
    specialty: {
      name: 'Rempart de Basalte',
      description: '+2 Défense à toute sa légion d’obsidienne.',
      bonuses: {
        allUnitDefense: 2,
      },
    },
    baseStats: {
      attack: 5,
      defense: 6,
      spellPower: 3,
      knowledge: 3,
    },
    startingSpells: ['scale_armor', 'ice_shackle'],
    startingArmy: [
      { unitId: 'obsidian_golem', count: 6 },
      { unitId: 'bone_wyvern', count: 5 },
      { unitId: 'dread_knight', count: 4 },
      { unitId: 'orc_bruiser', count: 18 },
    ],
  },

  malvorn: {
    id: 'malvorn',
    name: 'Malvorn',
    title: 'Seigneur des Cendres Mortes',
    factionId: 'infernal',
    isLegendary: false,
    isEnemyBoss: true,
    portrait: ART.enemyDreadLord,
    lore: 'Nécromancien souverain jadis chassé dans la caldeira, Malvorn a épousé le feu mort pour devenir une liche couronnée d’obsidienne. Il rêve d’éteindre l’âme des dragons pour toujours.',
    unlockHint: 'Boss final du Chapitre 3 et rival du Chapitre 6.',
    specialty: {
      name: 'Souveraineté des Cendres Mortes',
      description: '+3 Attaque, +2 Défense et +25 % dégâts de feu pour son ost maudit.',
      bonuses: {
        allUnitAttack: 3,
        allUnitDefense: 2,
        fireDamagePct: 25,
      },
    },
    baseStats: {
      attack: 7,
      defense: 6,
      spellPower: 6,
      knowledge: 5,
    },
    startingSpells: ['cinder_breath', 'ice_shackle', 'meteor_shower'],
    startingArmy: [
      { unitId: 'malvorn_avatar', count: 1 },
      { unitId: 'dread_knight', count: 6 },
      { unitId: 'bone_wyvern', count: 7 },
      { unitId: 'obsidian_golem', count: 8 },
    ],
  },

  // --- V2 Playable Faction Starter Heroes ---
  varek_hero: {
    id: 'varek_hero',
    name: 'Varek, Gardien d’Obsidienne',
    title: 'Souverain des Cryptes de Basalte',
    factionId: 'obsidian_legion',
    isLegendary: false,
    isEnemyBoss: false,
    portrait: ART.heroVarek,
    lore: 'Avant que la caldeira ne corrompe son serment, Varek érigeait les murailles noires pour protéger Drakonia. Maître implacable des légions d’os et de pierre, il mène désormais le Serment d’Obsidienne contre la marée infernale.',
    unlockHint: 'Héros de départ de la Légion d’Obsidienne (Chapitre 4).',
    specialty: {
      name: 'Égide de Basalte',
      description: '+2 Défense à toutes les unités et +150 Or par jour.',
      bonuses: {
        allUnitDefense: 2,
        dailyGold: 150,
      },
    },
    baseStats: {
      attack: 2,
      defense: 4,
      spellPower: 2,
      knowledge: 2,
    },
    startingSpells: ['scale_armor'],
    startingArmy: [
      { unitId: 'ash_skeleton', count: 32 },
      { unitId: 'crypt_arbalest', count: 14 },
      { unitId: 'basalt_sentinel', count: 5 },
    ],
  },

  grishnak_hero: {
    id: 'grishnak_hero',
    name: 'Grishnak, Chef de Guerre',
    title: 'Maître de Meute du Ravin Rouge',
    factionId: 'goblinoid',
    isLegendary: false,
    isEnemyBoss: false,
    portrait: ART.heroGrishnak,
    lore: 'Fédérateur brutal des tribus éparses du Ravin Rouge, Grishnak a uni gobelins, frondeurs et porteguerres orques autour d’un serment simple : ne laisser ni cendre ni pierre aux seigneurs qui les ont chassés sous terre.',
    unlockHint: 'Héros de départ des Hordes Gobelinoïdes (Chapitre 5).',
    specialty: {
      name: 'Marée du Ravin',
      description: '+2 Attaque à toutes les unités et +200 points de mouvement quotidiens.',
      bonuses: {
        allUnitAttack: 2,
        movementBonus: 200,
      },
    },
    baseStats: {
      attack: 4,
      defense: 2,
      spellPower: 1,
      knowledge: 3,
    },
    startingSpells: ['haste'],
    startingArmy: [
      { unitId: 'goblin_raider', count: 36 },
      { unitId: 'goblin_slinger', count: 16 },
      { unitId: 'warg_rider', count: 6 },
    ],
  },

  azrath_hero: {
    id: 'azrath_hero',
    name: 'Azrath, Seigneur du Gouffre',
    title: 'Héraut de la Cathédrale Abyssale',
    factionId: 'infernal',
    isLegendary: false,
    isEnemyBoss: false,
    portrait: ART.heroAzrath,
    lore: 'Négociant des flammes profondes et général des cohortes sulfureuses, Azrath commande les diablotins, cerbères et chevaliers d’effroi suspendus au-dessus du magma. Il revendique Drakonia comme légitime tribut de l’Abîme.',
    unlockHint: 'Héros de départ de la Légion Infernale (Chapitre 6).',
    specialty: {
      name: 'Courroux des Profondeurs',
      description: '+35 % aux dégâts de feu et +2 Puissance magique.',
      bonuses: {
        fireDamagePct: 35,
        spellPower: 2,
      },
    },
    baseStats: {
      attack: 3,
      defense: 2,
      spellPower: 3,
      knowledge: 2,
    },
    startingSpells: ['fire_bolt'],
    startingArmy: [
      { unitId: 'cinder_imp', count: 30 },
      { unitId: 'hellhound', count: 14 },
      { unitId: 'brimstone_succubus', count: 8 },
    ],
  },

  azrath_rival: {
    id: 'azrath_rival',
    name: 'Azrath le Cendré',
    title: 'Seigneur du Bastion de Soufre',
    factionId: 'infernal',
    isLegendary: false,
    isEnemyBoss: true,
    portrait: ART.heroAzrath,
    lore: 'Commandant impitoyable de l’avant-garde infernale dans les terres de basalte, Azrath brûle chaque nécropole qui refuse de prêter allégeance aux seigneurs du gouffre.',
    unlockHint: 'Seigneur rival du Chapitre 4.',
    specialty: {
      name: 'Fléau de Soufre',
      description: '+25 % aux dégâts de feu et +2 Attaque à toute son armée infernale.',
      bonuses: {
        fireDamagePct: 25,
        allUnitAttack: 2,
      },
    },
    baseStats: {
      attack: 5,
      defense: 4,
      spellPower: 4,
      knowledge: 3,
    },
    startingSpells: ['fire_bolt', 'cinder_breath'],
    startingArmy: [
      { unitId: 'hellhound', count: 18 },
      { unitId: 'brimstone_succubus', count: 10 },
      { unitId: 'dread_knight', count: 4 },
      { unitId: 'pit_fiend', count: 3 },
    ],
  },
};
