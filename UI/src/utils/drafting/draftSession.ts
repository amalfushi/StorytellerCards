import type { CharacterDef } from '@/types/index.ts';
import {
  getLegalDraftCandidates,
  hasLegalDraftCompletion,
  type DraftCharacter,
  type DraftFeasibilityInput,
  type DraftCompletionCounts,
} from '@/utils/drafting/draftFeasibility.ts';
import type { DraftSetupMode } from '@/utils/drafting/draftRules.ts';

export const DraftPresentationMode = {
  Open: 'open',
  SecretSingleType: 'secret-single-type',
  SecretTwoTypes: 'secret-two-types',
} as const;
export type DraftPresentationMode =
  (typeof DraftPresentationMode)[keyof typeof DraftPresentationMode];

export type DraftTypeMultipliers = Readonly<Partial<Record<DraftCharacter['type'], number>>>;

export function getDefaultDraftTypeMultipliers(setupMode: DraftSetupMode): DraftTypeMultipliers {
  return { Townsfolk: setupMode === 'legion' ? 3 : 1, Outsider: 1, Minion: 1, Demon: 1 };
}

export interface DraftOffer {
  offeredCharacterIds: string[];
  mulliganCharacterId: string | null;
  rolledCharacterTypes: DraftCharacter['type'][];
}

export interface DraftPick {
  playerIndex: number;
  characterId: string;
  resolution: 'choice' | 'mulligan';
}

export interface DraftSessionConfig {
  playerCount: number;
  scriptCharacters: readonly DraftCharacter[];
  setupMode: DraftSetupMode;
  presentationMode?: DraftPresentationMode;
  plannedCharacterTypes?: DraftCharacter['type'][];
  forcedCharacterId?: string;
  preferredCharacterId?: string;
  randomizePreferredCharacterPosition?: boolean;
  repeatForcedCharacterAcrossOffer?: boolean;
  additionalLegalCandidateIds?: readonly string[];
  excludedCharacterIds?: readonly string[];
  reservedCharacterIds?: readonly string[];
  variableModifierValues?: Readonly<Record<string, number>>;
  characterCopyTargets?: Readonly<Record<string, number>>;
  baseCounts?: Readonly<DraftCompletionCounts>;
  typeMultipliers?: DraftTypeMultipliers;
  legionGoodOutsiderChance?: number;
}

export interface DraftSessionState {
  committedCharacterIds: string[];
  picks: DraftPick[];
  currentOffer: DraftOffer | null;
  legalCandidateIds: string[];
  status: 'drafting' | 'blocked' | 'complete';
  blockedReason?: string;
}

export interface DraftOfferGenerationResult {
  offer: DraftOffer | null;
  legalCandidateIds: string[];
  blockedReason?: string;
}

export type DraftRandomSource = () => number;

const COUNTED_CHARACTER_TYPES = new Set(['Townsfolk', 'Outsider', 'Minion', 'Demon']);

export function toDraftCharacters(characters: readonly CharacterDef[]): DraftCharacter[] {
  return characters
    .filter(
      (
        character,
      ): character is CharacterDef & {
        type: DraftCharacter['type'];
      } => COUNTED_CHARACTER_TYPES.has(character.type),
    )
    .map(({ id, type }) => ({ id, type }));
}

function shuffle<T>(values: readonly T[], random: DraftRandomSource): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.min(index, Math.floor(Math.max(0, random()) * (index + 1)));
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
}

function mixCandidateTypes(
  candidateIds: readonly string[],
  scriptCharacters: readonly DraftCharacter[],
  random: DraftRandomSource,
  typeMultipliers?: DraftTypeMultipliers,
): string[] {
  const typeById = new Map(scriptCharacters.map((character) => [character.id, character.type]));
  const buckets = new Map<DraftCharacter['type'], string[]>();

  for (const id of shuffle(candidateIds, random)) {
    const type = typeById.get(id);
    if (!type) continue;
    const bucket = buckets.get(type) ?? [];
    bucket.push(id);
    buckets.set(type, bucket);
  }

  const typeOrder = shuffle([...buckets.keys()], random);
  const mixed: string[] = [];
  let bucketIndex = 0;
  while (mixed.length < candidateIds.length) {
    const type = typeMultipliers
      ? weightedTypeOrder(
          typeOrder.filter((candidateType) => buckets.get(candidateType)!.length > 0),
          typeMultipliers,
          random,
        )[0]
      : typeOrder[bucketIndex % typeOrder.length];
    const candidate = buckets.get(type)?.shift();
    if (candidate) mixed.push(candidate);
    bucketIndex += 1;
  }
  return mixed;
}

