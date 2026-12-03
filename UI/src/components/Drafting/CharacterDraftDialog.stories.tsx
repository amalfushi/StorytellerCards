import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { CharacterDraftState } from '@/types/index.ts';
import { expect, fn, userEvent, within } from 'storybook/test';
import { allCharacters } from '@/data/characters/index.ts';
import { CharacterDraftDialog } from '@/components/Drafting/CharacterDraftDialog.tsx';
import { toDraftCharacters } from '@/utils/drafting/draftSession.ts';
import {
  createGameCharacterDraft,
  getHiddenOutsiderRolls,
  resolveGameCharacterDraft,
  selectGameCharacterDraftPlayer,
} from '@/utils/drafting/gameCharacterDraft.ts';

const meta = {
  title: 'Drafting/CharacterDraftDialog',
  component: CharacterDraftDialog,
  args: {
    open: true,
    playerIds: ['p1', 'p2', 'p3', 'p4', 'p5'],
    playerNames: {
      p1: 'Alice',
      p2: 'Bob',
      p3: 'Cara',
      p4: 'Dan',
      p5: 'Eve',
    },
    playerColors: {
      p1: '#1976d2',
      p2: '#d32f2f',
      p3: '#388e3c',
      p4: '#f57c00',
      p5: '#7b1fa2',
    },
    scriptCharacters: allCharacters.filter((character) => character.edition === 'tb'),
    onClose: fn(),
    onDraftChange: fn(),
    onDraftComplete: fn(),
  },
} satisfies Meta<typeof CharacterDraftDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Production draft configuration shown from the normal game setup flow. */
export const ConfigureDraft: Story = {};

