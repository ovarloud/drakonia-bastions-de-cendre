/**
 * Contract for `src/data/index.ts` (implemented by Subagent 1, consumed by Engine & UI):
 *
 * Named exports required from `src/data/index.ts`:
 * - FACTIONS: Record<FactionId, FactionDefinition>
 * - UNITS: Record<string, UnitDefinition>
 * - BUILDINGS: Record<BuildingId, BuildingDefinition>
 * - SPELLS: Record<SpellId, SpellDefinition>
 * - ARTIFACTS: Record<string, ArtifactDefinition>
 * - ARTIFACT_SETS: Record<ArtifactSetId, ArtifactSetDefinition>
 * - HERO_DEFINITIONS: Record<string, HeroDefinition>
 * - TALENTS: Record<HeroTalentId, HeroTalentDefinition>
 * - CHAPTERS: ChapterDefinition[]
 * - getUnit(id: string): UnitDefinition
 * - getBuilding(id: BuildingId): BuildingDefinition
 * - getSpell(id: SpellId): SpellDefinition
 * - getArtifact(id: string): ArtifactDefinition
 * - getArtifactSet(id: ArtifactSetId): ArtifactSetDefinition
 * - getHeroDef(id: string): HeroDefinition
 * - getChapter(id: number): ChapterDefinition
 * - DRACONIC_UNIT_ORDER: string[]
 * - BUILDING_ORDER: BuildingId[]
 * - RARITY_LABELS: Record<Rarity, string>
 * - SLOT_LABELS: Record<ArtifactSlot, string>
 * - RESOURCE_LABELS: Record<ResourceKey, string>
 * - TERRAIN_LABELS: Record<TerrainType, string>
 * - PLAYABLE_FACTIONS: FactionDefinition[]
 * - getFaction(id: FactionId): FactionDefinition
 * - getFactionUnitOrder(factionId: FactionId): string[]
 * - getFactionBuildingMeta(factionId: FactionId, buildingId: BuildingId): BuildingDefinition
 * - getFactionUnitForDwelling(factionId: FactionId, buildingId: BuildingId): string | undefined
 */
export {};
