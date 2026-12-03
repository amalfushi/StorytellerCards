import type {
  CharacterDraftCharacterRoll,
  CharacterDraftEntry,
  CharacterDraftOfferSnapshot,
  CharacterDraftSetupMode,
  CharacterDraftState,
  DraftableCharacterType,
  PlayerId,
} from '@/types/index.ts';
import { CharacterType } from '@/types/index.ts';
import {
  createDraftSession,
  DraftPresentationMode,
  regenerateDraftOffer,
  resolveDraftPick,
  type DraftOffer,
  type DraftPick,
  type DraftRandomSource,
  type DraftSessionConfig,
  type DraftSessionState,
} from '@/utils/drafting/draftSession.ts';
import {
  getLegalDraftCompletionCounts,
  getDefaultDraftCounts,
  hasLegalDraftCompletion,
  isValidDraftCounts,
  type DraftCharacter,
  type DraftCompletionCounts,
} from '@/utils/drafting/draftFeasibility.ts';
import {
  CHARACTER_DRAFT_RULES,
  DraftIdentityKind,
  DraftSetupMode,
} from '@/utils/drafting/draftRules.ts';
import {
  calculateAdaptiveTargets,
  getLegionGoodCount,
  type AdaptiveTargets,
} from '@/utils/adaptiveDistribution.ts';

const DRAFTABLE_TYPES: DraftableCharacterType[] = [
  CharacterType.Townsfolk,
  CharacterType.Outsider,
  CharacterType.Minion,
  CharacterType.Demon,
];

const HIDDEN_OUTSIDER_CHARACTER_IDS = new Set(['drunk', 'lunatic']);
const NON_LEGION_SETUP_CHARACTER_IDS = ['atheist', 'kazali', 'summoner'] as const;

const SETUP_MODE_CHARACTER_IDS: Partial<Record<CharacterDraftSetupMode, string>> = {
  atheist: 'atheist',
  legion: 'legion',
  lilmonsta: 'lilmonsta',
  summoner: 'summoner',
  kazali: 'kazali',
};

function falseIdentityTypes(characterId: string): readonly CharacterType[] | null {
  const identity = CHARACTER_DRAFT_RULES[characterId]?.identity;
  if (identity === DraftIdentityKind.FalseTownsfolk) return [CharacterType.Townsfolk];
  if (identity === DraftIdentityKind.FalseGood) {
    return [CharacterType.Townsfolk, CharacterType.Outsider];
  }
  if (identity === DraftIdentityKind.FalseDemon) return [CharacterType.Demon];
  return null;
}

function isValidFalseIdentity(actualCharacterId: string, falseIdentityId: string): boolean {
  if (actualCharacterId === 'marionette') {
    return falseIdentityId !== 'drunk' && falseIdentityId !== 'lunatic';
  }
  if (actualCharacterId === 'drunk') return falseIdentityId !== 'lunatic';
  return true;
}

function pickFalseIdentity(
  actualCharacterId: string,
  scriptCharacters: readonly DraftCharacter[],
  excludedIds: ReadonlySet<string>,
  random: DraftRandomSource,
): string | null {
  const allowedTypes = falseIdentityTypes(actualCharacterId);
  if (!allowedTypes) return null;
  const pool = scriptCharacters.filter(
    (character) =>
      allowedTypes.includes(character.type) &&
      character.id !== actualCharacterId &&
      isValidFalseIdentity(actualCharacterId, character.id) &&
      !excludedIds.has(character.id),
  );
  if (pool.length === 0) return null;
  const index = Math.min(pool.length - 1, Math.floor(Math.max(0, random()) * pool.length));
  return pool[index].id;
}

export function maskDraftOfferIdentities(
  offer: DraftOffer,
  legalCandidateCount: number,
  config: DraftSessionConfig,
  _committedCharacterIds: readonly string[],
  random: DraftRandomSource,
): CharacterDraftOfferSnapshot {
  const actualIds = [
    ...offer.offeredCharacterIds,
    ...(offer.mulliganCharacterId ? [offer.mulliganCharacterId] : []),
  ];
  const forcedHiddenCharacterId =
    config.legionGoodOutsiderChance === undefined || actualIds.every((id) => id === 'lunatic')
      ? offer.offeredCharacterIds.find(
          (characterId) =>
            falseIdentityTypes(characterId) !== null &&
            (characterId !== 'lunatic' || actualIds.every((id) => id === 'lunatic')),
        )
      : undefined;
  const excludedIds = new Set([
    ...(forcedHiddenCharacterId ? [forcedHiddenCharacterId] : actualIds),
  ]);
  const usedVisibleIds = new Set<string>();
  const mapping: Record<string, string> = {};
  const toVisibleId = (actualCharacterId: string): string => {
    const requiredFalseIdentityTypes = falseIdentityTypes(actualCharacterId);
    if (!requiredFalseIdentityTypes) {
      usedVisibleIds.add(actualCharacterId);
      return actualCharacterId;
    }
    const falseIdentityId =
      pickFalseIdentity(actualCharacterId, config.scriptCharacters, excludedIds, random) ??
      (actualCharacterId === 'lunatic'
        ? pickFalseIdentity(actualCharacterId, config.scriptCharacters, usedVisibleIds, random)
        : null);
    if (!falseIdentityId) {
      throw new Error(
        `Cannot safely draft ${actualCharacterId}: the script has no unused valid false identity.`,
      );
    }
    excludedIds.add(falseIdentityId);
    usedVisibleIds.add(falseIdentityId);
    mapping[falseIdentityId] = actualCharacterId;
    return falseIdentityId;
  };
  // Ordinary Lunatic offers stay mixed; only an explicit all-Lunatic offer is all-fake.
  if (forcedHiddenCharacterId) {
    const identityCount =
      forcedHiddenCharacterId === 'lunatic'
        ? new Set(
            config.scriptCharacters
              .filter((character) => character.type === CharacterType.Demon)
              .map((character) => character.id),
          ).size
        : actualIds.length;
    const offeredIds = offer.offeredCharacterIds.slice(0, Math.max(1, identityCount));
    return {
      offeredCharacterIds: offeredIds.map(() => toVisibleId(forcedHiddenCharacterId)),
      mulliganCharacterId:
        offer.mulliganCharacterId && identityCount > offeredIds.length
          ? toVisibleId(forcedHiddenCharacterId)
          : null,
      rolledCharacterTypes: [...offer.rolledCharacterTypes],
      legalCandidateCount,
      actualCharacterIdsByOfferedId: mapping,
    };
  }

  const lunaticIdentityId = actualIds.includes('lunatic') ? toVisibleId('lunatic') : undefined;
  // A Demon used as the decoy cannot also be a real choice in the same offer.
  const visibleIds = actualIds
    .filter((id) => id !== lunaticIdentityId)
    .map((id) => (id === 'lunatic' ? lunaticIdentityId! : toVisibleId(id)));
  const optionCount = Math.min(offer.offeredCharacterIds.length, visibleIds.length);
  return {
    offeredCharacterIds: visibleIds.slice(0, optionCount),
    mulliganCharacterId: visibleIds[optionCount] ?? null,
    rolledCharacterTypes: [...offer.rolledCharacterTypes],
    legalCandidateCount,
    actualCharacterIdsByOfferedId: Object.keys(mapping).length > 0 ? mapping : undefined,
  };
}

function toEntry(
  playerId: PlayerId,
  offer: DraftOffer,
  legalCandidateCount: number,
  config: DraftSessionConfig,
  committedCharacterIds: readonly string[],
  random: DraftRandomSource,
): CharacterDraftEntry {
  return {
    playerId,
    offer: maskDraftOfferIdentities(
      offer,
      legalCandidateCount,
      config,
      committedCharacterIds,
      random,
    ),
  };
}

