import { create } from 'zustand';
import { soundEngine } from '../audio/soundEngine';
import {
  ARTIFACTS,
  getChapter,
  getFactionBuildingMeta,
  HERO_DEFINITIONS,
  TALENTS,
} from '../data';
import { runAiCampaignTurn } from '../engine/aiCampaign';
import {
  checkChapterOutcome,
  countActivatedSteles,
  createChapterRuntime,
  evaluateQuests,
  findAdventurePath,
  findOpenSpawnTile,
  hasVisitedAnyForgeAltar,
  isTerrainWalkable,
  revealAllPlayerVision,
} from '../engine/adventureMap';
import {
  castSpellOnHex,
  checkCombatEnd,
  combatDefendTurn,
  combatWaitTurn,
  createCombatState,
  executeCombatAction,
  moveDeploymentUnit,
  startCombatBattle,
  stepCombatAi,
  swapDeploymentUnits,
} from '../engine/combatEngine';
import {
  awardHeroXp,
  computeEffectiveStats,
  createHeroFromDefinition,
  mergeOrAddStack,
  pickTalentChoices,
  snapshotHero,
  splitStack,
} from '../engine/heroLogic';
import {
  deleteSaveSlot,
  exportPayloadToJson,
  hasAutosave as checkHasAutosave,
  listSaveSlots,
  loadAutosave,
  loadGameSlot,
  loadSettings,
  parseImportedJson,
  saveAutosave,
  saveGameSlot,
  saveSettings,
} from '../engine/saveSystem';
import {
  addResources,
  buildBuilding,
  computeDailyIncome,
  getTownMageGuildLevel,
  getTownWallLevel,
  processWeeklyGrowth,
  recruitCreature,
  teachGuildSpellsToHero,
} from '../engine/townLogic';
import type {
  ArtifactSlot,
  BuildingId,
  CampaignProgress,
  ChapterRuntimeState,
  CombatState,
  GameModal,
  GameSettings,
  HeroState,
  HeroTalentId,
  HexCoord,
  MapNotification,
  MapObject,
  QuestState,
  Resources,
  ScreenId,
  SpellId,
  TownState,
} from '../types/game';
import type { GameStore } from '../types/store';

function createInitialCampaign(): CampaignProgress {
  return {
    highestUnlockedChapter: 1,
    completedChapters: [],
    unlockedLegendaryHeroIds: [],
    discoveredArtifactIds: [],
    mainHeroSnapshot: null,
    legendarySnapshots: {},
  };
}

let combatReplaySnapshot: {
  combat: CombatState;
  playerHeroId: string | undefined;
  playerHeroMana: number;
} | null = null;

function captureCombatReplaySnapshot(
  combat: CombatState,
  playerHero?: HeroState | null,
): void {
  combatReplaySnapshot = {
    combat: JSON.parse(JSON.stringify(combat)) as CombatState,
    playerHeroId: playerHero?.id,
    playerHeroMana: playerHero?.mana ?? 0,
  };
}

function clearCombatReplaySnapshot(): void {
  combatReplaySnapshot = null;
}

let notifSeq = 0;

function makeToast(
  text: string,
  tone: 'info' | 'gold' | 'ember' | 'legendary' | 'danger' | 'success' = 'info',
) {
  notifSeq += 1;
  return { id: `toast_${Date.now()}_${notifSeq}`, text, tone };
}

function makeNotif(
  text: string,
  day: number,
  tone: MapNotification['tone'] = 'info',
): MapNotification {
  notifSeq += 1;
  return { id: `notif_${Date.now()}_${notifSeq}`, text, tone, day };
}

function addArtifactToHero(
  hero: HeroState,
  artifactId: string,
): { hero: HeroState; equippedDirectly: boolean } {
  const art = ARTIFACTS[artifactId];
  if (!art) return { hero, equippedDirectly: false };
  if (hero.equipped[art.slot] === artifactId || hero.inventory.includes(artifactId)) {
    return { hero, equippedDirectly: false };
  }

  const prevStats = computeEffectiveStats(hero);
  const nextEquipped = { ...hero.equipped };
  const nextInventory = [...hero.inventory];
  let equippedDirectly = false;

  if (!nextEquipped[art.slot]) {
    nextEquipped[art.slot] = artifactId;
    equippedDirectly = true;
  } else {
    nextInventory.push(artifactId);
  }

  const nextHero: HeroState = {
    ...hero,
    equipped: nextEquipped,
    inventory: nextInventory,
  };
  const nextStats = computeEffectiveStats(nextHero);
  nextHero.maxMana = nextStats.maxMana;
  nextHero.mana = Math.min(nextHero.maxMana, nextHero.mana + Math.max(0, nextStats.maxMana - prevStats.maxMana));
  nextHero.maxMovement = nextStats.maxMovement;
  nextHero.movement = Math.min(
    nextHero.maxMovement,
    nextHero.movement + Math.max(0, nextStats.maxMovement - prevStats.maxMovement),
  );
  return { hero: nextHero, equippedDirectly };
}

function getHeroName(hero?: HeroState | null): string {
  if (!hero) return 'Héros';
  return HERO_DEFINITIONS[hero.definitionId]?.name ?? hero.definitionId;
}

function getChapterTitleSafe(chapterId: number): string {
  try {
    return getChapter(chapterId).title;
  } catch {
    return `Chapitre ${chapterId}`;
  }
}

function safeSound(fn: () => void): void {
  try {
    fn();
  } catch {
    // Ignore audio errors in headless environments.
  }
}

function syncMusicForScreen(screen: ScreenId): void {
  safeSound(() => {
    switch (screen) {
      case 'title':
      case 'campaign':
        soundEngine.setMusic('menu');
        break;
      case 'adventure':
        soundEngine.setMusic('map');
        break;
      case 'citadel':
        soundEngine.setMusic('citadel');
        break;
      case 'combat':
        soundEngine.setMusic('combat');
        break;
    }
  });
}

function playCombatVfxSfx(prevLen: number, combat: CombatState): void {
  if (combat.vfxQueue.length <= prevLen) return;
  const fresh = combat.vfxQueue.slice(prevLen);
  if (fresh.some((e) => e.type === 'dragon_breath')) {
    safeSound(() => soundEngine.playSfx('dragon_breath'));
  } else if (fresh.some((e) => e.type === 'fire_spell' || e.type === 'meteor' || e.type === 'frost')) {
    safeSound(() => soundEngine.playSfx('fire_spell'));
  } else if (fresh.some((e) => e.type === 'heal')) {
    safeSound(() => soundEngine.playSfx('heal'));
  } else if (fresh.some((e) => e.type === 'arrow' || e.type === 'tower_shot')) {
    safeSound(() => soundEngine.playSfx('arrow'));
  } else if (fresh.some((e) => e.type === 'slash')) {
    safeSound(() => soundEngine.playSfx('sword'));
  }
}

function updateSnapshotsFromChapter(
  campaign: CampaignProgress,
  chapter: ChapterRuntimeState,
): CampaignProgress {
  let mainHeroSnapshot = campaign.mainHeroSnapshot;
  const legendarySnapshots = { ...campaign.legendarySnapshots };

  for (const hero of chapter.heroes) {
    if (hero.owner !== 'player') continue;
    const def = HERO_DEFINITIONS[hero.definitionId];
    if (def?.isLegendary) {
      legendarySnapshots[hero.definitionId] = snapshotHero(hero);
    } else if (!mainHeroSnapshot || hero.definitionId === mainHeroSnapshot.definitionId) {
      mainHeroSnapshot = snapshotHero(hero);
    }
  }

  return {
    ...campaign,
    mainHeroSnapshot,
    legendarySnapshots,
  };
}

function discoverArtifact(campaign: CampaignProgress, artifactId?: string): CampaignProgress {
  if (!artifactId) return campaign;
  if (campaign.discoveredArtifactIds.includes(artifactId)) return campaign;
  return {
    ...campaign,
    discoveredArtifactIds: [...campaign.discoveredArtifactIds, artifactId],
  };
}

function applyQuestEvaluation(
  chapter: ChapterRuntimeState,
  campaign: CampaignProgress,
  activeHeroId: string,
  modalsOut: GameModal[],
): { chapter: ChapterRuntimeState; campaign: CampaignProgress } {
  const evalRes = evaluateQuests(chapter, campaign);
  let nextChapter: ChapterRuntimeState = { ...chapter, quests: evalRes.quests };
  let nextCampaign = campaign;

  if (evalRes.newlyCompleted.length === 0) {
    return { chapter: nextChapter, campaign: nextCampaign };
  }

  let resources = { ...nextChapter.resources };
  let heroes = nextChapter.heroes.map((h) => ({ ...h }));
  const notifications = [...nextChapter.notifications];
  const quests: QuestState[] = evalRes.quests.map((q) => ({ ...q }));

  for (const newlyDone of evalRes.newlyCompleted) {
    const qIdx = quests.findIndex((q) => q.id === newlyDone.id);
    if (qIdx === -1 || quests[qIdx].claimed) continue;
    quests[qIdx].claimed = true;

    notifications.push(
      makeNotif(`Quête accomplie : ${newlyDone.title}`, nextChapter.day, 'gold'),
    );
    modalsOut.push({
      type: 'quest_complete',
      questTitle: newlyDone.title,
      rewardText: newlyDone.rewardText,
    });

    if (newlyDone.rewardResources) {
      resources = addResources(resources, newlyDone.rewardResources);
    }

    const heroIdx = heroes.findIndex((h) => h.id === activeHeroId && h.owner === 'player');
    const fallbackIdx = heroIdx !== -1 ? heroIdx : heroes.findIndex((h) => h.owner === 'player' && !h.defeated);

    if (newlyDone.rewardArtifactId && fallbackIdx !== -1) {
      const added = addArtifactToHero(heroes[fallbackIdx], newlyDone.rewardArtifactId);
      heroes[fallbackIdx] = added.hero;
      nextCampaign = discoverArtifact(nextCampaign, newlyDone.rewardArtifactId);
      modalsOut.push({
        type: 'artifact_found',
        artifactId: newlyDone.rewardArtifactId,
        heroId: heroes[fallbackIdx].id,
        sourceTitle: newlyDone.title,
      });
    }

    if (newlyDone.rewardXp && fallbackIdx !== -1) {
      const xpRes = awardHeroXp(heroes[fallbackIdx], newlyDone.rewardXp);
      heroes[fallbackIdx] = xpRes.hero;
      if (xpRes.levelsGained > 0) {
        modalsOut.push({
          type: 'level_up',
          heroId: xpRes.hero.id,
          newLevel: xpRes.hero.level,
          talentChoices: xpRes.talentChoices,
          statGained: xpRes.statGainedList.join(', '),
        });
      }
    }
  }

  nextChapter = {
    ...nextChapter,
    resources,
    heroes,
    quests,
    notifications: notifications.slice(-25),
  };

  return { chapter: nextChapter, campaign: nextCampaign };
}

