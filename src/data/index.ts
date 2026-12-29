import {
  ArtifactDefinition,
  ArtifactSetDefinition,
  ArtifactSetId,
  ArtifactSlot,
  BuildingDefinition,
  BuildingId,
  HeroDefinition,
  Rarity,
  ResourceKey,
  SpellDefinition,
  SpellId,
  TerrainType,
  UnitDefinition,
} from '../types/game';
import {
  BUILDING_ORDER,
  BUILDINGS,
  DRACONIC_UNIT_ORDER,
  FACTIONS,
  getFaction,
  getFactionBuildingMeta,
  getFactionUnitForDwelling,
  getFactionUnitOrder,
  PLAYABLE_FACTIONS,
  SPELLS,
  UNITS,
} from './factions/draconic';
import { ARTIFACT_SETS, ARTIFACTS } from './artifacts/artifacts';
import { HERO_DEFINITIONS, TALENTS } from './heroes/heroes';
import {
  CHAPTER_1,
  CHAPTER_2,
  CHAPTER_3,
  CHAPTER_4,
  CHAPTER_5,
  CHAPTER_6,
  CHAPTERS,
  getChapter,
} from './campaigns';

export {
  FACTIONS,
  PLAYABLE_FACTIONS,
  getFaction,
  getFactionUnitOrder,
  getFactionBuildingMeta,
  getFactionUnitForDwelling,
  UNITS,
  BUILDINGS,
  SPELLS,
  ARTIFACTS,
  ARTIFACT_SETS,
  HERO_DEFINITIONS,
  TALENTS,
  CHAPTER_1,
  CHAPTER_2,
  CHAPTER_3,
  CHAPTER_4,
  CHAPTER_5,
  CHAPTER_6,
  CHAPTERS,
  getChapter,
  DRACONIC_UNIT_ORDER,
  BUILDING_ORDER,
};

export const RARITY_LABELS: Record<Rarity, string> = {
  common: 'Commun',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
};

export const SLOT_LABELS: Record<ArtifactSlot, string> = {
  weapon: 'Arme',
  armor: 'Armure',
  helm: 'Heaume',
  ring: 'Anneau',
  amulet: 'Amulette',
  relic: 'Relique',
};

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  gold: 'Or',
  wood: 'Bois',
  ore: 'Minerai',
  crystals: 'Cristaux',
};

export const TERRAIN_LABELS: Record<TerrainType, string> = {
  ash_plain: 'Plaine de cendre',
  obsidian_road: 'Route d’obsidienne',
  lava: 'Rivière de lave',
  mountain: 'Montagne',
  scorched_forest: 'Forêt brûlée',
  volcanic_ridge: 'Crête volcanique',
  ruins_ground: 'Sol de ruines',
};

export function getUnit(id: string): UnitDefinition {
  const unit = UNITS[id];
  if (!unit) {
    throw new Error(`Unité introuvable : ${id}`);
  }
  return unit;
}

export function getBuilding(id: BuildingId): BuildingDefinition {
  const building = BUILDINGS[id];
  if (!building) {
    throw new Error(`Bâtiment introuvable : ${id}`);
  }
  return building;
}

export function getSpell(id: SpellId): SpellDefinition {
  const spell = SPELLS[id];
  if (!spell) {
    throw new Error(`Sort introuvable : ${id}`);
  }
  return spell;
}

export function getArtifact(id: string): ArtifactDefinition {
  const artifact = ARTIFACTS[id];
  if (!artifact) {
    throw new Error(`Artefact introuvable : ${id}`);
  }
  return artifact;
}

export function getArtifactSet(id: ArtifactSetId): ArtifactSetDefinition {
  const setDef = ARTIFACT_SETS[id];
  if (!setDef) {
    throw new Error(`Ensemble d’artefacts introuvable : ${id}`);
  }
  return setDef;
}

export function getHeroDef(id: string): HeroDefinition {
  const hero = HERO_DEFINITIONS[id];
  if (!hero) {
    throw new Error(`Héros introuvable : ${id}`);
  }
  return hero;
}