function identityMaskFailure(
  state: CharacterDraftState,
  currentPlayerIndex: number,
  error: unknown,
): CharacterDraftState {
  if (!(error instanceof Error) || !error.message.startsWith('Cannot safely draft ')) {
    throw error;
  }
  return {
    ...state,
    status: 'blocked',
    currentPlayerIndex,
    blockedReason: error.message,
    revision: state.revision + 1,
  };
}

function actualCharacterIdForOffer(entry: CharacterDraftEntry, visibleCharacterId: string): string {
  return entry.offer.actualCharacterIdsByOfferedId?.[visibleCharacterId] ?? visibleCharacterId;
}

function toSessionState(state: CharacterDraftState): DraftSessionState {
  const resolvedEntries = state.entries.filter(
    (
      entry,
    ): entry is CharacterDraftEntry & {
      selectedCharacterId: string;
      resolution: DraftPick['resolution'];
    } => entry.selectedCharacterId !== undefined && entry.resolution !== undefined,
  );
  const currentEntry = state.entries.find((entry) => entry.playerId === state.activePlayerId);

  return {
    committedCharacterIds: resolvedEntries.map(
      (entry) => entry.actualCharacterId ?? entry.selectedCharacterId,
    ),
    picks: resolvedEntries.map((entry, playerIndex) => ({
      playerIndex,
      characterId: entry.actualCharacterId ?? entry.selectedCharacterId,
      resolution: entry.resolution,
    })),
    currentOffer:
      state.status === 'drafting' && currentEntry
        ? {
            offeredCharacterIds: currentEntry.offer.offeredCharacterIds.map((characterId) =>
              actualCharacterIdForOffer(currentEntry, characterId),
            ),
            mulliganCharacterId: currentEntry.offer.mulliganCharacterId
              ? actualCharacterIdForOffer(currentEntry, currentEntry.offer.mulliganCharacterId)
              : null,
            rolledCharacterTypes: [...currentEntry.offer.rolledCharacterTypes],
          }
        : null,
    legalCandidateIds: [],
    status: state.status,
    blockedReason: state.blockedReason,
  };
}

function withResolvedTurn(
  state: CharacterDraftState,
  session: DraftSessionState,
): CharacterDraftState {
  const resolvedCount = state.entries.filter((entry) => entry.actualCharacterId).length;
  return {
    ...state,
    status: resolvedCount === state.playerOrder.length ? 'complete' : 'drafting',
    currentPlayerIndex: resolvedCount,
    activePlayerId: undefined,
    blockedReason: resolvedCount === state.playerOrder.length ? undefined : session.blockedReason,
    revision: state.revision + 1,
  };
}

function shuffle<T>(values: readonly T[], random: DraftRandomSource): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.min(index, Math.floor(Math.max(0, random()) * (index + 1)));
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
}

function randomIndex(length: number, random: DraftRandomSource): number {
  return Math.min(length - 1, Math.floor(Math.max(0, random()) * length));
}

function withMarionetteRoll(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource,
): CharacterDraftState {
  if (state.marionetteRoll) return state;
  const minionCharacterIds = config.scriptCharacters
    .filter((character) => character.type === CharacterType.Minion)
    .map((character) => character.id);
  if (!minionCharacterIds.includes('marionette')) return state;

  const minionPlayerIds = state.playerOrder.filter(
    (playerId) => state.plannedCharacterTypes?.[playerId]?.[0] === CharacterType.Minion,
  );
  if (minionPlayerIds.length === 0) return state;

  return {
    ...state,
    marionetteRoll: {
      playerId: minionPlayerIds[randomIndex(minionPlayerIds.length, random)],
      characterId: minionCharacterIds[randomIndex(minionCharacterIds.length, random)],
    },
  };
}

function persistedOutsiderCharacterRolls(
  state: CharacterDraftState,
): CharacterDraftCharacterRoll[] {
  if (state.outsiderCharacterRolls) return state.outsiderCharacterRolls;
  return state.outsiderHiddenRoll ? [state.outsiderHiddenRoll] : [];
}

export function getHiddenOutsiderRolls(state: CharacterDraftState): CharacterDraftCharacterRoll[] {
  return persistedOutsiderCharacterRolls(state).filter(
    (roll) =>
      HIDDEN_OUTSIDER_CHARACTER_IDS.has(roll.characterId) &&
      !state.entries.some(
        (entry) =>
          entry.playerId === roll.playerId &&
          entry.actualCharacterId !== undefined &&
          entry.actualCharacterId !== roll.characterId,
      ),
  );
}

export function getGameCharacterDraftHiddenCharacterRolls(
  state: CharacterDraftState,
): CharacterDraftCharacterRoll[] {
  const rolls = new Map<string, CharacterDraftCharacterRoll>();
  const addRoll = (roll: CharacterDraftCharacterRoll) => {
    if (falseIdentityTypes(roll.characterId) && !rolls.has(roll.characterId)) {
      rolls.set(roll.characterId, roll);
    }
  };
  for (const entry of state.entries) {
    if (entry.actualCharacterId)
      addRoll({ playerId: entry.playerId, characterId: entry.actualCharacterId });
  }
  for (const entry of state.entries) {
    if (entry.actualCharacterId) continue;
    for (const characterId of Object.values(entry.offer.actualCharacterIdsByOfferedId ?? {})) {
      addRoll({ playerId: entry.playerId, characterId });
    }
  }
  for (const roll of [state.marionetteRoll, ...getHiddenOutsiderRolls(state)]) {
    if (
      roll &&
      !state.entries.some((entry) => entry.playerId === roll.playerId && entry.actualCharacterId)
    ) {
      addRoll(roll);
    }
  }
  return [...rolls.values()];
}

function offerIncludesLunatic(offer: CharacterDraftOfferSnapshot): boolean {
  return Object.values(offer.actualCharacterIdsByOfferedId ?? {}).includes('lunatic');
}

function reconcileOfferedLunaticRolls(
  state: CharacterDraftState,
  previousState: CharacterDraftState,
): CharacterDraftState {
  const currentEntry = state.entries.find((entry) => entry.playerId === state.activePlayerId)!;
  const committedLunatic = state.entries.find((entry) => entry.actualCharacterId === 'lunatic');
  const previousLunatic = getGameCharacterDraftHiddenCharacterRolls(previousState).find(
    (roll) => roll.characterId === 'lunatic' && roll.playerId !== state.activePlayerId,
  );
  const lunaticPlayerId =
    committedLunatic?.playerId ??
    (offerIncludesLunatic(currentEntry.offer) ? currentEntry.playerId : previousLunatic?.playerId);
  const existingRolls = persistedOutsiderCharacterRolls(state);
  const rolls = existingRolls.filter((roll) => roll.characterId !== 'lunatic');
  const entries = state.entries.filter(
    (entry) =>
      entry.actualCharacterId ||
      !offerIncludesLunatic(entry.offer) ||
      entry.playerId === lunaticPlayerId,
  );
  if (state.setupMode === DraftSetupMode.Legion) return { ...state, entries };
  let plannedCharacterTypes = state.plannedCharacterTypes;
  if (lunaticPlayerId) {
    rolls.push({ playerId: lunaticPlayerId, characterId: 'lunatic' });
    if (
      plannedCharacterTypes &&
      !currentEntry.actualCharacterId &&
      lunaticPlayerId === currentEntry.playerId
    ) {
      const { playerId, offer } = currentEntry;
      const previousPrimaryType = plannedCharacterTypes[playerId]?.[0];
      const displacedPlayerId = state.playerOrder.find(
        (id) =>
          id !== playerId &&
          plannedCharacterTypes?.[id]?.[0] === CharacterType.Outsider &&
          !state.entries.some((entry) => entry.playerId === id && entry.actualCharacterId) &&
          !rolls.some(
            (roll) => roll.playerId === id && HIDDEN_OUTSIDER_CHARACTER_IDS.has(roll.characterId),
          ),
      );
      if (
        previousPrimaryType &&
        previousPrimaryType !== CharacterType.Outsider &&
        displacedPlayerId
      ) {
        const previousTypes = plannedCharacterTypes[displacedPlayerId]!;
        plannedCharacterTypes = {
          ...plannedCharacterTypes,
          [displacedPlayerId]: [
            previousPrimaryType,
            ...previousTypes.filter((type) => type !== previousPrimaryType),
          ].slice(0, previousTypes.length),
        };
      }
      plannedCharacterTypes = {
        ...plannedCharacterTypes,
        [playerId]: [
          CharacterType.Outsider,
          ...offer.rolledCharacterTypes.filter((type) => type !== CharacterType.Outsider),
        ],
      };
    }
  }
  return {
    ...state,
    entries,
    plannedCharacterTypes,
    outsiderHiddenRoll: undefined,
    outsiderCharacterRolls: rolls,
  };
}

