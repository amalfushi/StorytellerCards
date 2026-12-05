import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import { expect, within } from 'storybook/test';
import { getCharacter } from '@/data/characters/index.ts';
import { Alignment } from '@/types/index.ts';
import { PlayerToken, SIZE_MAP } from './PlayerToken';
import { TokenBadges } from './TokenManager';
import {
  mockCharacters,
  alicePlayer,
  charliePlayer,
  bobPlayer,
  dianaPlayer,
  evePlayer,
  travJackPlayer,
  playerWithDrunk,
  playerWithPoisoned,
  playerWithMultipleTokens,
  playerWithManyTokens,
  spiritOfIvory,
} from '../../stories/mockData';
import type { CharacterDef } from '../../types';
import type { StoryPlayer } from '../../stories/mockData';

const noop = () => {};

/** Look up a character definition by id. */
const char = (id: string): CharacterDef | undefined => mockCharacters.find((c) => c.id === id);

/**
 * Wrapper that renders a PlayerToken with TokenBadges around it,
 * simulating how TownSquareTab composes these in production.
 * The badges fan outward from the token's centre (pointing away from
 * a simulated town-square centre above the token).
 */
function PlayerTokenWithBadges({
  player,
  characterDef,
  showCharacters,
  size = 'medium',
}: {
  player: StoryPlayer;
  characterDef?: CharacterDef;
  showCharacters: boolean;
  size?: 'small' | 'medium' | 'large';
}) {
  const tileX = 0;
  const tileY = 0;
  // Simulate the centre being above the token so badges fan downward
  const centerX = 0;
  const centerY = -120;
  const dims = SIZE_MAP[size];
  return (
    <Box sx={{ position: 'relative', display: 'inline-block' }}>
      <PlayerToken
        player={player}
        characterDef={characterDef}
        showCharacters={showCharacters}
        isSelected={false}
        onClick={noop}
        size={size}
      />
      {showCharacters && (player.tokens ?? []).length > 0 && (
        <Box
          sx={{
            position: 'absolute',
            left: '50%',
            top: '50%',
          }}
        >
          <TokenBadges
            tokens={player.tokens ?? []}
            tileX={tileX}
            tileY={tileY}
            centerX={centerX}
            centerY={centerY}
            cardWidth={dims.width}
            cardHeight={dims.height}
          />
        </Box>
      )}
    </Box>
  );
}

const meta = {
  title: 'TownSquare/PlayerToken',
  component: PlayerToken,
  args: {
    showCharacters: false,
    isSelected: false,
    onClick: noop,
    size: 'medium',
  },
  argTypes: {
    showCharacters: { control: 'boolean' },
    isSelected: { control: 'boolean' },
    size: { control: 'select', options: ['small', 'medium', 'large'] },
  },
} satisfies Meta<typeof PlayerToken>;

export default meta;
type Story = StoryObj<typeof meta>;

// ────────────────────────────────────────────────────────
// Day-view stories
// ────────────────────────────────────────────────────────

/** Day view — alive player showing name + seat number. */
export const DayViewAlive: Story = {
  args: {
    player: alicePlayer,
    characterDef: char('noble'),
    showCharacters: false,
  },
};

function secretIdentityPlay(
  actual: string,
  apparent: string,
  artwork: string,
  borderColor: string,
): NonNullable<Story['play']> {
  return async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const actualIcon = canvas.getByAltText(actual);
    const fakeIcon = canvas.getByAltText(apparent);
    await expect(fakeIcon).toHaveAttribute('src', artwork);
    await expect(actualIcon.parentElement).toHaveStyle({ transform: 'none' });
    await expect(fakeIcon.parentElement).toHaveStyle({ borderColor });
    const actualBounds = actualIcon.parentElement!.getBoundingClientRect();
    const fakeBounds = fakeIcon.parentElement!.getBoundingClientRect();
    const tokenBounds = canvas
      .getByRole('button', { name: 'Alice, Seat 1, alive' })
      .getBoundingClientRect();
    await expect(fakeBounds.width).toBeLessThan(actualBounds.width);
    await expect(fakeBounds.left).toBeGreaterThanOrEqual(actualBounds.right);
    await expect(fakeBounds.right).toBeLessThanOrEqual(tokenBounds.right);
    await expect(fakeBounds.bottom).toBeLessThanOrEqual(tokenBounds.bottom);
    await expect(fakeIcon.parentElement).toHaveStyle({
      transform: 'matrix(-0.75, 0, 0, -0.75, 0, 0)',
    });
    await expect(canvas.getByTitle(`Believes: ${apparent}`)).toBeVisible();
  };
}