function weightedTypeOrder(
  types: readonly DraftCharacter['type'][],
  multipliers: DraftTypeMultipliers,
  random: DraftRandomSource,
): DraftCharacter['type'][] {
  const remaining = [...types];
  const ordered: DraftCharacter['type'][] = [];
  while (remaining.length > 0) {
    const weights = remaining.map((type) => {
      const weight = multipliers[type] ?? 1;
      return Number.isFinite(weight) && weight > 0 ? weight : 1;
    });
    let target = Math.max(0, random()) * weights.reduce((sum, weight) => sum + weight, 0);
    let index = 0;
    while (index < remaining.length - 1 && target >= weights[index]) {
      target -= weights[index];
      index += 1;
    }
    ordered.push(...remaining.splice(index, 1));
  }
  return ordered;
}

function getLegionGoodPresentationPool(
  candidateIds: readonly string[],
  config: DraftSessionConfig,
  random: DraftRandomSource,
): { candidateIds: string[]; rolledCharacterTypes: DraftCharacter['type'][] } {
  const typeById = new Map(config.scriptCharacters.map(({ id, type }) => [id, type]));
  const townsfolk = shuffle(
    candidateIds.filter((id) => typeById.get(id) === 'Townsfolk'),
    random,
  );
  const outsiders = shuffle(
    candidateIds.filter((id) => typeById.get(id) === 'Outsider'),
    random,
  );
  const baseChance = config.legionGoodOutsiderChance ?? 0;
  const multipliers = config.typeMultipliers ?? getDefaultDraftTypeMultipliers(config.setupMode);
  const outsiderWeight = baseChance * (multipliers.Outsider ?? 1);
  const townsfolkWeight = (1 - baseChance) * ((multipliers.Townsfolk ?? 3) / 3);
  const chance = outsiderWeight / (outsiderWeight + townsfolkWeight);
  const candidates = [...townsfolk];
  if (outsiders.length > 0 && (townsfolk.length === 0 || random() < chance)) {
    const position = Math.min(2, townsfolk.length, Math.floor(Math.max(0, random()) * 3));
    candidates.splice(position, 0, outsiders[0]);
  }
  return {
    candidateIds: candidates,
    rolledCharacterTypes: [...new Set(candidates.map((id) => typeById.get(id)!))],
  };
}

function getPresentationPool(
  candidateIds: readonly string[],
  config: DraftSessionConfig,
  random: DraftRandomSource,
  preferredCharacterId?: string,
): { candidateIds: string[]; rolledCharacterTypes: DraftCharacter['type'][] } {
  const mode = config.presentationMode ?? DraftPresentationMode.Open;
  if (config.legionGoodOutsiderChance !== undefined) {
    return getLegionGoodPresentationPool(candidateIds, config, random);
  }
  if (config.plannedCharacterTypes?.length) {
    const plannedTypes = new Set(config.plannedCharacterTypes);
    const typeById = new Map(
      config.scriptCharacters.map((character) => [character.id, character.type]),
    );
    const mixedCandidates = mixCandidateTypes(
      candidateIds.filter((id) => {
        const type = typeById.get(id);
        return type !== undefined && plannedTypes.has(type);
      }),
      config.scriptCharacters,
      random,
      config.typeMultipliers,
    );
    if (preferredCharacterId) {
      const preferredIndex = mixedCandidates.indexOf(preferredCharacterId);
      if (preferredIndex > 0) {
        mixedCandidates.splice(preferredIndex, 1);
        mixedCandidates.unshift(preferredCharacterId);
      }
    }
    return {
      candidateIds: mixedCandidates,
      rolledCharacterTypes: [...plannedTypes],
    };
  }
  if (mode === DraftPresentationMode.Open) {
    return {
      candidateIds: mixCandidateTypes(
        candidateIds,
        config.scriptCharacters,
        random,
        config.typeMultipliers,
      ),
      rolledCharacterTypes: [],
    };
  }

  const typeById = new Map(
    config.scriptCharacters.map((character) => [character.id, character.type]),
  );
  let feasibleTypes = shuffle(
    [
      ...new Set(
        candidateIds
          .map((id) => typeById.get(id))
          .filter((type): type is DraftCharacter['type'] => type !== undefined),
      ),
    ],
    random,
  );
  if (config.typeMultipliers) {
    feasibleTypes = weightedTypeOrder(feasibleTypes, config.typeMultipliers, random);
  }
  const preferredType = preferredCharacterId ? typeById.get(preferredCharacterId) : undefined;
  if (preferredType) {
    const preferredTypeIndex = feasibleTypes.indexOf(preferredType);
    if (preferredTypeIndex > 0) {
      feasibleTypes.splice(preferredTypeIndex, 1);
      feasibleTypes.unshift(preferredType);
    }
  }
  const typeCount = mode === DraftPresentationMode.SecretSingleType ? 1 : 2;
  const rolledCharacterTypes = feasibleTypes.slice(0, typeCount);
  const allowedTypes = new Set(rolledCharacterTypes);
  const restrictedCandidates = candidateIds.filter((id) => {
    const type = typeById.get(id);
    return type !== undefined && allowedTypes.has(type);
  });

  const mixedCandidates = mixCandidateTypes(
    restrictedCandidates,
    config.scriptCharacters,
    random,
    config.typeMultipliers,
  );
  if (preferredCharacterId) {
    const preferredIndex = mixedCandidates.indexOf(preferredCharacterId);
    if (preferredIndex > 0) {
      mixedCandidates.splice(preferredIndex, 1);
      mixedCandidates.unshift(preferredCharacterId);
    }
  }

  return {
    candidateIds: mixedCandidates,
    rolledCharacterTypes,
  };
}