function withOutsiderCharacterRolls(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource,
): CharacterDraftState {
  const outsiderCharacterIds = config.scriptCharacters
    .filter((character) => character.type === CharacterType.Outsider)
    .map((character) => character.id);
  if (!outsiderCharacterIds.some((id) => HIDDEN_OUTSIDER_CHARACTER_IDS.has(id))) return state;

  const outsiderPlayerIds = state.playerOrder.filter(
    (playerId) => state.plannedCharacterTypes?.[playerId]?.[0] === CharacterType.Outsider,
  );
  const targetRollCount = Math.min(
    getDraftExpectedCharacterCounts(state, config.playerCount, config.scriptCharacters).outsiders,
    outsiderCharacterIds.length,
  );
  if (targetRollCount === 0) return state;

  const existingRolls = [...persistedOutsiderCharacterRolls(state)];
  for (const entry of state.entries) {
    const characterId = entry.actualCharacterId;
    if (
      characterId &&
      config.scriptCharacters.some(
        (character) => character.id === characterId && character.type === CharacterType.Outsider,
      ) &&
      !existingRolls.some((roll) => roll.characterId === characterId)
    ) {
      existingRolls.push({ playerId: entry.playerId, characterId });
    }
  }
  const additionalCharacterIds = shuffle(
    outsiderCharacterIds.filter(
      (characterId) => !existingRolls.some((roll) => roll.characterId === characterId),
    ),
    random,
  ).slice(0, Math.max(0, targetRollCount - existingRolls.length));
  const reservedPlayerIds = new Set(
    existingRolls
      .filter((roll) => HIDDEN_OUTSIDER_CHARACTER_IDS.has(roll.characterId))
      .map((roll) => roll.playerId),
  );
  const availablePlayerIds = shuffle(
    outsiderPlayerIds.filter((playerId) => !reservedPlayerIds.has(playerId)),
    random,
  );
  const additionalRolls = additionalCharacterIds.map((characterId, index) => {
    const reservedPlayerId = HIDDEN_OUTSIDER_CHARACTER_IDS.has(characterId)
      ? availablePlayerIds.shift()
      : undefined;
    const playerId =
      HIDDEN_OUTSIDER_CHARACTER_IDS.has(characterId) && reservedPlayerId
        ? reservedPlayerId
        : (outsiderPlayerIds[index % outsiderPlayerIds.length] ?? state.playerOrder[0]);
    return { playerId, characterId };
  });
  return {
    ...state,
    outsiderHiddenRoll: undefined,
    outsiderCharacterRolls: [...existingRolls, ...additionalRolls],
  };
}

function withHiddenCharacterRolls(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource,
): CharacterDraftState {
  if (state.setupMode === DraftSetupMode.Legion) return state;
  return withOutsiderCharacterRolls(withMarionetteRoll(state, config, random), config, random);
}

function committedCharacterIds(state: CharacterDraftState): string[] {
  return state.entries.flatMap((entry) =>
    entry.actualCharacterId ? [entry.actualCharacterId] : [],
  );
}

function hasRolledNonLegionEvil(state: CharacterDraftState, config: DraftSessionConfig): boolean {
  const typeById = new Map(
    config.scriptCharacters.map((character) => [character.id, character.type]),
  );
  return (
    state.legionEliminated === true ||
    state.entries.some((entry) =>
      [...entry.offer.offeredCharacterIds, entry.offer.mulliganCharacterId].some(
        (characterId) =>
          characterId !== null &&
          characterId !== 'legion' &&
          (typeById.get(characterId) === CharacterType.Minion ||
            typeById.get(characterId) === CharacterType.Demon),
      ),
    )
  );
}

function offerShowsNonLegionEvil(
  offer: CharacterDraftOfferSnapshot,
  config: DraftSessionConfig,
): boolean {
  const typeById = new Map(
    config.scriptCharacters.map((character) => [character.id, character.type]),
  );
  return [...offer.offeredCharacterIds, offer.mulliganCharacterId].some(
    (characterId) =>
      characterId !== null &&
      characterId !== 'legion' &&
      (typeById.get(characterId) === CharacterType.Minion ||
        typeById.get(characterId) === CharacterType.Demon),
  );
}

function rollEarlyDemonCharacterId(
  config: DraftSessionConfig,
  random: DraftRandomSource,
): string | undefined {
  const demonIds = config.scriptCharacters
    .filter((character) => character.type === CharacterType.Demon)
    .map((character) => character.id);
  if (demonIds.length === 0) return undefined;
  const index = Math.min(demonIds.length - 1, Math.floor(Math.max(0, random()) * demonIds.length));
  return demonIds[index];
}

export function getDraftExpectedCharacterCounts(
  state: CharacterDraftState,
  playerCount: number,
  scriptCharacters: readonly DraftCharacter[],
): AdaptiveTargets {
  const selectedCharacterIds = committedCharacterIds(state);
  const setupCharacterId = SETUP_MODE_CHARACTER_IDS[state.setupMode];
  if (setupCharacterId && !selectedCharacterIds.includes(setupCharacterId)) {
    selectedCharacterIds.push(setupCharacterId);
  }
  const adaptive = calculateAdaptiveTargets(playerCount, selectedCharacterIds, {
    variableModifierValues: state.variableModifierValues,
    xaanX: state.variableModifierValues?.xaan,
    extraVillageIdiots: Math.max(0, (state.characterCopyTargets?.villageidiot ?? 1) - 1),
  });
  const actualCounts = new Map<DraftableCharacterType, number>();
  for (const id of committedCharacterIds(state)) {
    const type = scriptCharacters.find((character) => character.id === id)?.type;
    if (type) actualCounts.set(type, (actualCounts.get(type) ?? 0) + 1);
  }
  const exceedsTarget = (
    [
      [CharacterType.Townsfolk, adaptive.townsfolk],
      [CharacterType.Outsider, adaptive.outsiders],
      [CharacterType.Minion, adaptive.minions],
      [CharacterType.Demon, adaptive.demons],
    ] as const
  ).some(([type, target]) => (actualCounts.get(type) ?? 0) > target);
  const completion =
    state.baseCounts || exceedsTarget
      ? getLegalDraftCompletionCounts({
          playerCount,
          scriptCharacters,
          committedCharacterIds: committedCharacterIds(state),
          setupMode: state.setupMode,
          variableModifierValues: state.variableModifierValues,
          characterCopyTargets: state.characterCopyTargets,
          baseCounts: state.baseCounts,
        })
      : undefined;
  return completion
    ? {
        ...adaptive,
        townsfolk: completion.Townsfolk,
        outsiders: completion.Outsider,
        minions: completion.Minion,
        demons: completion.Demon,
        total: playerCount,
      }
    : adaptive;
}