function spawnLegendaryHero(
  chapter: ChapterRuntimeState,
  campaign: CampaignProgress,
  legendaryId: string,
  nearX: number,
  nearY: number,
  reason: string,
  modalsOut: GameModal[],
): { chapter: ChapterRuntimeState; campaign: CampaignProgress; spawned: boolean } {
  if (!HERO_DEFINITIONS[legendaryId]) {
    return { chapter, campaign, spawned: false };
  }

  const alreadyUnlocked = campaign.unlockedLegendaryHeroIds.includes(legendaryId);
  const alreadyOnMap = chapter.heroes.some(
    (h) => h.owner === 'player' && h.definitionId === legendaryId && !h.defeated,
  );

  const nextCampaign: CampaignProgress = alreadyUnlocked
    ? campaign
    : {
        ...campaign,
        unlockedLegendaryHeroIds: [...campaign.unlockedLegendaryHeroIds, legendaryId],
      };

  let nextChapter = chapter;
  if (!alreadyOnMap) {
    const occupied = new Set<string>(
      chapter.heroes.filter((h) => !h.defeated).map((h) => `${h.x},${h.y}`),
    );
    const spawn = findOpenSpawnTile(chapter.terrain, nearX, nearY, occupied);
    const newHero = createHeroFromDefinition(
      legendaryId,
      'player',
      spawn.x,
      spawn.y,
      nextCampaign.legendarySnapshots[legendaryId] ?? null,
    );
    nextChapter = {
      ...chapter,
      heroes: [...chapter.heroes, newHero],
      notifications: [
        ...chapter.notifications,
        makeNotif(
          `Héros légendaire débloqué : ${getHeroName(newHero)} !`,
          chapter.day,
          'legendary',
        ),
      ].slice(-25),
    };
    nextChapter.revealed = revealAllPlayerVision(nextChapter);
  }

  if (!alreadyUnlocked || !alreadyOnMap) {
    modalsOut.push({
      type: 'legendary_unlock',
      heroId: legendaryId,
      reason,
    });
    safeSound(() => soundEngine.playSfx('legendary_loot'));
  }

  return { chapter: nextChapter, campaign: nextCampaign, spawned: !alreadyOnMap };
}

function finalizeChapterOutcome(
  chapter: ChapterRuntimeState,
  campaign: CampaignProgress,
  modalsOut: GameModal[],
): { chapter: ChapterRuntimeState; campaign: CampaignProgress } {
  if (chapter.chapterCompleted || chapter.chapterFailed) {
    return { chapter, campaign };
  }
  const outcome = checkChapterOutcome(chapter);
  if (outcome === 'victory') {
    const def = getChapter(chapter.chapterId);
    const nextCompleted = campaign.completedChapters.includes(chapter.chapterId)
      ? campaign.completedChapters
      : [...campaign.completedChapters, chapter.chapterId];
    const nextHighest =
      def.campaignArc === 'factions'
        ? campaign.highestUnlockedChapter
        : Math.min(3, Math.max(campaign.highestUnlockedChapter, chapter.chapterId + 1));
    const snapshotted = updateSnapshotsFromChapter(
      {
        ...campaign,
        completedChapters: nextCompleted,
        highestUnlockedChapter: nextHighest,
      },
      chapter,
    );
    modalsOut.push({
      type: 'chapter_victory',
      chapterId: chapter.chapterId,
      title: `Victoire — ${def.title}`,
      paragraphs: def.victoryNarrative,
      nextChapterId: chapter.chapterId < 3 ? chapter.chapterId + 1 : undefined,
    });
    safeSound(() => soundEngine.playSfx('victory'));
    return {
      chapter: { ...chapter, chapterCompleted: true },
      campaign: snapshotted,
    };
  }
  if (outcome === 'defeat') {
    modalsOut.push({
      type: 'game_over',
      reason: 'Vos héros ont péri sur les terres de cendre.',
    });
    safeSound(() => soundEngine.playSfx('defeat'));
    return {
      chapter: { ...chapter, chapterFailed: true },
      campaign,
    };
  }
  return { chapter, campaign };
}

const initialSettings = loadSettings();
safeSound(() => soundEngine.applySettings(initialSettings));