function toFeasibilityInput(
  config: DraftSessionConfig,
  committedCharacterIds: readonly string[],
): DraftFeasibilityInput {
  return {
    playerCount: config.playerCount,
    scriptCharacters: config.scriptCharacters,
    committedCharacterIds,
    setupMode: config.setupMode,
    variableModifierValues: config.variableModifierValues,
    characterCopyTargets: config.characterCopyTargets,
    baseCounts: config.baseCounts,
  };
}

export function generateDraftOffer(
  config: DraftSessionConfig,
  committedCharacterIds: readonly string[],
  random: DraftRandomSource = Math.random,
): DraftOfferGenerationResult {
  const reservedCharacterIds = config.reservedCharacterIds ?? [];
  const additionalLegalCandidateIds = new Set(config.additionalLegalCandidateIds ?? []);
  const legalCandidateIds = [
    ...new Set([
      ...getLegalDraftCandidates(toFeasibilityInput(config, committedCharacterIds), {
        excludeCharacterIds: config.excludedCharacterIds,
      }),
      ...additionalLegalCandidateIds,
    ]),
  ].filter(
    (candidateId) =>
      additionalLegalCandidateIds.has(candidateId) ||
      reservedCharacterIds.length === 0 ||
      hasLegalDraftCompletion(
        toFeasibilityInput(config, [
          ...committedCharacterIds,
          candidateId,
          ...reservedCharacterIds,
        ]),
      ),
  );

  if (legalCandidateIds.length === 0) {
    return {
      offer: null,
      legalCandidateIds,
      blockedReason: 'No character leaves a legal completion from this draft state.',
    };
  }

  if (config.forcedCharacterId && !legalCandidateIds.includes(config.forcedCharacterId)) {
    return {
      offer: null,
      legalCandidateIds,
      blockedReason: `${config.forcedCharacterId} no longer leaves a legal completion for its reserved draft turn.`,
    };
  }

  const villageIdiotCopies = committedCharacterIds.filter((id) => id === 'villageidiot').length;
  const villageIdiotBias = villageIdiotCopies === 1 ? 0.55 : villageIdiotCopies >= 2 ? 0.75 : 0;
  const preferredCharacterId =
    config.forcedCharacterId ??
    config.preferredCharacterId ??
    (legalCandidateIds.includes('villageidiot') && random() < villageIdiotBias
      ? 'villageidiot'
      : undefined);
  const presentation = getPresentationPool(legalCandidateIds, config, random, preferredCharacterId);
  if (config.forcedCharacterId && !presentation.candidateIds.includes(config.forcedCharacterId)) {
    return {
      offer: null,
      legalCandidateIds,
      blockedReason: `${config.forcedCharacterId} is outside the reserved player's rolled character types.`,
    };
  }
  const forcedOfferCharacterId = config.forcedCharacterId;
  if (forcedOfferCharacterId && config.repeatForcedCharacterAcrossOffer) {
    return {
      offer: {
        offeredCharacterIds: Array.from({ length: 3 }, () => forcedOfferCharacterId),
        mulliganCharacterId: null,
        rolledCharacterTypes: presentation.rolledCharacterTypes,
      },
      legalCandidateIds,
    };
  }
  const presentationCandidateIds =
    preferredCharacterId &&
    (config.presentationMode ?? DraftPresentationMode.Open) === DraftPresentationMode.Open
      ? [
          preferredCharacterId,
          ...presentation.candidateIds.filter((id) => id !== preferredCharacterId),
        ]
      : presentation.candidateIds;
  const optionCount = Math.min(3, presentationCandidateIds.length);
  const offeredCharacterIds = presentationCandidateIds.slice(0, optionCount);
  if (preferredCharacterId && config.randomizePreferredCharacterPosition) {
    const preferredIndex = offeredCharacterIds.indexOf(preferredCharacterId);
    if (preferredIndex >= 0) {
      const targetIndex = Math.min(
        optionCount - 1,
        Math.floor(Math.max(0, random()) * optionCount),
      );
      [offeredCharacterIds[preferredIndex], offeredCharacterIds[targetIndex]] = [
        offeredCharacterIds[targetIndex],
        offeredCharacterIds[preferredIndex],
      ];
    }
  }
  const mulliganCharacterId = presentationCandidateIds[optionCount] ?? null;

  return {
    offer: {
      offeredCharacterIds,
      mulliganCharacterId,
      rolledCharacterTypes: presentation.rolledCharacterTypes,
    },
    legalCandidateIds,
  };
}