function legionGoodCount(state: CharacterDraftState, playerCount: number): number {
  const counts = state.baseCounts ?? getDefaultDraftCounts(playerCount, DraftSetupMode.Legion);
  return counts.Townsfolk + counts.Outsider;
}

export function replanGameCharacterDraftTypes(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  if (state.status === 'complete') {
    return { ...state, plannedCharacterTypes: undefined };
  }

  const resolvedPlayerIds = new Set(
    state.entries.filter((entry) => entry.actualCharacterId).map((entry) => entry.playerId),
  );
  const remainingPlayerIds = state.playerOrder.filter(
    (playerId) => !resolvedPlayerIds.has(playerId),
  );
  if (state.setupMode === DraftSetupMode.Legion) {
    const goodCount = legionGoodCount(state, config.playerCount);
    const legionCount = config.playerCount - goodCount;
    const selectedCharacterIds = committedCharacterIds(state);
    const incompatibleEvilCharacterId = selectedCharacterIds.find((id) => {
      const type = config.scriptCharacters.find((character) => character.id === id)?.type;
      return type === CharacterType.Minion || (type === CharacterType.Demon && id !== 'legion');
    });
    if (incompatibleEvilCharacterId) {
      return {
        ...state,
        status: 'blocked',
        blockedReason: `${incompatibleEvilCharacterId} cannot be committed in Legion setup.`,
        plannedCharacterTypes: undefined,
      };
    }
    const committedLegionCount = selectedCharacterIds.filter((id) => id === 'legion').length;
    const remainingLegionCount = legionCount - committedLegionCount;
    const remainingGoodCount = goodCount - (selectedCharacterIds.length - committedLegionCount);
    if (
      remainingLegionCount < 0 ||
      remainingGoodCount < 0 ||
      remainingLegionCount + remainingGoodCount !== remainingPlayerIds.length
    ) {
      return { ...state, plannedCharacterTypes: undefined };
    }

    const goodTypes = DRAFTABLE_TYPES.filter(
      (type) =>
        (type === CharacterType.Townsfolk || type === CharacterType.Outsider) &&
        config.scriptCharacters.some((character) => character.type === type),
    );
    const forcedLegionPlayerId =
      remainingLegionCount > 0 &&
      state.activePlayerId &&
      remainingPlayerIds.includes(state.activePlayerId)
        ? state.activePlayerId
        : undefined;
    const shuffledPlayerIds = shuffle(
      remainingPlayerIds.filter((playerId) => playerId !== forcedLegionPlayerId),
      random,
    );
    const plannedAlignments = shuffle(
      [
        ...Array.from(
          { length: remainingLegionCount - (forcedLegionPlayerId ? 1 : 0) },
          () => CharacterType.Demon,
        ),
        ...Array.from({ length: remainingGoodCount }, () => CharacterType.Townsfolk),
      ],
      random,
    );
    const plannedCharacterTypes: Partial<Record<PlayerId, DraftableCharacterType[]>> = {};
    if (forcedLegionPlayerId) {
      plannedCharacterTypes[forcedLegionPlayerId] = [CharacterType.Demon];
    }
    shuffledPlayerIds.forEach((playerId, index) => {
      plannedCharacterTypes[playerId] =
        plannedAlignments[index] === CharacterType.Demon
          ? [CharacterType.Demon]
          : shuffle(goodTypes, random).slice(0, 2);
    });
    return { ...state, plannedCharacterTypes };
  }
  const hiddenReservations: Array<{
    playerId: PlayerId;
    characterId: string;
    type: DraftableCharacterType;
  }> = [];
  if (
    state.marionetteRoll?.characterId === 'marionette' &&
    remainingPlayerIds.includes(state.marionetteRoll.playerId)
  ) {
    hiddenReservations.push({
      playerId: state.marionetteRoll.playerId,
      characterId: 'marionette',
      type: CharacterType.Minion,
    });
  }
  for (const roll of getHiddenOutsiderRolls(state)) {
    if (remainingPlayerIds.includes(roll.playerId)) {
      hiddenReservations.push({
        playerId: roll.playerId,
        characterId: roll.characterId,
        type: CharacterType.Outsider,
      });
    }
  }
  const completionCounts =
    hiddenReservations.length > 0
      ? getLegalDraftCompletionCounts({
          playerCount: config.playerCount,
          scriptCharacters: config.scriptCharacters,
          committedCharacterIds: [
            ...committedCharacterIds(state),
            ...hiddenReservations.map((reservation) => reservation.characterId),
          ],
          setupMode: config.setupMode,
          variableModifierValues: state.variableModifierValues,
          characterCopyTargets: state.characterCopyTargets,
          baseCounts: state.baseCounts,
        })
      : undefined;
  const expected = getDraftExpectedCharacterCounts(
    state,
    config.playerCount,
    config.scriptCharacters,
  );
  const remainingByType = new Map<DraftableCharacterType, number>([
    [CharacterType.Townsfolk, completionCounts?.Townsfolk ?? expected.townsfolk],
    [CharacterType.Outsider, completionCounts?.Outsider ?? expected.outsiders],
    [CharacterType.Minion, completionCounts?.Minion ?? expected.minions],
    [CharacterType.Demon, completionCounts?.Demon ?? expected.demons],
  ]);

  for (const characterId of committedCharacterIds(state)) {
    const type = config.scriptCharacters.find((character) => character.id === characterId)?.type;
    if (type) remainingByType.set(type, Math.max(0, (remainingByType.get(type) ?? 0) - 1));
  }

  const primaryTypes = shuffle(
    DRAFTABLE_TYPES.flatMap((type) =>
      Array.from({ length: remainingByType.get(type) ?? 0 }, () => type),
    ),
    random,
  );
  if (primaryTypes.length !== remainingPlayerIds.length) {
    return { ...state, plannedCharacterTypes: undefined };
  }

  for (const reservation of hiddenReservations) {
    const reservedPlayerIndex = remainingPlayerIds.indexOf(reservation.playerId);
    const requiredTypeIndex = primaryTypes.indexOf(reservation.type);
    if (requiredTypeIndex >= 0 && requiredTypeIndex !== reservedPlayerIndex) {
      [primaryTypes[reservedPlayerIndex], primaryTypes[requiredTypeIndex]] = [
        primaryTypes[requiredTypeIndex],
        primaryTypes[reservedPlayerIndex],
      ];
    }
  }

  const possibleSecondaryTypes = DRAFTABLE_TYPES.filter(
    (type) => (remainingByType.get(type) ?? 0) > 0,
  );
  const plannedCharacterTypes: Partial<Record<PlayerId, DraftableCharacterType[]>> = {};
  remainingPlayerIds.forEach((playerId, index) => {
    const primaryType = primaryTypes[index];
    const secondaryTypes =
      state.presentationMode === DraftPresentationMode.SecretTwoTypes
        ? shuffle(
            possibleSecondaryTypes.filter((type) => type !== primaryType),
            random,
          ).slice(0, 1)
        : [];
    plannedCharacterTypes[playerId] = [primaryType, ...secondaryTypes];
  });

  return { ...state, plannedCharacterTypes };
}

