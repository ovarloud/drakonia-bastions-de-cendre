export type ResourceKey = 'gold' | 'wood' | 'ore' | 'crystals';

export interface Resources {
  gold: number;
  wood: number;
  ore: number;
  crystals: number;
}

export type FactionId =
  | 'draconic'
  | 'goblinoid'
  | 'obsidian_legion'
  | 'infernal'
  | 'neutral';

export type OwnerId = 'player' | 'enemy' | 'neutral';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export type ArtifactSlot =
  | 'weapon'
  | 'armor'
  | 'helm'
  | 'ring'
  | 'amulet'
  | 'relic';

export type ArtifactSetId = 'first_wyrm' | 'obsidian_warden';

export type UnitAbilityId =
  | 'pack_tactics'
  | 'ranged'
  | 'incendiary_arrows'
  | 'short_flight'
  | 'armor_pierce'
  | 'heavy_retaliation'
  | 'battle_heal'
  | 'fireball_cast'
  | 'dragon_flight'
  | 'flame_breath'
  | 'fire_immune'
  | 'undead_drain'
  | 'boss_cleave'
  | 'poison_strike'
  | 'stone_skin'
  | 'siege_breaker';

export type BuildingId =
  | 'council_hall'
  | 'capitol'
  | 'obsidian_walls'
  | 'citadel'
  | 'draconic_keep'
  | 'mage_guild_1'
  | 'mage_guild_2'
  | 'mage_guild_3'
  | 'flame_tavern'
  | 'runic_forge'
  | 'kobold_warren'
  | 'ember_archery'
  | 'ash_roost'
  | 'draconid_barracks'
  | 'flame_sanctum'
  | 'dragon_eyrie';

export type SpellId =
  | 'fire_bolt'
  | 'scale_armor'
  | 'haste'
  | 'cinder_breath'
  | 'minor_resurrection'
  | 'meteor_shower'
  | 'dragon_fury'
  | 'ice_shackle';

export type HeroTalentId =
  | 'tactician'
  | 'dragon_lord'
  | 'pyromancer'
  | 'iron_bastion'
  | 'treasure_hunter'
  | 'logistics'
  | 'archmage'
  | 'blood_retaliation';

export type TerrainType =
  | 'ash_plain'
  | 'obsidian_road'
  | 'lava'
  | 'mountain'
  | 'scorched_forest'
  | 'volcanic_ridge'
  | 'ruins_ground';

export type MapObjectType =
  | 'town'
  | 'mine'
  | 'chest'
  | 'shrine'
  | 'guard'
  | 'dungeon'
  | 'prison'
  | 'runic_stele'
  | 'forge_altar'
  | 'artifact_pickup';

export type ScreenId = 'title' | 'campaign' | 'adventure' | 'citadel' | 'combat';

export type ArenaTheme = 'ash_plains' | 'volcanic_siege';

export interface FactionBuildingOverride {
  name: string;
  description: string;
  dwellingUnitId?: string;
}

export interface FactionDefinition {
  id: FactionId;
  name: string;
  subtitle: string;
  description: string;
  playable: boolean;
  bannerColor: string;
  accentColor: string;
  crestIcon: string;
  unitIds: string[];
  citadelArt: string;
  themeKey: 'draconic' | 'obsidian' | 'goblinoid' | 'infernal' | 'neutral';
  startingHeroId: string;
  citadelSubtitle: string;
  buildingOverrides?: Partial<Record<BuildingId, FactionBuildingOverride>>;
}

export interface UnitDefinition {
  id: string;
  name: string;
  factionId: FactionId;
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  cost: Partial<Resources>;
  growth: number;
  hp: number;
  attack: number;
  defense: number;
  damageMin: number;
  damageMax: number;
  speed: number;
  range: number;
  ammo: number;
  flying: boolean;
  abilities: UnitAbilityId[];
  abilityDescriptions: Record<string, string>;
  lore: string;
  portrait: string;
  isDragon?: boolean;
  isBossUnit?: boolean;
}

export interface UnitStack {
  unitId: string;
  count: number;
}

export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  category: 'economy' | 'defense' | 'magic' | 'utility' | 'dwelling';
  description: string;
  cost: Resources;
  requires: BuildingId[];
  goldIncomeBonus?: number;
  defenseWallLevel?: 1 | 2 | 3;
  mageGuildLevel?: 1 | 2 | 3;
  dwellingUnitId?: string;
  initialGrowth?: number;
  unlocksTavern?: boolean;
  unlocksForge?: boolean;
  heroAttackBonusOnVisit?: number;
  heroDefenseBonusOnVisit?: number;
  pinX?: number;
  pinY?: number;
}

