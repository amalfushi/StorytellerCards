import { describe, expect, it } from 'vitest';
import type { DraftCharacter, DraftFeasibilityInput } from '@/utils/drafting/draftFeasibility.ts';
import {
  getLegalDraftCompletionCounts,
  getLegalDraftCandidates,
  getLegalMulliganCandidates,
  hasLegalDraftCompletion,
} from '@/utils/drafting/draftFeasibility.ts';
import { DraftSetupMode } from '@/utils/drafting/draftRules.ts';

function characters(type: DraftCharacter['type'], ...ids: string[]): DraftCharacter[] {
  return ids.map((id) => ({ id, type }));
}

function makeStandardScript(extra: DraftCharacter[] = []): DraftCharacter[] {
  return [
    ...characters(
      'Townsfolk',
      'washerwoman',
      'librarian',
      'investigator',
      'chef',
      'empath',
      'fortuneteller',
      'undertaker',
      'monk',
      'ravenkeeper',
      'virgin',
      'slayer',
      'soldier',
      'mayor',
    ),
    ...characters('Outsider', 'butler', 'drunk', 'recluse', 'saint'),
    ...characters('Minion', 'poisoner', 'spy', 'scarletwoman', 'baron'),
    ...characters('Demon', 'imp', 'fanggu', 'vigormortis'),
    ...extra,
  ];
}

function input(
  playerCount: number,
  committedCharacterIds: string[] = [],
  extra: DraftCharacter[] = [],
): DraftFeasibilityInput {
  return {
    playerCount,
    committedCharacterIds,
    scriptCharacters: makeStandardScript(extra),
  };
}