/** A Good Lunatic keeps the Demon's red artwork inside a blue, inverted believed token. */
export const LunaticBelievingRiot: Story = {
  render: (args) => (
    <Box sx={{ width: SIZE_MAP[args.size].width, height: SIZE_MAP[args.size].height }}>
      <PlayerToken {...args} />
    </Box>
  ),
  args: {
    player: {
      ...alicePlayer,
      characterId: 'lunatic',
      apparentCharacterId: 'riot',
      actualAlignment: Alignment.Good,
    },
    characterDef: getCharacter('lunatic'),
    apparentCharacterDef: getCharacter('riot'),
    showCharacters: true,
  },
  play: secretIdentityPlay('Lunatic', 'Riot', '/icons/characters/riotIcon_e.webp', '#1976d2'),
};

/** Smallest token layout on a phone still fits both identities without clipping. */
export const LunaticBelievingRiotMobile: Story = {
  ...LunaticBelievingRiot,
  args: { ...LunaticBelievingRiot.args, size: 'small' },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};

/** A Drunk uses a regular Drunk token and an inverted blue Tea Lady token with a blue ring. */
export const DrunkBelievingTeaLady: Story = {
  ...LunaticBelievingRiot,
  args: {
    ...LunaticBelievingRiot.args,
    player: {
      ...alicePlayer,
      characterId: 'drunk',
      apparentCharacterId: 'tealady',
      actualAlignment: Alignment.Good,
    },
    characterDef: getCharacter('drunk'),
    apparentCharacterDef: getCharacter('tealady'),
    size: 'small',
  },
  play: secretIdentityPlay('Drunk', 'Tea Lady', '/icons/characters/tealadyIcon_g.webp', '#1976d2'),
};

/** A Marionette keeps an upright red token beside an inverted blue Cannibal with a red ring. */
export const MarionetteBelievingCannibal: Story = {
  ...LunaticBelievingRiot,
  args: {
    ...LunaticBelievingRiot.args,
    player: {
      ...alicePlayer,
      characterId: 'marionette',
      apparentCharacterId: 'cannibal',
      actualAlignment: Alignment.Evil,
    },
    characterDef: getCharacter('marionette'),
    apparentCharacterDef: getCharacter('cannibal'),
    size: 'small',
  },
  play: secretIdentityPlay(
    'Marionette',
    'Cannibal',
    '/icons/characters/cannibalIcon_g.webp',
    '#d32f2f',
  ),
};

/** A Marionette displays Good character artwork inside the actual Evil alignment ring. */
export const MarionetteBelievingNoble: Story = {
  args: {
    player: {
      ...alicePlayer,
      characterId: 'marionette',
      apparentCharacterId: 'noble',
      actualAlignment: Alignment.Evil,
    },
    characterDef: getCharacter('marionette'),
    apparentCharacterDef: getCharacter('noble'),
    showCharacters: true,
  },
  play: async ({ canvasElement }) => {
    const icon = within(canvasElement).getByAltText('Noble');
    await expect(icon).toHaveAttribute('src', '/icons/characters/nobleIcon_g.webp');
    await expect(icon.parentElement).toHaveStyle({ borderColor: '#d32f2f' });
  },
};

/** Day view — dead player with faded appearance and ghost indicator. */
export const DayViewDead: Story = {
  args: {
    player: charliePlayer,
    characterDef: char('fortuneteller'),
    showCharacters: false,
  },
};

// ────────────────────────────────────────────────────────
// Night-view stories (showCharacters = true)
// ────────────────────────────────────────────────────────

/** Night view — townsfolk character with blue icon and blue border. */
export const NightViewTownsfolk: Story = {
  args: {
    player: alicePlayer,
    characterDef: char('noble'),
    showCharacters: true,
  },
};

