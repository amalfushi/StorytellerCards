import { describe, expect, it, vi } from 'vitest';
import { CharacterType } from '@/types/index.ts';
import { characterMap } from '@/data/characters/index.ts';
import lastWordsScript from '../../../../docs/milestones/46 - a town of last words/A Town of Last Words.json';
import { DraftSetupMode } from '@/utils/drafting/draftRules.ts';
import {
  createGameCharacterDraft,
  forceGameCharacterDraftLunaticOffer,
  getGameCharacterDraftHiddenCharacterRolls,
  isGameCharacterDraftLunaticDemonsForced,
  getHiddenOutsiderRolls,
  getDraftExpectedCharacterCounts,
  maskDraftOfferIdentities,
  regenerateGameCharacterDraftOffer,
  resolveGameCharacterDraft,
  selectGameCharacterDraftPlayer,
  setGameCharacterDraftLunaticDemonsForced,
  upgradeLegacyGameCharacterDraft,
  updateGameCharacterDraftSetup,
} from '@/utils/drafting/gameCharacterDraft.ts';
import { toDraftCharacters, type DraftSessionConfig } from '@/utils/drafting/draftSession.ts';
import type { DraftCharacter } from '@/utils/drafting/draftFeasibility.ts';
import type { CharacterDraftState } from '@/types/index.ts';

const config: DraftSessionConfig = {
  playerCount: 5,
  setupMode: DraftSetupMode.Standard,
  scriptCharacters: [
    ...Array.from({ length: 6 }, (_, index) => ({
      id: `t${index}`,
      type: CharacterType.Townsfolk,
    })),
    { id: 'o1', type: CharacterType.Outsider },
    { id: 'm1', type: CharacterType.Minion },
    { id: 'm2', type: CharacterType.Minion },
    { id: 'd1', type: CharacterType.Demon },
    { id: 'd2', type: CharacterType.Demon },
  ],
};

function completeDraft(configToComplete: DraftSessionConfig): CharacterDraftState {
  const playerIds = Array.from(
    { length: configToComplete.playerCount },
    (_, index) => `p${index + 1}`,
  );
  let state = createGameCharacterDraft(playerIds, configToComplete, () => 0.37);
  while (state.status === 'drafting') {
    const playerId = state.playerOrder.find(
      (candidateId) =>
        !state.entries.some(
          (entry) => entry.playerId === candidateId && entry.actualCharacterId !== undefined,
        ),
    );
    if (!playerId) throw new Error('Expected an unresolved player.');
    state = selectGameCharacterDraftPlayer(state, configToComplete, playerId, () => 0.37);
    const entry = state.entries.find((candidate) => candidate.playerId === playerId);
    if (!entry) throw new Error('Expected an active draft entry.');
    state = resolveGameCharacterDraft(
      state,
      configToComplete,
      entry.offer.offeredCharacterIds[0],
      'choice',
      () => 0.37,
    );
  }
  return state;
}

function exceptionalConfig(
  setupMode: DraftSetupMode,
  exceptionalCharacter: DraftCharacter,
): DraftSessionConfig {
  return {
    playerCount: 7,
    setupMode,
    scriptCharacters: [
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `town${index}`,
        type: CharacterType.Townsfolk,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `outsider${index}`,
        type: CharacterType.Outsider,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `minion${index}`,
        type: CharacterType.Minion,
      })),
      ...Array.from({ length: 3 }, (_, index) => ({
        id: `demon${index}`,
        type: CharacterType.Demon,
      })),
      exceptionalCharacter,
    ],
  };
}

function lleechAndLegionConfig(): DraftSessionConfig {
  const base = exceptionalConfig(DraftSetupMode.Standard, {
    id: 'legion',
    type: CharacterType.Demon,
  });
  return {
    ...base,
    playerCount: 10,
    presentationMode: 'secret-two-types',
    scriptCharacters: [
      ...base.scriptCharacters.filter((character) => character.type !== CharacterType.Demon),
      { id: 'lleech', type: CharacterType.Demon },
      { id: 'legion', type: CharacterType.Demon },
    ],
  };
}

function marionetteRollConfig(): DraftSessionConfig {
  return {
    playerCount: 10,
    setupMode: DraftSetupMode.Standard,
    presentationMode: 'secret-two-types',
    scriptCharacters: [
      ...Array.from({ length: 13 }, (_, index) => ({
        id: `town${index}`,
        type: CharacterType.Townsfolk,
      })),
      { id: 'drunk', type: CharacterType.Outsider },
      { id: 'outsider1', type: CharacterType.Outsider },
      { id: 'baron', type: CharacterType.Minion },
      { id: 'cerenovus', type: CharacterType.Minion },
      { id: 'scarletwoman', type: CharacterType.Minion },
      { id: 'marionette', type: CharacterType.Minion },
      { id: 'imp', type: CharacterType.Demon },
      { id: 'fanggu', type: CharacterType.Demon },
      { id: 'nodashii', type: CharacterType.Demon },
    ],
  };
}

function openMarionetteRollConfig(): DraftSessionConfig {
  return {
    ...marionetteRollConfig(),
    presentationMode: 'open',
  };
}

function outsiderHiddenRollConfig(playerCount = 12): DraftSessionConfig {
  return {
    playerCount,
    setupMode: DraftSetupMode.Standard,
    presentationMode: 'secret-two-types',
    scriptCharacters: [
      ...Array.from({ length: 13 }, (_, index) => ({
        id: `town${index}`,
        type: CharacterType.Townsfolk,
      })),
      { id: 'butler', type: CharacterType.Outsider },
      { id: 'recluse', type: CharacterType.Outsider },
      { id: 'saint', type: CharacterType.Outsider },
      { id: 'drunk', type: CharacterType.Outsider },
      { id: 'lunatic', type: CharacterType.Outsider },
      { id: 'baron', type: CharacterType.Minion },
      { id: 'poisoner', type: CharacterType.Minion },
      { id: 'scarletwoman', type: CharacterType.Minion },
      { id: 'imp', type: CharacterType.Demon },
      { id: 'fanggu', type: CharacterType.Demon },
      { id: 'nodashii', type: CharacterType.Demon },
      { id: 'vortox', type: CharacterType.Demon },
    ],
  };
}