/** Advanced counts let the Storyteller balance a twelve-player Legion game without changing defaults. */
export const EditableLegionCounts: Story = {
  args: {
    playerIds: Array.from({ length: 12 }, (_, index) => `p${index + 1}`),
    playerNames: Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [`p${index + 1}`, `Player ${index + 1}`]),
    ),
    scriptCharacters: allCharacters.filter(
      (character) => character.edition === 'tb' || character.id === 'legion',
    ),
  },
  render: function StatefulDraft(args) {
    const [draft, setDraft] = useState<CharacterDraftState>();
    return <CharacterDraftDialog {...args} draftState={draft} onDraftChange={setDraft} />;
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(screen.getByRole('combobox', { name: 'Setup mode' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Legion' }));
    await userEvent.click(screen.getByRole('button', { name: 'Advanced character counts' }));
    const outsiders = screen.getByRole('spinbutton', { name: 'Outsider expected count' });
    const demons = screen.getByRole('spinbutton', { name: 'Demon expected count' });
    await expect(demons).toHaveValue(9);
    await userEvent.clear(outsiders);
    await userEvent.type(outsiders, '1');
    await expect(screen.getByRole('button', { name: 'Generate draft' })).toBeDisabled();
    await userEvent.clear(demons);
    await userEvent.type(demons, '8');
    await userEvent.click(screen.getByRole('button', { name: 'Generate draft' }));
    await expect(screen.getByText('Demon: 8')).toBeVisible();
    await expect(screen.getByText('Outsider: 1')).toBeVisible();
    await expect(screen.getByText('0 of 12 players complete')).toBeVisible();
  },
};

/** Storyteller board after players have completed type-colored draft selections. */
export const StorytellerBoard: Story = {
  args: {
    draftState: {
      status: 'drafting',
      setupMode: 'standard',
      presentationMode: 'open',
      playerOrder: ['p1', 'p2', 'p3', 'p4', 'p5'],
      currentPlayerIndex: 2,
      activePlayerId: 'p3',
      entries: [
        {
          playerId: 'p1',
          offer: {
            offeredCharacterIds: ['washerwoman'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [],
            legalCandidateCount: 10,
          },
          selectedCharacterId: 'washerwoman',
          actualCharacterId: 'washerwoman',
          apparentCharacterId: 'washerwoman',
          resolution: 'choice',
        },
        {
          playerId: 'p2',
          offer: {
            offeredCharacterIds: ['baron'],
            mulliganCharacterId: null,
            rolledCharacterTypes: [],
            legalCandidateCount: 8,
          },
          selectedCharacterId: 'baron',
          actualCharacterId: 'baron',
          apparentCharacterId: 'baron',
          resolution: 'choice',
        },
        {
          playerId: 'p3',
          offer: {
            offeredCharacterIds: ['chef', 'empath', 'imp'],
            mulliganCharacterId: 'poisoner',
            rolledCharacterTypes: [],
            legalCandidateCount: 7,
          },
        },
      ],
      revision: 4,
    },
  },
};

/** Per-player multipliers survive board navigation and stay off the player's private screen. */
export const PerRollMultipliers: Story = {
  render: function StatefulDraft(args) {
    const [draft, setDraft] = useState(() => {
      const config = {
        playerCount: args.playerIds.length,
        setupMode: 'standard' as const,
        presentationMode: 'secret-two-types' as const,
        scriptCharacters: toDraftCharacters(args.scriptCharacters),
      };

      return selectGameCharacterDraftPlayer(
        createGameCharacterDraft(args.playerIds, config, () => 0.5),
        config,
        'p1',
        () => 0.5,
      );
    });
    return <CharacterDraftDialog {...args} draftState={draft} onDraftChange={setDraft} />;
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const control = () => screen.getByRole('combobox', { name: 'Townsfolk multiplier' });
    await userEvent.click(control());
    await userEvent.click(await screen.findByRole('option', { name: '3x' }));
    await expect(control()).toHaveTextContent('3x');
    await userEvent.click(screen.getByTestId('draft-player-p2'));
    await expect(control()).toHaveTextContent('1x');
    await userEvent.click(screen.getByTestId('draft-player-p1'));
    await expect(control()).toHaveTextContent('3x');
    await userEvent.click(screen.getByRole('button', { name: /hand device to alice/i }));
    await expect(
      screen.queryByRole('combobox', { name: 'Townsfolk multiplier' }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('draft-roll-options'));
    await userEvent.click(await screen.findByTestId('draft-choice-0', {}, { timeout: 5000 }));
    await userEvent.click(
      screen.getByRole('button', { name: /confirm and return to storyteller board/i }),
    );
    await userEvent.click(screen.getByTestId('draft-player-p2'));
    await expect(control()).toHaveTextContent('1x');
  },
};

/** The Storyteller can replace an optional Lunatic with an all-fake-Demon private offer. */
export const ForcedLunaticDraft: Story = {
  args: {
    playerIds: Array.from({ length: 12 }, (_, index) => `p${index + 1}`),
    playerNames: Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [`p${index + 1}`, `Player ${index + 1}`]),
    ),
    scriptCharacters: allCharacters.filter(
      (character) =>
        (character.edition === 'tb' && character.type === 'Townsfolk') ||
        ['lunatic', 'imp', 'pukka', 'po', 'legion'].includes(character.id),
    ),
  },
  render: function StatefulDraft(args) {
    const [draft, setDraft] = useState(() => {
      const config = {
        playerCount: args.playerIds.length,
        setupMode: 'legion' as const,
        presentationMode: 'secret-two-types' as const,
        scriptCharacters: toDraftCharacters(args.scriptCharacters),
      };
      let state = createGameCharacterDraft(args.playerIds, config, () => 0.37);
      const firstGood = args.playerIds.find(
        (id) => state.plannedCharacterTypes?.[id]?.[0] !== 'Demon',
      )!;
      state = selectGameCharacterDraftPlayer(state, config, firstGood, () => 0.37);
      state = resolveGameCharacterDraft(
        state,
        config,
        state.entries[0].offer.offeredCharacterIds[0],
        'choice',
        () => 0.37,
      );
      const nextGood = args.playerIds.find(
        (id) => id !== firstGood && state.plannedCharacterTypes?.[id]?.[0] !== 'Demon',
      )!;
      return selectGameCharacterDraftPlayer(state, config, nextGood, () => 0);
    });
    return <CharacterDraftDialog {...args} draftState={draft} onDraftChange={setDraft} />;
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await expect(screen.getByTestId('current-player-hidden-identity-warning')).toHaveTextContent(
      /choosing one of these fake characters secretly assigns lunatic/i,
    );
    const checkbox = screen.getByRole('checkbox', { name: 'Force 3x Demons Rolled' });
    await expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    await expect(checkbox).toBeChecked();
    await expect(screen.getByTestId('current-player-hidden-identity-warning')).toHaveTextContent(
      /any selection secretly assigns lunatic/i,
    );
    await userEvent.click(checkbox);
    await expect(checkbox).not.toBeChecked();
    await expect(screen.getByTestId('current-player-hidden-identity-warning')).toHaveTextContent(
      /choosing one of these fake characters secretly assigns lunatic/i,
    );
    await userEvent.click(checkbox);
    await userEvent.click(screen.getByRole('button', { name: /hand device to/i }));
    await expect(
      screen.queryByTestId('current-player-hidden-identity-warning'),
    ).not.toBeInTheDocument();
    await expect(
      screen.queryByRole('checkbox', { name: 'Force 3x Demons Rolled' }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('draft-roll-options'));
    await expect(await screen.findByTestId('draft-choice-0', {}, { timeout: 5000 })).toBeVisible();
    for (let index = 0; index < 3; index += 1) {
      await expect(screen.getByTestId(`draft-choice-${index}`)).toHaveTextContent(
        /select (imp|pukka|po|legion)/i,
      );
    }
  },
};

/** A Standard two-type pre-roll stays mixed until the Storyteller explicitly forces Lunatic. */
export const StandardForcedLunaticDraft: Story = {
  ...ForcedLunaticDraft,
  args: {
    ...ForcedLunaticDraft.args,
    playerIds: Array.from({ length: 8 }, (_, index) => `p${index + 1}`),
    scriptCharacters: allCharacters.filter(
      (character) =>
        (character.edition === 'tb' && character.type === 'Townsfolk') ||
        ['lunatic', 'poisoner', 'imp', 'pukka', 'po', 'legion'].includes(character.id),
    ),
  },
  render: function StatefulDraft(args) {
    const [draft, setDraft] = useState(() => {
      const config = {
        playerCount: args.playerIds.length,
        setupMode: 'standard' as const,
        presentationMode: 'secret-two-types' as const,
        scriptCharacters: toDraftCharacters(args.scriptCharacters),
      };
      const state = createGameCharacterDraft(args.playerIds, config, () => 0.37);
      const reservedId = getHiddenOutsiderRolls(state)[0].playerId;
      return selectGameCharacterDraftPlayer(state, config, reservedId, () => 0.37);
    });
    return <CharacterDraftDialog {...args} draftState={draft} onDraftChange={setDraft} />;
  },
};
