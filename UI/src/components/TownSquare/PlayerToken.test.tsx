import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlayerToken, SIZE_MAP } from '@/components/TownSquare/PlayerToken.tsx';
import type { CharacterDef } from '@/types/index.ts';
import type { TownSquarePlayer } from '@/components/TownSquare/PlayerToken.tsx';
import { CharacterType, Alignment } from '@/types/index.ts';
import { getCharacter } from '@/data/characters/index.ts';

// ──────────────────────────────────────────────
// Mock CharacterDetailModal
// ──────────────────────────────────────────────

vi.mock('@/components/common/CharacterDetailModal.tsx', () => ({
  CharacterDetailModal: ({
    open,
    onClose,
    character,
  }: {
    open: boolean;
    onClose: () => void;
    character: CharacterDef | null;
  }) =>
    open ? (
      <div data-testid="character-detail-modal">
        <span>{character?.name}</span>
        <button onClick={onClose}>Close Modal</button>
      </div>
    ) : null,
}));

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

// ──────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────

describe('PlayerToken', () => {
  it.each([
    ['lunatic', 'riot', Alignment.Good, '_e.webp', '#1976d2'],
    ['drunk', 'tealady', Alignment.Good, '_g.webp', '#1976d2'],
    ['marionette', 'cannibal', Alignment.Evil, '_g.webp', '#d32f2f'],
  ] as const)(
    'shows the %s believed icon with native artwork and the player alignment ring',
    (actual, apparent, alignment, suffix, borderColor) => {
      const believed = getCharacter(apparent)!;
      render(
        <PlayerToken
          size="small"
          player={{
            ...alivePlayer,
            characterId: actual,
            apparentCharacterId: apparent,
            actualAlignment: alignment,
          }}
          characterDef={getCharacter(actual)}
          apparentCharacterDef={believed}
          showCharacters
          isSelected={false}
          onClick={vi.fn()}
        />,
      );
      const icon = screen.getByAltText(believed.name);
      expect(screen.getByAltText(getCharacter(actual)!.name)).toHaveAttribute(
        'src',
        `/icons/characters/${actual}Icon${alignment === Alignment.Evil ? '_e' : '_g'}.webp`,
      );
      expect(icon.getAttribute('src')).toContain(suffix);
      expect(icon.parentElement).toHaveStyle({
        borderColor,
        transform: 'rotate(180deg) scale(0.75)',
      });
      expect(screen.getByTitle(`Believes: ${believed.name}`)).toBeInTheDocument();
    },
  );

  it('keeps both secret identities hidden from the day view', () => {
    render(
      <PlayerToken
        size="small"
        player={{ ...alivePlayer, characterId: 'lunatic', apparentCharacterId: 'riot' }}
        characterDef={getCharacter('lunatic')}
        apparentCharacterDef={getCharacter('riot')}
        showCharacters={false}
        isSelected={false}
        onClick={vi.fn()}
      />,
    );
    expect(screen.queryByAltText('Lunatic')).not.toBeInTheDocument();
    expect(screen.queryByAltText('Riot')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Believes: Riot')).not.toBeInTheDocument();
  });

  it('opens the believed character details without opening player actions', () => {
    const onClick = vi.fn();
    render(
      <PlayerToken
        size="small"
        player={{ ...alivePlayer, characterId: 'lunatic', apparentCharacterId: 'riot' }}
        characterDef={getCharacter('lunatic')}
        apparentCharacterDef={getCharacter('riot')}
        showCharacters
        isSelected={false}
        onClick={onClick}
      />,
    );
    fireEvent.click(screen.getByAltText('Riot'));
    expect(screen.getByTestId('character-detail-modal')).toHaveTextContent('Riot');
    expect(onClick).not.toHaveBeenCalled();
  });

  const defaultProps = {
    showCharacters: false,
    isSelected: false,
    onClick: vi.fn(),
    size: 'medium' as const,
  };

  it('renders without crashing', () => {
    const { container } = render(
      <PlayerToken player={alivePlayer} characterDef={nobleCharacter} {...defaultProps} />,
    );
    expect(container).toBeTruthy();
  });

  it('shows player name', () => {
    render(<PlayerToken player={alivePlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });

  it('shows seat number', () => {
    render(<PlayerToken player={alivePlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('shows character icon when showCharacters is true', () => {
    render(
      <PlayerToken
        player={alivePlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={true}
      />,
    );
    // Character icon is now an <img> with alt text
    expect(screen.getByAltText('Noble')).toBeInTheDocument();
  });

  it('shows abbreviated character name when showCharacters is true', () => {
    render(
      <PlayerToken
        player={alivePlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={true}
      />,
    );
    // "Noble" is ≤ 8 chars, so full name is shown
    expect(screen.getByText('Noble')).toBeInTheDocument();
  });

  it('hides character icon when showCharacters is false', () => {
    render(
      <PlayerToken
        player={alivePlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={false}
      />,
    );
    // Should NOT show the character icon img
    expect(screen.queryByAltText('Noble')).not.toBeInTheDocument();
  });

  it('has correct aria-label for alive player', () => {
    render(<PlayerToken player={alivePlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.getByLabelText('Alice, Seat 1, alive')).toBeInTheDocument();
  });

  it('has correct aria-label for dead player', () => {
    render(<PlayerToken player={deadPlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.getByLabelText('Charlie, Seat 3, dead')).toBeInTheDocument();
  });

  it('shows dead indicator for dead players', () => {
    render(<PlayerToken player={deadPlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.getByText('💀')).toBeInTheDocument();
  });

  it('shows alive indicator for alive players', () => {
    render(<PlayerToken player={alivePlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.getByText('●')).toBeInTheDocument();
  });

  it('shows ghost vote used indicator for dead players', () => {
    render(
      <PlayerToken
        player={deadPlayerGhostVoteUsed}
        characterDef={nobleCharacter}
        {...defaultProps}
      />,
    );
    expect(screen.getByTitle('Ghost vote used')).toBeInTheDocument();
  });

  it('does not show ghost vote indicator when not used', () => {
    render(<PlayerToken player={deadPlayer} characterDef={nobleCharacter} {...defaultProps} />);
    expect(screen.queryByTitle('Ghost vote used')).not.toBeInTheDocument();
  });

  it('click handler is called', () => {
    const onClick = vi.fn();
    render(
      <PlayerToken
        player={alivePlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        onClick={onClick}
      />,
    );
    fireEvent.click(screen.getByLabelText('Alice, Seat 1, alive'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('character icon click opens detail modal (with stopPropagation)', () => {
    const onClick = vi.fn();
    render(
      <PlayerToken
        player={alivePlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={true}
        onClick={onClick}
      />,
    );
    // Click the character icon (img with alt "Noble")
    fireEvent.click(screen.getByAltText('Noble'));
    // Modal should open
    expect(screen.getByTestId('character-detail-modal')).toBeInTheDocument();
    // The parent onClick should NOT be called (stopPropagation)
    expect(onClick).not.toHaveBeenCalled();
  });

  it('renders traveller player', () => {
    const { container } = render(<PlayerToken player={travellerPlayer} {...defaultProps} />);
    expect(container).toBeTruthy();
    expect(screen.getByText('TravJack')).toBeInTheDocument();
  });

  it('shows fallback icon when no characterDef provided', () => {
    render(<PlayerToken player={alivePlayer} {...defaultProps} showCharacters={true} />);
    // With no characterDef, characterId is 'noble' but name is '?'
    // The img will render with alt='?' (or fallback letter '?')
    // Since characterId exists, it renders an img first
    const img = screen.getByRole('img');
    expect(img).toBeInTheDocument();
  });

  it('shows "—" for character name when no characterDef provided', () => {
    render(<PlayerToken player={alivePlayer} {...defaultProps} showCharacters={true} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  // ──────────────────────────────────────────────
  // Phase 3 new tests — SIZE_MAP structure
  // ──────────────────────────────────────────────

  it('SIZE_MAP uses width/height (not box)', () => {
    // SIZE_MAP should have width and height properties, not box
    for (const key of Object.keys(SIZE_MAP) as (keyof typeof SIZE_MAP)[]) {
      expect(SIZE_MAP[key]).toHaveProperty('width');
      expect(SIZE_MAP[key]).toHaveProperty('height');
      expect(SIZE_MAP[key]).not.toHaveProperty('box');
    }
  });

  it('SIZE_MAP uses square tokens (width === height)', () => {
    for (const key of Object.keys(SIZE_MAP) as (keyof typeof SIZE_MAP)[]) {
      expect(SIZE_MAP[key].height).toBe(SIZE_MAP[key].width);
    }
  });

  // ──────────────────────────────────────────────
  // Phase 3 new tests — traveller visibility in hidden mode
  // ──────────────────────────────────────────────

  it('shows traveller icon even when showCharacters is false', () => {
    const spiritOfIvory: CharacterDef = {
      id: 'spiritofivory',
      name: 'Spirit of Ivory',
      type: CharacterType.Traveller,
      defaultAlignment: Alignment.Good,
      abilityShort: 'Can do traveller things.',
      firstNight: null,
      otherNights: null,
      reminders: [],
    };
    render(
      <PlayerToken
        player={travellerPlayer}
        characterDef={spiritOfIvory}
        {...defaultProps}
        showCharacters={false}
      />,
    );
    // Traveller icon should be visible even in day mode (public info)
    expect(screen.getByAltText('Spirit of Ivory')).toBeInTheDocument();
  });

  it('hides character icon for non-traveller in hidden mode', () => {
    render(
      <PlayerToken
        player={alivePlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={false}
      />,
    );
    // Non-traveller icon should NOT be shown in day mode
    expect(screen.queryByAltText('Noble')).not.toBeInTheDocument();
  });

  // ──────────────────────────────────────────────
  // Phase 3 new tests — alignment tint hidden in day mode
  // ──────────────────────────────────────────────

  it('does not apply alignment tint in hidden mode for non-traveller', () => {
    const goodPlayer: TownSquarePlayer = {
      ...alivePlayer,
      actualAlignment: Alignment.Good,
      visibleAlignment: Alignment.Unknown,
    };
    const { container } = render(
      <PlayerToken
        player={goodPlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={false}
      />,
    );
    // In hidden mode with Unknown visible alignment, the background should
    // be plain 'background.paper', not an alignment rgba tint.
    // Check that the container does NOT have the good alignment tint colour
    const outerEl = container.firstChild as HTMLElement;
    const style = window.getComputedStyle(outerEl);
    expect(style.backgroundColor).not.toContain('rgba(25, 118, 210');
    expect(style.backgroundColor).not.toContain('rgba(211, 47, 47');
  });

  // ──────────────────────────────────────────────
  // M28: Alignment icon variant tests
  // ──────────────────────────────────────────────

  it('renders Good alignment icon variant when showCharacters is true', () => {
    const goodPlayer: TownSquarePlayer = {
      ...alivePlayer,
      actualAlignment: Alignment.Good,
    };
    render(
      <PlayerToken
        player={goodPlayer}
        characterDef={nobleCharacter}
        {...defaultProps}
        showCharacters={true}
      />,
    );
    const img = screen.getByAltText('Noble');
    expect(img).toHaveAttribute('src', '/icons/characters/nobleIcon_g.webp');
  });

  it('renders Evil alignment icon variant for evil player', () => {
    const evilPlayer: TownSquarePlayer = {
      ...alivePlayer,
      characterId: 'imp',
      actualAlignment: Alignment.Evil,
    };
    const impCharacter: CharacterDef = {
      ...nobleCharacter,
      id: 'imp',
      name: 'Imp',
      type: CharacterType.Demon,
      defaultAlignment: Alignment.Evil,
    };
    render(
      <PlayerToken
        player={evilPlayer}
        characterDef={impCharacter}
        {...defaultProps}
        showCharacters={true}
      />,
    );
    const img = screen.getByAltText('Imp');
    expect(img).toHaveAttribute('src', '/icons/characters/impIcon_e.webp');
  });
});