function troubleBrewingHiddenRollConfig(): DraftSessionConfig {
  const rollConfig = outsiderHiddenRollConfig();
  return {
    ...rollConfig,
    scriptCharacters: rollConfig.scriptCharacters.filter((character) => character.id !== 'lunatic'),
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function lastWordsConfig(): DraftSessionConfig {
  const characters = lastWordsScript.flatMap((id) => {
    const character = typeof id === 'string' ? characterMap.get(id) : undefined;
    return character ? [character] : [];
  });
  return {
    playerCount: 8,
    setupMode: DraftSetupMode.Standard,
    presentationMode: 'secret-two-types',
    scriptCharacters: toDraftCharacters(characters),
  };
}

function createDraftWithHiddenOutsider(
  rollConfig: DraftSessionConfig,
  hiddenCharacterId: 'drunk' | 'lunatic',
): CharacterDraftState {
  const playerIds = Array.from({ length: rollConfig.playerCount }, (_, index) => `p${index + 1}`);
  for (let seed = 1; seed <= 1_000; seed += 1) {
    const state = createGameCharacterDraft(playerIds, rollConfig, seededRandom(seed));
    if (getHiddenOutsiderRolls(state).some((roll) => roll.characterId === hiddenCharacterId)) {
      return state;
    }
  }
  throw new Error(`Could not produce a ${hiddenCharacterId} reservation.`);
}

function regenerateUntilLunatic(
  state: CharacterDraftState,
  rollConfig: DraftSessionConfig,
): CharacterDraftState {
  for (let seed = 1; seed <= 100; seed += 1) {
    const next = regenerateGameCharacterDraftOffer(state, rollConfig, seededRandom(seed));
    const offer = next.entries.find(({ playerId }) => playerId === next.activePlayerId)?.offer;
    if (Object.values(offer?.actualCharacterIdsByOfferedId ?? {}).includes('lunatic')) return next;
  }
  throw new Error('Regeneration never offered an eligible Lunatic.');
}

describe('gameCharacterDraft', () => {
  it('reconciles twelve-player Legion targets after two Townsfolk and a nudged Outsider pick', () => {
    const rollConfig = { ...lastWordsConfig(), playerCount: 12, setupMode: DraftSetupMode.Legion };
    const playerIds = Array.from({ length: 12 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(playerIds, rollConfig, seededRandom(42));
    for (let index = 0; index < 3; index += 1) {
      const playerId = playerIds.find(
        (id) =>
          !state.entries.some((entry) => entry.playerId === id && entry.actualCharacterId) &&
          state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
      )!;
      state = selectGameCharacterDraftPlayer(state, rollConfig, playerId, seededRandom(42));
      if (index === 2) {
        state = regenerateGameCharacterDraftOffer(
          state,
          { ...rollConfig, typeMultipliers: { Townsfolk: 0.5, Outsider: 3 } },
          () => 0,
        );
      }
      const offer = state.entries.find((entry) => entry.playerId === playerId)!.offer;
      const expectedType = index === 2 ? CharacterType.Outsider : CharacterType.Townsfolk;
      const choice = offer.offeredCharacterIds.find((id) => {
        const actualId = offer.actualCharacterIdsByOfferedId?.[id] ?? id;
        return (
          rollConfig.scriptCharacters.find((character) => character.id === actualId)?.type ===
          expectedType
        );
      });
      expect(choice).toBeDefined();
      if (offer.mulliganCharacterId) {
        const actualId =
          offer.actualCharacterIdsByOfferedId?.[offer.mulliganCharacterId] ??
          offer.mulliganCharacterId;
        expect(
          rollConfig.scriptCharacters.find((character) => character.id === actualId)?.type,
        ).toBe(CharacterType.Townsfolk);
      }
      state = resolveGameCharacterDraft(state, rollConfig, choice!, 'choice', seededRandom(42));
    }
    expect(getDraftExpectedCharacterCounts(state, 12, rollConfig.scriptCharacters)).toMatchObject({
      townsfolk: 2,
      outsiders: 1,
      minions: 0,
      demons: 9,
      total: 12,
    });
    expect(upgradeLegacyGameCharacterDraft(state, rollConfig, seededRandom(42))).toBe(state);
    while (state.status === 'drafting') {
      const playerId = playerIds.find(
        (id) => !state.entries.some((entry) => entry.playerId === id && entry.actualCharacterId),
      )!;
      state = selectGameCharacterDraftPlayer(state, rollConfig, playerId, seededRandom(42));
      expect(state.status).toBe('drafting');
      state = resolveGameCharacterDraft(state, rollConfig, 'legion', 'choice', seededRandom(42));
    }
    expect(state.status).toBe('complete');
    expect(state.entries.filter((entry) => entry.actualCharacterId === 'legion')).toHaveLength(9);
  });

  it('persists custom Legion counts across reload and completes with four good players', () => {
    const rollConfig = {
      ...lastWordsConfig(),
      playerCount: 12,
      setupMode: DraftSetupMode.Legion,
      baseCounts: { Townsfolk: 3, Outsider: 1, Minion: 0, Demon: 8 },
    };
    const playerIds = Array.from({ length: 12 }, (_, index) => `p${index + 1}`);
    let state: CharacterDraftState = JSON.parse(
      JSON.stringify(createGameCharacterDraft(playerIds, rollConfig, seededRandom(42))),
    );
    expect(state.baseCounts).toEqual(rollConfig.baseCounts);
    expect(getDraftExpectedCharacterCounts(state, 12, rollConfig.scriptCharacters)).toMatchObject({
      townsfolk: 3,
      outsiders: 1,
      demons: 8,
    });
    const goodPlayerIds = playerIds.filter(
      (id) => state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    );
    expect(goodPlayerIds).toHaveLength(4);
    for (const playerId of [
      ...goodPlayerIds,
      ...playerIds.filter((id) => !goodPlayerIds.includes(id)),
    ]) {
      state = selectGameCharacterDraftPlayer(
        state,
        { ...rollConfig, baseCounts: undefined },
        playerId,
        seededRandom(42),
      );
      expect(state.status, state.blockedReason).toBe('drafting');
      const offer = state.entries.find((entry) => entry.playerId === playerId)!.offer;
      state = resolveGameCharacterDraft(
        state,
        { ...rollConfig, baseCounts: undefined },
        offer.offeredCharacterIds[0],
        'choice',
        seededRandom(42),
      );
    }
    expect(state.status).toBe('complete');
    expect(state.entries.filter((entry) => entry.actualCharacterId === 'legion')).toHaveLength(8);
  });

  it('applies custom counts mid-draft and invalidates previews without losing committed choices', () => {
    const rollConfig = { ...lastWordsConfig(), playerCount: 12, setupMode: DraftSetupMode.Legion };
    const playerIds = Array.from({ length: 12 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(playerIds, rollConfig, seededRandom(42));
    const goodId = playerIds.find(
      (id) => state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    )!;
    state = selectGameCharacterDraftPlayer(state, rollConfig, goodId, seededRandom(42));
    const choice = state.entries[0].offer.offeredCharacterIds[0];
    state = resolveGameCharacterDraft(state, rollConfig, choice, 'choice', seededRandom(42));
    const nextId = playerIds.find((id) => id !== goodId)!;
    state = selectGameCharacterDraftPlayer(state, rollConfig, nextId, seededRandom(42));
    const changed = updateGameCharacterDraftSetup(
      state,
      rollConfig,
      {
        baseCounts: { Townsfolk: 3, Outsider: 1, Minion: 0, Demon: 8 },
      },
      seededRandom(42),
    );
    expect(changed.activePlayerId).toBeUndefined();
    expect(changed.entries).toHaveLength(1);
    expect(changed.entries[0].actualCharacterId).toBe(choice);
    expect(
      Object.values(changed.plannedCharacterTypes!).filter(
        (types) => types?.[0] === CharacterType.Demon,
      ),
    ).toHaveLength(8);
    expect(
      updateGameCharacterDraftSetup(changed, rollConfig, { baseCounts: null }, seededRandom(42))
        .baseCounts,
    ).toBeUndefined();
  });

  it('completes a custom Standard draft with more Minions than the normal distribution', () => {
    const rollConfig = {
      ...config,
      baseCounts: { Townsfolk: 2, Outsider: 0, Minion: 2, Demon: 1 },
    };
    const completed = completeDraft(rollConfig);
    expect(completed.status).toBe('complete');
    expect(
      completed.entries.filter(
        (entry) =>
          config.scriptCharacters.find(({ id }) => id === entry.actualCharacterId)?.type ===
          CharacterType.Minion,
      ),
    ).toHaveLength(2);
  });

  it('rejects count edits incompatible with committed characters without changing the draft', () => {
    const completed = completeDraft(config);
    expect(() =>
      updateGameCharacterDraftSetup(completed, config, {
        baseCounts: { Townsfolk: 0, Outsider: 3, Minion: 1, Demon: 1 },
      }),
    ).toThrow('selected and reserved characters');
    expect(completed.status).toBe('complete');
    expect(completed.baseCounts).toBeUndefined();
  });

  it('updates standard expected counts when a valid pick needs a future count modifier', () => {
    const rollConfig = {
      ...outsiderHiddenRollConfig(8),
      scriptCharacters: outsiderHiddenRollConfig(8).scriptCharacters.filter(
        ({ id }) => !['fanggu', 'godfather', 'drunk', 'lunatic'].includes(id),
      ),
    };
    const playerIds = Array.from({ length: 8 }, (_, index) => `p${index + 1}`);
    const state = createGameCharacterDraft(playerIds, rollConfig, seededRandom(42));
    const resolved: CharacterDraftState = {
      ...state,
      entries: ['butler', 'recluse'].map((id, index) => ({
        playerId: playerIds[index],
        offer: {
          offeredCharacterIds: [id],
          mulliganCharacterId: null,
          rolledCharacterTypes: [],
          legalCandidateCount: 1,
        },
        selectedCharacterId: id,
        actualCharacterId: id,
        apparentCharacterId: id,
        resolution: 'choice',
      })),
    };
    expect(getDraftExpectedCharacterCounts(resolved, 8, rollConfig.scriptCharacters)).toMatchObject(
      { townsfolk: 3, outsiders: 3, minions: 1, demons: 1 },
    );
  });

  it('lets the actual M46 script draft its reserved Lunatic before the early Legion decision', () => {
    const rollConfig = lastWordsConfig();
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const reservedId = getHiddenOutsiderRolls(created).find(
      ({ characterId }) => characterId === 'lunatic',
    )!.playerId;
    const selected = selectGameCharacterDraftPlayer(
      created,
      rollConfig,
      reservedId,
      seededRandom(42),
    );
    expect(selected.status, selected.blockedReason).toBe('drafting');
    const offer = selected.entries.find(({ playerId }) => playerId === reservedId)!.offer;
    expect(new Set(Object.values(offer.actualCharacterIdsByOfferedId ?? {}))).toEqual(
      new Set(['lunatic']),
    );
    const resolved = resolveGameCharacterDraft(
      selected,
      rollConfig,
      offer.offeredCharacterIds[0],
      'choice',
      seededRandom(42),
    );
    expect(resolved.entries[0].actualCharacterId).toBe('lunatic');
  });

  it('keeps a normal Standard Lunatic pre-roll mixed until the Storyteller explicitly forces it', () => {
    const rollConfig = lastWordsConfig();
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const reservedId = getHiddenOutsiderRolls(created).find(
      ({ characterId }) => characterId === 'lunatic',
    )!.playerId;
    const selected = selectGameCharacterDraftPlayer(
      created,
      rollConfig,
      reservedId,
      seededRandom(42),
    );
    const offer = selected.entries.find(({ playerId }) => playerId === reservedId)!.offer;
    expect(offer.offeredCharacterIds).toHaveLength(3);
    const mapping = offer.actualCharacterIdsByOfferedId ?? {};
    expect(Object.values(mapping)).toEqual(['lunatic']);
    const ordinaryChoice = offer.offeredCharacterIds.find((id) => !mapping[id]);
    expect(ordinaryChoice).toBeDefined();
    const ordinaryPick = resolveGameCharacterDraft(
      selected,
      rollConfig,
      ordinaryChoice!,
      'choice',
      seededRandom(43),
    );
    expect(ordinaryPick.entries[0].actualCharacterId).toBe(ordinaryChoice);
    expect(ordinaryPick.outsiderCharacterRolls).toEqual(created.outsiderCharacterRolls);

    const otherPlayerId = created.playerOrder.find((id) => id !== reservedId)!;
    const navigated = selectGameCharacterDraftPlayer(
      selected,
      rollConfig,
      otherPlayerId,
      seededRandom(43),
    );
    const restored = upgradeLegacyGameCharacterDraft(
      JSON.parse(JSON.stringify(navigated)),
      rollConfig,
      seededRandom(44),
    );
    const returned = selectGameCharacterDraftPlayer(
      restored,
      rollConfig,
      reservedId,
      seededRandom(45),
    );
    expect(returned.entries.find(({ playerId }) => playerId === reservedId)!.offer).toEqual(offer);
    const forced = forceGameCharacterDraftLunaticOffer(returned, rollConfig, seededRandom(46));
    const forcedOffer = forced.entries.find(({ playerId }) => playerId === reservedId)!.offer;
    expect(forcedOffer.offeredCharacterIds).toHaveLength(3);
    expect(Object.values(forcedOffer.actualCharacterIdsByOfferedId ?? {})).toHaveLength(4);
    expect(new Set(Object.values(forcedOffer.actualCharacterIdsByOfferedId ?? {}))).toEqual(
      new Set(['lunatic']),
    );
    expect(forced.outsiderCharacterRolls).toEqual(created.outsiderCharacterRolls);
  });

  it.each([undefined, { Outsider: 3 }])(
    'can regenerate a Lunatic before one was offered, with multipliers %j',
    (typeMultipliers) => {
      const rollConfig = { ...lastWordsConfig(), typeMultipliers };
      const players = Array.from({ length: 8 }, (_, index) => `p${index + 1}`);
      let state = createGameCharacterDraft(players, rollConfig, () => 0);
      expect(getHiddenOutsiderRolls(state)).toEqual([]);
      state = selectGameCharacterDraftPlayer(state, rollConfig, 'p2', seededRandom(42));
      const otherOffer = state.entries[0].offer;
      state = selectGameCharacterDraftPlayer(state, rollConfig, 'p1', seededRandom(43));

      const next = regenerateUntilLunatic(state, rollConfig);
      expect(next.status).toBe('drafting');
      expect(getHiddenOutsiderRolls(next)).toEqual([{ playerId: 'p1', characterId: 'lunatic' }]);
      expect(next.entries.find(({ playerId }) => playerId === 'p2')!.offer).toEqual(otherOffer);
      const offer = next.entries.find(({ playerId }) => playerId === 'p1')!.offer;
      expect(Object.values(offer.actualCharacterIdsByOfferedId ?? {})).toEqual(['lunatic']);
      const restored = upgradeLegacyGameCharacterDraft(
        JSON.parse(JSON.stringify(next)),
        rollConfig,
        seededRandom(44),
      );
      const away = selectGameCharacterDraftPlayer(restored, rollConfig, 'p2', seededRandom(45));
      const returned = selectGameCharacterDraftPlayer(away, rollConfig, 'p1', seededRandom(46));
      expect(returned.entries.find(({ playerId }) => playerId === 'p1')!.offer).toEqual(offer);
      expect(returned.outsiderCharacterRolls).toEqual(next.outsiderCharacterRolls);
      const regenerated = regenerateGameCharacterDraftOffer(returned, rollConfig, seededRandom(47));
      expect(regenerated.status, regenerated.blockedReason).toBe('drafting');
      expect(
        regenerated.entries.find(({ playerId }) => playerId === 'p1')!.offer.offeredCharacterIds
          .length,
      ).toBeGreaterThan(0);
    },
  );

  it('can regenerate a Lunatic for another player after its previous offer was declined', () => {
    const rollConfig = lastWordsConfig();
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const reservedId = getHiddenOutsiderRolls(created)[0].playerId;
    const selected = selectGameCharacterDraftPlayer(
      {
        ...created,
        plannedCharacterTypes: {
          ...created.plannedCharacterTypes,
          [reservedId]: [CharacterType.Outsider, CharacterType.Townsfolk],
        },
      },
      rollConfig,
      reservedId,
      seededRandom(42),
    );
    const offer = selected.entries[0].offer;
    const townsfolk = offer.offeredCharacterIds.find(
      (id) => characterMap.get(id)?.type === CharacterType.Townsfolk,
    )!;
    expect(townsfolk).toBeDefined();
    const declined = resolveGameCharacterDraft(
      selected,
      rollConfig,
      townsfolk,
      'choice',
      seededRandom(43),
    );
    const nextPlayer = created.playerOrder.find((id) => id !== reservedId)!;
    const active = selectGameCharacterDraftPlayer(
      declined,
      rollConfig,
      nextPlayer,
      seededRandom(44),
    );
    const next = regenerateUntilLunatic(active, rollConfig);
    expect(next.entries.find(({ playerId }) => playerId === reservedId)).toEqual(
      declined.entries[0],
    );
    expect(getHiddenOutsiderRolls(next)).toEqual([
      { playerId: nextPlayer, characterId: 'lunatic' },
    ]);
    const forced = forceGameCharacterDraftLunaticOffer(next, rollConfig, seededRandom(45));
    const forcedOffer = forced.entries.find(({ playerId }) => playerId === nextPlayer)!.offer;
    expect(forcedOffer.offeredCharacterIds).toHaveLength(3);
    expect(Object.values(forcedOffer.actualCharacterIdsByOfferedId ?? {})).toEqual([
      'lunatic',
      'lunatic',
      'lunatic',
      'lunatic',
    ]);
  });

  it.each(['secret-single-type', 'secret-two-types'] as const)(
    'can move an unseen Lunatic reservation without stranding its original player in %s',
    (presentationMode) => {
      const rollConfig: DraftSessionConfig = {
        ...lastWordsConfig(),
        presentationMode,
        scriptCharacters: lastWordsConfig().scriptCharacters.filter(
          ({ id, type }) =>
            id !== 'godfather' &&
            id !== 'legion' &&
            (type !== CharacterType.Outsider || id === 'lunatic'),
        ),
      };
      const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
      const reservedId = getHiddenOutsiderRolls(created)[0].playerId;
      const nextPlayer = created.playerOrder.find(
        (id) => created.plannedCharacterTypes?.[id]?.[0] === CharacterType.Townsfolk,
      )!;
      const active = selectGameCharacterDraftPlayer(
        created,
        rollConfig,
        nextPlayer,
        seededRandom(42),
      );
      const next = regenerateUntilLunatic(active, rollConfig);
      expect(getHiddenOutsiderRolls(next)).toEqual([
        { playerId: nextPlayer, characterId: 'lunatic' },
      ]);
      expect(next.entries.some(({ playerId }) => playerId === reservedId)).toBe(false);
      const originalPlayer = selectGameCharacterDraftPlayer(
        next,
        rollConfig,
        reservedId,
        seededRandom(43),
      );
      expect(originalPlayer.status, originalPlayer.blockedReason).toBe('drafting');
      expect(
        originalPlayer.entries.find(({ playerId }) => playerId === reservedId)!.offer
          .offeredCharacterIds.length,
      ).toBeGreaterThan(0);
      expect(originalPlayer.plannedCharacterTypes?.[reservedId]?.[0]).toBe(CharacterType.Townsfolk);
    },
  );

  it.each(['pending', 'committed'] as const)(
    'keeps Lunatic unique when another player has it %s',
    (status) => {
      const rollConfig = lastWordsConfig();
      const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
      const reservedId = getHiddenOutsiderRolls(created)[0].playerId;
      let state = selectGameCharacterDraftPlayer(created, rollConfig, reservedId, seededRandom(42));
      if (status === 'committed') {
        state = resolveGameCharacterDraft(
          state,
          rollConfig,
          state.entries[0].offer.offeredCharacterIds[0],
          'choice',
          seededRandom(43),
        );
      }
      const reservedEntry = state.entries[0];
      const nextPlayer = created.playerOrder.find((id) => id !== reservedId)!;
      state = selectGameCharacterDraftPlayer(state, rollConfig, nextPlayer, seededRandom(44));
      if (status === 'pending') {
        const moved = regenerateUntilLunatic(state, rollConfig);
        expect(getHiddenOutsiderRolls(moved)).toEqual([
          { playerId: nextPlayer, characterId: 'lunatic' },
        ]);
        expect(moved.entries.find(({ playerId }) => playerId === reservedId)).toBeUndefined();
        const returned = selectGameCharacterDraftPlayer(
          moved,
          rollConfig,
          reservedId,
          seededRandom(45),
        );
        expect(
          returned.entries.find(({ playerId }) => playerId === reservedId)!.offer
            .offeredCharacterIds.length,
        ).toBeGreaterThan(0);
        expect(
          Object.values(
            returned.entries.find(({ playerId }) => playerId === reservedId)!.offer
              .actualCharacterIdsByOfferedId ?? {},
          ),
        ).not.toContain('lunatic');
        return;
      }
      for (let seed = 1; seed <= 20; seed += 1) {
        const next = regenerateGameCharacterDraftOffer(
          state,
          { ...rollConfig, typeMultipliers: { Outsider: 3 } },
          seededRandom(seed),
        );
        expect(next.status, next.blockedReason).toBe('drafting');
        const offer = next.entries.find(({ playerId }) => playerId === nextPlayer)!.offer;
        expect(Object.values(offer.actualCharacterIdsByOfferedId ?? {})).not.toContain('lunatic');
        expect(next.entries.find(({ playerId }) => playerId === reservedId)).toEqual(reservedEntry);
      }
    },
  );

  it('does not regenerate Lunatic when no legal Outsider slot remains', () => {
    const rollConfig: DraftSessionConfig = {
      ...lastWordsConfig(),
      playerCount: 7,
      scriptCharacters: lastWordsConfig().scriptCharacters.filter(({ id }) => id !== 'godfather'),
    };
    const players = Array.from({ length: 7 }, (_, index) => `p${index + 1}`);
    const created = createGameCharacterDraft(players, rollConfig, seededRandom(42));
    const active = selectGameCharacterDraftPlayer(created, rollConfig, 'p1', seededRandom(43));
    for (let seed = 1; seed <= 20; seed += 1) {
      const next = regenerateGameCharacterDraftOffer(
        active,
        { ...rollConfig, typeMultipliers: { Outsider: 3 } },
        seededRandom(seed),
      );
      expect(next.status, next.blockedReason).toBe('drafting');
      expect(
        Object.values(next.entries[0].offer.actualCharacterIdsByOfferedId ?? {}),
      ).not.toContain('lunatic');
    }
  });

  it('gives the last player all three legal Demons on the actual M46 script', () => {
    const config = lastWordsConfig();
    const players = Array.from({ length: 8 }, (_, index) => `p${index + 1}`);
    const committed = ['steward', 'noble', 'empath', 'sailor', 'fool', 'saint', 'assassin'];
    const state: CharacterDraftState = {
      ...createGameCharacterDraft(players, config, seededRandom(42)),
      currentPlayerIndex: 7,
      plannedCharacterTypes: { p8: [CharacterType.Demon] },
      outsiderCharacterRolls: [{ playerId: 'p6', characterId: 'saint' }],
      legionEliminated: true,
      entries: committed.map((id, index) => ({
        playerId: players[index],
        offer: {
          offeredCharacterIds: [id],
          mulliganCharacterId: null,
          rolledCharacterTypes: [],
          legalCandidateCount: 1,
        },
        selectedCharacterId: id,
        actualCharacterId: id,
        apparentCharacterId: id,
        resolution: 'choice',
      })),
    };
    const selected = selectGameCharacterDraftPlayer(state, config, 'p8', seededRandom(42));
    expect(selected.status, selected.blockedReason).toBe('drafting');
    const offer = selected.entries.find(({ playerId }) => playerId === 'p8')!.offer;
    expect(new Set(offer.offeredCharacterIds)).toEqual(new Set(['pukka', 'po', 'riot']));
    expect(offer.mulliganCharacterId).toBeNull();
  });
  it('resets legacy offers before initializing controlled hidden-character rolls', () => {
    const rollConfig = marionetteRollConfig();
    const legacyState: CharacterDraftState = {
      status: 'drafting',
      setupMode: DraftSetupMode.Standard,
      presentationMode: 'open',
      playerOrder: Array.from({ length: rollConfig.playerCount }, (_, index) => `p${index + 1}`),
      currentPlayerIndex: 0,
      activePlayerId: 'p2',
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['t1', 't2', 't3'],
            mulliganCharacterId: 't4',
            rolledCharacterTypes: [CharacterType.Townsfolk],
            legalCandidateCount: 4,
            actualCharacterIdsByOfferedId: {
              t1: 'marionette',
              t2: 'marionette',
              t3: 'marionette',
              t4: 'marionette',
            },
          },
        },
        {
          playerId: 'p2',
          offer: {
            offeredCharacterIds: ['t2', 't3', 't4'],
            mulliganCharacterId: 't5',
            rolledCharacterTypes: [CharacterType.Townsfolk],
            legalCandidateCount: 4,
            actualCharacterIdsByOfferedId: {
              t2: 'marionette',
              t3: 'marionette',
              t4: 'marionette',
              t5: 'marionette',
            },
          },
        },
      ],
      revision: 7,
    };

    const upgraded = upgradeLegacyGameCharacterDraft(legacyState, rollConfig, () => 0);

    expect(upgraded.revision).toBe(8);
    expect(upgraded.entries).toEqual([]);
    expect(upgraded.activePlayerId).toBeUndefined();
    expect(upgraded.plannedCharacterTypes).toBeDefined();
    expect(upgraded.marionetteRoll).toBeDefined();
  });

  it('leaves current controlled drafts unchanged', () => {
    const rollConfig = marionetteRollConfig();
    const current = createGameCharacterDraft(
      Array.from({ length: rollConfig.playerCount }, (_, index) => `p${index + 1}`),
      rollConfig,
      () => 0,
    );

    expect(upgradeLegacyGameCharacterDraft(current, rollConfig, () => 0.9)).toBe(current);
  });

  it('extends a legacy single Outsider roll to cover every existing Outsider slot', () => {
    const rollConfig = outsiderHiddenRollConfig();
    const current = createGameCharacterDraft(
      Array.from({ length: rollConfig.playerCount }, (_, index) => `p${index + 1}`),
      rollConfig,
      seededRandom(1),
    );
    const legacyRoll = current.outsiderCharacterRolls?.[0];
    if (!legacyRoll) throw new Error('Expected an initial Outsider roll.');
    const legacyState: CharacterDraftState = {
      ...current,
      outsiderCharacterRolls: undefined,
      outsiderHiddenRoll: legacyRoll,
    };

    const upgraded = upgradeLegacyGameCharacterDraft(legacyState, rollConfig, seededRandom(2));

    expect(upgraded.outsiderHiddenRoll).toBeUndefined();
    expect(upgraded.outsiderCharacterRolls).toHaveLength(2);
    expect(upgraded.outsiderCharacterRolls?.[0]).toEqual(legacyRoll);
  });

  it('regenerates an empty blocked draft when the current character pool is feasible', () => {
    const current = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], config, () => 0);
    const staleBlocked = {
      ...current,
      status: 'blocked' as const,
      blockedReason: 'No character leaves a legal completion from this draft state.',
      revision: 4,
    };

    const upgraded = upgradeLegacyGameCharacterDraft(staleBlocked, config, () => 0);

    expect(upgraded.status).toBe('drafting');
    expect(upgraded.blockedReason).toBeUndefined();
    expect(upgraded.revision).toBe(5);
  });

  it('starts with every player available for Storyteller-selected drafting', () => {
    const state = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], config, () => 0);

    expect(state.playerOrder).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(state.entries).toEqual([]);
    expect(state.activePlayerId).toBeUndefined();

    const selected = selectGameCharacterDraftPlayer(state, config, 'p3', () => 0);
    expect(selected.activePlayerId).toBe('p3');
    expect(selected.entries[0].playerId).toBe('p3');
    expect(selected.entries[0].offer.legalCandidateCount).toBeGreaterThan(0);
  });

  it('preserves previews and hidden reservations when navigating player pills', () => {
    const rollConfig = outsiderHiddenRollConfig();
    let state = createDraftWithHiddenOutsider(rollConfig, 'drunk');
    const drunkRoll = getHiddenOutsiderRolls(state).find((roll) => roll.characterId === 'drunk');
    if (!drunkRoll) throw new Error('Expected a reserved Drunk player.');
    const ordinaryPlayerIds = state.playerOrder.filter(
      (playerId) => playerId !== drunkRoll.playerId,
    );

    state = selectGameCharacterDraftPlayer(state, rollConfig, ordinaryPlayerIds[0], () => 0.5);
    const resolvedCharacterId = state.entries[0].offer.offeredCharacterIds[0];
    state = resolveGameCharacterDraft(state, rollConfig, resolvedCharacterId, 'choice', () => 0.5);
    const persistedOutsiderRolls = state.outsiderCharacterRolls;

    state = selectGameCharacterDraftPlayer(state, rollConfig, drunkRoll.playerId, () => 0.5);
    const hiddenOffer = state.entries.find((entry) => entry.playerId === drunkRoll.playerId)!.offer;
    expect(
      Object.values(state.entries.at(-1)?.offer.actualCharacterIdsByOfferedId ?? {}),
    ).toContain('drunk');

    state = selectGameCharacterDraftPlayer(state, rollConfig, ordinaryPlayerIds[1], () => 0.5);

    expect(state.outsiderCharacterRolls).toEqual(persistedOutsiderRolls);
    expect(state.entries).toHaveLength(3);
    expect(state.entries[0]).toEqual(
      expect.objectContaining({
        playerId: ordinaryPlayerIds[0],
        actualCharacterId: expect.any(String),
      }),
    );
    expect(state.entries[2].playerId).toBe(ordinaryPlayerIds[1]);
    expect(state.entries[2].actualCharacterId).toBeUndefined();
    expect(Object.values(state.entries[2].offer.actualCharacterIdsByOfferedId ?? {})).not.toContain(
      'drunk',
    );
    const random = vi.fn(() => 0.99);
    state = selectGameCharacterDraftPlayer(state, rollConfig, drunkRoll.playerId, random);
    expect(random).not.toHaveBeenCalled();
    expect(state.entries.find((entry) => entry.playerId === drunkRoll.playerId)!.offer).toEqual(
      hiddenOffer,
    );
    expect(selectGameCharacterDraftPlayer(state, rollConfig, drunkRoll.playerId, random)).toBe(
      state,
    );
  });

  it('preplans the exact remaining type distribution for secret single-type drafts', () => {
    const secretConfig: DraftSessionConfig = {
      ...config,
      presentationMode: 'secret-single-type',
    };
    const state = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], secretConfig, () => 0);
    const plannedTypes = Object.values(state.plannedCharacterTypes ?? {}).flat();

    expect(plannedTypes).toHaveLength(5);
    expect(plannedTypes.filter((type) => type === CharacterType.Townsfolk)).toHaveLength(3);
    expect(plannedTypes.filter((type) => type === CharacterType.Minion)).toHaveLength(1);
    expect(plannedTypes.filter((type) => type === CharacterType.Demon)).toHaveLength(1);
  });

  it('persists one script Minion roll against one primary Minion player', () => {
    const rollConfig = marionetteRollConfig();
    const state = createGameCharacterDraft(
      Array.from({ length: 10 }, (_, index) => `p${index + 1}`),
      rollConfig,
      () => 0.999,
    );

    expect(state.marionetteRoll?.characterId).toBe('marionette');
    expect(state.plannedCharacterTypes?.[state.marionetteRoll!.playerId]?.[0]).toBe(
      CharacterType.Minion,
    );
  });

  it('rolls Marionette at approximately one in four games on a four-Minion script', () => {
    const rollConfig = openMarionetteRollConfig();
    const playerIds = Array.from({ length: 10 }, (_, index) => `p${index + 1}`);
    const gameCount = 200;
    const marionetteGameCount = Array.from({ length: gameCount }, (_, index) =>
      createGameCharacterDraft(playerIds, rollConfig, seededRandom(index + 1)),
    ).filter((state) => state.marionetteRoll?.characterId === 'marionette').length;

    expect(marionetteGameCount).toBeGreaterThanOrEqual(35);
    expect(marionetteGameCount).toBeLessThanOrEqual(65);
  });

  it('preserves the Marionette reservation while other players use open offers', () => {
    const rollConfig = openMarionetteRollConfig();
    const playerIds = Array.from({ length: 10 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(playerIds, rollConfig, () => 0.999);
    const reservedPlayerId = state.marionetteRoll?.playerId;
    expect(state.marionetteRoll?.characterId).toBe('marionette');
    if (!reservedPlayerId) throw new Error('Expected a reserved Marionette player.');

    for (const playerId of playerIds.filter((id) => id !== reservedPlayerId)) {
      state = selectGameCharacterDraftPlayer(state, rollConfig, playerId, () => 0.999);
      const entry = state.entries.find((candidate) => candidate.playerId === playerId);
      if (!entry) {
        throw new Error(
          `Expected an offer for ${playerId}; status=${state.status}, reason=${state.blockedReason}, committed=${state.entries
            .map((candidate) => candidate.actualCharacterId)
            .filter(Boolean)
            .join(',')}, hidden=${JSON.stringify(getHiddenOutsiderRolls(state))}.`,
        );
      }
      expect(entry.offer.rolledCharacterTypes).toEqual([]);
      state = resolveGameCharacterDraft(
        state,
        rollConfig,
        entry.offer.offeredCharacterIds[0],
        'choice',
        () => 0.999,
      );
    }

    state = selectGameCharacterDraftPlayer(state, rollConfig, reservedPlayerId, () => 0.5);
    const reservedEntry = state.entries.find((entry) => entry.playerId === reservedPlayerId);
    expect(Object.values(reservedEntry?.offer.actualCharacterIdsByOfferedId ?? {})).toContain(
      'marionette',
    );
  });

  it('rolls each hidden Outsider at approximately two in five games with two Outsider slots', () => {
    const rollConfig = outsiderHiddenRollConfig();
    const playerIds = Array.from({ length: 12 }, (_, index) => `p${index + 1}`);
    const gameCount = 200;
    const rolls = Array.from({ length: gameCount }, (_, index) =>
      createGameCharacterDraft(playerIds, rollConfig, seededRandom(index + 1)),
    );
    const drunkGameCount = rolls.filter((state) =>
      getHiddenOutsiderRolls(state).some((roll) => roll.characterId === 'drunk'),
    ).length;
    const lunaticGameCount = rolls.filter((state) =>
      getHiddenOutsiderRolls(state).some((roll) => roll.characterId === 'lunatic'),
    ).length;

    expect(drunkGameCount).toBeGreaterThanOrEqual(65);
    expect(drunkGameCount).toBeLessThanOrEqual(95);
    expect(lunaticGameCount).toBeGreaterThanOrEqual(65);
    expect(lunaticGameCount).toBeLessThanOrEqual(95);
    expect(
      rolls.some((state) => {
        const hiddenIds = getHiddenOutsiderRolls(state).map((roll) => roll.characterId);
        return hiddenIds.includes('drunk') && hiddenIds.includes('lunatic');
      }),
    ).toBe(true);
  });

  it('rolls Lunatic near one in four eight-player games with one Outsider slot, without rerolling on navigation', () => {
    const rollConfig = {
      ...outsiderHiddenRollConfig(8),
      scriptCharacters: outsiderHiddenRollConfig(8).scriptCharacters.filter(
        ({ id }) => id !== 'drunk',
      ),
    };
    const players = Array.from({ length: 8 }, (_, index) => `p${index + 1}`);
    let lunaticGames = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      let state = createGameCharacterDraft(players, rollConfig, seededRandom(seed));
      expect(state.outsiderCharacterRolls).toHaveLength(1);
      if (getHiddenOutsiderRolls(state).some(({ characterId }) => characterId === 'lunatic'))
        lunaticGames += 1;
      if (seed <= 10) {
        const reservations = state.outsiderCharacterRolls;
        state = selectGameCharacterDraftPlayer(state, rollConfig, 'p1', seededRandom(seed));
        const offer = state.entries.find(({ playerId }) => playerId === 'p1')!.offer;
        state = selectGameCharacterDraftPlayer(state, rollConfig, 'p2', seededRandom(seed + 100));
        state = selectGameCharacterDraftPlayer(state, rollConfig, 'p1', seededRandom(seed + 200));
        expect(state.entries.find(({ playerId }) => playerId === 'p1')!.offer).toEqual(offer);
        expect(state.outsiderCharacterRolls).toEqual(reservations);
      }
    }
    expect(lunaticGames).toBeGreaterThanOrEqual(80);
    expect(lunaticGames).toBeLessThanOrEqual(120);
  });

  it('gives Legion good players zero, fifteen, then thirty-three percent chances of one Outsider option', () => {
    const legionConfig = exceptionalConfig(DraftSetupMode.Legion, {
      id: 'legion',
      type: CharacterType.Demon,
    });
    legionConfig.playerCount = 10;
    const playerIds = Array.from({ length: 10 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(playerIds, legionConfig, seededRandom(42));
    const typeById = new Map(legionConfig.scriptCharacters.map(({ id, type }) => [id, type]));
    for (const [goodIndex, range] of [
      [0, [0, 0]],
      [1, [40, 80]],
      [2, [105, 155]],
    ] as const) {
      const goodPlayerId = playerIds.find(
        (id) =>
          !state.entries.some((entry) => entry.playerId === id && entry.actualCharacterId) &&
          state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
      )!;
      let outsiderOffers = 0;
      for (let seed = 1; seed <= 400; seed += 1) {
        const selected = selectGameCharacterDraftPlayer(
          state,
          legionConfig,
          goodPlayerId,
          seededRandom(seed),
        );
        const offer = selected.entries.find(({ playerId }) => playerId === goodPlayerId)!.offer;
        expect(offer.offeredCharacterIds).toHaveLength(3);
        const outsiderCount = offer.offeredCharacterIds.filter(
          (id) => typeById.get(id) === CharacterType.Outsider,
        ).length;
        expect(outsiderCount).toBeLessThanOrEqual(1);
        if (outsiderCount) outsiderOffers += 1;
        expect(
          offer.mulliganCharacterId === null ||
            typeById.get(offer.mulliganCharacterId) === CharacterType.Townsfolk,
        ).toBe(true);
      }
      expect(outsiderOffers, `good player ${goodIndex + 1}`).toBeGreaterThanOrEqual(range[0]);
      expect(outsiderOffers, `good player ${goodIndex + 1}`).toBeLessThanOrEqual(range[1]);
      state = selectGameCharacterDraftPlayer(state, legionConfig, goodPlayerId, seededRandom(42));
      const choice = state.entries
        .find(({ playerId }) => playerId === goodPlayerId)!
        .offer.offeredCharacterIds.find((id) => typeById.get(id) === CharacterType.Townsfolk)!;
      state = resolveGameCharacterDraft(state, legionConfig, choice, 'choice', seededRandom(42));
    }
  });

  it('lets multipliers adjust Legion Outsider odds without exceeding one Outsider option', () => {
    const legionConfig = exceptionalConfig(DraftSetupMode.Legion, {
      id: 'legion',
      type: CharacterType.Demon,
    });
    const playerIds = Array.from({ length: 7 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(playerIds, legionConfig, seededRandom(42));
    const firstGood = playerIds.find(
      (id) => state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    )!;
    state = selectGameCharacterDraftPlayer(state, legionConfig, firstGood, seededRandom(42));
    const choice = state.entries[0].offer.offeredCharacterIds[0];
    state = resolveGameCharacterDraft(state, legionConfig, choice, 'choice', seededRandom(42));
    const secondGood = playerIds.find(
      (id) => id !== firstGood && state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    )!;
    state = selectGameCharacterDraftPlayer(state, legionConfig, secondGood, seededRandom(42));
    const counts = [0.5, 3].map((Outsider) => {
      let count = 0;
      for (let seed = 1; seed <= 200; seed += 1) {
        const next = regenerateGameCharacterDraftOffer(
          state,
          { ...legionConfig, typeMultipliers: { Townsfolk: 3, Outsider } },
          seededRandom(seed),
        );
        const offer = next.entries.find(({ playerId }) => playerId === secondGood)!.offer;
        const outsiderCount = offer.offeredCharacterIds.filter((id) =>
          id.startsWith('outsider'),
        ).length;
        expect(outsiderCount).toBeLessThanOrEqual(1);
        count += outsiderCount;
      }
      return count;
    });
    expect(counts[1]).toBeGreaterThan(counts[0] * 2);
  });

  it('falls back to a legal Outsider when a Legion script has no ordinary Townsfolk left', () => {
    const legionConfig: DraftSessionConfig = {
      playerCount: 5,
      setupMode: DraftSetupMode.Legion,
      scriptCharacters: [
        { id: 'legion', type: CharacterType.Demon },
        { id: 'saint', type: CharacterType.Outsider },
        { id: 'recluse', type: CharacterType.Outsider },
      ],
    };
    const state = createGameCharacterDraft(
      ['p1', 'p2', 'p3', 'p4', 'p5'],
      legionConfig,
      seededRandom(42),
    );
    const playerId = state.playerOrder.find(
      (id) => state.plannedCharacterTypes?.[id]?.[0] === CharacterType.Outsider,
    )!;
    const selected = selectGameCharacterDraftPlayer(
      state,
      legionConfig,
      playerId,
      seededRandom(42),
    );
    expect(selected.status).toBe('drafting');
    expect(selected.entries[0].offer.offeredCharacterIds).toHaveLength(1);
  });

  it('rolls the Drunk in approximately half of 12-player Trouble Brewing drafts', () => {
    const rollConfig = troubleBrewingHiddenRollConfig();
    const playerIds = Array.from({ length: 12 }, (_, index) => `p${index + 1}`);
    const gameCount = 200;
    const drunkGameCount = Array.from({ length: gameCount }, (_, index) =>
      createGameCharacterDraft(playerIds, rollConfig, seededRandom(index + 1)),
    ).filter((state) =>
      getHiddenOutsiderRolls(state).some((roll) => roll.characterId === 'drunk'),
    ).length;

    expect(drunkGameCount).toBeGreaterThanOrEqual(80);
    expect(drunkGameCount).toBeLessThanOrEqual(120);
  });

  it.each([['drunk'], ['lunatic']] as const)(
    'includes a rolled %s in the reserved Outsider offer',
    (hiddenId) => {
      const rollConfig = outsiderHiddenRollConfig();
      const created = createDraftWithHiddenOutsider(rollConfig, hiddenId);
      const playerId = getHiddenOutsiderRolls(created).find(
        (roll) => roll.characterId === hiddenId,
      )?.playerId;
      if (!playerId) throw new Error(`Expected a reserved ${hiddenId} player.`);

      const selected = selectGameCharacterDraftPlayer(created, rollConfig, playerId, () => 0.5);
      const entry = selected.entries.find((candidate) => candidate.playerId === playerId);
      const visibleIds = [
        ...(entry?.offer.offeredCharacterIds ?? []),
        entry?.offer.mulliganCharacterId,
      ].filter((characterId): characterId is string => characterId !== null);

      expect(visibleIds).toHaveLength(4);
      const mapping = entry?.offer.actualCharacterIdsByOfferedId ?? {};
      expect(Object.values(mapping)).toEqual(
        Array.from({ length: hiddenId === 'lunatic' ? 1 : 4 }, () => hiddenId),
      );
    },
  );

  it('excludes Drunk and Lunatic when the persisted Outsider roll selects a normal Outsider', () => {
    const rollConfig = outsiderHiddenRollConfig();
    const created = createGameCharacterDraft(
      Array.from({ length: 12 }, (_, index) => `p${index + 1}`),
      rollConfig,
      () => 0,
    );

    expect(getHiddenOutsiderRolls(created)).toEqual([]);
    for (const playerId of created.playerOrder) {
      const selected = selectGameCharacterDraftPlayer(created, rollConfig, playerId, () => 0.37);
      const entry = selected.entries.find((candidate) => candidate.playerId === playerId);
      const hiddenActualIds = Object.values(entry?.offer.actualCharacterIdsByOfferedId ?? {});
      expect(hiddenActualIds).not.toContain('drunk');
      expect(hiddenActualIds).not.toContain('lunatic');
    }
  });

  it('creates the hidden Outsider roll when a setup modifier adds Outsider slots', () => {
    const rollConfig = outsiderHiddenRollConfig(10);
    const playerIds = Array.from({ length: 10 }, (_, index) => `p${index + 1}`);
    const created = createGameCharacterDraft(playerIds, rollConfig, () => 0);
    const stateWithBaron: CharacterDraftState = {
      ...created,
      currentPlayerIndex: 1,
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['baron'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Minion],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'baron',
          actualCharacterId: 'baron',
          apparentCharacterId: 'baron',
          resolution: 'choice',
        },
      ],
    };

    expect(created.outsiderHiddenRoll).toBeUndefined();
    const replanned = updateGameCharacterDraftSetup(stateWithBaron, rollConfig, {}, () => 0.5);
    const drunkRoll = getHiddenOutsiderRolls(replanned).find(
      (roll) => roll.characterId === 'drunk',
    );
    expect(drunkRoll).toBeDefined();
    expect(replanned.plannedCharacterTypes?.[drunkRoll!.playerId]?.[0]).toBe(
      CharacterType.Outsider,
    );
  });

  it('extends persisted Outsider rolls when Baron adds slots without rerolling prior results', () => {
    const rollConfig = troubleBrewingHiddenRollConfig();
    const playerIds = Array.from({ length: 12 }, (_, index) => `p${index + 1}`);
    const created = Array.from({ length: 1_000 }, (_, index) =>
      createGameCharacterDraft(playerIds, rollConfig, seededRandom(index + 1)),
    ).find((state) => getHiddenOutsiderRolls(state).length === 0);
    if (!created) throw new Error('Expected an initial conceptual draw without the Drunk.');
    const originalCharacterIds = created.outsiderCharacterRolls?.map((roll) => roll.characterId);
    const stateWithBaron: CharacterDraftState = {
      ...created,
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['baron'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Minion],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'baron',
          actualCharacterId: 'baron',
          apparentCharacterId: 'baron',
          resolution: 'choice',
        },
      ],
    };

    const replanned = updateGameCharacterDraftSetup(
      stateWithBaron,
      rollConfig,
      {},
      seededRandom(2_001),
    );

    expect(replanned.outsiderCharacterRolls).toHaveLength(4);
    expect(replanned.outsiderCharacterRolls?.map((roll) => roll.characterId)).toEqual(
      expect.arrayContaining(originalCharacterIds ?? []),
    );
    expect(getHiddenOutsiderRolls(replanned).map((roll) => roll.characterId)).toContain('drunk');
  });

  it('keeps a pending Lunatic reservation when another Outsider requires a future Godfather', () => {
    const rollConfig: DraftSessionConfig = {
      playerCount: 11,
      setupMode: DraftSetupMode.Standard,
      presentationMode: 'secret-two-types',
      scriptCharacters: [
        ...Array.from({ length: 13 }, (_, index) => ({
          id: index === 0 ? 'fool' : `town${index}`,
          type: CharacterType.Townsfolk,
        })),
        { id: 'tinker', type: CharacterType.Outsider },
        { id: 'lunatic', type: CharacterType.Outsider },
        { id: 'assassin', type: CharacterType.Minion },
        { id: 'godfather', type: CharacterType.Minion },
        { id: 'mastermind', type: CharacterType.Minion },
        { id: 'po', type: CharacterType.Demon },
        { id: 'pukka', type: CharacterType.Demon },
        { id: 'shabaloth', type: CharacterType.Demon },
        { id: 'zombuul', type: CharacterType.Demon },
      ],
    };
    const state: CharacterDraftState = {
      status: 'drafting',
      setupMode: DraftSetupMode.Standard,
      presentationMode: 'secret-two-types',
      playerOrder: Array.from({ length: 11 }, (_, index) => `p${index + 1}`),
      outsiderHiddenRoll: { playerId: 'p4', characterId: 'lunatic' },
      currentPlayerIndex: 3,
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['assassin'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Minion],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'assassin',
          actualCharacterId: 'assassin',
          apparentCharacterId: 'assassin',
          resolution: 'choice',
        },
        {
          playerId: 'p2',
          offer: {
            offeredCharacterIds: ['tinker'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Outsider],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'tinker',
          actualCharacterId: 'tinker',
          apparentCharacterId: 'tinker',
          resolution: 'choice',
        },
        {
          playerId: 'p3',
          offer: {
            offeredCharacterIds: ['fool'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Townsfolk],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'fool',
          actualCharacterId: 'fool',
          apparentCharacterId: 'fool',
          resolution: 'choice',
        },
      ],
      revision: 7,
    };

    const resumed = upgradeLegacyGameCharacterDraft(
      {
        ...state,
        status: 'blocked',
        blockedReason: "lunatic is outside the reserved player's rolled character types.",
      },
      rollConfig,
      () => 0.5,
    );
    const selected = selectGameCharacterDraftPlayer(resumed, rollConfig, 'p4', () => 0.5);
    const entry = selected.entries.find((candidate) => candidate.playerId === 'p4');

    expect(resumed.status).toBe('drafting');
    expect(resumed.entries).toEqual(state.entries);
    expect(selected.status).toBe('drafting');
    expect(selected.outsiderHiddenRoll).toEqual(state.outsiderHiddenRoll);
    expect(selected.plannedCharacterTypes?.p4?.[0]).toBe(CharacterType.Outsider);
    expect(Object.values(entry?.offer.actualCharacterIdsByOfferedId ?? {})).toEqual(['lunatic']);
  });

  it('forces a rolled Marionette into the reserved player illusion offer', () => {
    const rollConfig = marionetteRollConfig();
    const created = createGameCharacterDraft(
      Array.from({ length: 10 }, (_, index) => `p${index + 1}`),
      rollConfig,
      () => 0.999,
    );
    const playerId = created.marionetteRoll?.playerId;
    if (!playerId) throw new Error('Expected a reserved Marionette player.');

    const selected = selectGameCharacterDraftPlayer(created, rollConfig, playerId, () => 0.5);
    const entry = selected.entries.find((candidate) => candidate.playerId === playerId);
    const visibleIds = [
      ...(entry?.offer.offeredCharacterIds ?? []),
      entry?.offer.mulliganCharacterId,
    ].filter((characterId): characterId is string => characterId !== null);

    expect(visibleIds).toHaveLength(4);
    expect(entry?.offer.actualCharacterIdsByOfferedId).toEqual(
      Object.fromEntries(visibleIds.map((characterId) => [characterId, 'marionette'])),
    );
  });

  it('excludes Marionette when the persisted Minion roll selects another Minion', () => {
    const rollConfig = marionetteRollConfig();
    const created = createGameCharacterDraft(
      Array.from({ length: 10 }, (_, index) => `p${index + 1}`),
      rollConfig,
      () => 0,
    );

    expect(created.marionetteRoll?.characterId).toBe('baron');
    for (const playerId of created.playerOrder) {
      const selected = selectGameCharacterDraftPlayer(created, rollConfig, playerId, () => 0.37);
      const entry = selected.entries.find((candidate) => candidate.playerId === playerId);
      expect(Object.values(entry?.offer.actualCharacterIdsByOfferedId ?? {})).not.toContain(
        'marionette',
      );
    }
  });

  it('keeps an unresolved reserved Marionette player on a primary Minion roll after replanning', () => {
    const rollConfig = marionetteRollConfig();
    let state = createGameCharacterDraft(
      Array.from({ length: 10 }, (_, index) => `p${index + 1}`),
      rollConfig,
      () => 0.999,
    );
    const reservedPlayerId = state.marionetteRoll?.playerId;
    if (!reservedPlayerId) throw new Error('Expected a reserved Marionette player.');
    const otherPlayerId = state.playerOrder.find((playerId) => playerId !== reservedPlayerId);
    if (!otherPlayerId) throw new Error('Expected another draft player.');

    state = selectGameCharacterDraftPlayer(state, rollConfig, otherPlayerId, () => 0);
    const otherEntry = state.entries.find((entry) => entry.playerId === otherPlayerId);
    if (!otherEntry) throw new Error('Expected an offer for the other player.');
    state = resolveGameCharacterDraft(
      state,
      rollConfig,
      otherEntry.offer.offeredCharacterIds[0],
      'choice',
      () => 0,
    );

    expect(state.plannedCharacterTypes?.[reservedPlayerId]?.[0]).toBe(CharacterType.Minion);
  });

  it('replans undrafted type rolls after a Lord of Typhon setup choice', () => {
    const lordOfTyphonConfig: DraftSessionConfig = {
      playerCount: 7,
      setupMode: DraftSetupMode.Standard,
      presentationMode: 'secret-single-type',
      scriptCharacters: [
        ...Array.from({ length: 5 }, (_, index) => ({
          id: `town${index}`,
          type: CharacterType.Townsfolk,
        })),
        { id: 'outsider1', type: CharacterType.Outsider },
        { id: 'outsider2', type: CharacterType.Outsider },
        { id: 'minion1', type: CharacterType.Minion },
        { id: 'minion2', type: CharacterType.Minion },
        { id: 'lordoftyphon', type: CharacterType.Demon },
      ],
    };
    const state: CharacterDraftState = {
      status: 'drafting',
      setupMode: 'standard',
      presentationMode: 'secret-single-type',
      playerOrder: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'],
      plannedCharacterTypes: {
        p2: [CharacterType.Townsfolk],
        p3: [CharacterType.Townsfolk],
        p4: [CharacterType.Townsfolk],
        p5: [CharacterType.Townsfolk],
        p6: [CharacterType.Minion],
        p7: [CharacterType.Minion],
      },
      currentPlayerIndex: 1,
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['lordoftyphon'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Demon],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'lordoftyphon',
          actualCharacterId: 'lordoftyphon',
          apparentCharacterId: 'lordoftyphon',
          resolution: 'choice',
        },
      ],
      revision: 2,
    };

    const next = updateGameCharacterDraftSetup(
      state,
      lordOfTyphonConfig,
      { variableModifierValues: { lordoftyphon: 1 } },
      () => 0,
    );
    const plannedTypes = Object.values(next.plannedCharacterTypes ?? {}).flat();

    expect(plannedTypes.filter((type) => type === CharacterType.Townsfolk)).toHaveLength(3);
    expect(plannedTypes.filter((type) => type === CharacterType.Outsider)).toHaveLength(1);
    expect(plannedTypes.filter((type) => type === CharacterType.Minion)).toHaveLength(2);
    expect(next.variableModifierValues).toEqual({ lordoftyphon: 1 });
  });

  it('records a choice separately as actual and apparent identity', () => {
    const created = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], config, () => 0);
    const state = selectGameCharacterDraftPlayer(created, config, 'p1', () => 0);
    const characterId = state.entries[0].offer.offeredCharacterIds[0];
    const next = resolveGameCharacterDraft(state, config, characterId, 'choice', () => 0);

    expect(next.entries[0]).toMatchObject({
      selectedCharacterId: characterId,
      actualCharacterId: characterId,
      apparentCharacterId: characterId,
      resolution: 'choice',
    });
    expect(next.currentPlayerIndex).toBe(1);
    expect(next.activePlayerId).toBeUndefined();
    expect(next.entries).toHaveLength(1);
  });

  it('does not implicitly activate an unresolved offer after another player resolves', () => {
    let state = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], config, () => 0);
    state = selectGameCharacterDraftPlayer(state, config, 'p1', () => 0);
    state = selectGameCharacterDraftPlayer(state, config, 'p3', () => 0.5);
    const activeEntry = state.entries.find((entry) => entry.playerId === 'p3');
    if (!activeEntry) throw new Error('Expected an active draft entry.');

    const resolved = resolveGameCharacterDraft(
      state,
      config,
      activeEntry.offer.offeredCharacterIds[0],
      'choice',
      () => 0,
    );

    expect(resolved.activePlayerId).toBeUndefined();
    expect(resolved.entries.map((entry) => entry.playerId)).toEqual(['p3']);
    expect(() => resolveGameCharacterDraft(resolved, config, 't0', 'choice', () => 0)).toThrow(
      'does not have an active player',
    );
  });

  it('excludes Demons and unique characters already committed out of player order', () => {
    let state = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], config, () => 0);
    let demonOffer: CharacterDraftState | undefined;
    for (let index = 0; index < 100; index += 1) {
      const candidate = selectGameCharacterDraftPlayer(state, config, 'p3', () => index / 100);
      const entry = candidate.entries.find((item) => item.playerId === 'p3');
      if (entry?.offer.offeredCharacterIds.includes('d1')) {
        demonOffer = candidate;
        break;
      }
    }
    expect(demonOffer).toBeDefined();

    state = resolveGameCharacterDraft(demonOffer!, config, 'd1', 'choice', () => 0);
    state = selectGameCharacterDraftPlayer(state, config, 'p1', () => 0);
    const nextOffer = state.entries.find((entry) => entry.playerId === 'p1')!.offer;

    expect(nextOffer.offeredCharacterIds).not.toContain('d1');
    expect(nextOffer.offeredCharacterIds).not.toContain('d2');
    expect(nextOffer.mulliganCharacterId).not.toBe('d1');
    expect(nextOffer.mulliganCharacterId).not.toBe('d2');
    expect(nextOffer.legalCandidateCount).toBeLessThan(config.scriptCharacters.length);
  });

  it('rejects a stale offer that became illegal after another player committed', () => {
    const state: CharacterDraftState = {
      status: 'drafting',
      setupMode: 'standard',
      presentationMode: 'open',
      playerOrder: ['p1', 'p2', 'p3', 'p4', 'p5'],
      currentPlayerIndex: 1,
      activePlayerId: 'p1',
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['d2'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [],
            legalCandidateCount: config.scriptCharacters.length,
          },
        },
        {
          playerId: 'p3',
          offer: {
            offeredCharacterIds: ['d1'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [],
            legalCandidateCount: config.scriptCharacters.length,
          },
          selectedCharacterId: 'd1',
          actualCharacterId: 'd1',
          apparentCharacterId: 'd1',
          resolution: 'choice',
        },
      ],
      revision: 4,
    };

    expect(() => resolveGameCharacterDraft(state, config, 'd2', 'choice', () => 0)).toThrow(
      'draft offer is stale',
    );
  });

  it('resolves a false identity choice to its hidden actual character', () => {
    const state: CharacterDraftState = {
      status: 'drafting',
      setupMode: 'standard',
      presentationMode: 'open',
      playerOrder: ['p1', 'p2', 'p3', 'p4', 'p5'],
      currentPlayerIndex: 0,
      activePlayerId: 'p1',
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['t0'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [],
            legalCandidateCount: 1,
            actualCharacterIdsByOfferedId: { t0: 't1' },
          },
        },
      ],
      revision: 1,
    };

    const next = resolveGameCharacterDraft(state, config, 't0', 'choice', () => 0);

    expect(next.entries[0]).toMatchObject({
      selectedCharacterId: 't0',
      actualCharacterId: 't1',
      apparentCharacterId: 't0',
    });
  });

  it.each([
    ['drunk', CharacterType.Outsider, 'chef', CharacterType.Townsfolk],
    ['marionette', CharacterType.Minion, 'chef', CharacterType.Townsfolk],
    ['lunatic', CharacterType.Outsider, 'imp', CharacterType.Demon],
  ] as const)(
    'masks %s with a valid player-facing identity',
    (actualId, actualType, decoyId, decoyType) => {
      const offer = maskDraftOfferIdentities(
        {
          offeredCharacterIds: [actualId],
          mulliganCharacterId: null,
          rolledCharacterTypes: [],
        },
        1,
        {
          ...config,
          scriptCharacters: [
            { id: actualId, type: actualType },
            { id: decoyId, type: decoyType },
          ],
        },
        [],
        () => 0,
      );

      expect(offer.offeredCharacterIds).toEqual([decoyId]);
      expect(offer.actualCharacterIdsByOfferedId).toEqual({
        [decoyId]: actualId,
      });
    },
  );

  it.each(['open', 'secret-single-type', 'secret-two-types'] as const)(
    'strictly isolates Legion and good offers in %s presentation mode',
    (presentationMode) => {
      const legionConfig: DraftSessionConfig = {
        ...exceptionalConfig(DraftSetupMode.Legion, {
          id: 'legion',
          type: CharacterType.Demon,
        }),
        playerCount: 10,
        presentationMode,
      };
      const playerIds = Array.from(
        { length: legionConfig.playerCount },
        (_, index) => `p${index + 1}`,
      );
      const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
      const evilPlayerIds = playerIds.filter(
        (playerId) => created.plannedCharacterTypes?.[playerId]?.[0] === CharacterType.Demon,
      );
      const goodPlayerIds = playerIds.filter((playerId) => !evilPlayerIds.includes(playerId));

      expect(evilPlayerIds).toHaveLength(7);
      expect(goodPlayerIds).toHaveLength(3);

      for (const playerId of evilPlayerIds) {
        const selected = selectGameCharacterDraftPlayer(
          created,
          legionConfig,
          playerId,
          () => 0.37,
        );
        const offer = selected.entries.find((entry) => entry.playerId === playerId)?.offer;
        expect(offer?.offeredCharacterIds).toEqual(['legion', 'legion', 'legion']);
        expect(offer?.mulliganCharacterId).toBeNull();
      }

      const selectedGoodPlayer = selectGameCharacterDraftPlayer(
        created,
        legionConfig,
        goodPlayerIds[0],
        () => 0.37,
      );
      const goodOffer = selectedGoodPlayer.entries.find(
        (entry) => entry.playerId === goodPlayerIds[0],
      )?.offer;
      expect(goodOffer?.offeredCharacterIds).not.toContain('legion');
      const goodCharacterIds = [
        ...(goodOffer?.offeredCharacterIds ?? []),
        goodOffer?.mulliganCharacterId,
      ].filter((characterId): characterId is string => characterId !== null);
      const typeById = new Map(
        legionConfig.scriptCharacters.map((character) => [character.id, character.type]),
      );
      expect(
        goodCharacterIds.every(
          (characterId) =>
            typeById.get(characterId) === CharacterType.Townsfolk ||
            typeById.get(characterId) === CharacterType.Outsider,
        ),
      ).toBe(true);
      expect(goodOffer?.rolledCharacterTypes).toEqual([CharacterType.Townsfolk]);
    },
  );

  it.each(['open', 'secret-single-type', 'secret-two-types'] as const)(
    'completes a ten-player %s Legion draft with seven Legion',
    (presentationMode) => {
      const legionConfig: DraftSessionConfig = {
        ...exceptionalConfig(DraftSetupMode.Legion, {
          id: 'legion',
          type: CharacterType.Demon,
        }),
        playerCount: 10,
        presentationMode,
      };
      const state = completeDraft(legionConfig);
      const actualCharacterIds = state.entries.map((entry) => entry.actualCharacterId);

      expect(state.status).toBe('complete');
      expect(actualCharacterIds.filter((id) => id === 'legion')).toHaveLength(7);
      expect(actualCharacterIds.filter((id) => id !== 'legion')).toHaveLength(3);
    },
  );

  it('offers Legion in a normal Standard draft without activating it before selection', () => {
    const legionConfig: DraftSessionConfig = {
      ...exceptionalConfig(DraftSetupMode.Standard, {
        id: 'legion',
        type: CharacterType.Demon,
      }),
      playerCount: 10,
      presentationMode: 'secret-two-types',
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
    const selected = selectGameCharacterDraftPlayer(created, legionConfig, 'p1', () => 0.999);
    const offer = selected.entries[0].offer;
    const rolledIds = [...offer.offeredCharacterIds, offer.mulliganCharacterId];

    expect(selected.setupMode).toBe(DraftSetupMode.Standard);
    expect(offer.offeredCharacterIds).toHaveLength(3);
    expect(rolledIds.filter((characterId) => characterId === 'legion')).toHaveLength(1);
    expect(selected.plannedCharacterTypes).toEqual(created.plannedCharacterTypes);
    expect(
      Object.values(selected.plannedCharacterTypes ?? {}).filter(
        (types) => types?.[0] === CharacterType.Demon,
      ),
    ).toHaveLength(1);

    const ordinaryCharacterId = offer.offeredCharacterIds.find(
      (characterId) => characterId !== 'legion',
    );
    expect(ordinaryCharacterId).toBeDefined();
    const remainedStandard = resolveGameCharacterDraft(
      selected,
      legionConfig,
      ordinaryCharacterId!,
      'choice',
      () => 0.37,
    );
    expect(remainedStandard.setupMode).toBe(DraftSetupMode.Standard);

    const activated = resolveGameCharacterDraft(
      selected,
      legionConfig,
      'legion',
      'choice',
      () => 0.37,
    );
    const evilPlans = Object.values(activated.plannedCharacterTypes ?? {}).filter(
      (types) => types?.[0] === CharacterType.Demon,
    );

    expect(activated.setupMode).toBe(DraftSetupMode.Legion);
    expect(activated.entries[0].actualCharacterId).toBe('legion');
    expect(evilPlans).toHaveLength(6);
  });

  it('lets an early good-primary player choose Legion from a mixed Standard offer', () => {
    const legionConfig = lleechAndLegionConfig();
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.1);
    const eligible = {
      ...created,
      plannedCharacterTypes: {
        ...created.plannedCharacterTypes,
        p1: [CharacterType.Townsfolk, CharacterType.Demon],
      },
    };
    const selected = selectGameCharacterDraftPlayer(eligible, legionConfig, 'p1', () => 0.99);
    const offer = selected.entries[0].offer;
    expect(selected.setupMode).toBe(DraftSetupMode.Standard);
    expect(offer.offeredCharacterIds).toHaveLength(3);
    expect(offer.offeredCharacterIds).toContain('legion');
    expect(offer.offeredCharacterIds[0]).not.toBe('legion');
    expect(offer.offeredCharacterIds).not.toContain('lleech');

    const activated = resolveGameCharacterDraft(
      selected,
      legionConfig,
      'legion',
      'choice',
      () => 0.37,
    );
    expect(activated.setupMode).toBe(DraftSetupMode.Legion);
  });

  it('offers the Demon that wins the early roll and eliminates Legion when it is Lleech', () => {
    const legionConfig = lleechAndLegionConfig();
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
    const eligible = {
      ...created,
      plannedCharacterTypes: {
        ...created.plannedCharacterTypes,
        p1: [CharacterType.Demon, CharacterType.Townsfolk],
      },
    };

    const selected = selectGameCharacterDraftPlayer(eligible, legionConfig, 'p1', () => 0.1);
    const offer = selected.entries[0].offer;
    const typeById = new Map(
      legionConfig.scriptCharacters.map((character) => [character.id, character.type]),
    );
    const visibleCharacterIds = [...offer.offeredCharacterIds, offer.mulliganCharacterId].filter(
      (characterId): characterId is string => characterId !== null,
    );

    expect(selected.setupMode).toBe(DraftSetupMode.Standard);
    expect(visibleCharacterIds).not.toContain('legion');
    expect(visibleCharacterIds.filter((characterId) => characterId === 'lleech')).toHaveLength(1);
    expect(selected.legionEliminated).toBe(true);
    expect(
      visibleCharacterIds
        .filter((characterId) => characterId !== 'lleech')
        .every(
          (characterId) =>
            typeById.get(characterId) === CharacterType.Townsfolk ||
            typeById.get(characterId) === CharacterType.Outsider,
        ),
    ).toBe(true);

    const nextPlayer = selectGameCharacterDraftPlayer(selected, legionConfig, 'p2', () => 0.99);
    expect(nextPlayer.entries.at(-1)!.offer.offeredCharacterIds).not.toContain('legion');
  });

  it('lets any of the first four drafts trigger Legion in a ten-player game', () => {
    const legionConfig: DraftSessionConfig = {
      ...exceptionalConfig(DraftSetupMode.Standard, {
        id: 'legion',
        type: CharacterType.Demon,
      }),
      playerCount: 10,
      presentationMode: 'secret-two-types',
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );

    for (const triggeringDraftIndex of [0, 1, 2, 3]) {
      let state = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
      for (let draftIndex = 0; draftIndex < triggeringDraftIndex; draftIndex += 1) {
        state = selectGameCharacterDraftPlayer(
          state,
          legionConfig,
          playerIds[draftIndex],
          () => 0.99,
        );
        const offer = state.entries.at(-1)!.offer;
        state = resolveGameCharacterDraft(
          state,
          legionConfig,
          offer.offeredCharacterIds[0],
          'choice',
          () => 0.37,
        );
      }

      state = selectGameCharacterDraftPlayer(
        state,
        legionConfig,
        playerIds[triggeringDraftIndex],
        () => 0.999,
      );

      expect(state.setupMode).toBe(DraftSetupMode.Standard);
      expect(state.entries.at(-1)!.offer.offeredCharacterIds).toContain('legion');
      state = resolveGameCharacterDraft(state, legionConfig, 'legion', 'choice', () => 0.37);
      expect(state.setupMode).toBe(DraftSetupMode.Legion);
    }
  });

  it('regenerates an eligible Standard offer with Legion without activating it', () => {
    const legionConfig: DraftSessionConfig = {
      ...exceptionalConfig(DraftSetupMode.Standard, {
        id: 'legion',
        type: CharacterType.Demon,
      }),
      playerCount: 10,
      presentationMode: 'secret-two-types',
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
    const state: CharacterDraftState = {
      ...created,
      activePlayerId: 'p1',
      plannedCharacterTypes: {
        ...created.plannedCharacterTypes,
        p1: [CharacterType.Demon, CharacterType.Townsfolk],
      },
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['town0', 'town1', 'town2'],
            mulliganCharacterId: 'town3',
            rolledCharacterTypes: [CharacterType.Townsfolk],
            legalCandidateCount: 4,
          },
        },
      ],
    };

    const regenerated = regenerateGameCharacterDraftOffer(state, legionConfig, () => 0.999);
    const offer = regenerated.entries.find((entry) => entry.playerId === 'p1')!.offer;

    expect(regenerated.setupMode).toBe(DraftSetupMode.Standard);
    expect(offer.offeredCharacterIds).toHaveLength(3);
    expect(offer.offeredCharacterIds).toContain('legion');
  });

  it('blocks a persisted Legion setup containing another Demon', () => {
    const legionConfig: DraftSessionConfig = {
      ...exceptionalConfig(DraftSetupMode.Legion, {
        id: 'legion',
        type: CharacterType.Demon,
      }),
      playerCount: 10,
      presentationMode: 'secret-two-types',
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
    const corrupt: CharacterDraftState = {
      ...created,
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['demon0'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [CharacterType.Demon],
            legalCandidateCount: 1,
          },
          selectedCharacterId: 'demon0',
          actualCharacterId: 'demon0',
          apparentCharacterId: 'demon0',
          resolution: 'choice',
        },
      ],
    };

    const selected = selectGameCharacterDraftPlayer(corrupt, legionConfig, 'p2', () => 0.37);

    expect(selected.status).toBe('blocked');
    expect(selected.blockedReason).toContain('demon0 cannot be committed in Legion setup');
  });

  it('clears Standard hidden reservations when Legion activates', () => {
    const baseConfig = exceptionalConfig(DraftSetupMode.Standard, {
      id: 'legion',
      type: CharacterType.Demon,
    });
    const legionConfig: DraftSessionConfig = {
      ...baseConfig,
      playerCount: 10,
      presentationMode: 'secret-two-types',
      scriptCharacters: [
        ...baseConfig.scriptCharacters,
        { id: 'marionette', type: CharacterType.Minion },
      ],
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    const created = createGameCharacterDraft(playerIds, legionConfig, () => 0.1);
    const eligible: CharacterDraftState = {
      ...created,
      plannedCharacterTypes: {
        ...created.plannedCharacterTypes,
        p1: [CharacterType.Demon, CharacterType.Townsfolk],
      },
      outsiderCharacterRolls: [{ playerId: 'p2', characterId: 'outsider0' }],
      marionetteRoll: { playerId: 'p3', characterId: 'marionette' },
    };
    const selected = selectGameCharacterDraftPlayer(eligible, legionConfig, 'p1', () => 0.999);
    expect(selected.setupMode).toBe(DraftSetupMode.Standard);
    expect(selected.entries[0].offer.offeredCharacterIds).toContain('legion');
    expect(selected.outsiderCharacterRolls).toBeDefined();
    expect(selected.marionetteRoll).toBeDefined();

    const activated = resolveGameCharacterDraft(
      selected,
      legionConfig,
      'legion',
      'choice',
      () => 0.37,
    );
    expect(activated.setupMode).toBe(DraftSetupMode.Legion);
    expect(activated.outsiderHiddenRoll).toBeUndefined();
    expect(activated.outsiderCharacterRolls).toBeUndefined();
    expect(activated.marionetteRoll).toBeUndefined();
  });

  it('never offers Legion after the early Legion reveal window', () => {
    const legionConfig: DraftSessionConfig = {
      ...exceptionalConfig(DraftSetupMode.Standard, {
        id: 'legion',
        type: CharacterType.Demon,
      }),
      playerCount: 10,
      presentationMode: 'secret-two-types',
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    let state = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);

    for (const playerId of playerIds.slice(0, 4)) {
      state = {
        ...state,
        plannedCharacterTypes: {
          ...state.plannedCharacterTypes,
          [playerId]: [CharacterType.Townsfolk, CharacterType.Outsider],
        },
      };
      state = selectGameCharacterDraftPlayer(state, legionConfig, playerId, () => 0.37);
      state = resolveGameCharacterDraft(
        state,
        legionConfig,
        state.entries.at(-1)!.offer.offeredCharacterIds[0],
        'choice',
        () => 0.37,
      );
    }

    state = {
      ...state,
      plannedCharacterTypes: {
        ...state.plannedCharacterTypes,
        p5: [CharacterType.Demon, CharacterType.Townsfolk],
      },
    };
    const selected = selectGameCharacterDraftPlayer(state, legionConfig, 'p5', () => 0);
    const offer = selected.entries.at(-1)!.offer;

    expect([...offer.offeredCharacterIds, offer.mulliganCharacterId]).not.toContain('legion');
  });

  it.each([CharacterType.Minion, CharacterType.Demon])(
    'eliminates Legion after an ordinary %s is shown but not selected',
    (evilType) => {
      const legionConfig: DraftSessionConfig = {
        ...exceptionalConfig(DraftSetupMode.Standard, {
          id: 'legion',
          type: CharacterType.Demon,
        }),
        playerCount: 10,
        presentationMode: 'secret-two-types',
      };
      const playerIds = Array.from(
        { length: legionConfig.playerCount },
        (_, index) => `p${index + 1}`,
      );

      let state = createGameCharacterDraft(playerIds, legionConfig, () => 0.37);
      for (const playerId of playerIds.slice(0, 4)) {
        state = selectGameCharacterDraftPlayer(state, legionConfig, playerId, () => 0.99);
        state = resolveGameCharacterDraft(
          state,
          legionConfig,
          state.entries.at(-1)!.offer.offeredCharacterIds[0],
          'choice',
          () => 0.37,
        );
      }
      state = {
        ...state,
        plannedCharacterTypes: {
          ...state.plannedCharacterTypes,
          p5: [evilType, CharacterType.Townsfolk],
        },
      };
      state = selectGameCharacterDraftPlayer(state, legionConfig, 'p5', () => 0.9);
      const firstOffer = state.entries.at(-1)!.offer;
      const typeById = new Map(
        legionConfig.scriptCharacters.map((character) => [character.id, character.type]),
      );
      const goodChoice = firstOffer.offeredCharacterIds.find(
        (characterId) => typeById.get(characterId) === CharacterType.Townsfolk,
      );

      expect(
        [...firstOffer.offeredCharacterIds, firstOffer.mulliganCharacterId].some(
          (characterId) => characterId !== null && typeById.get(characterId) === evilType,
        ),
      ).toBe(true);
      expect(goodChoice).toBeDefined();

      state = resolveGameCharacterDraft(state, legionConfig, goodChoice!, 'choice', () => 0.9);
      state = {
        ...state,
        plannedCharacterTypes: {
          ...state.plannedCharacterTypes,
          p6: [CharacterType.Demon, CharacterType.Townsfolk],
        },
      };
      const selected = selectGameCharacterDraftPlayer(state, legionConfig, 'p6', () => 0.9);
      const nextOffer = selected.entries.at(-1)!.offer;

      expect([...nextOffer.offeredCharacterIds, nextOffer.mulliganCharacterId]).not.toContain(
        'legion',
      );
    },
  );

  it('keeps Legion eliminated after an ordinary evil offer is regenerated away', () => {
    const legionConfig: DraftSessionConfig = {
      ...exceptionalConfig(DraftSetupMode.Standard, {
        id: 'legion',
        type: CharacterType.Demon,
      }),
      playerCount: 10,
      presentationMode: 'secret-two-types',
    };
    const playerIds = Array.from(
      { length: legionConfig.playerCount },
      (_, index) => `p${index + 1}`,
    );
    let state = createGameCharacterDraft(playerIds, legionConfig, () => 0.9);
    for (const playerId of playerIds.slice(0, 4)) {
      state = selectGameCharacterDraftPlayer(state, legionConfig, playerId, () => 0.99);
      state = resolveGameCharacterDraft(
        state,
        legionConfig,
        state.entries.at(-1)!.offer.offeredCharacterIds[0],
        'choice',
        () => 0.9,
      );
    }
    state = {
      ...state,
      plannedCharacterTypes: {
        ...state.plannedCharacterTypes,
        p5: [CharacterType.Minion, CharacterType.Townsfolk],
      },
    };
    state = selectGameCharacterDraftPlayer(state, legionConfig, 'p5', () => 0.9);
    state = regenerateGameCharacterDraftOffer(state, legionConfig, () => 0.1);

    expect(state.legionEliminated).toBe(true);
    expect([
      ...state.entries.at(-1)!.offer.offeredCharacterIds,
      state.entries.at(-1)!.offer.mulliganCharacterId,
    ]).not.toContain('legion');
  });

  it.each([
    ['marionette', [CharacterType.Townsfolk, CharacterType.Outsider], ['drunk', 'lunatic']],
    ['drunk', [CharacterType.Townsfolk], ['lunatic']],
  ] as const)(
    'turns an offered %s into a type-constrained illusion draft',
    (actualId, allowedTypes, excludedIds) => {
      const illusionConfig: DraftSessionConfig = {
        ...config,
        scriptCharacters: [
          {
            id: actualId,
            type: actualId === 'marionette' ? CharacterType.Minion : CharacterType.Outsider,
          },
          { id: 'chef', type: CharacterType.Townsfolk },
          { id: 'empath', type: CharacterType.Townsfolk },
          { id: 'fortuneteller', type: CharacterType.Townsfolk },
          { id: 'monk', type: CharacterType.Townsfolk },
          { id: 'drunk', type: CharacterType.Outsider },
          { id: 'lunatic', type: CharacterType.Outsider },
          { id: 'butler', type: CharacterType.Outsider },
          { id: 'recluse', type: CharacterType.Outsider },
          { id: 'saint', type: CharacterType.Outsider },
          { id: 'imp', type: CharacterType.Demon },
          { id: 'po', type: CharacterType.Demon },
          { id: 'shabaloth', type: CharacterType.Demon },
          { id: 'vortox', type: CharacterType.Demon },
          { id: 'nodashii', type: CharacterType.Demon },
          { id: 'poisoner', type: CharacterType.Minion },
        ],
      };
      const offer = maskDraftOfferIdentities(
        {
          offeredCharacterIds: [actualId, 'poisoner', 'imp'],
          mulliganCharacterId: 'butler',
          rolledCharacterTypes: [],
        },
        12,
        illusionConfig,
        [],
        () => 0,
      );
      const visibleCharacterIds = [...offer.offeredCharacterIds, offer.mulliganCharacterId].filter(
        (characterId): characterId is string => characterId !== null,
      );
      const characterTypes = new Map(
        illusionConfig.scriptCharacters.map((character) => [character.id, character.type]),
      );
      const allowedTypeSet: ReadonlySet<CharacterType> = new Set(allowedTypes);

      expect(visibleCharacterIds).toHaveLength(4);
      expect(new Set(visibleCharacterIds)).toHaveProperty('size', 4);
      expect(
        visibleCharacterIds.every((characterId) =>
          allowedTypeSet.has(characterTypes.get(characterId)!),
        ),
      ).toBe(true);
      if (excludedIds.length > 0) {
        expect(visibleCharacterIds).not.toEqual(expect.arrayContaining([...excludedIds]));
      }
      expect(offer.actualCharacterIdsByOfferedId).toEqual(
        Object.fromEntries(visibleCharacterIds.map((characterId) => [characterId, actualId])),
      );
    },
  );

  it('masks hidden mulligan results and maps them to the actual character', () => {
    const offer = maskDraftOfferIdentities(
      {
        offeredCharacterIds: ['chef'],
        mulliganCharacterId: 'lunatic',
        rolledCharacterTypes: [],
      },
      2,
      {
        ...config,
        scriptCharacters: [
          { id: 'chef', type: CharacterType.Townsfolk },
          { id: 'lunatic', type: CharacterType.Outsider },
          { id: 'imp', type: CharacterType.Demon },
        ],
      },
      [],
      () => 0,
    );

    expect(offer.mulliganCharacterId).toBe('imp');
    expect(offer.actualCharacterIdsByOfferedId?.imp).toBe('lunatic');
  });

  it('uses a committed decoy rather than revealing a hidden role', () => {
    const offer = maskDraftOfferIdentities(
      {
        offeredCharacterIds: ['drunk'],
        mulliganCharacterId: null,
        rolledCharacterTypes: [],
      },
      1,
      {
        ...config,
        scriptCharacters: [
          { id: 'drunk', type: CharacterType.Outsider },
          { id: 'chef', type: CharacterType.Townsfolk },
        ],
      },
      ['chef'],
      () => 0,
    );

    expect(offer.offeredCharacterIds).toEqual(['chef']);
    expect(offer.actualCharacterIdsByOfferedId?.chef).toBe('drunk');
  });

  it.each([
    ['drunk', CharacterType.Outsider, CharacterType.Townsfolk],
    ['marionette', CharacterType.Minion, CharacterType.Outsider],
    ['lunatic', CharacterType.Outsider, CharacterType.Demon],
  ] as const)(
    'lets %s roll an already chosen fake character even when unused decoys remain',
    (id, type, fakeType) => {
      const fakeCharacters = Array.from({ length: 4 }, (_, index) => ({
        id: `fake${index}`,
        type: id === 'marionette' && index > 0 ? CharacterType.Townsfolk : fakeType,
      }));
      const offer = maskDraftOfferIdentities(
        {
          offeredCharacterIds: [id, id, id],
          mulliganCharacterId: id,
          rolledCharacterTypes: [type],
        },
        1,
        { ...config, scriptCharacters: [{ id, type }, ...fakeCharacters] },
        ['fake0'],
        () => 0,
      );
      expect(offer.offeredCharacterIds).toEqual(['fake0', 'fake1', 'fake2']);
      expect(offer.mulliganCharacterId).toBe('fake3');
      expect(Object.values(offer.actualCharacterIdsByOfferedId ?? {})).toEqual([id, id, id, id]);
    },
  );

  it('keeps a mixed Lunatic offer safe when its only Demon is also a real candidate', () => {
    const offer = maskDraftOfferIdentities(
      {
        offeredCharacterIds: ['chef', 'imp', 'lunatic'],
        mulliganCharacterId: 'recluse',
        rolledCharacterTypes: [CharacterType.Outsider, CharacterType.Demon],
      },
      4,
      {
        ...config,
        scriptCharacters: [
          { id: 'chef', type: CharacterType.Townsfolk },
          { id: 'lunatic', type: CharacterType.Outsider },
          { id: 'recluse', type: CharacterType.Outsider },
          { id: 'imp', type: CharacterType.Demon },
        ],
      },
      [],
      () => 0,
    );
    expect(offer.offeredCharacterIds).toEqual(['chef', 'imp', 'recluse']);
    expect(offer.mulliganCharacterId).toBeNull();
    expect(offer.actualCharacterIdsByOfferedId).toEqual({ imp: 'lunatic' });
  });

  it('refuses to expose a Lunatic when the script has no Demon false identity', () => {
    expect(() =>
      maskDraftOfferIdentities(
        {
          offeredCharacterIds: ['lunatic'],
          mulliganCharacterId: null,
          rolledCharacterTypes: [CharacterType.Outsider],
        },
        1,
        { ...config, scriptCharacters: [{ id: 'lunatic', type: CharacterType.Outsider }] },
        [],
        () => 0,
      ),
    ).toThrow('Cannot safely draft lunatic');
  });

  it('does not reuse one false identity for two characters in the same offer', () => {
    expect(() =>
      maskDraftOfferIdentities(
        {
          offeredCharacterIds: ['drunk', 'marionette'],
          mulliganCharacterId: null,
          rolledCharacterTypes: [],
        },
        2,
        {
          ...config,
          scriptCharacters: [
            { id: 'drunk', type: CharacterType.Outsider },
            { id: 'marionette', type: CharacterType.Minion },
            { id: 'chef', type: CharacterType.Townsfolk },
          ],
        },
        [],
        () => 0,
      ),
    ).toThrow('no unused valid false identity');
  });

  it.each([
    [DraftSetupMode.Summoner, { id: 'summoner', type: CharacterType.Minion }],
    [DraftSetupMode.LilMonsta, { id: 'lilmonsta', type: CharacterType.Demon }],
    [DraftSetupMode.Legion, { id: 'legion', type: CharacterType.Demon }],
  ] as const)('completes a persisted %s production draft', (setupMode, exceptionalCharacter) => {
    const modeConfig = exceptionalConfig(setupMode, exceptionalCharacter);
    const state = completeDraft(modeConfig);
    const actualCharacterIds = state.entries.map((entry) => entry.actualCharacterId);

    expect(state.status).toBe('complete');
    expect(state.entries).toHaveLength(modeConfig.playerCount);
    expect(actualCharacterIds).not.toContain(undefined);
    if (setupMode === DraftSetupMode.LilMonsta) {
      expect(actualCharacterIds).not.toContain('lilmonsta');
    } else {
      expect(actualCharacterIds).toContain(exceptionalCharacter.id);
    }
  });

  it('regenerates only the current unresolved offer', () => {
    const created = createGameCharacterDraft(['p1', 'p2', 'p3', 'p4', 'p5'], config, () => 0);
    const state = selectGameCharacterDraftPlayer(created, config, 'p2', () => 0);
    const next = regenerateGameCharacterDraftOffer(state, config, () => 0.99);

    expect(next.playerOrder).toEqual(state.playerOrder);
    expect(next.entries.find((entry) => entry.playerId === 'p2')?.offer).not.toEqual(
      state.entries.find((entry) => entry.playerId === 'p2')?.offer,
    );
    expect(next.revision).toBe(state.revision + 1);
  });

  it('rerolls secret types only on explicit regeneration, without changing another player preview', () => {
    const secretConfig = { ...config, presentationMode: 'secret-two-types' as const };
    let state = createGameCharacterDraft(
      ['p1', 'p2', 'p3', 'p4', 'p5'],
      secretConfig,
      seededRandom(42),
    );
    state = selectGameCharacterDraftPlayer(state, secretConfig, 'p1', seededRandom(42));
    const firstOffer = state.entries[0].offer;
    state = selectGameCharacterDraftPlayer(state, secretConfig, 'p2', seededRandom(42));
    const secondOffer = state.entries[1].offer;
    const regeneratedOffers = Array.from({ length: 10 }, (_, index) => {
      const next = regenerateGameCharacterDraftOffer(state, secretConfig, seededRandom(index + 1));
      expect(next.entries.find(({ playerId }) => playerId === 'p1')!.offer).toEqual(firstOffer);
      return next.entries.find(({ playerId }) => playerId === 'p2')!.offer;
    });
    expect(
      regeneratedOffers.some(
        (offer) =>
          offer.rolledCharacterTypes.join('|') !== secondOffer.rolledCharacterTypes.join('|'),
      ),
    ).toBe(true);
  });

  it.each(['initial', 'regenerated'] as const)(
    'can regenerate an %s Lunatic off and on again, including from non-Outsider type plans',
    (source) => {
      const rollConfig = { ...lastWordsConfig(), typeMultipliers: { Townsfolk: 3, Outsider: 0.5 } };
      const created =
        source === 'initial'
          ? createDraftWithHiddenOutsider(rollConfig, 'lunatic')
          : createGameCharacterDraft(
              Array.from({ length: 8 }, (_, index) => `p${index + 1}`),
              rollConfig,
              () => 0,
            );
      const playerId =
        source === 'initial'
          ? getHiddenOutsiderRolls(created)[0].playerId
          : created.playerOrder.find(
              (id) => !created.plannedCharacterTypes?.[id]?.includes(CharacterType.Outsider),
            )!;
      expect(playerId).toBeDefined();
      let state = selectGameCharacterDraftPlayer(created, rollConfig, playerId, seededRandom(42));
      if (source === 'regenerated') state = regenerateUntilLunatic(state, rollConfig);
      let rolledOff = false;
      let rolledBackOn = false;
      let ordinaryOutsider = false;
      for (let seed = 1; seed <= 100; seed += 1) {
        state = regenerateGameCharacterDraftOffer(state, rollConfig, seededRandom(seed));
        expect(state.status, state.blockedReason).toBe('drafting');
        const offer = state.entries.find((entry) => entry.playerId === playerId)!.offer;
        const hasLunatic = Object.values(offer.actualCharacterIdsByOfferedId ?? {}).includes(
          'lunatic',
        );
        if (hasLunatic && rolledOff) rolledBackOn = true;
        if (!hasLunatic) {
          rolledOff = true;
          expect(
            getHiddenOutsiderRolls(state).some(
              (roll) => roll.playerId === playerId && roll.characterId === 'lunatic',
            ),
          ).toBe(false);
        }
        ordinaryOutsider ||= offer.offeredCharacterIds.some(
          (id) => characterMap.get(id)?.type === CharacterType.Outsider,
        );
      }
      expect(rolledOff).toBe(true);
      expect(rolledBackOn).toBe(true);
      expect(ordinaryOutsider).toBe(true);
    },
  );

  it('restores the original secret-type offer when Demon forcing is unchecked after reload', () => {
    const rollConfig = outsiderHiddenRollConfig(8);
    let state = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const reservedId = getHiddenOutsiderRolls(state).find(
      ({ characterId }) => characterId === 'lunatic',
    )!.playerId;
    state = selectGameCharacterDraftPlayer(state, rollConfig, reservedId, seededRandom(42));
    const originalOffer = state.entries[0].offer;
    const forced = setGameCharacterDraftLunaticDemonsForced(
      state,
      rollConfig,
      true,
      seededRandom(43),
    );
    const restored = setGameCharacterDraftLunaticDemonsForced(
      JSON.parse(JSON.stringify(forced)),
      rollConfig,
      false,
      seededRandom(44),
    );
    expect(restored.entries[0].offer).toEqual(originalOffer);
    expect(restored.outsiderCharacterRolls).toEqual(state.outsiderCharacterRolls);
  });

  it('can uncheck legacy forced offers that have no saved original snapshot', () => {
    const rollConfig = lastWordsConfig();
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const playerId = getHiddenOutsiderRolls(created)[0].playerId;
    const active = selectGameCharacterDraftPlayer(
      {
        ...created,
        plannedCharacterTypes: {
          ...created.plannedCharacterTypes,
          [playerId]: [CharacterType.Outsider, CharacterType.Townsfolk],
        },
      },
      rollConfig,
      playerId,
      seededRandom(42),
    );
    const legacy = forceGameCharacterDraftLunaticOffer(active, rollConfig, seededRandom(43));
    delete legacy.entries[0].offer.unforcedLunaticOffer;
    expect(isGameCharacterDraftLunaticDemonsForced(legacy.entries[0].offer)).toBe(true);
    const unforced = setGameCharacterDraftLunaticDemonsForced(
      legacy,
      rollConfig,
      false,
      seededRandom(44),
    );
    const offer = unforced.entries[0].offer;
    expect(isGameCharacterDraftLunaticDemonsForced(offer)).toBe(false);
    expect(offer.rolledCharacterTypes).toEqual([CharacterType.Outsider, CharacterType.Townsfolk]);
    expect(Object.values(offer.actualCharacterIdsByOfferedId ?? {})).toEqual(['lunatic']);
    expect(
      offer.offeredCharacterIds.some(
        (id) => characterMap.get(id)?.type === CharacterType.Townsfolk,
      ),
    ).toBe(true);
  });

  it('does not pin Lunatic during regeneration even with Demon forcing checked', () => {
    const rollConfig = lastWordsConfig();
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const playerId = getHiddenOutsiderRolls(created)[0].playerId;
    const active = selectGameCharacterDraftPlayer(created, rollConfig, playerId, seededRandom(42));
    const forced = setGameCharacterDraftLunaticDemonsForced(
      active,
      rollConfig,
      true,
      seededRandom(43),
    );
    const outcomes = new Set<boolean>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const next = regenerateGameCharacterDraftOffer(forced, rollConfig, seededRandom(seed));
      const offer = next.entries.find((entry) => entry.playerId === playerId)!.offer;
      const isLunatic = Object.values(offer.actualCharacterIdsByOfferedId ?? {}).includes(
        'lunatic',
      );
      outcomes.add(isLunatic);
      expect(offer.unforcedLunaticOffer !== undefined).toBe(isLunatic);
      if (isLunatic) {
        expect(offer.offeredCharacterIds).toHaveLength(3);
        expect(new Set(Object.values(offer.actualCharacterIdsByOfferedId ?? {}))).toEqual(
          new Set(['lunatic']),
        );
      }
    }
    expect(outcomes).toEqual(new Set([true, false]));
  });

  it.each(['first', 'second', 'third', 'mulligan'] as const)(
    'forces three fake Demons for the final reserved Lunatic and resolves the %s result',
    (result) => {
      const rollConfig = outsiderHiddenRollConfig(8);
      const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
      const reservedId = getHiddenOutsiderRolls(created).find(
        ({ characterId }) => characterId === 'lunatic',
      )!.playerId;
      const active = selectGameCharacterDraftPlayer(
        created,
        rollConfig,
        reservedId,
        seededRandom(42),
      );
      const pickedIds = ['town0', 'town1', 'town2', 'town3', 'town4', 'poisoner', 'imp'];
      const state: CharacterDraftState = {
        ...active,
        currentPlayerIndex: 7,
        entries: [
          ...active.playerOrder
            .filter((id) => id !== reservedId)
            .map((playerId, index) => ({
              playerId,
              offer: {
                offeredCharacterIds: [pickedIds[index]],
                mulliganCharacterId: null,
                rolledCharacterTypes: [],
                legalCandidateCount: 1,
              },
              selectedCharacterId: pickedIds[index],
              actualCharacterId: pickedIds[index],
              apparentCharacterId: pickedIds[index],
              resolution: 'choice' as const,
            })),
          {
            playerId: reservedId,
            offer: {
              offeredCharacterIds: ['fanggu'],
              mulliganCharacterId: null,
              actualCharacterIdsByOfferedId: { fanggu: 'lunatic' },
              rolledCharacterTypes: [CharacterType.Outsider],
              legalCandidateCount: 1,
            },
          },
        ],
      };
      const forced = forceGameCharacterDraftLunaticOffer(state, rollConfig, seededRandom(43));
      const offer = forced.entries.find(({ playerId }) => playerId === reservedId)!.offer;
      expect(offer.offeredCharacterIds).toHaveLength(3);
      const allIds = [...offer.offeredCharacterIds, offer.mulliganCharacterId!];
      expect(new Set(allIds)).toEqual(new Set(['imp', 'fanggu', 'nodashii', 'vortox']));
      expect(offer.actualCharacterIdsByOfferedId).toEqual(
        Object.fromEntries(allIds.map((id) => [id, 'lunatic'])),
      );
      expect(forced.outsiderCharacterRolls).toEqual(state.outsiderCharacterRolls);
      expect(forced.entries.slice(0, 7)).toEqual(state.entries.slice(0, 7));
      expect(state.entries[7].offer.offeredCharacterIds).toEqual(['fanggu']);
      expect(forced.revision).toBe(state.revision + 1);
      const restored = upgradeLegacyGameCharacterDraft(
        JSON.parse(JSON.stringify(forced)),
        rollConfig,
        seededRandom(44),
      );
      expect(restored).toEqual(forced);
      const visibleId =
        result === 'mulligan'
          ? offer.mulliganCharacterId!
          : offer.offeredCharacterIds[['first', 'second', 'third'].indexOf(result)];
      const resolved = resolveGameCharacterDraft(
        restored,
        rollConfig,
        visibleId,
        result === 'mulligan' ? 'mulligan' : 'choice',
        seededRandom(45),
      );
      expect(resolved.status).toBe('complete');
      expect(resolved.entries.find(({ playerId }) => playerId === reservedId)).toMatchObject({
        actualCharacterId: 'lunatic',
        apparentCharacterId: visibleId,
      });
    },
  );

  it.each([1, 2])('uses all %s script Demons without duplicate fake choices', (demonCount) => {
    const original = outsiderHiddenRollConfig(8);
    const demonIds = original.scriptCharacters
      .filter(({ type }) => type === CharacterType.Demon)
      .slice(0, demonCount)
      .map(({ id }) => id);
    const rollConfig = {
      ...original,
      scriptCharacters: original.scriptCharacters.filter(
        ({ type, id }) => type !== CharacterType.Demon || demonIds.includes(id),
      ),
    };
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const reservedId = getHiddenOutsiderRolls(created).find(
      ({ characterId }) => characterId === 'lunatic',
    )!.playerId;
    const state = selectGameCharacterDraftPlayer(created, rollConfig, reservedId, seededRandom(42));
    const forced = forceGameCharacterDraftLunaticOffer(state, rollConfig, seededRandom(43));
    const offer = forced.entries.find(({ playerId }) => playerId === reservedId)!.offer;
    expect(new Set(offer.offeredCharacterIds)).toEqual(new Set(demonIds));
    expect(offer.mulliganCharacterId).toBeNull();
  });

  it('does not force Lunatic for an unrelated player or an impossible setup', () => {
    const created = createGameCharacterDraft(
      ['p1', 'p2', 'p3', 'p4', 'p5'],
      config,
      seededRandom(42),
    );
    const state = selectGameCharacterDraftPlayer(created, config, 'p1', seededRandom(43));
    expect(() => forceGameCharacterDraftLunaticOffer(state, config)).toThrow(
      'This player does not have a secretly rolled Lunatic.',
    );
    const stale: CharacterDraftState = {
      ...state,
      outsiderCharacterRolls: [{ playerId: 'p1', characterId: 'lunatic' }],
    };
    expect(() => forceGameCharacterDraftLunaticOffer(stale, config)).toThrow(
      'Lunatic no longer leaves a legal completion for this player.',
    );
  });

  it('preserves a forced fake Legion preview when navigating a Standard Lunatic draft', () => {
    const rollConfig = lastWordsConfig();
    const created = createDraftWithHiddenOutsider(rollConfig, 'lunatic');
    const reservedId = getHiddenOutsiderRolls(created).find(
      ({ characterId }) => characterId === 'lunatic',
    )!.playerId;
    const active = selectGameCharacterDraftPlayer(
      created,
      rollConfig,
      reservedId,
      seededRandom(42),
    );
    const forced = forceGameCharacterDraftLunaticOffer(active, rollConfig, seededRandom(43));
    const offer = forced.entries.find(({ playerId }) => playerId === reservedId)!.offer;
    expect(offer.actualCharacterIdsByOfferedId?.legion).toBe('lunatic');
    const otherPlayer = created.playerOrder.find((id) => id !== reservedId)!;
    const navigated = selectGameCharacterDraftPlayer(
      forced,
      rollConfig,
      otherPlayer,
      seededRandom(44),
    );
    const returned = selectGameCharacterDraftPlayer(
      navigated,
      rollConfig,
      reservedId,
      seededRandom(45),
    );
    expect(returned.entries.find(({ playerId }) => playerId === reservedId)!.offer).toBe(offer);
  });

  it('does not let a cached Legion option bypass elimination after another evil preview is shown', () => {
    const legionConfig = lleechAndLegionConfig();
    const players = Array.from({ length: 10 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(players, legionConfig, () => 0.37);
    state = selectGameCharacterDraftPlayer(state, legionConfig, 'p1', () => 0.999);
    expect(state.entries[0].offer.offeredCharacterIds).toContain('legion');
    state = selectGameCharacterDraftPlayer(state, legionConfig, 'p2', () => 0.1);
    expect(state.legionEliminated).toBe(true);
    state = selectGameCharacterDraftPlayer(state, legionConfig, 'p1', () => 0.999);
    const offer = state.entries.find(({ playerId }) => playerId === 'p1')!.offer;
    expect(offer.offeredCharacterIds).not.toContain('legion');
    expect(offer.mulliganCharacterId).not.toBe('legion');
    expect(state.entries.filter(({ playerId }) => playerId === 'p1')).toHaveLength(1);
  });

  it('moves an optional Legion Lunatic on regeneration without duplicating pending offers', () => {
    const base = exceptionalConfig(DraftSetupMode.Legion, {
      id: 'legion',
      type: CharacterType.Demon,
    });
    const legionConfig: DraftSessionConfig = {
      ...base,
      playerCount: 10,
      presentationMode: 'secret-two-types',
      scriptCharacters: base.scriptCharacters
        .filter(({ type }) => type !== CharacterType.Outsider)
        .concat({ id: 'lunatic', type: CharacterType.Outsider }),
    };
    const players = Array.from({ length: 10 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(players, legionConfig, seededRandom(42));
    const firstGood = players.find(
      (id) => state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    )!;
    state = selectGameCharacterDraftPlayer(state, legionConfig, firstGood, seededRandom(43));
    state = resolveGameCharacterDraft(
      state,
      legionConfig,
      state.entries[0].offer.offeredCharacterIds[0],
      'choice',
      seededRandom(44),
    );
    const remainingGood = players.filter(
      (id) => id !== firstGood && state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    );
    state = selectGameCharacterDraftPlayer(state, legionConfig, remainingGood[0], () => 0);
    expect(
      Object.values(
        state.entries.find(({ playerId }) => playerId === remainingGood[0])!.offer
          .actualCharacterIdsByOfferedId ?? {},
      ),
    ).toContain('lunatic');
    state = selectGameCharacterDraftPlayer(state, legionConfig, remainingGood[1], () => 0);
    expect(
      Object.values(
        state.entries.find(({ playerId }) => playerId === remainingGood[1])!.offer
          .actualCharacterIdsByOfferedId ?? {},
      ),
    ).not.toContain('lunatic');
    const moved = regenerateUntilLunatic(state, legionConfig);
    expect(moved.entries.find(({ playerId }) => playerId === remainingGood[0])).toBeUndefined();
    expect(getGameCharacterDraftHiddenCharacterRolls(moved)).toEqual([
      { playerId: remainingGood[1], characterId: 'lunatic' },
    ]);
  });

  it('keeps a Legion Lunatic option from replacing the other good choices with Outsiders', () => {
    const legionConfig = exceptionalConfig(DraftSetupMode.Legion, {
      id: 'legion',
      type: CharacterType.Demon,
    });
    legionConfig.scriptCharacters = legionConfig.scriptCharacters
      .filter(({ type }) => type !== CharacterType.Outsider)
      .concat({ id: 'lunatic', type: CharacterType.Outsider });
    const players = Array.from({ length: 7 }, (_, index) => `p${index + 1}`);
    let state = createGameCharacterDraft(players, legionConfig, seededRandom(42));
    const firstGood = players.find(
      (id) => state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    )!;
    state = selectGameCharacterDraftPlayer(state, legionConfig, firstGood, seededRandom(42));
    state = resolveGameCharacterDraft(
      state,
      legionConfig,
      state.entries[0].offer.offeredCharacterIds[0],
      'choice',
      seededRandom(42),
    );
    const secondGood = players.find(
      (id) => id !== firstGood && state.plannedCharacterTypes?.[id]?.[0] !== CharacterType.Demon,
    )!;
    state = selectGameCharacterDraftPlayer(state, legionConfig, secondGood, () => 0);
    const offer = state.entries.find(({ playerId }) => playerId === secondGood)!.offer;
    const mapping = offer.actualCharacterIdsByOfferedId ?? {};
    expect(Object.values(mapping)).toEqual(['lunatic']);
    expect(offer.offeredCharacterIds.filter((id) => mapping[id] === 'lunatic')).toHaveLength(1);
    const townsfolk = offer.offeredCharacterIds.filter((id) => id.startsWith('town'));
    expect(townsfolk).toHaveLength(2);
    const goodChoice = resolveGameCharacterDraft(
      state,
      legionConfig,
      townsfolk[0],
      'choice',
      seededRandom(42),
    );
    expect(
      goodChoice.entries.find(({ playerId }) => playerId === secondGood)!.actualCharacterId,
    ).toBe(townsfolk[0]);
    const lunaticChoice = resolveGameCharacterDraft(
      state,
      legionConfig,
      Object.keys(mapping)[0],
      'choice',
      seededRandom(42),
    );
    expect(
      lunaticChoice.entries.find(({ playerId }) => playerId === secondGood)!.actualCharacterId,
    ).toBe('lunatic');
    const forced = forceGameCharacterDraftLunaticOffer(state, legionConfig, seededRandom(43));
    const forcedOffer = forced.entries.find(({ playerId }) => playerId === secondGood)!.offer;
    expect(forcedOffer.offeredCharacterIds).toHaveLength(3);
    expect(
      new Set([...forcedOffer.offeredCharacterIds, forcedOffer.mulliganCharacterId]).size,
    ).toBe(4);
    expect(new Set(Object.values(forcedOffer.actualCharacterIdsByOfferedId ?? {}))).toEqual(
      new Set(['lunatic']),
    );
    expect(forcedOffer.offeredCharacterIds.every((id) => !id.startsWith('town'))).toBe(true);
    const otherPlayer = players.find((id) => id !== firstGood && id !== secondGood)!;
    const navigated = selectGameCharacterDraftPlayer(
      forced,
      legionConfig,
      otherPlayer,
      seededRandom(44),
    );
    const returned = selectGameCharacterDraftPlayer(
      navigated,
      legionConfig,
      secondGood,
      seededRandom(45),
    );
    expect(returned.entries.find(({ playerId }) => playerId === secondGood)!.offer).toEqual(
      forcedOffer,
    );
    const forcedPick = resolveGameCharacterDraft(
      returned,
      legionConfig,
      forcedOffer.offeredCharacterIds[0],
      'choice',
      seededRandom(46),
    );
    expect(
      forcedPick.entries.find(({ playerId }) => playerId === secondGood)!.actualCharacterId,
    ).toBe('lunatic');
  });

  it('lets three players roll and choose Village Idiot when three copies are configured', () => {
    const villageIdiotConfig: DraftSessionConfig = {
      playerCount: 7,
      setupMode: DraftSetupMode.Standard,
      characterCopyTargets: { villageidiot: 3 },
      scriptCharacters: [
        { id: 'villageidiot', type: CharacterType.Townsfolk },
        { id: 't1', type: CharacterType.Townsfolk },
        { id: 't2', type: CharacterType.Townsfolk },
        { id: 'm1', type: CharacterType.Minion },
        { id: 'd1', type: CharacterType.Demon },
      ],
    };
    let state = createGameCharacterDraft(
      ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'],
      villageIdiotConfig,
    );

    for (const playerId of ['p1', 'p2', 'p3']) {
      let selected: CharacterDraftState | undefined;
      for (let index = 0; index < 100; index += 1) {
        const candidate = selectGameCharacterDraftPlayer(
          state,
          villageIdiotConfig,
          playerId,
          () => index / 100,
        );
        const offer = candidate.entries.find((entry) => entry.playerId === playerId)?.offer;
        if (offer?.offeredCharacterIds.includes('villageidiot')) {
          selected = candidate;
          break;
        }
      }
      expect(selected, `Village Idiot should be offered to ${playerId}`).toBeDefined();
      state = resolveGameCharacterDraft(
        selected!,
        villageIdiotConfig,
        'villageidiot',
        'choice',
        () => 0,
      );
    }

    expect(state.entries.map((entry) => entry.actualCharacterId)).toEqual([
      'villageidiot',
      'villageidiot',
      'villageidiot',
    ]);
    const fourth = selectGameCharacterDraftPlayer(state, villageIdiotConfig, 'p4', () => 0);
    const fourthOffer = fourth.entries.find((entry) => entry.playerId === 'p4')?.offer;
    expect(fourthOffer?.offeredCharacterIds).not.toContain('villageidiot');
    expect(fourthOffer?.mulliganCharacterId).not.toBe('villageidiot');
  });
});