export function updateGameCharacterDraftSetup(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  updates: {
    variableModifierValues?: Record<string, number>;
    characterCopyTargets?: Record<string, number>;
    baseCounts?: DraftCompletionCounts | null;
  },
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  const nextConfig = {
    ...config,
    variableModifierValues: updates.variableModifierValues ?? state.variableModifierValues,
    characterCopyTargets: updates.characterCopyTargets ?? state.characterCopyTargets,
    baseCounts: updates.baseCounts === null ? undefined : (updates.baseCounts ?? state.baseCounts),
  };
  if (updates.baseCounts !== undefined) {
    if (nextConfig.baseCounts && !isValidDraftCounts(nextConfig.baseCounts, config.playerCount)) {
      throw new Error(
        'Character counts must be non-negative whole numbers totaling the player count.',
      );
    }
    const reservedIds = [
      ...(state.marionetteRoll?.characterId === 'marionette' ? [state.marionetteRoll] : []),
      ...getHiddenOutsiderRolls(state),
    ].filter(
      (roll) =>
        !state.entries.some((entry) => entry.playerId === roll.playerId && entry.actualCharacterId),
    );
    if (
      !hasLegalDraftCompletion({
        ...nextConfig,
        setupMode: state.setupMode,
        committedCharacterIds: [
          ...committedCharacterIds(state),
          ...reservedIds.map((roll) => roll.characterId),
        ],
      })
    ) {
      throw new Error(
        'These counts cannot complete the draft with its selected and reserved characters.',
      );
    }
  }
  return withHiddenCharacterRolls(
    replanGameCharacterDraftTypes(
      {
        ...state,
        ...updates,
        baseCounts: nextConfig.baseCounts,
        status: state.status === 'complete' ? 'complete' : 'drafting',
        blockedReason: undefined,
        entries: state.entries.filter((entry) => entry.actualCharacterId !== undefined),
        activePlayerId: undefined,
        revision: state.revision + 1,
      },
      nextConfig,
      random,
    ),
    nextConfig,
    random,
  );
}

export function createGameCharacterDraft(
  playerIds: readonly PlayerId[],
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  const playerOrder = [...playerIds];
  const session = createDraftSession(config, random);
  const state: CharacterDraftState = {
    status: session.status === 'blocked' ? 'blocked' : 'drafting',
    setupMode: config.setupMode,
    presentationMode: config.presentationMode ?? 'open',
    playerOrder,
    currentPlayerIndex: 0,
    variableModifierValues: config.variableModifierValues
      ? { ...config.variableModifierValues }
      : undefined,
    characterCopyTargets: config.characterCopyTargets
      ? { ...config.characterCopyTargets }
      : undefined,
    baseCounts: config.baseCounts ? { ...config.baseCounts } : undefined,
    entries: [],
    blockedReason: session.blockedReason,
    revision: 1,
  };
  return withHiddenCharacterRolls(
    replanGameCharacterDraftTypes(state, config, random),
    config,
    random,
  );
}

export function upgradeLegacyGameCharacterDraft(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  if (
    state.status === 'blocked' &&
    state.blockedReason?.endsWith("is outside the reserved player's rolled character types.")
  ) {
    const resumed = replanGameCharacterDraftTypes(
      {
        ...state,
        status: 'drafting',
        activePlayerId: undefined,
        blockedReason: undefined,
      },
      config,
      random,
    );
    const reservations = [
      ...(state.marionetteRoll?.characterId === 'marionette'
        ? [{ playerId: state.marionetteRoll.playerId, type: CharacterType.Minion }]
        : []),
      ...getHiddenOutsiderRolls(state).map((roll) => ({
        playerId: roll.playerId,
        type: CharacterType.Outsider,
      })),
    ];
    if (
      reservations.length > 0 &&
      reservations.every(
        (reservation) =>
          resumed.plannedCharacterTypes?.[reservation.playerId]?.[0] === reservation.type,
      )
    ) {
      return {
        ...resumed,
        revision: state.revision + 1,
      };
    }
    return state;
  }
  if (state.status === 'blocked' && state.entries.length === 0) {
    const regenerated = createGameCharacterDraft(state.playerOrder, config, random);
    if (regenerated.status === 'drafting') {
      return {
        ...regenerated,
        revision: state.revision + 1,
      };
    }
    return state;
  }
  if (state.status !== 'drafting' || state.setupMode === DraftSetupMode.Legion) return state;

  const expected = getDraftExpectedCharacterCounts(
    state,
    config.playerCount,
    config.scriptCharacters,
  );
  if (
    state.outsiderHiddenRoll !== undefined &&
    state.outsiderCharacterRolls === undefined &&
    expected.outsiders > 0
  ) {
    const stateWithPlans = state.plannedCharacterTypes
      ? state
      : replanGameCharacterDraftTypes(state, config, random);
    return {
      ...withHiddenCharacterRolls(stateWithPlans, config, random),
      revision: state.revision + 1,
    };
  }
  const scriptCharacterIds = new Set(config.scriptCharacters.map((character) => character.id));
  const missingMarionetteRoll =
    expected.minions > 0 &&
    scriptCharacterIds.has('marionette') &&
    state.marionetteRoll === undefined;
  const missingOutsiderHiddenRoll =
    expected.outsiders > 0 &&
    (scriptCharacterIds.has('drunk') || scriptCharacterIds.has('lunatic')) &&
    state.outsiderHiddenRoll === undefined &&
    state.outsiderCharacterRolls === undefined;

  if (!missingMarionetteRoll && !missingOutsiderHiddenRoll) return state;

  const upgraded = createGameCharacterDraft(state.playerOrder, config, random);
  return {
    ...upgraded,
    revision: state.revision + 1,
  };
}

function hasValidLegionPlans(state: CharacterDraftState, config: DraftSessionConfig): boolean {
  if (state.setupMode !== DraftSetupMode.Legion || !state.plannedCharacterTypes) return false;
  if (
    state.entries.some((entry) => {
      if (!entry.actualCharacterId) return false;
      const type = config.scriptCharacters.find(
        (character) => character.id === entry.actualCharacterId,
      )?.type;
      return (
        type === CharacterType.Minion ||
        (type === CharacterType.Demon && entry.actualCharacterId !== 'legion')
      );
    })
  ) {
    return false;
  }
  const playerCount = config.playerCount;
  const resolvedPlayerIds = new Set(
    state.entries.filter((entry) => entry.actualCharacterId).map((entry) => entry.playerId),
  );
  const remainingPlayerIds = state.playerOrder.filter(
    (playerId) => !resolvedPlayerIds.has(playerId),
  );
  const remainingLegionCount =
    playerCount -
    legionGoodCount(state, playerCount) -
    state.entries.filter((entry) => entry.actualCharacterId === 'legion').length;
  let plannedLegionCount = 0;

  for (const playerId of remainingPlayerIds) {
    const plannedTypes = state.plannedCharacterTypes[playerId];
    if (!plannedTypes || plannedTypes.length === 0) return false;
    if (plannedTypes.length === 1 && plannedTypes[0] === CharacterType.Demon) {
      plannedLegionCount += 1;
      continue;
    }
    if (
      plannedTypes.some(
        (type) => type !== CharacterType.Townsfolk && type !== CharacterType.Outsider,
      )
    ) {
      return false;
    }
  }

  return plannedLegionCount === remainingLegionCount;
}