export const useGameStore = create<GameStore>((set, get) => {
  const persistAutosave = (campaign: CampaignProgress, chapter: ChapterRuntimeState | null, settings: GameSettings) => {
    if (!chapter) return;
    const activeHero =
      chapter.heroes.find((h) => h.id === chapter.activeHeroId) ??
      chapter.heroes.find((h) => h.owner === 'player');
    saveAutosave(
      campaign,
      chapter,
      settings,
      getChapterTitleSafe(chapter.chapterId),
      getHeroName(activeHero),
    );
    set({ hasAutosave: true });
  };

  const launchObjectInteraction = (
    chapter: ChapterRuntimeState,
    campaign: CampaignProgress,
    hero: HeroState,
    obj: MapObject,
  ) => {
    const modalsOut: GameModal[] = [];
    let nextChapter = chapter;
    let nextCampaign = campaign;
    let combat: CombatState | null = null;
    let nextScreen: ScreenId = 'adventure';
    let toast = get().toast;

    const patchHero = (updated: HeroState) => {
      nextChapter = {
        ...nextChapter,
        heroes: nextChapter.heroes.map((h) => (h.id === updated.id ? updated : h)),
      };
    };
    const patchObject = (updated: MapObject) => {
      nextChapter = {
        ...nextChapter,
        objects: nextChapter.objects.map((o) => (o.id === updated.id ? updated : o)),
      };
    };

    switch (obj.type) {
      case 'town': {
        const town = nextChapter.towns.find((t) => t.id === obj.townId || (t.x === obj.x && t.y === obj.y));
        if (!town) break;
        if (town.owner === 'player') {
          const taught = teachGuildSpellsToHero(hero, town);
          if (taught.learned.length > 0) {
            patchHero(taught.hero);
            toast = makeToast(`Sorts appris à la Guilde : ${taught.learned.length} nouveau(x) sort(s) !`, 'ember');
          }
          nextChapter = { ...nextChapter, activeTownId: town.id, pendingPath: null };
          nextScreen = 'citadel';
          syncMusicForScreen('citadel');
        } else {
          const defenderHero = nextChapter.heroes.find(
            (h) => h.owner === 'enemy' && !h.defeated && h.x === town.x && h.y === town.y,
          );
          const wallLevel = getTownWallLevel(town);
          combat = createCombatState({
            arenaTheme: 'volcanic_siege',
            title: `Siège de ${town.name}`,
            attackerHero: hero,
            defenderHero: defenderHero ?? null,
            defenderArmy: defenderHero?.army ?? [],
            garrisonArmy: town.garrison,
            siegeBossUnit: town.siegeBossUnit,
            playerIsAttacker: true,
            sourceObjectId: obj.id,
            targetTownId: town.id,
            isBoss: Boolean(town.siegeBossUnit || defenderHero?.aiRole === 'boss'),
            isSiege: wallLevel > 0,
            wallLevel: wallLevel === 0 ? undefined : wallLevel,
            obstaclesSeed: town.id,
          });
          captureCombatReplaySnapshot(combat, hero);
          nextScreen = 'combat';
          syncMusicForScreen('combat');
        }
        break;
      }

      case 'mine': {
        if (obj.owner !== 'player') {
          patchObject({ ...obj, owner: 'player', visited: true });
          const resLabel =
            obj.mineResource === 'gold'
              ? 'Or'
              : obj.mineResource === 'wood'
                ? 'Bois'
                : obj.mineResource === 'ore'
                  ? 'Minerai'
                  : 'Cristaux';
          toast = makeToast(`Mine capturée : ${obj.name} (+${obj.mineIncome ?? 1} ${resLabel}/jour)`, 'gold');
          nextChapter = {
            ...nextChapter,
            notifications: [
              ...nextChapter.notifications,
              makeNotif(`Mine capturée : ${obj.name}.`, nextChapter.day, 'gold'),
            ].slice(-25),
          };
          safeSound(() => soundEngine.playSfx('build'));
        }
        break;
      }

      case 'chest': {
        if (!obj.cleared && !obj.visited) {
          modalsOut.push({
            type: 'chest_choice',
            objectId: obj.id,
            heroId: hero.id,
            title: obj.name,
            gold: obj.chestGold ?? 1000,
            xp: obj.chestXp ?? 750,
          });
          safeSound(() => soundEngine.playSfx('click'));
        }
        break;
      }

      case 'shrine': {
        if (!hero.visitedShrines.includes(obj.id)) {
          const updated: HeroState = {
            ...hero,
            visitedShrines: [...hero.visitedShrines, obj.id],
            attack: hero.attack + (obj.shrineBonus?.attack ?? 0),
            defense: hero.defense + (obj.shrineBonus?.defense ?? 0),
            spellPower: hero.spellPower + (obj.shrineBonus?.spellPower ?? 0),
            knowledge: hero.knowledge + (obj.shrineBonus?.knowledge ?? 0),
            spells:
              obj.shrineBonus?.spellId && !hero.spells.includes(obj.shrineBonus.spellId)
                ? [...hero.spells, obj.shrineBonus.spellId]
                : [...hero.spells],
          };
          const eff = computeEffectiveStats(updated);
          updated.maxMana = eff.maxMana;
          updated.mana = updated.maxMana;
          patchHero(updated);
          patchObject({ ...obj, visited: true });
          toast = makeToast(`Bénédiction reçue : ${obj.name} !`, 'legendary');
          safeSound(() => soundEngine.playSfx('heal'));
        } else {
          toast = makeToast(`${getHeroName(hero)} a déjà reçu la bénédiction de ce sanctuaire.`, 'info');
        }
        break;
      }

      case 'artifact_pickup': {
        if (!obj.cleared && obj.rewardArtifactId) {
          const added = addArtifactToHero(hero, obj.rewardArtifactId);
          patchHero(added.hero);
          patchObject({ ...obj, visited: true, cleared: true });
          nextCampaign = discoverArtifact(nextCampaign, obj.rewardArtifactId);
          modalsOut.push({
            type: 'artifact_found',
            artifactId: obj.rewardArtifactId,
            heroId: hero.id,
            sourceTitle: obj.name,
          });
          safeSound(() => soundEngine.playSfx('legendary_loot'));
        }
        break;
      }

      case 'runic_stele': {
        if (!obj.visited) {
          patchObject({ ...obj, visited: true, cleared: true });
          const updatedHero: HeroState = {
            ...hero,
            visitedSteles: hero.visitedSteles.includes(obj.id)
              ? hero.visitedSteles
              : [...hero.visitedSteles, obj.id],
          };
          patchHero(updatedHero);

          const group = obj.steleGroup;
          const required = obj.requiredSteleCount ?? 3;
          const count = countActivatedSteles(nextChapter, group);
          toast = makeToast(`Stèle activée (${count}/${required}) : ${obj.name}`, 'legendary');
          safeSound(() => soundEngine.playSfx('level_up'));

          if (group === 'vaelora_ritual' && count >= required && obj.unlocksHeroId) {
            const spawned = spawnLegendaryHero(
              nextChapter,
              nextCampaign,
              obj.unlocksHeroId,
              hero.x,
              hero.y,
              'Les trois Stèles Runiques ont brisé le sceau d’obsidienne : Vaelora s’éveille !',
              modalsOut,
            );
            nextChapter = spawned.chapter;
            nextCampaign = spawned.campaign;
          }
        } else {
          toast = makeToast(`Cette stèle runique brûle déjà d’une flamme vive.`, 'info');
        }
        break;
      }

      case 'forge_altar': {
        if (!obj.visited) {
          patchObject({ ...obj, visited: true, cleared: true });
          let updatedHero: HeroState = {
            ...hero,
            visitedForgeAltars: hero.visitedForgeAltars.includes(obj.id)
              ? hero.visitedForgeAltars
              : [...hero.visitedForgeAltars, obj.id],
          };
          if (obj.rewardResources) {
            nextChapter = { ...nextChapter, resources: addResources(nextChapter.resources, obj.rewardResources) };
          }
          if (obj.rewardArtifactId) {
            const added = addArtifactToHero(updatedHero, obj.rewardArtifactId);
            updatedHero = added.hero;
            nextCampaign = discoverArtifact(nextCampaign, obj.rewardArtifactId);
            modalsOut.push({
              type: 'artifact_found',
              artifactId: obj.rewardArtifactId,
              heroId: updatedHero.id,
              sourceTitle: obj.name,
            });
          }
          if (obj.rewardXp) {
            const xpRes = awardHeroXp(updatedHero, obj.rewardXp);
            updatedHero = xpRes.hero;
            if (xpRes.levelsGained > 0) {
              modalsOut.push({
                type: 'level_up',
                heroId: updatedHero.id,
                newLevel: updatedHero.level,
                talentChoices: xpRes.talentChoices,
                statGained: xpRes.statGainedList.join(', '),
              });
            }
          }
          patchHero(updatedHero);
          toast = makeToast(
            `${obj.name} embrasé ! Le Sanctuaire du Gardien du Volcan vous est désormais ouvert.`,
            'legendary',
          );
          nextChapter.notifications = [
            ...nextChapter.notifications,
            makeNotif('La Forge Draconique brûle : le Gardien du Volcan peut être défié !', nextChapter.day, 'legendary'),
          ].slice(-25);
          safeSound(() => soundEngine.playSfx('legendary_loot'));
        }
        break;
      }

      case 'guard':
      case 'dungeon':
      case 'prison': {
        if (obj.cleared) break;
        if (obj.requiredForgeBefore && !hasVisitedAnyForgeAltar(nextChapter)) {
          toast = makeToast(
            'Le sceau du volcan vous repousse : embrasez d’abord l’Autel de la Forge Draconique au sud !',
            'ember',
          );
          modalsOut.push({
            type: 'narrative',
            title: obj.name,
            subtitle: 'Sceau Draconique Actif',
            paragraphs: [
              'Une barrière de magma ancien interdit l’accès au sanctuaire.',
              'Visitez d’abord l’Autel de la Forge Draconique au sud pour obtenir la bénédiction des Premiers Wyrms.',
            ],
            ctaLabel: 'Compris',
          });
          break;
        }
        combat = createCombatState({
          arenaTheme: obj.arenaTheme ?? (obj.isBoss ? 'volcanic_siege' : 'ash_plains'),
          title: obj.name,
          attackerHero: hero,
          defenderArmy: obj.guardArmy ?? [],
          playerIsAttacker: true,
          sourceObjectId: obj.id,
          isBoss: Boolean(obj.isBoss),
          isSiege: false,
          obstaclesSeed: obj.id,
        });
        captureCombatReplaySnapshot(combat, hero);
        nextScreen = 'combat';
        syncMusicForScreen('combat');
        break;
      }
    }

    const qEval = applyQuestEvaluation(nextChapter, nextCampaign, hero.id, modalsOut);
    nextChapter = qEval.chapter;
    nextCampaign = qEval.campaign;

    const endEval = finalizeChapterOutcome(nextChapter, nextCampaign, modalsOut);
    nextChapter = endEval.chapter;
    nextCampaign = endEval.campaign;

    set((state) => ({
      chapter: nextChapter,
      campaign: nextCampaign,
      combat,
      canReplayCombat: combat ? true : state.canReplayCombat,
      screen: nextScreen,
      modals: [...state.modals, ...modalsOut],
      toast,
    }));

    if (!combat) {
      persistAutosave(nextCampaign, nextChapter, get().settings);
    }
  };

  return {
    screen: 'title',
    campaign: createInitialCampaign(),
    chapter: null,
    combat: null,
    modals: [],
    settings: initialSettings,
    saveSlots: listSaveSlots(),
    hasAutosave: checkHasAutosave(),
    toast: null,
    heroSheetOpen: false,
    questJournalOpen: false,
    codexOpen: false,
    saveModalOpen: false,
    canReplayCombat: false,

    setScreen(screen) {
      syncMusicForScreen(screen);
      set({ screen });
    },

    startNewCampaign() {
      clearCombatReplaySnapshot();
      const fresh = createInitialCampaign();
      set({ campaign: fresh, canReplayCombat: false });
      get().startChapter(1);
    },

    startChapter(chapterId, factionOverride) {
      const def = getChapter(chapterId);
      const baseCampaign = get().campaign;
      // Chapters marked availableFromStart: true are always playable regardless of highestUnlockedChapter.
      const campaign: CampaignProgress = factionOverride
        ? { ...baseCampaign, preferredFactionId: factionOverride }
        : baseCampaign;
      const runtime = createChapterRuntime(chapterId, campaign, factionOverride);
      const introModal: GameModal = {
        type: 'narrative',
        title: def.title,
        subtitle: def.subtitle,
        paragraphs: def.introNarrative,
        ctaLabel: 'Entrer en campagne',
      };
      clearCombatReplaySnapshot();
      syncMusicForScreen('adventure');
      set({
        campaign,
        screen: 'adventure',
        chapter: runtime,
        combat: null,
        canReplayCombat: false,
        modals: [introModal],
        heroSheetOpen: false,
        questJournalOpen: false,
        saveModalOpen: false,
        toast: makeToast(`${def.title} — Jour 1`, 'ember'),
      });
      persistAutosave(campaign, runtime, get().settings);
    },

    continueLastGame() {
      const payload = loadAutosave();
      if (!payload) {
        get().startNewCampaign();
        return;
      }
      clearCombatReplaySnapshot();
      safeSound(() => soundEngine.applySettings(payload.settings));
      syncMusicForScreen('adventure');
      set({
        campaign: payload.campaign,
        chapter: payload.chapterState,
        combat: null,
        canReplayCombat: false,
        settings: payload.settings,
        screen: 'adventure',
        modals: [],
        toast: makeToast(`Partie restaurée : ${payload.meta.chapterTitle} (Jour ${payload.meta.day})`, 'success'),
      });
    },

    selectHero(heroId) {
      const chapter = get().chapter;
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player' && !h.defeated);
      if (!hero) return;
      safeSound(() => soundEngine.playSfx('click'));
      set({
        chapter: {
          ...chapter,
          activeHeroId: hero.id,
          pendingPath: null,
        },
      });
    },

    previewPathTo(x, y) {
      const chapter = get().chapter;
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === chapter.activeHeroId && h.owner === 'player' && !h.defeated);
      if (!hero) return;
      if (!chapter.terrain[y] || !isTerrainWalkable(chapter.terrain[y][x])) {
        set({ chapter: { ...chapter, pendingPath: null } });
        return;
      }

      const path = findAdventurePath(chapter.terrain, { x: hero.x, y: hero.y }, { x, y });
      if (!path) {
        set({ chapter: { ...chapter, pendingPath: null } });
        return;
      }

      const remainingAfterToday = path.totalCost - hero.movement;
      const daysRequired =
        remainingAfterToday <= 0
          ? 1
          : 1 + Math.ceil(remainingAfterToday / Math.max(100, hero.maxMovement));

      set({
        chapter: {
          ...chapter,
          pendingPath: {
            targetX: x,
            targetY: y,
            steps: path.steps,
            totalCost: path.totalCost,
            daysRequired,
          },
        },
      });
    },

    moveSelectedHeroTo(x, y) {
      const { chapter, campaign } = get();
      if (!chapter || get().combat) return;
      const heroIdx = chapter.heroes.findIndex(
        (h) => h.id === chapter.activeHeroId && h.owner === 'player' && !h.defeated,
      );
      if (heroIdx === -1) return;
      const hero = chapter.heroes[heroIdx];

      // Allow interacting with own tile (e.g. re-entering citadel or unvisited object)
      if (hero.x === x && hero.y === y) {
        const townHere = chapter.towns.find((t) => t.x === x && t.y === y);
        if (townHere && townHere.owner === 'player') {
          get().openCitadel(townHere.id);
          return;
        }
        const objHere = chapter.objects.find((o) => o.x === x && o.y === y);
        if (objHere) {
          launchObjectInteraction(chapter, campaign, hero, objHere);
        }
        return;
      }

      const path = findAdventurePath(chapter.terrain, { x: hero.x, y: hero.y }, { x, y });
      if (!path || path.steps.length === 0) return;

      let pm = hero.movement;
      let curX = hero.x;
      let curY = hero.y;
      let movedAny = false;
      let collidedEnemyHero: HeroState | null = null;
      let collidedObject: MapObject | null = null;
      let collidedEnemyTown: TownState | null = null;
      let collidedPlayerTown: TownState | null = null;

      for (let i = 0; i < path.steps.length; i++) {
        const cost = path.costs[i];
        if (pm < cost) break;
        pm -= cost;
        curX = path.steps[i].x;
        curY = path.steps[i].y;
        movedAny = true;

        const enemyHero = chapter.heroes.find(
          (h) => h.owner === 'enemy' && !h.defeated && h.x === curX && h.y === curY,
        );
        if (enemyHero) {
          collidedEnemyHero = enemyHero;
          break;
        }

        const townHere = chapter.towns.find((t) => t.x === curX && t.y === curY);
        if (townHere) {
          if (townHere.owner === 'enemy') {
            collidedEnemyTown = townHere;
            break;
          }
          if (curX === x && curY === y) {
            collidedPlayerTown = townHere;
            break;
          }
        }

        const objHere = chapter.objects.find((o) => o.x === curX && o.y === curY);
        if (objHere) {
          if (
            objHere.type === 'mine' && objHere.owner !== 'player' ||
            objHere.type === 'chest' && !objHere.cleared ||
            objHere.type === 'artifact_pickup' && !objHere.cleared ||
            objHere.type === 'runic_stele' && !objHere.visited ||
            objHere.type === 'forge_altar' && !objHere.visited ||
            objHere.type === 'shrine' && !hero.visitedShrines.includes(objHere.id) ||
            (objHere.type === 'guard' || objHere.type === 'dungeon' || objHere.type === 'prison') && !objHere.cleared
          ) {
            collidedObject = objHere;
            break;
          }
        }
      }

      if (!movedAny) {
        set({ toast: makeToast('Points de mouvement insuffisants. Terminez la journée.', 'info') });
        return;
      }

      safeSound(() => soundEngine.playSfx('march'));
      const movedHero: HeroState = { ...hero, x: curX, y: curY, movement: pm };
      const nextChapter: ChapterRuntimeState = {
        ...chapter,
        heroes: chapter.heroes.map((h) => (h.id === movedHero.id ? movedHero : h)),
        pendingPath: null,
      };
      nextChapter.revealed = revealAllPlayerVision(nextChapter);

      // Enemy Hero encounter
      if (collidedEnemyHero) {
        const enemyTownHere = nextChapter.towns.find(
          (t) => t.owner === 'enemy' && t.x === curX && t.y === curY,
        );
        const wallLevel = enemyTownHere ? getTownWallLevel(enemyTownHere) : 0;
        const combat = createCombatState({
          arenaTheme: enemyTownHere || collidedEnemyHero.aiRole === 'boss' ? 'volcanic_siege' : 'ash_plains',
          title: enemyTownHere
            ? `Siège de ${enemyTownHere.name}`
            : `Duel contre ${getHeroName(collidedEnemyHero)}`,
          attackerHero: movedHero,
          defenderHero: collidedEnemyHero,
          defenderArmy: collidedEnemyHero.army,
          garrisonArmy: enemyTownHere?.garrison,
          siegeBossUnit: enemyTownHere?.siegeBossUnit,
          playerIsAttacker: true,
          targetTownId: enemyTownHere?.id,
          isBoss: collidedEnemyHero.aiRole === 'boss' || Boolean(enemyTownHere?.siegeBossUnit),
          isSiege: wallLevel > 0,
          wallLevel: wallLevel === 0 ? undefined : wallLevel,
          obstaclesSeed: collidedEnemyHero.id,
        });
        captureCombatReplaySnapshot(combat, movedHero);
        syncMusicForScreen('combat');
        set({ chapter: nextChapter, combat, canReplayCombat: true, screen: 'combat' });
        return;
      }

      // Enemy Town siege without hero on top
      if (collidedEnemyTown) {
        const wallLevel = getTownWallLevel(collidedEnemyTown);
        const combat = createCombatState({
          arenaTheme: 'volcanic_siege',
          title: `Siège de ${collidedEnemyTown.name}`,
          attackerHero: movedHero,
          defenderArmy: [],
          garrisonArmy: collidedEnemyTown.garrison,
          siegeBossUnit: collidedEnemyTown.siegeBossUnit,
          playerIsAttacker: true,
          targetTownId: collidedEnemyTown.id,
          isBoss: Boolean(collidedEnemyTown.siegeBossUnit),
          isSiege: wallLevel > 0,
          wallLevel: wallLevel === 0 ? undefined : wallLevel,
          obstaclesSeed: collidedEnemyTown.id,
        });
        captureCombatReplaySnapshot(combat, movedHero);
        syncMusicForScreen('combat');
        set({ chapter: nextChapter, combat, canReplayCombat: true, screen: 'combat' });
        return;
      }

      if (collidedPlayerTown) {
        set({ chapter: nextChapter });
        get().openCitadel(collidedPlayerTown.id);
        return;
      }

      if (collidedObject) {
        launchObjectInteraction(nextChapter, campaign, movedHero, collidedObject);
        return;
      }

      set({ chapter: nextChapter });
      persistAutosave(campaign, nextChapter, get().settings);
    },

    clearPendingPath() {
      const chapter = get().chapter;
      if (!chapter) return;
      set({ chapter: { ...chapter, pendingPath: null } });
    },

    endDay() {
      const { chapter, campaign } = get();
      if (!chapter || get().combat) return;

      const nextDay = chapter.day + 1;
      const nextWeek = Math.floor((nextDay - 1) / 7) + 1;
      const isNewWeek = (nextDay - 1) % 7 === 0;

      const dailyIncome = computeDailyIncome(chapter.towns, chapter.heroes, chapter.objects, 'player');
      const nextResources = addResources(chapter.resources, dailyIncome);

      const nextTowns = chapter.towns.map((town) => {
        if (town.owner !== 'player') return town;
        const reset = { ...town, builtToday: false };
        return isNewWeek ? processWeeklyGrowth(reset) : reset;
      });

      const nextHeroes = chapter.heroes.map((hero) => {
        if (hero.owner !== 'player' || hero.defeated) return hero;
        const stats = computeEffectiveStats(hero);
        const townHere = nextTowns.find(
          (t) => t.owner === 'player' && t.x === hero.x && t.y === hero.y,
        );
        const inMageGuild = townHere && getTownMageGuildLevel(townHere) > 0;
        const nextMana = inMageGuild
          ? stats.maxMana
          : Math.min(stats.maxMana, hero.mana + Math.max(5, Math.round(stats.maxMana * 0.2)));
        return {
          ...hero,
          maxMana: stats.maxMana,
          mana: nextMana,
          maxMovement: stats.maxMovement,
          movement: stats.maxMovement,
        };
      });

      const dayNotifs = [
        ...chapter.notifications,
        makeNotif(
          isNewWeek
            ? `Semaine ${nextWeek} — Renforts disponibles dans vos bastions ! (+${dailyIncome.gold} Or)`
            : `Jour ${nextDay} — Revenus : +${dailyIncome.gold} Or.`,
          nextDay,
          isNewWeek ? 'gold' : 'info',
        ),
      ].slice(-25);

      const progressed: ChapterRuntimeState = {
        ...chapter,
        day: nextDay,
        week: nextWeek,
        resources: nextResources,
        towns: nextTowns,
        heroes: nextHeroes,
        pendingPath: null,
        notifications: dayNotifs,
      };

      const aiRes = runAiCampaignTurn(progressed, isNewWeek);
      const updatedChapter = aiRes.state;
      updatedChapter.revealed = revealAllPlayerVision(updatedChapter);

      if (aiRes.encounter) {
        const aiHero = updatedChapter.heroes.find((h) => h.id === aiRes.encounter!.aiHeroId);
        if (aiHero) {
          if (aiRes.encounter.targetType === 'hero') {
            const targetHero = updatedChapter.heroes.find((h) => h.id === aiRes.encounter!.targetId);
            if (targetHero) {
              const combat = createCombatState({
                arenaTheme: 'ash_plains',
                title: `Embuscade de ${getHeroName(aiHero)}`,
                attackerHero: aiHero,
                defenderHero: targetHero,
                attackerArmy: aiHero.army,
                defenderArmy: targetHero.army,
                playerIsAttacker: false,
                isBoss: aiHero.aiRole === 'boss',
                isSiege: false,
                obstaclesSeed: `ambush_${nextDay}_${aiHero.id}`,
              });
              captureCombatReplaySnapshot(combat, targetHero);
              syncMusicForScreen('combat');
              set({
                chapter: updatedChapter,
                combat,
                canReplayCombat: true,
                screen: 'combat',
                toast: makeToast(`${getHeroName(aiHero)} attaque ${getHeroName(targetHero)} !`, 'danger'),
              });
              return;
            }
          } else {
            const targetTown = updatedChapter.towns.find((t) => t.id === aiRes.encounter!.targetId);
            if (targetTown) {
              const defendingHero = updatedChapter.heroes.find(
                (h) => h.owner === 'player' && !h.defeated && h.x === targetTown.x && h.y === targetTown.y,
              );
              const wallLevel = getTownWallLevel(targetTown);
              const combat = createCombatState({
                arenaTheme: 'volcanic_siege',
                title: `Défense de ${targetTown.name}`,
                attackerHero: aiHero,
                defenderHero: defendingHero ?? null,
                attackerArmy: aiHero.army,
                defenderArmy: defendingHero?.army ?? [],
                garrisonArmy: targetTown.garrison,
                playerIsAttacker: false,
                targetTownId: targetTown.id,
                isBoss: aiHero.aiRole === 'boss',
                isSiege: wallLevel > 0,
                wallLevel: wallLevel === 0 ? undefined : wallLevel,
                obstaclesSeed: `def_${nextDay}_${targetTown.id}`,
              });
              captureCombatReplaySnapshot(combat, defendingHero ?? null);
              syncMusicForScreen('combat');
              set({
                chapter: updatedChapter,
                combat,
                canReplayCombat: true,
                screen: 'combat',
                toast: makeToast(`${getHeroName(aiHero)} assiège ${targetTown.name} !`, 'danger'),
              });
              return;
            }
          }
        }
      }

      set({
        chapter: updatedChapter,
        toast: makeToast(
          isNewWeek
            ? `Semaine ${nextWeek}, Jour ${nextDay} — Croissance des créatures !`
            : `Jour ${nextDay} (+${dailyIncome.gold} Or)`,
          isNewWeek ? 'gold' : 'info',
        ),
      });
      persistAutosave(campaign, updatedChapter, get().settings);
    },

    openCitadel(townId) {
      const chapter = get().chapter;
      if (!chapter) return;
      const town = chapter.towns.find((t) => t.id === townId && t.owner === 'player');
      if (!town) return;

      let heroes = chapter.heroes;
      let toast = get().toast;
      const heroHereIdx = heroes.findIndex(
        (h) => h.owner === 'player' && !h.defeated && h.x === town.x && h.y === town.y,
      );
      if (heroHereIdx !== -1) {
        const taught = teachGuildSpellsToHero(heroes[heroHereIdx], town);
        if (taught.learned.length > 0) {
          heroes = heroes.map((h, i) => (i === heroHereIdx ? taught.hero : h));
          toast = makeToast(`La Guilde des Mages enseigne ${taught.learned.length} sort(s).`, 'ember');
        }
      }

      syncMusicForScreen('citadel');
      set({
        screen: 'citadel',
        chapter: { ...chapter, heroes, activeTownId: town.id, pendingPath: null },
        toast,
      });
    },

    closeCitadel() {
      const chapter = get().chapter;
      syncMusicForScreen('adventure');
      set({
        screen: 'adventure',
        chapter: chapter ? { ...chapter, activeTownId: null } : null,
      });
    },

    buildInTown(townId, buildingId: BuildingId) {
      const { chapter, campaign } = get();
      if (!chapter) return false;
      const town = chapter.towns.find((t) => t.id === townId && t.owner === 'player');
      if (!town) return false;

      const res = buildBuilding(town, buildingId, chapter.resources);
      if (!res.ok) {
        set({ toast: makeToast(res.reason ?? 'Construction impossible.', 'danger') });
        return false;
      }

      let heroes = chapter.heroes;
      const bDef = getFactionBuildingMeta(town.factionId, buildingId);
      if (bDef?.mageGuildLevel) {
        heroes = heroes.map((h) => {
          if (h.owner === 'player' && !h.defeated && h.x === town.x && h.y === town.y) {
            return teachGuildSpellsToHero(h, res.town).hero;
          }
          return h;
        });
      }

      let nextChapter: ChapterRuntimeState = {
        ...chapter,
        resources: res.resources,
        towns: chapter.towns.map((t) => (t.id === townId ? res.town : t)),
        heroes,
        notifications: [
          ...chapter.notifications,
          makeNotif(`${bDef?.name ?? buildingId} érigé à ${town.name}.`, chapter.day, 'success'),
        ].slice(-25),
      };

      const modalsOut: GameModal[] = [];
      const qEval = applyQuestEvaluation(nextChapter, campaign, chapter.activeHeroId, modalsOut);
      nextChapter = qEval.chapter;

      safeSound(() => soundEngine.playSfx('build'));
      set((state) => ({
        chapter: nextChapter,
        campaign: qEval.campaign,
        modals: [...state.modals, ...modalsOut],
        toast: makeToast(`Construit : ${bDef?.name ?? buildingId}`, 'gold'),
      }));
      persistAutosave(qEval.campaign, nextChapter, get().settings);
      return true;
    },

    recruitInTown(townId, unitId, quantity) {
      const { chapter, campaign } = get();
      if (!chapter) return false;
      const town = chapter.towns.find((t) => t.id === townId && t.owner === 'player');
      if (!town) return false;

      const heroAtTown = chapter.heroes.find(
        (h) => h.owner === 'player' && !h.defeated && h.x === town.x && h.y === town.y,
      );
      const res = recruitCreature(town, unitId, quantity, chapter.resources, heroAtTown ?? null);
      if (!res.ok) {
        set({ toast: makeToast(res.reason ?? 'Recrutement impossible.', 'danger') });
        return false;
      }

      const nextChapter: ChapterRuntimeState = {
        ...chapter,
        resources: res.resources,
        towns: chapter.towns.map((t) => (t.id === townId ? res.town : t)),
        heroes: res.hero
          ? chapter.heroes.map((h) => (h.id === res.hero!.id ? res.hero! : h))
          : chapter.heroes,
      };
      safeSound(() => soundEngine.playSfx('recruit'));
      set({
        chapter: nextChapter,
        toast: makeToast(`+${res.recruited} recrue(s) enrôlée(s) !`, 'success'),
      });
      persistAutosave(campaign, nextChapter, get().settings);
      return true;
    },

    transferUnitStack(townId, from, slotIndex, heroId) {
      const { chapter, campaign } = get();
      if (!chapter) return;
      const town = chapter.towns.find((t) => t.id === townId && t.owner === 'player');
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      if (!town || !hero) return;

      if (from === 'town') {
        const stack = town.garrison[slotIndex];
        if (!stack) return;
        const merge = mergeOrAddStack(hero.army, stack.unitId, stack.count);
        if (!merge.added) {
          set({ toast: makeToast("L'armée du héros est complète.", 'danger') });
          return;
        }
        const nextGarrison = town.garrison.map((s, i) => (i === slotIndex ? null : s));
        const nextChapter: ChapterRuntimeState = {
          ...chapter,
          towns: chapter.towns.map((t) => (t.id === townId ? { ...t, garrison: nextGarrison } : t)),
          heroes: chapter.heroes.map((h) => (h.id === heroId ? { ...h, army: merge.army } : h)),
        };
        safeSound(() => soundEngine.playSfx('click'));
        set({ chapter: nextChapter });
        persistAutosave(campaign, nextChapter, get().settings);
      } else {
        const stack = hero.army[slotIndex];
        if (!stack) return;
        const nonEmptyCount = hero.army.filter((s) => s !== null && s.count > 0).length;
        if (nonEmptyCount <= 1) {
          set({ toast: makeToast('Un héros doit conserver au moins un régiment.', 'danger') });
          return;
        }
        const merge = mergeOrAddStack(town.garrison, stack.unitId, stack.count);
        if (!merge.added) {
          set({ toast: makeToast('La garnison du bastion est complète.', 'danger') });
          return;
        }
        const nextArmy = hero.army.map((s, i) => (i === slotIndex ? null : s));
        const nextChapter: ChapterRuntimeState = {
          ...chapter,
          towns: chapter.towns.map((t) => (t.id === townId ? { ...t, garrison: merge.army } : t)),
          heroes: chapter.heroes.map((h) => (h.id === heroId ? { ...h, army: nextArmy } : h)),
        };
        safeSound(() => soundEngine.playSfx('click'));
        set({ chapter: nextChapter });
        persistAutosave(campaign, nextChapter, get().settings);
      }
    },

    swapArmySlots(heroId, slotA, slotB) {
      const chapter = get().chapter;
      if (!chapter || slotA === slotB) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      if (!hero) return;
      const army = hero.army.map((s) => (s ? { ...s } : null));
      const tmp = army[slotA];
      army[slotA] = army[slotB];
      army[slotB] = tmp;
      set({
        chapter: {
          ...chapter,
          heroes: chapter.heroes.map((h) => (h.id === heroId ? { ...h, army } : h)),
        },
      });
    },

    swapTownSlots(townId, slotA, slotB) {
      const chapter = get().chapter;
      if (!chapter || slotA === slotB) return;
      const town = chapter.towns.find((t) => t.id === townId && t.owner === 'player');
      if (!town) return;
      const garrison = town.garrison.map((s) => (s ? { ...s } : null));
      const tmp = garrison[slotA];
      garrison[slotA] = garrison[slotB];
      garrison[slotB] = tmp;
      set({
        chapter: {
          ...chapter,
          towns: chapter.towns.map((t) => (t.id === townId ? { ...t, garrison } : t)),
        },
      });
    },

    splitHeroStack(heroId, slotIndex) {
      const chapter = get().chapter;
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      if (!hero) return;
      const army = splitStack(hero.army, slotIndex);
      set({
        chapter: {
          ...chapter,
          heroes: chapter.heroes.map((h) => (h.id === heroId ? { ...h, army } : h)),
        },
      });
    },

    dismissHeroStack(heroId, slotIndex) {
      const chapter = get().chapter;
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      if (!hero || !hero.army[slotIndex]) return;
      if (hero.army.filter((s) => s !== null && s.count > 0).length <= 1) {
        set({ toast: makeToast('Impossible de renvoyer le dernier régiment du héros.', 'danger') });
        return;
      }
      const army = hero.army.map((s, i) => (i === slotIndex ? null : s));
      set({
        chapter: {
          ...chapter,
          heroes: chapter.heroes.map((h) => (h.id === heroId ? { ...h, army } : h)),
        },
      });
    },

    equipArtifact(heroId, artifactId) {
      const { chapter, campaign } = get();
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      const art = ARTIFACTS[artifactId];
      if (!hero || !art || !hero.inventory.includes(artifactId)) return;

      const prevStats = computeEffectiveStats(hero);
      const nextInventory = hero.inventory.filter((id) => id !== artifactId);
      const displaced = hero.equipped[art.slot];
      if (displaced) nextInventory.push(displaced);
      const nextEquipped = { ...hero.equipped, [art.slot]: artifactId };

      const updated: HeroState = { ...hero, equipped: nextEquipped, inventory: nextInventory };
      const nextStats = computeEffectiveStats(updated);
      updated.maxMana = nextStats.maxMana;
      updated.mana = Math.min(updated.maxMana, updated.mana + Math.max(0, nextStats.maxMana - prevStats.maxMana));
      updated.maxMovement = nextStats.maxMovement;
      updated.movement = Math.min(
        updated.maxMovement,
        updated.movement + Math.max(0, nextStats.maxMovement - prevStats.maxMovement),
      );

      const nextChapter: ChapterRuntimeState = {
        ...chapter,
        heroes: chapter.heroes.map((h) => (h.id === heroId ? updated : h)),
      };
      safeSound(() => soundEngine.playSfx('click'));
      set({
        chapter: nextChapter,
        toast: makeToast(`Équipé : ${art.name}`, 'legendary'),
      });
      persistAutosave(campaign, nextChapter, get().settings);
    },

    unequipArtifact(heroId, slot: ArtifactSlot) {
      const { chapter, campaign } = get();
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      if (!hero || !hero.equipped[slot]) return;

      const artId = hero.equipped[slot]!;
      const nextEquipped = { ...hero.equipped };
      delete nextEquipped[slot];
      const nextInventory = [...hero.inventory, artId];

      const updated: HeroState = { ...hero, equipped: nextEquipped, inventory: nextInventory };
      const stats = computeEffectiveStats(updated);
      updated.maxMana = stats.maxMana;
      updated.mana = Math.min(updated.mana, updated.maxMana);
      updated.maxMovement = stats.maxMovement;
      updated.movement = Math.min(updated.movement, updated.maxMovement);

      const nextChapter: ChapterRuntimeState = {
        ...chapter,
        heroes: chapter.heroes.map((h) => (h.id === heroId ? updated : h)),
      };
      safeSound(() => soundEngine.playSfx('click'));
      set({ chapter: nextChapter });
      persistAutosave(campaign, nextChapter, get().settings);
    },

    chooseLevelUpTalent(heroId, talentId: HeroTalentId) {
      const { chapter, campaign } = get();
      if (!chapter) return;
      const hero = chapter.heroes.find((h) => h.id === heroId && h.owner === 'player');
      if (!hero || hero.pendingLevelUps <= 0) return;

      const tDef = TALENTS[talentId];
      const curRank = hero.talents[talentId] ?? 0;
      if (tDef && curRank >= tDef.maxRank) return;

      const prevStats = computeEffectiveStats(hero);
      const updated: HeroState = {
        ...hero,
        talents: { ...hero.talents, [talentId]: curRank + 1 },
        pendingLevelUps: Math.max(0, hero.pendingLevelUps - 1),
      };
      const nextStats = computeEffectiveStats(updated);
      updated.maxMana = nextStats.maxMana;
      updated.mana = Math.min(updated.maxMana, updated.mana + Math.max(0, nextStats.maxMana - prevStats.maxMana));
      updated.maxMovement = nextStats.maxMovement;
      updated.movement = Math.min(
        updated.maxMovement,
        updated.movement + Math.max(0, nextStats.maxMovement - prevStats.maxMovement),
      );

      const nextChapter: ChapterRuntimeState = {
        ...chapter,
        heroes: chapter.heroes.map((h) => (h.id === heroId ? updated : h)),
      };

      const remainingModals = get().modals.slice(1);
      if (updated.pendingLevelUps > 0) {
        remainingModals.unshift({
          type: 'level_up',
          heroId: updated.id,
          newLevel: updated.level,
          talentChoices: pickTalentChoices(updated, 3),
          statGained: 'Talent supplémentaire',
        });
      }

      safeSound(() => soundEngine.playSfx('level_up'));
      set({
        chapter: nextChapter,
        modals: remainingModals,
        toast: makeToast(`Talent choisi : ${tDef?.name ?? talentId} (Rang ${curRank + 1})`, 'gold'),
      });
      persistAutosave(campaign, nextChapter, get().settings);
    },

    resolveChestChoice(choice) {
      const { chapter, campaign, modals } = get();
      const top = modals[0];
      if (!chapter || !top || top.type !== 'chest_choice') return;

      let nextChapter: ChapterRuntimeState = {
        ...chapter,
        objects: chapter.objects.map((o) =>
          o.id === top.objectId ? { ...o, visited: true, cleared: true } : o,
        ),
      };
      const remainingModals = modals.slice(1);
      let toast = get().toast;

      if (choice === 'gold') {
        nextChapter.resources = addResources(nextChapter.resources, { gold: top.gold });
        toast = makeToast(`Coffre pillé : +${top.gold} Or !`, 'gold');
        safeSound(() => soundEngine.playSfx('recruit'));
      } else {
        const hero = nextChapter.heroes.find((h) => h.id === top.heroId);
        if (hero) {
          const xpRes = awardHeroXp(hero, top.xp);
          nextChapter.heroes = nextChapter.heroes.map((h) => (h.id === hero.id ? xpRes.hero : h));
          toast = makeToast(`Coffre ancien : +${xpRes.xpGained} XP !`, 'ember');
          if (xpRes.levelsGained > 0) {
            safeSound(() => soundEngine.playSfx('level_up'));
            remainingModals.unshift({
              type: 'level_up',
              heroId: xpRes.hero.id,
              newLevel: xpRes.hero.level,
              talentChoices: xpRes.talentChoices,
              statGained: xpRes.statGainedList.join(', '),
            });
          }
        }
      }

      set({ chapter: nextChapter, modals: remainingModals, toast });
      persistAutosave(campaign, nextChapter, get().settings);
    },

    dismissModal() {
      set((state) => ({ modals: state.modals.slice(1) }));
    },

    dismissAllModals() {
      set({ modals: [] });
    },

    setHeroSheetOpen(open) {
      set({ heroSheetOpen: open });
    },

    setQuestJournalOpen(open) {
      set({ questJournalOpen: open });
    },

    setCodexOpen(open) {
      set({ codexOpen: open });
    },

    setSaveModalOpen(open) {
      set({ saveModalOpen: open, saveSlots: listSaveSlots() });
    },

    clearToast() {
      set({ toast: null });
    },

    combatSwapDeployment(uidA, uidB) {
      const combat = get().combat;
      if (!combat) return;
      safeSound(() => soundEngine.playSfx('click'));
      set({ combat: swapDeploymentUnits(combat, uidA, uidB) });
    },

    combatMoveDeployment(uid, target: HexCoord) {
      const combat = get().combat;
      if (!combat) return;
      safeSound(() => soundEngine.playSfx('click'));
      set({ combat: moveDeploymentUnit(combat, uid, target) });
    },

    combatStartBattle() {
      const combat = get().combat;
      if (!combat) return;
      const started = startCombatBattle(combat);
      playCombatVfxSfx(combat.vfxQueue.length, started);
      set({ combat: started });
    },

    combatSelectSpell(spellId: SpellId | null) {
      const combat = get().combat;
      if (!combat) return;
      set({ combat: { ...combat, selectedSpellId: spellId } });
    },

    combatActOnHex(coord: HexCoord) {
      const { combat, chapter } = get();
      if (!combat || !chapter || combat.phase !== 'active') return;
      const prevVfx = combat.vfxQueue.length;

      const playerHeroId = combat.playerIsAttacker ? combat.attackerHeroId : combat.defenderHeroId;
      const playerHero = playerHeroId
        ? chapter.heroes.find((h) => h.id === playerHeroId)
        : undefined;

      if (combat.selectedSpellId && playerHero) {
        const res = castSpellOnHex(combat, combat.selectedSpellId, coord, playerHero);
        if (!res.ok) {
          set({ toast: makeToast(res.reason ?? 'Sort impossible.', 'danger') });
          return;
        }
        playCombatVfxSfx(prevVfx, res.state);
        const nextChapter: ChapterRuntimeState = {
          ...chapter,
          heroes: chapter.heroes.map((h) => (h.id === res.hero.id ? res.hero : h)),
        };
        let nextCombat = res.state;
        if (nextCombat.phase === 'victory' || nextCombat.phase === 'defeat') {
          const obj = nextCombat.sourceObjectId
            ? chapter.objects.find((o) => o.id === nextCombat.sourceObjectId)
            : undefined;
          const town = nextCombat.targetTownId
            ? chapter.towns.find((t) => t.id === nextCombat.targetTownId)
            : undefined;
          nextCombat = {
            ...nextCombat,
            result: checkCombatEnd(nextCombat, {
              baseXp: obj?.rewardXp ?? (town ? 900 : 180),
              baseGold: obj?.rewardResources?.gold ?? (town ? 1000 : 300),
              resourcesEarned: obj?.rewardResources,
              lootedArtifactId: obj?.rewardArtifactId,
              unlockedHeroId: obj?.unlocksHeroId,
              capturedTownName: nextCombat.playerIsAttacker && town ? town.name : undefined,
            }) ?? undefined,
          };
        }
        set({ combat: nextCombat, chapter: nextChapter });
        return;
      }

      const freeDragonBreath = playerHero ? computeEffectiveStats(playerHero).freeDragonBreath : false;
      let nextCombat = executeCombatAction(combat, coord, freeDragonBreath);
      playCombatVfxSfx(prevVfx, nextCombat);

      if (nextCombat.phase === 'victory' || nextCombat.phase === 'defeat') {
        const obj = nextCombat.sourceObjectId
          ? chapter.objects.find((o) => o.id === nextCombat.sourceObjectId)
          : undefined;
        const town = nextCombat.targetTownId
          ? chapter.towns.find((t) => t.id === nextCombat.targetTownId)
          : undefined;
        nextCombat = {
          ...nextCombat,
          result: checkCombatEnd(nextCombat, {
            baseXp: obj?.rewardXp ?? (town ? 900 : 180),
            baseGold: obj?.rewardResources?.gold ?? (town ? 1000 : 300),
            resourcesEarned: obj?.rewardResources,
            lootedArtifactId: obj?.rewardArtifactId,
            unlockedHeroId: obj?.unlocksHeroId,
            capturedTownName: nextCombat.playerIsAttacker && town ? town.name : undefined,
          }) ?? undefined,
        };
      }
      set({ combat: nextCombat });
    },

    combatWait() {
      const combat = get().combat;
      if (!combat) return;
      safeSound(() => soundEngine.playSfx('click'));
      set({ combat: combatWaitTurn(combat) });
    },

    combatDefend() {
      const combat = get().combat;
      if (!combat) return;
      safeSound(() => soundEngine.playSfx('click'));
      set({ combat: combatDefendTurn(combat) });
    },

    combatToggleAuto() {
      const combat = get().combat;
      if (!combat) return;
      const nextAuto = !combat.autoCombat;
      set({
        combat: {
          ...combat,
          autoCombat: nextAuto,
          usedAutoCombat: nextAuto ? true : combat.usedAutoCombat,
        },
      });
    },

    combatStepAuto() {
      const { combat, chapter } = get();
      if (!combat || !chapter || combat.phase !== 'active') return;
      const activeUnit = combat.units.find((u) => u.uid === combat.activeUnitId && u.count > 0);
      if (!activeUnit) return;

      const usedAutoCombat = Boolean(combat.usedAutoCombat || combat.autoCombat);
      const prevVfx = combat.vfxQueue.length;
      const aiHeroId =
        activeUnit.owner === 'attacker' ? combat.attackerHeroId : combat.defenderHeroId;
      const aiHero = aiHeroId ? chapter.heroes.find((h) => h.id === aiHeroId) : null;

      const step = stepCombatAi(combat, aiHero);
      playCombatVfxSfx(prevVfx, step.state);

      let nextChapter = chapter;
      if (step.hero) {
        nextChapter = {
          ...chapter,
          heroes: chapter.heroes.map((h) => (h.id === step.hero!.id ? step.hero! : h)),
        };
      }

      let nextCombat: CombatState = usedAutoCombat
        ? { ...step.state, usedAutoCombat: true }
        : step.state;
      if (nextCombat.phase === 'victory' || nextCombat.phase === 'defeat') {
        const obj = nextCombat.sourceObjectId
          ? chapter.objects.find((o) => o.id === nextCombat.sourceObjectId)
          : undefined;
        const town = nextCombat.targetTownId
          ? chapter.towns.find((t) => t.id === nextCombat.targetTownId)
          : undefined;
        nextCombat = {
          ...nextCombat,
          result: checkCombatEnd(nextCombat, {
            baseXp: obj?.rewardXp ?? (town ? 900 : 180),
            baseGold: obj?.rewardResources?.gold ?? (town ? 1000 : 300),
            resourcesEarned: obj?.rewardResources,
            lootedArtifactId: obj?.rewardArtifactId,
            unlockedHeroId: obj?.unlocksHeroId,
            capturedTownName: nextCombat.playerIsAttacker && town ? town.name : undefined,
          }) ?? undefined,
        };
      }
      set({ combat: nextCombat, chapter: nextChapter });
    },

    combatFlee() {
      const combat = get().combat;
      if (!combat) return;
      clearCombatReplaySnapshot();
      syncMusicForScreen('adventure');
      set({
        combat: null,
        canReplayCombat: false,
        screen: 'adventure',
        toast: makeToast('Retraite tactique vers la carte d’aventure.', 'info'),
      });
    },

    combatReplayManual() {
      const { chapter, combat } = get();
      if (!combatReplaySnapshot || !chapter || !combat) return;
      const restored: CombatState = {
        ...(JSON.parse(JSON.stringify(combatReplaySnapshot.combat)) as CombatState),
        phase: 'deployment',
        autoCombat: false,
        usedAutoCombat: false,
        result: undefined,
        vfxQueue: [],
        selectedSpellId: null,
      };
      const restoredChapter: ChapterRuntimeState = combatReplaySnapshot.playerHeroId
        ? {
            ...chapter,
            heroes: chapter.heroes.map((h) =>
              h.id === combatReplaySnapshot!.playerHeroId
                ? { ...h, mana: combatReplaySnapshot!.playerHeroMana }
                : h,
            ),
          }
        : chapter;
      safeSound(() => soundEngine.playSfx('click'));
      set({
        combat: restored,
        chapter: restoredChapter,
        canReplayCombat: true,
        toast: makeToast('Combat réinitialisé en mode manuel !', 'gold'),
      });
    },

    combatCloseResult() {
      const { combat, chapter, campaign } = get();
      if (!combat || !chapter) return;

      const result =
        combat.result ??
        checkCombatEnd(combat, {
          baseXp: 180,
          baseGold: 300,
        });
      if (!result) return;

      const modalsOut: GameModal[] = [];
      let nextCampaign = campaign;
      let nextChapter: ChapterRuntimeState = {
        ...chapter,
        heroes: chapter.heroes.map((h) => ({ ...h, army: h.army.map((s) => (s ? { ...s } : null)) })),
        towns: chapter.towns.map((t) => ({ ...t, garrison: t.garrison.map((s) => (s ? { ...s } : null)) })),
        objects: chapter.objects.map((o) => ({ ...o })),
      };

      const playerHeroId = combat.playerIsAttacker ? combat.attackerHeroId : combat.defenderHeroId;
      const enemyHeroId = combat.playerIsAttacker ? combat.defenderHeroId : combat.attackerHeroId;
      const playerHeroIdx = playerHeroId
        ? nextChapter.heroes.findIndex((h) => h.id === playerHeroId)
        : -1;

      // Reconcile surviving player troops back to hero army & defending town garrison
      if (playerHeroIdx !== -1) {
        const nextArmy = nextChapter.heroes[playerHeroIdx].army.map(() => null as null | { unitId: string; count: number });
        for (const u of combat.units) {
          if (u.side === 'player' && !u.fromGarrison && u.count > 0 && u.sourceSlotIndex >= 0 && u.sourceSlotIndex < nextArmy.length) {
            nextArmy[u.sourceSlotIndex] = { unitId: u.unitId, count: u.count };
          }
        }
        nextChapter.heroes[playerHeroIdx] = {
          ...nextChapter.heroes[playerHeroIdx],
          army: nextArmy,
          defeated: result.outcome === 'defeat',
        };
      }

      if (!combat.playerIsAttacker && combat.targetTownId) {
        const tIdx = nextChapter.towns.findIndex((t) => t.id === combat.targetTownId);
        if (tIdx !== -1) {
          const nextGarrison = nextChapter.towns[tIdx].garrison.map(() => null as null | { unitId: string; count: number });
          for (const u of combat.units) {
            if (u.side === 'player' && u.fromGarrison && u.count > 0 && u.sourceSlotIndex >= 0 && u.sourceSlotIndex < nextGarrison.length) {
              nextGarrison[u.sourceSlotIndex] = { unitId: u.unitId, count: u.count };
            }
          }
          nextChapter.towns[tIdx] = { ...nextChapter.towns[tIdx], garrison: nextGarrison };
        }
      }

      if (result.outcome === 'victory') {
        safeSound(() => soundEngine.playSfx('victory'));

        // Mark enemy hero defeated
        if (enemyHeroId) {
          nextChapter.heroes = nextChapter.heroes.map((h) =>
            h.id === enemyHeroId ? { ...h, defeated: true } : h,
          );
        }

        // Clear source map object
        if (combat.sourceObjectId) {
          nextChapter.objects = nextChapter.objects.map((o) =>
            o.id === combat.sourceObjectId ? { ...o, visited: true, cleared: true } : o,
          );
        }

        // Capture enemy town
        if (combat.playerIsAttacker && combat.targetTownId) {
          nextChapter.towns = nextChapter.towns.map((t) => {
            if (t.id !== combat.targetTownId) return t;
            return {
              ...t,
              owner: 'player',
              garrison: t.garrison.map(() => null),
              siegeBossUnit: undefined,
            };
          });
          // Also mark any enemy hero stationed at that town as defeated (e.g., Malvorn inside citadel)
          const capturedTown = nextChapter.towns.find((t) => t.id === combat.targetTownId);
          if (capturedTown) {
            nextChapter.heroes = nextChapter.heroes.map((h) =>
              h.owner === 'enemy' && h.x === capturedTown.x && h.y === capturedTown.y
                ? { ...h, defeated: true }
                : h,
            );
            nextChapter.notifications = [
              ...nextChapter.notifications,
              makeNotif(`Bastion conquis : ${capturedTown.name} !`, nextChapter.day, 'gold'),
            ].slice(-25);
          }
        }

        // Rewards: gold & resources
        const earnedRes: Partial<Resources> = {
          ...result.resourcesEarned,
          gold: (result.resourcesEarned.gold ?? 0) + result.goldEarned,
        };
        nextChapter.resources = addResources(nextChapter.resources, earnedRes);

        // Award artifact loot
        if (result.lootedArtifactId && playerHeroIdx !== -1) {
          const added = addArtifactToHero(nextChapter.heroes[playerHeroIdx], result.lootedArtifactId);
          nextChapter.heroes[playerHeroIdx] = added.hero;
          nextCampaign = discoverArtifact(nextCampaign, result.lootedArtifactId);
          modalsOut.push({
            type: 'artifact_found',
            artifactId: result.lootedArtifactId,
            heroId: added.hero.id,
            sourceTitle: combat.title,
          });
        }

        // Award XP
        if (playerHeroIdx !== -1 && result.xpEarned > 0) {
          const xpRes = awardHeroXp(nextChapter.heroes[playerHeroIdx], result.xpEarned);
          nextChapter.heroes[playerHeroIdx] = xpRes.hero;
          if (xpRes.levelsGained > 0) {
            safeSound(() => soundEngine.playSfx('level_up'));
            modalsOut.push({
              type: 'level_up',
              heroId: xpRes.hero.id,
              newLevel: xpRes.hero.level,
              talentChoices: xpRes.talentChoices,
              statGained: xpRes.statGainedList.join(', '),
            });
          }
        }

        // Unlock Legendary Hero reward (e.g., Kaelen prison or Ignis-Rex sanctuary)
        if (result.unlockedHeroId) {
          const anchor =
            playerHeroIdx !== -1
              ? nextChapter.heroes[playerHeroIdx]
              : nextChapter.towns.find((t) => t.owner === 'player') ?? { x: 2, y: 2 };
          const spawned = spawnLegendaryHero(
            nextChapter,
            nextCampaign,
            result.unlockedHeroId,
            anchor.x,
            anchor.y,
            result.unlockedHeroId === 'kaelen'
              ? 'La Forteresse-Prison est libérée : Kaelen l’Invaincu prête serment !'
              : result.unlockedHeroId === 'ignis_rex'
                ? 'Le Gardien du Volcan s’incline : Ignis-Rex rejoint la campagne !'
                : 'Un héros légendaire rejoint votre bannière !',
            modalsOut,
          );
          nextChapter = spawned.chapter;
          nextCampaign = spawned.campaign;
        }
      } else {
        safeSound(() => soundEngine.playSfx('defeat'));
        // If enemy captured a player town
        if (!combat.playerIsAttacker && combat.targetTownId) {
          nextChapter.towns = nextChapter.towns.map((t) =>
            t.id === combat.targetTownId ? { ...t, owner: 'enemy' } : t,
          );
        }
        // Switch active hero if another player hero is still alive
        const fallbackHero = nextChapter.heroes.find((h) => h.owner === 'player' && !h.defeated);
        if (fallbackHero) {
          nextChapter.activeHeroId = fallbackHero.id;
        }
      }

      nextChapter.revealed = revealAllPlayerVision(nextChapter);

      const qEval = applyQuestEvaluation(
        nextChapter,
        nextCampaign,
        nextChapter.activeHeroId,
        modalsOut,
      );
      nextChapter = qEval.chapter;
      nextCampaign = qEval.campaign;

      const endEval = finalizeChapterOutcome(nextChapter, nextCampaign, modalsOut);
      nextChapter = endEval.chapter;
      nextCampaign = endEval.campaign;

      clearCombatReplaySnapshot();
      syncMusicForScreen('adventure');
      set((state) => ({
        combat: null,
        canReplayCombat: false,
        screen: 'adventure',
        chapter: nextChapter,
        campaign: nextCampaign,
        modals: [...state.modals, ...modalsOut],
        toast:
          result.outcome === 'victory'
            ? makeToast(`Victoire ! +${result.goldEarned} Or, +${result.xpEarned} XP.`, 'gold')
            : makeToast('Défaite sur le champ de bataille…', 'danger'),
      }));
      persistAutosave(nextCampaign, nextChapter, get().settings);
    },

    clearVfx() {
      const combat = get().combat;
      if (!combat || combat.vfxQueue.length === 0) return;
      set({ combat: { ...combat, vfxQueue: [] } });
    },

    saveToSlot(slotId, label) {
      const { chapter, campaign, settings } = get();
      if (!chapter) return;
      const activeHero =
        chapter.heroes.find((h) => h.id === chapter.activeHeroId) ??
        chapter.heroes.find((h) => h.owner === 'player');
      const slotLabel = label?.trim() || `${getChapterTitleSafe(chapter.chapterId)} — J${chapter.day}`;
      saveGameSlot(
        slotId,
        slotLabel,
        campaign,
        chapter,
        settings,
        getChapterTitleSafe(chapter.chapterId),
        getHeroName(activeHero),
      );
      safeSound(() => soundEngine.playSfx('click'));
      set({ saveSlots: listSaveSlots(), toast: makeToast('Partie sauvegardée.', 'success') });
    },

    loadFromSlot(slotId) {
      const payload = loadGameSlot(slotId);
      if (!payload) {
        set({ toast: makeToast('Sauvegarde introuvable.', 'danger') });
        return false;
      }
      clearCombatReplaySnapshot();
      safeSound(() => soundEngine.applySettings(payload.settings));
      syncMusicForScreen('adventure');
      set({
        campaign: payload.campaign,
        chapter: payload.chapterState,
        combat: null,
        canReplayCombat: false,
        settings: payload.settings,
        screen: 'adventure',
        saveModalOpen: false,
        modals: [],
        toast: makeToast(`Chargé : ${payload.meta.label}`, 'success'),
      });
      return true;
    },

    deleteSlot(slotId) {
      const updated = deleteSaveSlot(slotId);
      set({ saveSlots: updated, toast: makeToast('Sauvegarde supprimée.', 'info') });
    },

    exportSaveJson() {
      const { chapter, campaign, settings } = get();
      if (!chapter) return null;
      const activeHero =
        chapter.heroes.find((h) => h.id === chapter.activeHeroId) ??
        chapter.heroes.find((h) => h.owner === 'player');
      const payload = saveAutosave(
        campaign,
        chapter,
        settings,
        getChapterTitleSafe(chapter.chapterId),
        getHeroName(activeHero),
      );
      return exportPayloadToJson(payload);
    },

    importSaveJson(rawJson) {
      const res = parseImportedJson(rawJson);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      clearCombatReplaySnapshot();
      safeSound(() => soundEngine.applySettings(res.payload.settings));
      syncMusicForScreen('adventure');
      set({
        campaign: res.payload.campaign,
        chapter: res.payload.chapterState,
        combat: null,
        canReplayCombat: false,
        settings: res.payload.settings,
        screen: 'adventure',
        saveModalOpen: false,
        modals: [],
        toast: makeToast(`Sauvegarde importée : ${res.payload.meta.chapterTitle}`, 'success'),
      });
      persistAutosave(res.payload.campaign, res.payload.chapterState, res.payload.settings);
      return { ok: true };
    },

    updateSettings(partial: Partial<GameSettings>) {
      const next: GameSettings = { ...get().settings, ...partial };
      saveSettings(next);
      safeSound(() => soundEngine.applySettings(next));
      set({ settings: next });
    },
  };
});
