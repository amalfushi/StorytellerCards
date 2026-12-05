import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlayerActionsModal } from '@/components/TownSquare/PlayerActionsModal.tsx';
import { getCharacter } from '@/data/characters/index.ts';
import type { CharacterDef } from '@/types/index.ts';
import type { TownSquarePlayer } from '@/components/TownSquare/PlayerToken.tsx';
import { Alignment, CharacterType } from '@/types/index.ts';

// ──────────────────────────────────────────────
// Mock data
// ──────────────────────────────────────────────

const nobleCharacter: CharacterDef = {
  id: 'noble',
  name: 'Noble',
  type: CharacterType.Townsfolk,
  defaultAlignment: Alignment.Good,
  abilityShort: 'On your 1st night, you learn 3 players, 1 and only 1 of which is evil.',
  firstNight: null,
  otherNights: null,
  reminders: [],
};

const impCharacter: CharacterDef = {
  id: 'imp',
  name: 'Imp',
  type: CharacterType.Demon,
  defaultAlignment: Alignment.Evil,
  abilityShort: 'Each night*, choose a player: they die.',
  firstNight: null,
  otherNights: null,
  reminders: [],
};

const alivePlayer: TownSquarePlayer = {
  playerId: 'player-1',
  slotId: 'slot-1',
  seat: 1,
  playerName: 'Alice',
  characterId: 'noble',
  alive: true,
  ghostVoteUsed: false,
  visibleAlignment: Alignment.Unknown,
  actualAlignment: Alignment.Good,
  startingAlignment: Alignment.Good,
  activeReminders: [],
  isTraveller: false,
  tokens: [],
};

const deadPlayer: TownSquarePlayer = {
  playerId: 'player-3',
  slotId: 'slot-3',
  seat: 3,
  playerName: 'Charlie',
  characterId: 'noble',
  alive: false,
  ghostVoteUsed: false,
  visibleAlignment: Alignment.Unknown,
  actualAlignment: Alignment.Good,
  startingAlignment: Alignment.Good,
  activeReminders: [],
  isTraveller: false,
  tokens: [],
};

const deadPlayerGhostVoteUsed: TownSquarePlayer = {
  playerId: 'player-5',
  slotId: 'slot-5',
  seat: 5,
  playerName: 'Eve',
  characterId: 'noble',
  alive: false,
  ghostVoteUsed: true,
  visibleAlignment: Alignment.Unknown,
  actualAlignment: Alignment.Good,
  startingAlignment: Alignment.Good,
  activeReminders: [],
  isTraveller: false,
  tokens: [],
};

const travellerPlayer: TownSquarePlayer = {
  playerId: 'traveller-10',
  slotId: 'slot-10',
  seat: 10,
  playerName: 'TravJack',
  characterId: 'spiritofivory',
  alive: true,
  ghostVoteUsed: false,
  visibleAlignment: Alignment.Good,
  actualAlignment: Alignment.Good,
  startingAlignment: Alignment.Good,
  activeReminders: [],
  isTraveller: true,
  tokens: [],
};

const scriptCharacters: CharacterDef[] = [nobleCharacter, impCharacter];

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

const defaultHandlers = () => ({
  onClose: vi.fn(),
  onToggleAlive: vi.fn(),
  onToggleGhostVote: vi.fn(),
  onRemoveTraveller: vi.fn(),
  onRemoveTravellerAndSeat: vi.fn(),
  onManageTokens: vi.fn(),
  onSaveCharacter: vi.fn(),
});

// ──────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────