function ensureGameCharacterDraftPlans(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource,
): CharacterDraftState {
  if (
    state.plannedCharacterTypes &&
    (state.setupMode !== DraftSetupMode.Legion || hasValidLegionPlans(state, config))
  ) {
    return state;
  }
  return replanGameCharacterDraftTypes(state, config, random);
}

function configForDraftPlayer(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  playerId: PlayerId,
  earlyDemonCharacterId?: string,
  rerollCharacterTypes = false,
): DraftSessionConfig {
  const controlledMarionetteRoll = state.marionetteRoll;
  const receivesMarionette =
    controlledMarionetteRoll?.playerId === playerId &&
    controlledMarionetteRoll.characterId === 'marionette';
  const controlledOutsiderRolls = getHiddenOutsiderRolls(state);
  const hasControlledOutsiderRoll =
    state.outsiderCharacterRolls !== undefined || state.outsiderHiddenRoll !== undefined;
  const controlledOutsiderRoll = controlledOutsiderRolls.find((roll) => roll.playerId === playerId);
  const receivesOutsiderHiddenCharacter = controlledOutsiderRoll !== undefined;
  const receivesForcedLegion =
    state.setupMode === DraftSetupMode.Legion &&
    state.plannedCharacterTypes?.[playerId]?.[0] === CharacterType.Demon;
  const isLegionGoodPlayer = state.setupMode === DraftSetupMode.Legion && !receivesForcedLegion;
  const completedGoodCount = state.entries.filter((entry) => {
    const type = config.scriptCharacters.find(({ id }) => id === entry.actualCharacterId)?.type;
    return type === CharacterType.Townsfolk || type === CharacterType.Outsider;
  }).length;
  const forcedCharacterId = receivesForcedLegion
    ? 'legion'
    : receivesMarionette
      ? 'marionette'
      : receivesOutsiderHiddenCharacter
        ? controlledOutsiderRoll.characterId
        : undefined;
  const canRerollLunatic =
    rerollCharacterTypes && !forcedCharacterId && state.setupMode !== DraftSetupMode.Legion;
  const excludedCharacterIds = [
    ...(controlledMarionetteRoll && !receivesMarionette ? ['marionette'] : []),
    ...(hasControlledOutsiderRoll
      ? [...HIDDEN_OUTSIDER_CHARACTER_IDS].filter(
          (characterId) =>
            controlledOutsiderRoll?.characterId !== characterId &&
            !(characterId === 'lunatic' && canRerollLunatic),
        )
      : []),
  ];
  const resolvedPlayerIds = new Set(
    state.entries.filter((entry) => entry.actualCharacterId).map((entry) => entry.playerId),
  );
  const reservedCharacterIds = [
    controlledMarionetteRoll?.characterId === 'marionette' &&
    controlledMarionetteRoll.playerId !== playerId &&
    !resolvedPlayerIds.has(controlledMarionetteRoll.playerId)
      ? 'marionette'
      : undefined,
    ...controlledOutsiderRolls
      .filter((roll) => roll.playerId !== playerId && !resolvedPlayerIds.has(roll.playerId))
      .map((roll) => roll.characterId),
    ...(!rerollCharacterTypes &&
    state.entries.some(
      (entry) =>
        entry.playerId !== playerId &&
        !entry.actualCharacterId &&
        offerIncludesLunatic(entry.offer),
    )
      ? ['lunatic']
      : []),
  ].filter((characterId): characterId is string => characterId !== undefined);
  const legionTransitionWindow = getLegionGoodCount(config.playerCount);
  const isEarlyLegionDecisionWindow =
    forcedCharacterId === undefined &&
    state.baseCounts === undefined &&
    state.setupMode === DraftSetupMode.Standard &&
    state.entries.filter((entry) => entry.actualCharacterId).length <= legionTransitionWindow &&
    !hasRolledNonLegionEvil(state, config) &&
    config.scriptCharacters.some((character) => character.id === 'legion');
  const canOfferLegionTransition =
    earlyDemonCharacterId === 'legion' &&
    isEarlyLegionDecisionWindow &&
    hasLegalDraftCompletion({
      playerCount: config.playerCount,
      scriptCharacters: config.scriptCharacters,
      committedCharacterIds: [...committedCharacterIds(state), 'legion'],
      setupMode: DraftSetupMode.Legion,
      variableModifierValues: state.variableModifierValues,
      characterCopyTargets: state.characterCopyTargets,
    });
  const canOfferStandardDemon =
    earlyDemonCharacterId !== undefined &&
    earlyDemonCharacterId !== 'legion' &&
    isEarlyLegionDecisionWindow &&
    hasLegalDraftCompletion({
      playerCount: config.playerCount,
      scriptCharacters: config.scriptCharacters,
      committedCharacterIds: [...committedCharacterIds(state), earlyDemonCharacterId],
      setupMode: DraftSetupMode.Standard,
      variableModifierValues: state.variableModifierValues,
      characterCopyTargets: state.characterCopyTargets,
    });
  const offeredEarlyDemonId = canOfferLegionTransition
    ? 'legion'
    : canOfferStandardDemon
      ? earlyDemonCharacterId
      : undefined;
  const protectsPotentialLegionGoodPlayer =
    isEarlyLegionDecisionWindow && offeredEarlyDemonId === undefined;
  const plannedGoodType = state.plannedCharacterTypes?.[playerId]?.find(
    (type) => type === CharacterType.Townsfolk || type === CharacterType.Outsider,
  );
  const legionTransitionTypes = [
    CharacterType.Demon,
    plannedGoodType ??
      (config.scriptCharacters.some((character) => character.type === CharacterType.Townsfolk)
        ? CharacterType.Townsfolk
        : CharacterType.Outsider),
  ];
  const legionTransitionExclusions =
    offeredEarlyDemonId || protectsPotentialLegionGoodPlayer
      ? config.scriptCharacters
          .filter(
            (character) =>
              character.id !== offeredEarlyDemonId &&
              !(character.id === 'lunatic' && canRerollLunatic) &&
              (character.type === CharacterType.Minion ||
                character.type === CharacterType.Demon ||
                NON_LEGION_SETUP_CHARACTER_IDS.includes(
                  character.id as (typeof NON_LEGION_SETUP_CHARACTER_IDS)[number],
                ) ||
                CHARACTER_DRAFT_RULES[character.id]?.identity !== undefined),
          )
          .map((character) => character.id)
      : [];

  // Weight the remaining type distribution, not just the number of types on the script.
  const typeMultipliers =
    config.typeMultipliers &&
    state.presentationMode !== DraftPresentationMode.Open &&
    state.setupMode !== DraftSetupMode.Legion
      ? Object.fromEntries(
          DRAFTABLE_TYPES.map((type) => {
            const remainingCount = state.playerOrder.filter(
              (id) => !resolvedPlayerIds.has(id) && state.plannedCharacterTypes?.[id]?.[0] === type,
            ).length;
            return [type, (config.typeMultipliers?.[type] ?? 1) * Math.max(1, remainingCount)];
          }),
        )
      : config.typeMultipliers;

  return {
    ...config,
    typeMultipliers,
    setupMode: state.setupMode,
    baseCounts: state.baseCounts,
    variableModifierValues: state.variableModifierValues,
    characterCopyTargets: state.characterCopyTargets,
    legionGoodOutsiderChance: isLegionGoodPlayer
      ? completedGoodCount === 0
        ? 0
        : completedGoodCount === 1
          ? 0.15
          : 1 / 3
      : undefined,
    preferredCharacterId: config.typeMultipliers ? undefined : offeredEarlyDemonId,
    randomizePreferredCharacterPosition: offeredEarlyDemonId !== undefined || undefined,
    additionalLegalCandidateIds: canOfferLegionTransition ? ['legion'] : undefined,
    plannedCharacterTypes:
      (config.typeMultipliers || rerollCharacterTypes) &&
      !forcedCharacterId &&
      state.setupMode !== DraftSetupMode.Legion
        ? undefined
        : offeredEarlyDemonId
          ? legionTransitionTypes
          : protectsPotentialLegionGoodPlayer
            ? DRAFTABLE_TYPES.filter(
                (type) =>
                  (type === CharacterType.Townsfolk || type === CharacterType.Outsider) &&
                  config.scriptCharacters.some((character) => character.type === type),
              )
            : state.presentationMode === DraftPresentationMode.Open &&
                state.setupMode !== DraftSetupMode.Legion
              ? undefined
              : state.plannedCharacterTypes?.[playerId],
    forcedCharacterId,
    repeatForcedCharacterAcrossOffer: receivesForcedLegion || undefined,
    excludedCharacterIds:
      excludedCharacterIds.length + legionTransitionExclusions.length > 0
        ? [...excludedCharacterIds, ...legionTransitionExclusions]
        : undefined,
    reservedCharacterIds:
      reservedCharacterIds.length > 0 ? [...new Set(reservedCharacterIds)] : undefined,
  };
}