function buildSessionState(
  config: DraftSessionConfig,
  committedCharacterIds: string[],
  picks: DraftPick[],
  random: DraftRandomSource,
): DraftSessionState {
  if (committedCharacterIds.length === config.playerCount) {
    return {
      committedCharacterIds,
      picks,
      currentOffer: null,
      legalCandidateIds: [],
      status: 'complete',
    };
  }

  const generated = generateDraftOffer(config, committedCharacterIds, random);
  return {
    committedCharacterIds,
    picks,
    currentOffer: generated.offer,
    legalCandidateIds: generated.legalCandidateIds,
    status: generated.offer ? 'drafting' : 'blocked',
    blockedReason: generated.blockedReason,
  };
}

export function createDraftSession(
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): DraftSessionState {
  return buildSessionState(config, [], [], random);
}

export function resolveDraftPick(
  state: DraftSessionState,
  config: DraftSessionConfig,
  characterId: string,
  resolution: DraftPick['resolution'],
  random: DraftRandomSource = Math.random,
): DraftSessionState {
  const offer = state.currentOffer;
  if (state.status !== 'drafting' || !offer) {
    throw new Error('The draft does not have an active offer.');
  }

  if (resolution === 'mulligan' && offer.mulliganCharacterId === null) {
    throw new Error('This offer does not have a mulligan.');
  }

  const validCharacterIds =
    resolution === 'mulligan' && offer.mulliganCharacterId
      ? [offer.mulliganCharacterId]
      : offer.offeredCharacterIds;
  if (!validCharacterIds.includes(characterId)) {
    throw new Error('The selected character is not valid for this offer.');
  }

  const legalCandidateIds = getLegalDraftCandidates(
    toFeasibilityInput(config, state.committedCharacterIds),
  );
  if (
    !legalCandidateIds.includes(characterId) &&
    !config.additionalLegalCandidateIds?.includes(characterId)
  ) {
    throw new Error('This draft offer is stale. Regenerate it before choosing a character.');
  }

  const committedCharacterIds = [...state.committedCharacterIds, characterId];
  const picks = [
    ...state.picks,
    {
      playerIndex: state.picks.length,
      characterId,
      resolution,
    },
  ];
  return buildSessionState(config, committedCharacterIds, picks, random);
}

export function regenerateDraftOffer(
  state: DraftSessionState,
  config: DraftSessionConfig,
  random: DraftRandomSource = Math.random,
): DraftSessionState {
  if (state.status === 'complete') return state;
  return buildSessionState(config, [...state.committedCharacterIds], [...state.picks], random);
}