export interface SpellDefinition {
  id: SpellId;
  name: string;
  school: 'fire' | 'earth' | 'air' | 'light' | 'frost';
  level: 1 | 2 | 3;
  manaCost: number;
  targetType: 'enemy' | 'ally' | 'hex_aoe' | 'all_allies';
  element: 'fire' | 'frost' | 'light' | 'physical';
  basePower: number;
  powerMultiplier: number;
  durationRounds?: number;
  description: string;
  icon: string;
}

export interface ArtifactBonuses {
  attack?: number;
  defense?: number;
  spellPower?: number;
  knowledge?: number;
  fireDamagePct?: number;
  allUnitAttack?: number;
  allUnitDefense?: number;
  dragonAttack?: number;
  dragonDefense?: number;
  dragonHpPct?: number;
  dailyGold?: number;
  movementBonus?: number;
  extraRetaliation?: number;
  spellCostReduction?: number;
  armySpeedBonus?: number;
  xpBonusPct?: number;
}

export interface ArtifactDefinition {
  id: string;
  name: string;
  slot: ArtifactSlot;
  rarity: Rarity;
  setId?: ArtifactSetId;
  bonuses: ArtifactBonuses;
  lore: string;
  effectText: string;
  art?: string;
  icon: string;
  sourceHint: string;
}

export interface ArtifactSetDefinition {
  id: ArtifactSetId;
  name: string;
  pieces: string[];
  lore: string;
  bonus2Text: string;
  bonus3Text: string;
  bonus2: ArtifactBonuses;
  bonus3: ArtifactBonuses;
}

export interface HeroTalentDefinition {
  id: HeroTalentId;
  name: string;
  maxRank: number;
  description: string;
  icon: string;
}

export interface HeroSpecialty {
  name: string;
  description: string;
  bonuses: ArtifactBonuses;
  unlimitedRetaliation?: boolean;
  freeDragonBreath?: boolean;
}

export interface HeroDefinition {
  id: string;
  name: string;
  title: string;
  factionId: FactionId;
  isLegendary: boolean;
  isEnemyBoss?: boolean;
  portrait: string;
  lore: string;
  unlockHint: string;
  specialty: HeroSpecialty;
  baseStats: {
    attack: number;
    defense: number;
    spellPower: number;
    knowledge: number;
  };
  startingSpells: SpellId[];
  startingArmy: UnitStack[];
  startingArtifacts?: string[];
}

export interface HeroState {
  id: string;
  definitionId: string;
  owner: OwnerId;
  x: number;
  y: number;
  level: number;
  xp: number;
  nextLevelXp: number;
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  mana: number;
  maxMana: number;
  movement: number;
  maxMovement: number;
  army: (UnitStack | null)[];
  equipped: Partial<Record<ArtifactSlot, string>>;
  inventory: string[];
  spells: SpellId[];
  talents: Partial<Record<HeroTalentId, number>>;
  pendingLevelUps: number;
  visitedShrines: string[];
  visitedSteles: string[];
  visitedForgeAltars: string[];
  defeated?: boolean;
  aiRole?: 'raider' | 'rival' | 'boss';
  aiHomeTownId?: string;
  aiAggression?: number;
}

export interface ActiveSetBonusInfo {
  setId: ArtifactSetId;
  name: string;
  equippedCount: number;
  totalPieces: number;
  active2: boolean;
  active3: boolean;
}

export interface EffectiveHeroStats {
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  maxMana: number;
  maxMovement: number;
  bonusAttack: number;
  bonusDefense: number;
  bonusSpellPower: number;
  bonusKnowledge: number;
  fireDamagePct: number;
  allUnitAttack: number;
  allUnitDefense: number;
  dragonAttack: number;
  dragonDefense: number;
  dragonHpPct: number;
  dailyGold: number;
  extraRetaliation: number;
  unlimitedRetaliation: boolean;
  spellCostReduction: number;
  armySpeedBonus: number;
  xpBonusPct: number;
  freeDragonBreath: boolean;
  activeSets: ActiveSetBonusInfo[];
}

export interface TownState {
  id: string;
  name: string;
  factionId: FactionId;
  owner: OwnerId;
  x: number;
  y: number;
  buildings: BuildingId[];
  builtToday: boolean;
  garrison: (UnitStack | null)[];
  availableUnits: Record<string, number>;
  tavernRumors: string[];
  siegeBossUnit?: UnitStack;
}