export function selectGameCharacterDraftPlayer(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  playerId: PlayerId,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  if (state.status !== 'drafting') throw new Error('The draft is not accepting player turns.');
  if (!state.playerOrder.includes(playerId))
    throw new Error('The player is not part of this draft.');
  if (state.entries.some((entry) => entry.playerId === playerId && entry.actualCharacterId)) {
    throw new Error('The player has already completed their draft.');
  }

  const ensuredState = ensureGameCharacterDraftPlans(state, config, random);
  const stateWithPlans =
    ensuredState === state ? state : withHiddenCharacterRolls(ensuredState, config, random);
  if (stateWithPlans.status === 'blocked') return stateWithPlans;
  const cachedEntry = stateWithPlans.entries.find((entry) => entry.playerId === playerId);
  const cachedLegionIsStale =
    cachedEntry &&
    stateWithPlans.setupMode === DraftSetupMode.Standard &&
    hasRolledNonLegionEvil(stateWithPlans, config) &&
    [...cachedEntry.offer.offeredCharacterIds, cachedEntry.offer.mulliganCharacterId].some(
      (id) => id === 'legion' && actualCharacterIdForOffer(cachedEntry, id) === 'legion',
    );
  if (cachedEntry && !cachedLegionIsStale) {
    return stateWithPlans.activePlayerId === playerId
      ? stateWithPlans
      : { ...stateWithPlans, activePlayerId: playerId, revision: state.revision + 1 };
  }
  const earlyDemonCharacterId =
    stateWithPlans.setupMode === DraftSetupMode.Standard &&
    stateWithPlans.entries.filter((entry) => entry.actualCharacterId).length <=
      getLegionGoodCount(config.playerCount) &&
    !hasRolledNonLegionEvil(stateWithPlans, config) &&
    config.scriptCharacters.some((character) => character.id === 'legion')
      ? rollEarlyDemonCharacterId(config, random)
      : undefined;
  const playerConfig = configForDraftPlayer(
    stateWithPlans,
    config,
    playerId,
    earlyDemonCharacterId,
  );
  const session = regenerateDraftOffer(
    {
      ...toSessionState({ ...stateWithPlans, activePlayerId: undefined }),
      currentOffer: null,
      status: 'drafting',
    },
    playerConfig,
    random,
  );
  if (!session.currentOffer) {
    return {
      ...stateWithPlans,
      activePlayerId: undefined,
      status: 'blocked',
      blockedReason: session.blockedReason,
      revision: state.revision + 1,
    };
  }

  try {
    const entry = toEntry(
      playerId,
      session.currentOffer,
      session.legalCandidateIds.length,
      playerConfig,
      session.committedCharacterIds,
      random,
    );
    return {
      ...stateWithPlans,
      activePlayerId: playerId,
      entries: [
        ...stateWithPlans.entries.filter((candidate) => candidate.playerId !== playerId),
        entry,
      ],
      legionEliminated:
        hasRolledNonLegionEvil(stateWithPlans, config) ||
        offerShowsNonLegionEvil(entry.offer, config),
      blockedReason: undefined,
      revision: state.revision + 1,
    };
  } catch (error) {
    return identityMaskFailure(
      { ...stateWithPlans, activePlayerId: playerId },
      stateWithPlans.currentPlayerIndex,
      error,
    );
  }
}

export function resolveGameCharacterDraft(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  characterId: string,
  resolution: DraftPick['resolution'],
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  const currentEntry = state.entries.find((entry) => entry.playerId === state.activePlayerId);
  if (!currentEntry) throw new Error('The game draft does not have an active player.');
  const actualCharacterId = actualCharacterIdForOffer(currentEntry, characterId);
  const typeById = new Map(
    config.scriptCharacters.map((character) => [character.id, character.type]),
  );
  const rolledDemonCharacterId = [
    ...currentEntry.offer.offeredCharacterIds,
    currentEntry.offer.mulliganCharacterId,
  ].find(
    (offeredCharacterId): offeredCharacterId is string =>
      offeredCharacterId !== null && typeById.get(offeredCharacterId) === CharacterType.Demon,
  );
  const playerConfig = configForDraftPlayer(
    state,
    config,
    currentEntry.playerId,
    rolledDemonCharacterId,
  );

  const nextSession = resolveDraftPick(
    toSessionState(state),
    playerConfig,
    actualCharacterId,
    resolution,
    random,
  );
  const entries = [...state.entries];
  const currentEntryIndex = entries.findIndex((entry) => entry.playerId === currentEntry.playerId);
  entries[currentEntryIndex] = {
    ...currentEntry,
    selectedCharacterId: characterId,
    actualCharacterId,
    apparentCharacterId: characterId,
    resolution,
  };
  const setupMode =
    state.setupMode === DraftSetupMode.Standard && actualCharacterId === 'legion'
      ? DraftSetupMode.Legion
      : state.setupMode;
  const resolvedState = withResolvedTurn(
    {
      ...state,
      entries: entries.filter((entry) => entry.actualCharacterId !== undefined),
      setupMode,
      marionetteRoll: setupMode === DraftSetupMode.Legion ? undefined : state.marionetteRoll,
      outsiderHiddenRoll:
        setupMode === DraftSetupMode.Legion ? undefined : state.outsiderHiddenRoll,
      outsiderCharacterRolls:
        setupMode === DraftSetupMode.Legion ? undefined : state.outsiderCharacterRolls,
    },
    nextSession,
  );
  const resolvedConfig = { ...config, setupMode };

  return withHiddenCharacterRolls(
    replanGameCharacterDraftTypes(resolvedState, resolvedConfig, random),
    resolvedConfig,
    random,
  );
}