describe('hasLegalDraftCompletion', () => {
  it('uses custom base counts without sharing cached default-distribution results', () => {
    const state = { ...input(8, ['poisoner', 'spy']), setupMode: DraftSetupMode.Standard };
    expect(hasLegalDraftCompletion(state)).toBe(false);
    expect(
      hasLegalDraftCompletion({
        ...state,
        baseCounts: { Townsfolk: 4, Outsider: 1, Minion: 2, Demon: 1 },
      }),
    ).toBe(true);
    expect(hasLegalDraftCompletion(state)).toBe(false);
  });

  it.each([
    { Townsfolk: 4.5, Outsider: 0.5, Minion: 2, Demon: 1 },
    { Townsfolk: 5, Outsider: -1, Minion: 2, Demon: 2 },
    { Townsfolk: 3, Outsider: 1, Minion: 2, Demon: 1 },
  ])('rejects invalid custom base counts: %j', (baseCounts) => {
    expect(hasLegalDraftCompletion({ ...input(8), baseCounts })).toBe(false);
  });

  it('keeps character setup modifiers on top of custom base counts', () => {
    const counts = getLegalDraftCompletionCounts({
      ...input(8, ['baron']),
      setupMode: DraftSetupMode.Standard,
      baseCounts: { Townsfolk: 4, Outsider: 2, Minion: 1, Demon: 1 },
    });
    expect(counts).toEqual({ Townsfolk: 2, Outsider: 4, Minion: 1, Demon: 1 });
  });

  it('allows a custom Legion team ratio and adapts its good type targets to actual picks', () => {
    const state = {
      ...input(12, ['chef', 'empath', 'monk', 'butler'], characters('Demon', 'legion')),
      setupMode: DraftSetupMode.Legion,
    };
    expect(hasLegalDraftCompletion(state)).toBe(false);
    expect(
      getLegalDraftCompletionCounts({
        ...state,
        baseCounts: { Townsfolk: 3, Outsider: 1, Minion: 0, Demon: 8 },
      }),
    ).toEqual({ Townsfolk: 3, Outsider: 1, Minion: 0, Demon: 8 });
    expect(
      getLegalDraftCompletionCounts({
        ...state,
        committedCharacterIds: ['chef', 'empath', 'monk', 'soldier'],
        baseCounts: { Townsfolk: 3, Outsider: 1, Minion: 0, Demon: 8 },
      }),
    ).toEqual({ Townsfolk: 4, Outsider: 0, Minion: 0, Demon: 8 });
  });

  it('completes a standard exact distribution', () => {
    expect(hasLegalDraftCompletion(input(8, ['washerwoman', 'butler', 'poisoner', 'imp']))).toBe(
      true,
    );
    expect(
      hasLegalDraftCompletion(input(8, ['washerwoman', 'butler', 'recluse', 'poisoner', 'imp'])),
    ).toBe(false);
  });

  it('forces the last available Demon slot', () => {
    const state = input(5, ['washerwoman', 'librarian', 'investigator', 'poisoner']);
    expect(getLegalDraftCandidates(state)).toEqual(expect.arrayContaining(['imp', 'vigormortis']));
    expect(getLegalDraftCandidates(state)).not.toContain('fanggu');
    expect(getLegalDraftCandidates(state)).not.toContain('chef');
  });

  it('reserves King when Choirboy is committed', () => {
    const withoutKing = input(7, ['choirboy'], [characters('Townsfolk', 'choirboy')[0]]);
    expect(hasLegalDraftCompletion(withoutKing)).toBe(false);

    const withKing = input(7, ['choirboy'], characters('Townsfolk', 'choirboy', 'king'));
    expect(hasLegalDraftCompletion(withKing)).toBe(true);
  });

  it('reserves Damsel and an Outsider slot when Huntsman is committed', () => {
    const script = characters('Townsfolk', 'huntsman');
    expect(hasLegalDraftCompletion(input(7, ['huntsman'], script))).toBe(false);
    expect(
      hasLegalDraftCompletion(
        input(8, ['huntsman'], [...script, ...characters('Outsider', 'damsel')]),
      ),
    ).toBe(true);
  });

  it('supports fixed outsider modifiers and rejects impossible totals', () => {
    expect(hasLegalDraftCompletion(input(8, ['baron']))).toBe(true);
    expect(
      hasLegalDraftCompletion(
        input(
          5,
          ['baron', 'fanggu', 'chef'],
          [...characters('Outsider', 'damsel', 'heretic', 'lunatic')],
        ),
      ),
    ).toBe(false);
    expect(hasLegalDraftCompletion(input(8, ['vigormortis']))).toBe(true);
  });

  it('supports variable and exact outsider modifiers', () => {
    const modifiers = [
      ...characters('Townsfolk', 'balloonist'),
      ...characters('Outsider', 'hermit'),
      ...characters('Minion', 'godfather', 'xaan'),
    ];
    for (const id of ['balloonist', 'hermit', 'godfather', 'xaan']) {
      expect(hasLegalDraftCompletion(input(8, [id], modifiers))).toBe(true);
    }
  });

  it('returns the count profile required by a legal future modifier', () => {
    const state = input(
      11,
      ['poisoner', 'butler', 'chef', 'lunatic'],
      [...characters('Outsider', 'lunatic'), ...characters('Minion', 'godfather')],
    );

    expect(getLegalDraftCompletionCounts(state)).toEqual({
      Townsfolk: 6,
      Outsider: 2,
      Minion: 2,
      Demon: 1,
    });
  });

  it('restricts a variable setup modifier to the Storyteller-selected value', () => {
    const noOutsiderScript = makeStandardScript(characters('Minion', 'godfather')).filter(
      (character) =>
        character.type !== 'Outsider' &&
        character.id !== 'fanggu' &&
        character.id !== 'vigormortis',
    );
    const configured = {
      playerCount: 7,
      committedCharacterIds: ['godfather'],
      scriptCharacters: noOutsiderScript,
      setupMode: DraftSetupMode.Standard,
    };

    expect(
      hasLegalDraftCompletion({
        ...configured,
        variableModifierValues: { godfather: -1 },
      }),
    ).toBe(true);
    expect(
      hasLegalDraftCompletion({
        ...configured,
        variableModifierValues: { godfather: 1 },
      }),
    ).toBe(false);
  });

  it('supports Lord of Typhon only when the extra Minion can be filled', () => {
    const lord = characters('Demon', 'lordoftyphon');
    expect(hasLegalDraftCompletion(input(5, ['lordoftyphon'], lord))).toBe(true);

    const oneMinionScript = makeStandardScript(lord).filter(
      (character) => character.type !== 'Minion' || character.id === 'poisoner',
    );
    expect(
      hasLegalDraftCompletion({
        playerCount: 5,
        committedCharacterIds: ['lordoftyphon'],
        scriptCharacters: oneMinionScript,
      }),
    ).toBe(false);
  });

  it('supports Atheist, Summoner, Lil Monsta, Kazali, and Legion setup modes', () => {
    expect(
      hasLegalDraftCompletion({
        ...input(7, ['atheist'], characters('Townsfolk', 'atheist')),
        setupMode: DraftSetupMode.Atheist,
      }),
    ).toBe(true);
    expect(
      hasLegalDraftCompletion({
        ...input(7, ['summoner'], characters('Minion', 'summoner')),
        setupMode: DraftSetupMode.Summoner,
      }),
    ).toBe(true);
    expect(
      hasLegalDraftCompletion({
        ...input(7, [], characters('Demon', 'lilmonsta')),
        setupMode: DraftSetupMode.LilMonsta,
      }),
    ).toBe(true);
    expect(
      hasLegalDraftCompletion({
        ...input(7, ['kazali'], characters('Demon', 'kazali')),
        setupMode: DraftSetupMode.Kazali,
      }),
    ).toBe(true);
    expect(
      hasLegalDraftCompletion({
        ...input(7, ['legion'], characters('Demon', 'legion')),
        setupMode: DraftSetupMode.Legion,
      }),
    ).toBe(true);
  });

  it('does not mix branches from different resolved setup modes', () => {
    expect(
      hasLegalDraftCompletion({
        ...input(7, ['atheist'], characters('Townsfolk', 'atheist')),
        setupMode: DraftSetupMode.Standard,
      }),
    ).toBe(false);
    expect(
      hasLegalDraftCompletion({
        ...input(7),
        setupMode: DraftSetupMode.Legion,
      }),
    ).toBe(false);
  });

  it('does not expose setup-only Lil Monsta as a player candidate', () => {
    const state = input(7, [], characters('Demon', 'lilmonsta'));
    expect(getLegalDraftCandidates(state)).not.toContain('lilmonsta');
  });

  it('allows up to three Village Idiots and rejects other duplicate roles', () => {
    const extra = characters('Townsfolk', 'villageidiot');
    expect(hasLegalDraftCompletion(input(7, ['villageidiot', 'villageidiot'], extra))).toBe(true);
    expect(
      hasLegalDraftCompletion(
        input(7, ['villageidiot', 'villageidiot', 'villageidiot', 'villageidiot'], extra),
      ),
    ).toBe(false);
    expect(hasLegalDraftCompletion(input(7, ['chef', 'chef']))).toBe(false);
  });

  it('reserves an exact configured Village Idiot copy target', () => {
    const extra = characters('Townsfolk', 'villageidiot');
    const state = {
      ...input(7, ['villageidiot', 'villageidiot', 'villageidiot'], extra),
      characterCopyTargets: { villageidiot: 3 },
    };

    expect(hasLegalDraftCompletion(state)).toBe(true);
    expect(getLegalDraftCandidates(state)).not.toContain('villageidiot');
    expect(
      hasLegalDraftCompletion({
        ...state,
        characterCopyTargets: { villageidiot: 4 },
      }),
    ).toBe(false);
  });

  it('enforces Heretic incompatibilities in either commit order', () => {
    const heretic = characters('Outsider', 'heretic');
    expect(hasLegalDraftCompletion(input(8, ['heretic', 'baron'], heretic))).toBe(false);
    expect(hasLegalDraftCompletion(input(8, ['baron', 'heretic'], heretic))).toBe(false);
  });

  it('rejects invalid player counts and unknown committed characters', () => {
    expect(hasLegalDraftCompletion(input(4))).toBe(false);
    expect(hasLegalDraftCompletion(input(16))).toBe(false);
    expect(hasLegalDraftCompletion(input(8, ['notonscript']))).toBe(false);
  });

  it('proves every returned opening candidate across player counts 5 through 15', () => {
    for (let playerCount = 5; playerCount <= 15; playerCount += 1) {
      const state = { ...input(playerCount), setupMode: DraftSetupMode.Standard };
      expect(hasLegalDraftCompletion(state)).toBe(true);

      for (const candidateId of getLegalDraftCandidates(state)) {
        expect(
          hasLegalDraftCompletion({
            ...state,
            committedCharacterIds: [candidateId],
          }),
        ).toBe(true);
      }
    }
  });
});

describe('draft candidate helpers', () => {
  it('returns the same legal candidates regardless of script order', () => {
    const state = input(8, ['washerwoman']);
    const reversed = { ...state, scriptCharacters: [...state.scriptCharacters].reverse() };
    expect(getLegalDraftCandidates(state)).toEqual(getLegalDraftCandidates(reversed));
  });

  it('excludes all offered characters from the mulligan pool', () => {
    const state = input(8, ['washerwoman']);
    const offered = ['chef', 'empath', 'imp'];
    const mulligans = getLegalMulliganCandidates(state, offered);
    expect(mulligans).not.toEqual(expect.arrayContaining(offered));
    expect(mulligans.length).toBeGreaterThan(0);
  });
});