/** Night view — demon character with dark red icon and evil border. */
export const NightViewDemon: Story = {
  args: {
    player: bobPlayer,
    characterDef: char('imp'),
    showCharacters: true,
  },
};

/** Night view — minion character with red styling. */
export const NightViewMinion: Story = {
  args: {
    player: dianaPlayer,
    characterDef: char('cerenovus'),
    showCharacters: true,
  },
};

// ────────────────────────────────────────────────────────
// State variations
// ────────────────────────────────────────────────────────

/** Dead player who has used their ghost vote — shows crossed-out ballot. */
export const GhostVoteUsed: Story = {
  args: {
    player: evePlayer,
    characterDef: char('drunk'),
    showCharacters: false,
  },
};

/** Traveller token — split blue/red border in night view. */
export const TravellerToken: Story = {
  args: {
    player: travJackPlayer,
    characterDef: undefined,
    showCharacters: true,
  },
};

/** Selected token — elevated with highlighted ring. */
export const Selected: Story = {
  args: {
    player: alicePlayer,
    characterDef: char('noble'),
    showCharacters: false,
    isSelected: true,
  },
};

// ────────────────────────────────────────────────────────
// Size variations
// ────────────────────────────────────────────────────────

/** Small size — compact token for 15+ player games. */
export const SmallSize: Story = {
  args: {
    player: alicePlayer,
    characterDef: char('noble'),
    showCharacters: true,
    size: 'small',
  },
};

/** Large size — roomy token for 5–8 player games. */
export const LargeSize: Story = {
  args: {
    player: alicePlayer,
    characterDef: char('noble'),
    showCharacters: true,
    size: 'large',
  },
};

// ────────────────────────────────────────────────────────
// Hidden mode stories (Phase 7B)
// ────────────────────────────────────────────────────────

/**
 * Hidden mode — regular (non-traveller) player.
 * Only shows name, seat number, and death info. No character icon or alignment.
 */
export const HiddenModeRegularPlayer: Story = {
  args: {
    player: alicePlayer,
    characterDef: char('noble'),
    showCharacters: false,
    size: 'medium',
  },
};

/**
 * Hidden mode — traveller player.
 * Shows character icon with blue/red split border but no alignment tint.
 * Traveller identity is always public knowledge.
 */
export const HiddenModeTraveller: Story = {
  args: {
    player: travJackPlayer,
    characterDef: spiritOfIvory,
    showCharacters: false,
    size: 'medium',
  },
};

/**
 * Visible mode with tokens — full info shown including token badges.
 * Demonstrates the complete night-view state with character, alignment, and token badges.
 */
export const VisibleModeWithTokens: StoryObj = {
  render: () => (
    <PlayerTokenWithBadges
      player={playerWithMultipleTokens}
      characterDef={char('cerenovus')}
      showCharacters={true}
    />
  ),
};

// ────────────────────────────────────────────────────────
// Token stories (F3-16)
// ────────────────────────────────────────────────────────

/** Player with a Drunk token — shows single blue badge (night view). */
export const WithDrunkToken: StoryObj = {
  render: () => (
    <PlayerTokenWithBadges
      player={playerWithDrunk}
      characterDef={char('noble')}
      showCharacters={true}
    />
  ),
};

/** Player with a Poisoned token — shows single purple badge (night view). */
export const WithPoisonedToken: StoryObj = {
  render: () => (
    <PlayerTokenWithBadges
      player={playerWithPoisoned}
      characterDef={char('imp')}
      showCharacters={true}
    />
  ),
};

/** Player with Drunk + 3 custom tokens — fan of 4 badges (night view). */
export const WithMultipleTokens: StoryObj = {
  render: () => (
    <PlayerTokenWithBadges
      player={playerWithMultipleTokens}
      characterDef={char('cerenovus')}
      showCharacters={true}
    />
  ),
};

/** Worst case: 1 Drunk + 1 Poisoned + 8 custom tokens (10 total, night view). */
export const WithManyTokens: StoryObj = {
  render: () => (
    <PlayerTokenWithBadges
      player={playerWithManyTokens}
      characterDef={char('fortuneteller')}
      showCharacters={true}
    />
  ),
};