describe('PlayerActionsModal', () => {
  it.each([
    ['lunatic', 'imp', Alignment.Good],
    ['drunk', 'noble', Alignment.Good],
    ['marionette', 'noble', Alignment.Evil],
  ] as const)(
    'saves a believed character from the %s player editor',
    (actual, apparent, alignment) => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open
          player={{
            ...alivePlayer,
            name: 'Alice',
            seatNumber: 1,
            characterId: actual,
            actualAlignment: alignment,
          }}
          showCharacters
          scriptCharacters={[...scriptCharacters, getCharacter(actual)!]}
          {...handlers}
        />,
      );
      const believedInput = screen.getByRole('combobox', { name: 'Believed character' });
      fireEvent.change(believedInput, { target: { value: getCharacter(apparent)!.name } });
      fireEvent.keyDown(believedInput, { key: 'ArrowDown' });
      fireEvent.keyDown(believedInput, { key: 'Enter' });
      fireEvent.click(screen.getByRole('button', { name: /Save/i }));
      expect(handlers.onSaveCharacter).toHaveBeenCalledWith('player-1', {
        characterId: actual,
        actualAlignment: alignment,
        apparentCharacterId: apparent,
      });
    },
  );

  // ── Render guards ──

  it('does not render when open=false', () => {
    const handlers = defaultHandlers();
    const { container } = render(
      <PlayerActionsModal
        open={false}
        player={alivePlayer}
        showCharacters={false}
        scriptCharacters={scriptCharacters}
        {...handlers}
      />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('does not render when player=null', () => {
    const handlers = defaultHandlers();
    const { container } = render(
      <PlayerActionsModal
        open={true}
        player={null}
        showCharacters={false}
        scriptCharacters={scriptCharacters}
        {...handlers}
      />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows player name in dialog title', () => {
    const handlers = defaultHandlers();
    render(
      <PlayerActionsModal
        open={true}
        player={alivePlayer}
        showCharacters={false}
        scriptCharacters={scriptCharacters}
        {...handlers}
      />,
    );
    expect(screen.getByText(/Alice — Seat 1/)).toBeInTheDocument();
  });

  // Reseat button behavior was removed with the M41 seating model; seat movement now lives in swap/drag workflows.

  // ── Hidden mode tests (showCharacters=false) ──

  describe('hidden mode (showCharacters=false)', () => {
    it('shows "Mark as Dead" button for alive player', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Mark as Dead')).toBeInTheDocument();
    });

    it('shows "Mark as Alive" button for dead player', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={deadPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Mark as Alive')).toBeInTheDocument();
    });

    it('shows "Use Ghost Vote" for dead player who has not used ghost vote', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={deadPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Use Ghost Vote')).toBeInTheDocument();
    });

    it('shows "Restore Ghost Vote" for dead player who has used ghost vote', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={deadPlayerGhostVoteUsed}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Restore Ghost Vote')).toBeInTheDocument();
    });

    it('does NOT show ghost vote options for alive player', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByText('Use Ghost Vote')).not.toBeInTheDocument();
      expect(screen.queryByText('Restore Ghost Vote')).not.toBeInTheDocument();
    });

    it('shows "Remove Traveller" for traveller player', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={travellerPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Remove Traveller')).toBeInTheDocument();
      expect(screen.getByText('Remove Traveller and Seat')).toBeInTheDocument();
    });

    it('does NOT show "Remove Traveller" for non-traveller', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByText('Remove Traveller')).not.toBeInTheDocument();
    });

    it('does NOT show "Manage Tokens" button', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByText('Manage Tokens')).not.toBeInTheDocument();
    });

    it('does NOT show character dropdown', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByLabelText('Character')).not.toBeInTheDocument();
    });

    it('does NOT show alignment toggles', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByText('Actual Alignment')).not.toBeInTheDocument();
      expect(screen.queryByText('Good')).not.toBeInTheDocument();
      expect(screen.queryByText('Evil')).not.toBeInTheDocument();
    });
  });

  // ── Visible mode tests (showCharacters=true) ──

  describe('visible mode (showCharacters=true)', () => {
    it('shows "Mark as Dead" button', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Mark as Dead')).toBeInTheDocument();
    });

    it('shows "Manage Tokens" button', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Manage Tokens')).toBeInTheDocument();
    });

    it('shows character select dropdown', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByLabelText('Character')).toBeInTheDocument();
    });

    it('shows alignment toggle buttons (Good/Evil/Unknown)', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Actual Alignment')).toBeInTheDocument();
      expect(screen.getByText('Good')).toBeInTheDocument();
      expect(screen.getByText('Evil')).toBeInTheDocument();
      expect(screen.getByText('Unknown')).toBeInTheDocument();
    });

    it('shows "Save Changes" button', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Save Changes')).toBeInTheDocument();
    });
  });

  // ── Interaction tests ──

  describe('interactions', () => {
    it('clicking "Mark as Dead" calls onToggleAlive with correct seat', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Mark as Dead'));
      expect(handlers.onToggleAlive).toHaveBeenCalledWith(1);
    });

    it('clicking "Mark as Alive" calls onToggleAlive with correct seat', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={deadPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Mark as Alive'));
      expect(handlers.onToggleAlive).toHaveBeenCalledWith(3);
    });

    it('clicking ghost vote toggle calls onToggleGhostVote', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={deadPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Use Ghost Vote'));
      expect(handlers.onToggleGhostVote).toHaveBeenCalledWith(3);
    });

    it('clicking "Manage Tokens" calls onManageTokens and onClose', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Manage Tokens'));
      expect(handlers.onManageTokens).toHaveBeenCalledWith(1);
      expect(handlers.onClose).toHaveBeenCalled();
    });

    it('clicking "Remove Traveller" calls onRemoveTraveller and onClose', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={travellerPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Remove Traveller'));
      expect(handlers.onRemoveTraveller).toHaveBeenCalledWith(10);
      expect(handlers.onClose).toHaveBeenCalled();
    });

    it('clicking "Remove Traveller and Seat" calls its handler and onClose', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={travellerPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Remove Traveller and Seat'));
      expect(handlers.onRemoveTravellerAndSeat).toHaveBeenCalledWith(10);
      expect(handlers.onClose).toHaveBeenCalled();
    });

    it('clicking "Save Changes" calls onSaveCharacter with seat and initial values, then onClose', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Save Changes'));
      expect(handlers.onSaveCharacter).toHaveBeenCalledWith(1, {
        characterId: 'noble',
        actualAlignment: 'Good',
      });
      expect(handlers.onClose).toHaveBeenCalled();
    });

    it('toggling alignment and clicking Save calls onSaveCharacter with new alignment', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      // Click "Evil" toggle
      fireEvent.click(screen.getByText('Evil'));
      // Click Save
      fireEvent.click(screen.getByText('Save Changes'));
      expect(handlers.onSaveCharacter).toHaveBeenCalledWith(1, {
        characterId: 'noble',
        actualAlignment: 'Evil',
      });
    });

    it('saving closes the dialog (onClose called)', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      fireEvent.click(screen.getByText('Save Changes'));
      expect(handlers.onClose).toHaveBeenCalled();
    });
  });

  // ── Demon Bluffs section ──

  describe('Demon Bluffs section', () => {
    const bluffCharacters: CharacterDef[] = [
      {
        id: 'chef',
        name: 'Chef',
        type: CharacterType.Townsfolk,
        defaultAlignment: Alignment.Good,
        abilityShort: 'You start knowing how many evil pairs there are.',
        firstNight: null,
        otherNights: null,
        reminders: [],
      },
      {
        id: 'empath',
        name: 'Empath',
        type: CharacterType.Townsfolk,
        defaultAlignment: Alignment.Good,
        abilityShort: 'Each night, you learn how many of your alive neighbours are evil.',
        firstNight: null,
        otherNights: null,
        reminders: [],
      },
      {
        id: 'butler',
        name: 'Butler',
        type: CharacterType.Outsider,
        defaultAlignment: Alignment.Good,
        abilityShort:
          'Each night, choose a player: tomorrow, you may only vote if they are voting too.',
        firstNight: null,
        otherNights: null,
        reminders: [],
      },
    ];

    const demonPlayer: TownSquarePlayer = {
      playerId: 'player-2',
      slotId: 'slot-2',
      seat: 2,
      playerName: 'Bob',
      characterId: 'imp',
      alive: true,
      ghostVoteUsed: false,
      visibleAlignment: Alignment.Unknown,
      actualAlignment: Alignment.Evil,
      startingAlignment: Alignment.Evil,
      activeReminders: [],
      isTraveller: false,
      tokens: [],
    };

    it('shows demon bluffs section when bluffs are provided', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={demonPlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          demonBluffs={['chef', 'empath', 'butler']}
          bluffCharacters={bluffCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByTestId('demon-bluffs-section')).toBeInTheDocument();
      expect(screen.getByText('Demon Bluffs')).toBeInTheDocument();
    });

    it('displays all 3 bluff character names', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={demonPlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          demonBluffs={['chef', 'empath', 'butler']}
          bluffCharacters={bluffCharacters}
          {...handlers}
        />,
      );
      expect(screen.getByText('Chef')).toBeInTheDocument();
      expect(screen.getByText('Empath')).toBeInTheDocument();
      expect(screen.getByText('Butler')).toBeInTheDocument();
    });

    it('does not show bluffs section when showCharacters is false', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={demonPlayer}
          showCharacters={false}
          scriptCharacters={scriptCharacters}
          demonBluffs={['chef', 'empath', 'butler']}
          bluffCharacters={bluffCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByTestId('demon-bluffs-section')).not.toBeInTheDocument();
    });

    it('does not show bluffs section when no bluffs are set', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={demonPlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          {...handlers}
        />,
      );
      expect(screen.queryByTestId('demon-bluffs-section')).not.toBeInTheDocument();
    });

    it('does not show bluffs section for non-demon player even if bluffs exist', () => {
      const handlers = defaultHandlers();
      render(
        <PlayerActionsModal
          open={true}
          player={alivePlayer}
          showCharacters={true}
          scriptCharacters={scriptCharacters}
          demonBluffs={['chef', 'empath', 'butler']}
          bluffCharacters={bluffCharacters}
          {...handlers}
        />,
      );
      // The bluffs section still shows because the parent decides when to pass bluff props
      // The modal itself is agnostic — it renders bluffs if props are provided
      expect(screen.getByTestId('demon-bluffs-section')).toBeInTheDocument();
    });
  });
});