export function forceGameCharacterDraftLunaticOffer(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  const currentEntry = state.entries.find((entry) => entry.playerId === state.activePlayerId);
  if (state.status !== 'drafting' || !currentEntry || currentEntry.actualCharacterId) {
    throw new Error('The game draft does not have an unresolved active player.');
  }
  const hasLunaticOffer = [
    ...currentEntry.offer.offeredCharacterIds,
    ...(currentEntry.offer.mulliganCharacterId ? [currentEntry.offer.mulliganCharacterId] : []),
  ].some((id) => actualCharacterIdForOffer(currentEntry, id) === 'lunatic');
  const hasLunaticReservation = getHiddenOutsiderRolls(state).some(
    (roll) => roll.playerId === currentEntry.playerId && roll.characterId === 'lunatic',
  );
  if (!hasLunaticOffer && !hasLunaticReservation) {
    throw new Error('This player does not have a secretly rolled Lunatic.');
  }
  const playerConfig = configForDraftPlayer(state, config, currentEntry.playerId);
  if (
    !hasLegalDraftCompletion({
      playerCount: config.playerCount,
      scriptCharacters: config.scriptCharacters,
      setupMode: state.setupMode,
      baseCounts: state.baseCounts,
      variableModifierValues: state.variableModifierValues,
      characterCopyTargets: state.characterCopyTargets,
      committedCharacterIds: [
        ...committedCharacterIds(state),
        'lunatic',
        ...(playerConfig.reservedCharacterIds ?? []),
      ],
    })
  ) {
    throw new Error('Lunatic no longer leaves a legal completion for this player.');
  }
  const demonCount = new Set(
    config.scriptCharacters
      .filter((character) => character.type === CharacterType.Demon)
      .map((character) => character.id),
  ).size;
  if (demonCount === 0) {
    throw new Error('Cannot safely draft lunatic: the script has no Demon false identity.');
  }
  const offer = maskDraftOfferIdentities(
    {
      offeredCharacterIds: Array.from({ length: Math.min(3, demonCount) }, () => 'lunatic'),
      mulliganCharacterId: demonCount > 3 ? 'lunatic' : null,
      rolledCharacterTypes: currentEntry.offer.rolledCharacterTypes,
    },
    1,
    playerConfig,
    committedCharacterIds(state),
    random,
  );
  offer.unforcedLunaticOffer = currentEntry.offer.unforcedLunaticOffer ?? currentEntry.offer;
  return {
    ...state,
    entries: state.entries.map((entry) => (entry === currentEntry ? { ...entry, offer } : entry)),
    legionEliminated: state.legionEliminated || offerShowsNonLegionEvil(offer, config),
    blockedReason: undefined,
    revision: state.revision + 1,
  };
}

export function isGameCharacterDraftLunaticDemonsForced(
  offer: CharacterDraftOfferSnapshot,
): boolean {
  if (offer.unforcedLunaticOffer) return true;
  const ids = [
    ...offer.offeredCharacterIds,
    ...(offer.mulliganCharacterId ? [offer.mulliganCharacterId] : []),
  ];
  return (
    ids.length > 1 && ids.every((id) => offer.actualCharacterIdsByOfferedId?.[id] === 'lunatic')
  );
}

export function setGameCharacterDraftLunaticDemonsForced(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  forced: boolean,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  if (forced) return forceGameCharacterDraftLunaticOffer(state, config, random);
  const entry = state.entries.find((entry) => entry.playerId === state.activePlayerId);
  if (state.status !== 'drafting' || !entry || entry.actualCharacterId) {
    throw new Error('The game draft does not have an unresolved active player.');
  }
  let unforcedOffer = entry.offer.unforcedLunaticOffer;
  if (!unforcedOffer && isGameCharacterDraftLunaticDemonsForced(entry.offer)) {
    const playerConfig = configForDraftPlayer(state, config, entry.playerId);
    const unforcedConfig = {
      ...playerConfig,
      forcedCharacterId: 'lunatic',
      plannedCharacterTypes: entry.offer.rolledCharacterTypes,
      legionGoodOutsiderChance: state.setupMode === DraftSetupMode.Legion ? 1 : undefined,
      excludedCharacterIds: playerConfig.excludedCharacterIds?.filter((id) => id !== 'lunatic'),
    };
    const session = regenerateDraftOffer(toSessionState(state), unforcedConfig, random);
    if (!session.currentOffer)
      throw new Error(session.blockedReason ?? 'The Lunatic offer could not be restored.');
    unforcedOffer = maskDraftOfferIdentities(
      session.currentOffer,
      session.legalCandidateIds.length,
      unforcedConfig,
      session.committedCharacterIds,
      random,
    );
  }
  if (!unforcedOffer) return state;
  return {
    ...state,
    entries: state.entries.map((candidate) =>
      candidate === entry ? { ...entry, offer: unforcedOffer } : candidate,
    ),
    revision: state.revision + 1,
  };
}

export function regenerateGameCharacterDraftOffer(
  state: CharacterDraftState,
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): CharacterDraftState {
  const activePlayerId = state.activePlayerId;
  if (!activePlayerId) throw new Error('The game draft does not have an active player.');
  const plannedState = ensureGameCharacterDraftPlans(state, config, random);
  const stateForOffer =
    state.setupMode === DraftSetupMode.Legion
      ? plannedState
      : {
          ...plannedState,
          outsiderHiddenRoll: undefined,
          outsiderCharacterRolls: persistedOutsiderCharacterRolls(plannedState).filter(
            (roll) => roll.characterId !== 'lunatic',
          ),
        };
  if (stateForOffer.status === 'blocked') return stateForOffer;
  const earlyDemonCharacterId =
    stateForOffer.setupMode === DraftSetupMode.Standard &&
    stateForOffer.entries.filter((entry) => entry.actualCharacterId).length <=
      getLegionGoodCount(config.playerCount) &&
    !hasRolledNonLegionEvil(stateForOffer, config) &&
    config.scriptCharacters.some((character) => character.id === 'legion')
      ? rollEarlyDemonCharacterId(config, random)
      : undefined;
  const playerConfig = configForDraftPlayer(
    stateForOffer,
    config,
    activePlayerId,
    earlyDemonCharacterId,
    true,
  );
  const nextSession = regenerateDraftOffer(toSessionState(stateForOffer), playerConfig, random);
  const currentOffer = nextSession.currentOffer;
  if (!currentOffer) {
    return {
      ...stateForOffer,
      status: 'blocked',
      blockedReason: nextSession.blockedReason,
      revision: state.revision + 1,
    };
  }

  const previousEntry = state.entries.find((entry) => entry.playerId === activePlayerId);
  const entries = [...stateForOffer.entries];
  const currentEntryIndex = entries.findIndex((entry) => entry.playerId === activePlayerId);
  try {
    const regeneratedEntry = toEntry(
      activePlayerId,
      currentOffer,
      nextSession.legalCandidateIds.length,
      playerConfig,
      nextSession.committedCharacterIds,
      random,
    );
    if (currentEntryIndex >= 0) {
      entries[currentEntryIndex] = regeneratedEntry;
    } else {
      entries.push(regeneratedEntry);
    }
  } catch (error) {
    return identityMaskFailure(
      { ...stateForOffer, entries },
      stateForOffer.currentPlayerIndex,
      error,
    );
  }
  const regenerated = reconcileOfferedLunaticRolls(
    {
      ...stateForOffer,
      entries,
      legionEliminated:
        state.legionEliminated ||
        (previousEntry ? offerShowsNonLegionEvil(previousEntry.offer, config) : false) ||
        offerShowsNonLegionEvil(
          entries.find((entry) => entry.playerId === activePlayerId)!.offer,
          config,
        ),
      blockedReason: nextSession.blockedReason,
      revision: state.revision + 1,
    },
    state,
  );
  const regeneratedOffer = regenerated.entries.find(
    (entry) => entry.playerId === activePlayerId,
  )!.offer;
  return previousEntry &&
    isGameCharacterDraftLunaticDemonsForced(previousEntry.offer) &&
    offerIncludesLunatic(regeneratedOffer)
    ? {
        ...forceGameCharacterDraftLunaticOffer(regenerated, config, random),
        revision: regenerated.revision,
      }
    : regenerated;
}