export interface MapObject {
  id: string;
  type: MapObjectType;
  name: string;
  description: string;
  x: number;
  y: number;
  owner?: OwnerId;
  visited: boolean;
  cleared: boolean;
  mineResource?: ResourceKey;
  mineIncome?: number;
  chestGold?: number;
  chestXp?: number;
  shrineBonus?: {
    attack?: number;
    defense?: number;
    spellPower?: number;
    knowledge?: number;
    spellId?: SpellId;
  };
  guardArmy?: UnitStack[];
  guardHeroName?: string;
  isBoss?: boolean;
  rewardArtifactId?: string;
  rewardResources?: Partial<Resources>;
  rewardXp?: number;
  unlocksHeroId?: string;
  steleIndex?: number;
  steleGroup?: string;
  requiredSteleCount?: number;
  requiredForgeBefore?: boolean;
  townId?: string;
  arenaTheme?: ArenaTheme;
}

export type QuestCategory = 'main' | 'side' | 'legendary';

export type QuestConditionType =
  | 'capture_town'
  | 'clear_object'
  | 'defeat_hero'
  | 'unlock_hero'
  | 'activate_steles'
  | 'build_building'
  | 'own_mines';

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  category: QuestCategory;
  conditionType: QuestConditionType;
  targetId?: string;
  targetCount: number;
  rewardText: string;
  rewardResources?: Partial<Resources>;
  rewardArtifactId?: string;
  rewardXp?: number;
  unlocksHeroId?: string;
}

export interface QuestState extends QuestDefinition {
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export interface ChapterDefinition {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  difficulty: 'Accessible' | 'Intermédiaire' | 'Épique';
  summary: string;
  introNarrative: string[];
  victoryNarrative: string[];
  width: number;
  height: number;
  terrain: TerrainType[][];
  startingResources: Resources;
  playerStart: { x: number; y: number };
  towns: TownState[];
  enemyHeroes: HeroState[];
  objects: MapObject[];
  quests: QuestDefinition[];
  legendaryHeroHint: string;
  bossName?: string;
  victoryTownId?: string;
  victoryHeroId?: string;
  victoryObjectId?: string;
  playerFactionId?: FactionId;
  campaignArc?: 'draconic' | 'factions';
  availableFromStart?: boolean;
  coverArt?: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PathPreview {
  targetX: number;
  targetY: number;
  steps: Point2D[];
  totalCost: number;
  daysRequired: number;
}

export interface MapNotification {
  id: string;
  text: string;
  tone: 'info' | 'gold' | 'ember' | 'legendary' | 'danger' | 'success';
  day: number;
}

export interface ChapterRuntimeState {
  chapterId: number;
  playerFactionId?: FactionId;
  day: number;
  week: number;
  resources: Resources;
  width: number;
  height: number;
  terrain: TerrainType[][];
  revealed: boolean[][];
  towns: TownState[];
  heroes: HeroState[];
  objects: MapObject[];
  quests: QuestState[];
  activeHeroId: string;
  activeTownId: string | null;
  pendingPath: PathPreview | null;
  notifications: MapNotification[];
  chapterCompleted: boolean;
  chapterFailed: boolean;
}

export interface HexCoord {
  col: number;
  row: number;
}

export interface CombatUnit {
  uid: string;
  unitId: string;
  owner: 'attacker' | 'defender';
  side: 'player' | 'enemy';
  col: number;
  row: number;
  count: number;
  initialCount: number;
  currentHp: number;
  maxHp: number;
  attack: number;
  defense: number;
  damageMin: number;
  damageMax: number;
  speed: number;
  range: number;
  ammo: number;
  flying: boolean;
  abilities: UnitAbilityId[];
  retaliationsLeft: number;
  maxRetaliations: number;
  defending: boolean;
  waitedThisRound: boolean;
  actedThisRound: boolean;
  buffs: {
    scaleArmorRounds: number;
    hasteRounds: number;
    furyRounds: number;
    iceShackleRounds: number;
  };
  healCharges: number;
  fireballCharges: number;
  isBossUnit?: boolean;
  sourceSlotIndex: number;
  fromGarrison?: boolean;
}

export interface CombatSiegeWall {
  col: number;
  row: number;
  isGate: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface CombatSiegeState {
  wallLevel: 1 | 2 | 3;
  walls: CombatSiegeWall[];
  towerCount: number;
  towerDamage: number;
}

export type CombatVfxType =
  | 'move'
  | 'slash'
  | 'arrow'
  | 'fire_spell'
  | 'dragon_breath'
  | 'heal'
  | 'meteor'
  | 'frost'
  | 'buff'
  | 'damage_text'
  | 'heal_text'
  | 'tower_shot';

export interface CombatVfxEvent {
  id: string;
  type: CombatVfxType;
  from?: HexCoord;
  to: HexCoord;
  secondary?: HexCoord;
  text?: string;
  color?: string;
  isKill?: boolean;
  attackerUid?: string;
  defenderUid?: string;
  movePath?: HexCoord[];
  createdAt: number;
}

export interface CombatResult {
  outcome: 'victory' | 'defeat' | 'fled';
  xpEarned: number;
  goldEarned: number;
  resourcesEarned: Partial<Resources>;
  lootedArtifactId?: string;
  unlockedHeroId?: string;
  capturedTownName?: string;
  playerLosses: { unitId: string; lost: number }[];
  enemyLosses: { unitId: string; lost: number }[];
  summary: string;
}

export interface CombatState {
  phase: 'deployment' | 'active' | 'victory' | 'defeat';
  arenaTheme: ArenaTheme;
  title: string;
  attackerHeroId: string;
  defenderHeroId?: string;
  playerIsAttacker: boolean;
  sourceObjectId?: string;
  targetTownId?: string;
  isBoss: boolean;
  isSiege: boolean;
  siege?: CombatSiegeState;
  obstacles: HexCoord[];
  units: CombatUnit[];
  turnOrder: string[];
  activeUnitId: string | null;
  round: number;
  spellCastThisRound: boolean;
  selectedSpellId: SpellId | null;
  autoCombat: boolean;
  usedAutoCombat?: boolean;
  log: string[];
  vfxQueue: CombatVfxEvent[];
  result?: CombatResult;
}

export interface CombatActionPreview {
  kind: 'move' | 'melee' | 'ranged' | 'spell' | 'gate' | 'blocked';
  targetHex: HexCoord;
  estimatedMinDamage?: number;
  estimatedMaxDamage?: number;
  estimatedMinKills?: number;
  estimatedMaxKills?: number;
  willRetaliate?: boolean;
  secondaryHex?: HexCoord;
  healAmount?: number;
  label: string;
}

export type GameModal =
  | {
      type: 'chest_choice';
      objectId: string;
      heroId: string;
      title: string;
      gold: number;
      xp: number;
    }
  | {
      type: 'level_up';
      heroId: string;
      newLevel: number;
      talentChoices: HeroTalentId[];
      statGained: string;
    }
  | {
      type: 'legendary_unlock';
      heroId: string;
      reason: string;
    }
  | {
      type: 'artifact_found';
      artifactId: string;
      heroId: string;
      sourceTitle: string;
    }
  | {
      type: 'narrative';
      title: string;
      subtitle?: string;
      paragraphs: string[];
      ctaLabel?: string;
    }
  | {
      type: 'quest_complete';
      questTitle: string;
      rewardText: string;
    }
  | {
      type: 'chapter_victory';
      chapterId: number;
      title: string;
      paragraphs: string[];
      nextChapterId?: number;
    }
  | {
      type: 'game_over';
      reason: string;
    };

export interface HeroCarryoverSnapshot {
  definitionId: string;
  level: number;
  xp: number;
  nextLevelXp: number;
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  equipped: Partial<Record<ArtifactSlot, string>>;
  inventory: string[];
  spells: SpellId[];
  talents: Partial<Record<HeroTalentId, number>>;
}

export interface CampaignProgress {
  highestUnlockedChapter: number;
  completedChapters: number[];
  unlockedLegendaryHeroIds: string[];
  discoveredArtifactIds: string[];
  mainHeroSnapshot: HeroCarryoverSnapshot | null;
  legendarySnapshots: Record<string, HeroCarryoverSnapshot>;
  preferredFactionId?: FactionId;
}

export interface GameSettings {
  masterVolume: number;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  muted: boolean;
  combatSpeed: 'normal' | 'fast';
}

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  savedAt: string;
  chapterId: number;
  chapterTitle: string;
  day: number;
  week: number;
  heroName: string;
  heroLevel: number;
}

export interface SavePayload {
  version: 1;
  meta: SaveSlotMeta;
  campaign: CampaignProgress;
  chapterState: ChapterRuntimeState;
  settings: GameSettings;
}
