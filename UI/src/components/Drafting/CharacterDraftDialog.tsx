import { useEffect, useMemo, useRef, useState } from 'react';
import CasinoIcon from '@mui/icons-material/Casino';
import RefreshIcon from '@mui/icons-material/Refresh';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import type {
  CharacterDef,
  CharacterDraftSetupMode,
  CharacterDraftState,
  CharacterDraftCounts,
  PlayerId,
} from '@/types/index.ts';
import { CharacterDraftRoller } from '@/components/Drafting/CharacterDraftRoller.tsx';
import { CharacterIconImage } from '@/components/common/CharacterIconImage.tsx';
import { getCharacterTypeColor } from '@/components/common/characterTypeColor.ts';
import {
  DraftPresentationMode,
  getDefaultDraftTypeMultipliers,
  toDraftCharacters,
  type DraftPick,
  type DraftSessionConfig,
  type DraftTypeMultipliers,
} from '@/utils/drafting/draftSession.ts';
import { DraftSetupMode, isProductionDraftSetupMode } from '@/utils/drafting/draftRules.ts';
import {
  createGameCharacterDraft,
  getGameCharacterDraftHiddenCharacterRolls,
  isGameCharacterDraftLunaticDemonsForced,
  getDraftExpectedCharacterCounts,
  regenerateGameCharacterDraftOffer,
  resolveGameCharacterDraft,
  selectGameCharacterDraftPlayer,
  setGameCharacterDraftLunaticDemonsForced,
  upgradeLegacyGameCharacterDraft,
  updateGameCharacterDraftSetup,
} from '@/utils/drafting/gameCharacterDraft.ts';
import {
  getDefaultDraftCounts,
  hasLegalDraftCompletion,
  isValidDraftCounts,
} from '@/utils/drafting/draftFeasibility.ts';

const SETUP_MODE_LABELS: Readonly<Record<CharacterDraftSetupMode, string>> = {
  standard: 'Standard',
  atheist: 'Atheist',
  legion: 'Legion',
  lilmonsta: "Lil' Monsta",
  summoner: 'Summoner',
  kazali: 'Kazali',
};

const SETUP_MODE_CHARACTER_IDS: Readonly<Partial<Record<CharacterDraftSetupMode, string>>> = {
  atheist: 'atheist',
  legion: 'legion',
  lilmonsta: 'lilmonsta',
  summoner: 'summoner',
  kazali: 'kazali',
};

const PRESENTATION_MODE_LABELS: Readonly<Record<DraftPresentationMode, string>> = {
  open: 'Open character draft',
  'secret-single-type': 'Secret single character type',
  'secret-two-types': 'Secret two character types',
};

const VARIABLE_MODIFIER_OPTIONS: Readonly<
  Record<string, { label: string; values: readonly number[] }>
> = {
  balloonist: { label: 'Balloonist Outsider change', values: [0, 1] },
  hermit: { label: 'Hermit Outsider change', values: [-1, 0] },
  godfather: { label: 'Godfather Outsider change', values: [-1, 1] },
  xaan: { label: 'Xaan Outsider count', values: [0, 1, 2, 3, 4] },
  lordoftyphon: {
    label: 'Lord of Typhon Outsider change',
    values: [-4, -3, -2, -1, 0, 1, 2, 3, 4],
  },
};

export interface CharacterDraftDialogProps {
  open: boolean;
  playerIds: PlayerId[];
  playerNames: Readonly<Record<PlayerId, string>>;
  playerColors?: Readonly<Record<PlayerId, string>>;
  scriptCharacters: CharacterDef[];
  draftState?: CharacterDraftState;
  onClose: () => void;
  onDraftChange: (draft: CharacterDraftState) => void;
  onDraftComplete: (draft: CharacterDraftState) => void;
}

interface DraftHandoffSnapshot {
  playerId: PlayerId;
  revision: number;
}

interface DraftSelectionConfirmation {
  playerId: PlayerId;
  apparentCharacterId: string;
}

export function CharacterDraftDialog({
  open,
  playerIds,
  playerNames,
  playerColors = {},
  scriptCharacters,
  draftState,
  onClose,
  onDraftChange,
  onDraftComplete,
}: CharacterDraftDialogProps) {
  const [setupMode, setSetupMode] = useState<CharacterDraftSetupMode>('standard');
  const [presentationMode, setPresentationMode] = useState<DraftPresentationMode>(
    DraftPresentationMode.Open,
  );
  const [privateHandoff, setPrivateHandoff] = useState<DraftHandoffSnapshot | null>(null);
  const [selectionConfirmation, setSelectionConfirmation] =
    useState<DraftSelectionConfirmation | null>(null);
  const [draftError, setDraftError] = useState<string>();
  const [countEdits, setCountEdits] = useState<CharacterDraftCounts>();
  const [rollMultipliersByPlayer, setRollMultipliersByPlayer] = useState<
    Record<PlayerId, DraftTypeMultipliers>
  >({});
  const draftStateRef = useRef(draftState);
  const upgradedLegacyDraftRef = useRef<CharacterDraftState | undefined>(undefined);
  const isResolvingRef = useRef(false);

  useEffect(() => {
    draftStateRef.current = draftState;
  }, [draftState]);

  const draftCharacters = useMemo(() => toDraftCharacters(scriptCharacters), [scriptCharacters]);
  const draftableCharacters = useMemo(() => {
    const draftableIds = new Set(draftCharacters.map((character) => character.id));
    return scriptCharacters.filter((character) => draftableIds.has(character.id));
  }, [draftCharacters, scriptCharacters]);
  const scriptCharacterIds = useMemo(
    () => new Set(draftCharacters.map((character) => character.id)),
    [draftCharacters],
  );
  const availableSetupModes = useMemo(
    () =>
      Object.values(DraftSetupMode).filter((mode) => {
        if (!isProductionDraftSetupMode(mode)) return false;
        if (mode === DraftSetupMode.Standard) return true;
        const characterId = SETUP_MODE_CHARACTER_IDS[mode];
        return characterId !== undefined && scriptCharacterIds.has(characterId);
      }),
    [scriptCharacterIds],
  );
  const characterById = useMemo(
    () => new Map(scriptCharacters.map((character) => [character.id, character])),
    [scriptCharacters],
  );
  const config: DraftSessionConfig = useMemo(
    () => ({
      playerCount: playerIds.length,
      scriptCharacters: draftCharacters,
      setupMode: (draftState?.setupMode ?? setupMode) as DraftSetupMode,
      presentationMode: draftState?.presentationMode ?? presentationMode,
      variableModifierValues: draftState?.variableModifierValues,
      characterCopyTargets: draftState?.characterCopyTargets,
      baseCounts: draftState ? draftState.baseCounts : countEdits,
    }),
    [draftCharacters, draftState, countEdits, playerIds.length, presentationMode, setupMode],
  );

  useEffect(() => {
    if (!open || !draftState || upgradedLegacyDraftRef.current === draftState) return;

    const upgradedDraft = upgradeLegacyGameCharacterDraft(draftState, config);
    if (upgradedDraft === draftState) return;

    upgradedLegacyDraftRef.current = draftState;
    onDraftChange(upgradedDraft);
  }, [config, draftState, onDraftChange, open]);

  const currentEntry = draftState?.activePlayerId
    ? draftState.entries.find((entry) => entry.playerId === draftState.activePlayerId)
    : undefined;
  const currentPlayerName = currentEntry
    ? (playerNames[currentEntry.playerId] ?? 'Unknown player')
    : '';
  const hiddenCharacterRolls = draftState
    ? getGameCharacterDraftHiddenCharacterRolls(draftState)
    : [];
  const rollMultipliers =
    (currentEntry && rollMultipliersByPlayer[currentEntry.playerId]) ??
    getDefaultDraftTypeMultipliers(config.setupMode);
  const hiddenIdentityOptions = currentEntry
    ? Object.entries(currentEntry.offer.actualCharacterIdsByOfferedId ?? {}).reduce<
        Array<{
          actualCharacterId: string;
          actualCharacter: CharacterDef | undefined;
          apparentCharacters: Array<{ id: string; character: CharacterDef | undefined }>;
        }>
      >((groups, [apparentCharacterId, actualCharacterId]) => {
        if (actualCharacterId === apparentCharacterId) return groups;
        const existingGroup = groups.find((group) => group.actualCharacterId === actualCharacterId);
        const apparentCharacter = {
          id: apparentCharacterId,
          character: characterById.get(apparentCharacterId),
        };
        if (existingGroup) {
          existingGroup.apparentCharacters.push(apparentCharacter);
        } else {
          groups.push({
            actualCharacterId,
            actualCharacter: characterById.get(actualCharacterId),
            apparentCharacters: [apparentCharacter],
          });
        }
        return groups;
      }, [])
    : [];
  const privateHandoffEntry =
    privateHandoff &&
    draftState?.activePlayerId === privateHandoff.playerId &&
    draftState.revision === privateHandoff.revision
      ? currentEntry
      : undefined;
  const privateHandoffExpired = privateHandoff !== null && privateHandoffEntry === undefined;
  const completedCount =
    draftState?.entries.filter((entry) => entry.actualCharacterId !== undefined).length ?? 0;
  const committedCharacterIds = useMemo(
    () =>
      draftState?.entries
        .map((entry) => entry.actualCharacterId)
        .filter((id): id is string => id !== undefined) ?? [],
    [draftState?.entries],
  );
  const countMode = (draftState?.setupMode ?? setupMode) as CharacterDraftSetupMode;
  const configuredModifiers = useMemo(
    () => draftState?.variableModifierValues ?? {},
    [draftState?.variableModifierValues],
  );
  const pendingModifierId = committedCharacterIds.find(
    (id) =>
      VARIABLE_MODIFIER_OPTIONS[id] !== undefined &&
      draftState?.variableModifierValues?.[id] === undefined,
  );
  const pendingModifierControl = pendingModifierId
    ? VARIABLE_MODIFIER_OPTIONS[pendingModifierId]
    : undefined;
  const villageIdiotCount = committedCharacterIds.filter((id) => id === 'villageidiot').length;
  const needsVillageIdiotTarget =
    villageIdiotCount > 0 && draftState?.characterCopyTargets?.villageidiot === undefined;
  const hasPendingSetupChoice = pendingModifierControl !== undefined || needsVillageIdiotTarget;
  const legalModifierValues = useMemo(
    () =>
      pendingModifierId && pendingModifierControl
        ? pendingModifierControl.values.filter((value) =>
            hasLegalDraftCompletion({
              playerCount: playerIds.length,
              scriptCharacters: draftCharacters,
              committedCharacterIds,
              setupMode: countMode as DraftSetupMode,
              variableModifierValues: {
                ...configuredModifiers,
                [pendingModifierId]: value,
              },
              characterCopyTargets: draftState?.characterCopyTargets,
              baseCounts: draftState?.baseCounts,
            }),
          )
        : [],
    [
      committedCharacterIds,
      configuredModifiers,
      countMode,
      draftCharacters,
      draftState?.characterCopyTargets,
      draftState?.baseCounts,
      pendingModifierControl,
      pendingModifierId,
      playerIds.length,
    ],
  );
  const legalVillageIdiotTargets = useMemo(
    () =>
      needsVillageIdiotTarget
        ? [1, 2, 3].filter(
            (copies) =>
              copies >= villageIdiotCount &&
              hasLegalDraftCompletion({
                playerCount: playerIds.length,
                scriptCharacters: draftCharacters,
                committedCharacterIds,
                setupMode: countMode as DraftSetupMode,
                variableModifierValues: draftState?.variableModifierValues,
                baseCounts: draftState?.baseCounts,
                characterCopyTargets: {
                  ...draftState?.characterCopyTargets,
                  villageidiot: copies,
                },
              }),
          )
        : [],
    [
      committedCharacterIds,
      countMode,
      draftCharacters,
      draftState?.characterCopyTargets,
      draftState?.variableModifierValues,
      draftState?.baseCounts,
      needsVillageIdiotTarget,
      playerIds.length,
      villageIdiotCount,
    ],
  );
  const setupTargets = draftState
    ? getDraftExpectedCharacterCounts(draftState, playerIds.length, draftCharacters)
    : null;
  const editableCounts =
    countEdits ?? draftState?.baseCounts ?? getDefaultDraftCounts(playerIds.length, countMode);
  const countsTotal = Object.values(editableCounts).reduce((total, count) => total + count, 0);
  const validCounts =
    isValidDraftCounts(editableCounts, playerIds.length) &&
    (countMode !== 'legion' || (editableCounts.Minion === 0 && editableCounts.Demon > 0));

  const handleApplyCounts = (baseCounts: CharacterDraftCounts | null) => {
    if (!draftState) return;
    try {
      onDraftChange(updateGameCharacterDraftSetup(draftState, config, { baseCounts }));
      setCountEdits(undefined);
      setPrivateHandoff(null);
      setRollMultipliersByPlayer({});
      setDraftError(undefined);
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : 'These counts could not be applied.');
    }
  };

  const countEditor = (
    <Accordion disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography>Advanced character counts</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Defaults rarely need changing. These are base counts; character setup modifiers still
            apply. Legion good-type targets adapt to picks while the configured good/evil split
            stays fixed.
          </Typography>
          <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
            {(['Townsfolk', 'Outsider', 'Minion', 'Demon'] as const).map((type) => (
              <TextField
                key={type}
                label={`${type} expected count`}
                type="number"
                value={editableCounts[type]}
                disabled={
                  draftState?.status === 'complete' || (countMode === 'legion' && type === 'Minion')
                }
                slotProps={{ htmlInput: { min: 0, max: playerIds.length, step: 1 } }}
                sx={{ flex: '1 1 130px' }}
                onChange={(event) =>
                  setCountEdits({ ...editableCounts, [type]: Number(event.target.value) })
                }
              />
            ))}
          </Stack>
          <Typography variant="body2" color={validCounts ? 'text.secondary' : 'error'}>
            {countsTotal} of {playerIds.length} players. Counts must be non-negative whole numbers
            totaling {playerIds.length}.
            {countMode === 'legion' && ' Legion requires at least one Demon and no Minions.'}
          </Typography>
          <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
            {draftState && (
              <Button
                onClick={() => handleApplyCounts(editableCounts)}
                disabled={!validCounts || draftState.status === 'complete' || hasPendingSetupChoice}
              >
                Apply character counts
              </Button>
            )}
            <Button
              disabled={draftState?.status === 'complete'}
              onClick={() => {
                if (draftState) handleApplyCounts(null);
                else setCountEdits(undefined);
              }}
            >
              Reset counts to defaults
            </Button>
          </Stack>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );

  const handleStart = () => {
    setRollMultipliersByPlayer({});
    onDraftChange(createGameCharacterDraft(playerIds, config));
  };

  const handleRollMultiplier = (type: keyof DraftTypeMultipliers, value: number) => {
    if (!draftState || !currentEntry) return;
    const typeMultipliers = { ...rollMultipliers, [type]: value };
    setRollMultipliersByPlayer((previous) => ({
      ...previous,
      [currentEntry.playerId]: typeMultipliers,
    }));
    onDraftChange(regenerateGameCharacterDraftOffer(draftState, { ...config, typeMultipliers }));
  };

  const handleSelectPlayer = (playerId: PlayerId) => {
    if (!draftState || hasPendingSetupChoice) return;
    isResolvingRef.current = false;
    setPrivateHandoff(null);
    setSelectionConfirmation(null);
    setDraftError(undefined);
    onDraftChange(selectGameCharacterDraftPlayer(draftState, config, playerId));
  };

  const handleForceLunatic = (checked: boolean) => {
    if (!draftState) return;
    try {
      const forcedDraft = setGameCharacterDraftLunaticDemonsForced(draftState, config, checked);
      setPrivateHandoff(null);
      setSelectionConfirmation(null);
      setDraftError(undefined);
      onDraftChange(forcedDraft);
    } catch (error) {
      setDraftError(
        error instanceof Error ? error.message : 'The Lunatic offer could not be generated.',
      );
    }
  };

  const handleModifierValue = (characterId: string, value: number) => {
    if (!draftState) return;
    onDraftChange(
      updateGameCharacterDraftSetup(draftState, config, {
        variableModifierValues: {
          ...draftState.variableModifierValues,
          [characterId]: value,
        },
      }),
    );
  };

  const handleVillageIdiotTarget = (copies: number) => {
    if (!draftState) return;
    onDraftChange(
      updateGameCharacterDraftSetup(draftState, config, {
        characterCopyTargets: {
          ...draftState.characterCopyTargets,
          villageidiot: copies,
        },
      }),
    );
  };

  const handleResolve = (characterId: string, resolution: DraftPick['resolution']) => {
    if (isResolvingRef.current) return;
    isResolvingRef.current = true;

    const latestDraftState = draftStateRef.current;
    if (
      !latestDraftState ||
      !privateHandoff ||
      latestDraftState.activePlayerId !== privateHandoff.playerId ||
      latestDraftState.revision !== privateHandoff.revision
    ) {
      setDraftError(
        'This private offer expired. Select the player again to generate a fresh offer.',
      );
      setPrivateHandoff(null);
      return;
    }

    try {
      const resolvedDraft = resolveGameCharacterDraft(
        latestDraftState,
        config,
        characterId,
        resolution,
      );
      onDraftChange(resolvedDraft);
      setRollMultipliersByPlayer({});
      setDraftError(undefined);
      setSelectionConfirmation({
        playerId: privateHandoff.playerId,
        apparentCharacterId: characterId,
      });
      setPrivateHandoff(null);
    } catch (error) {
      setDraftError(
        error instanceof Error
          ? error.message
          : 'This character could not be selected. Generate a fresh offer and try again.',
      );
      setPrivateHandoff(null);
    }
  };

  const handlePrivateDialogExited = () => {
    setPrivateHandoff(null);
    setSelectionConfirmation(null);
  };

  if (selectionConfirmation) {
    const apparentCharacter = characterById.get(selectionConfirmation.apparentCharacterId);
    const playerName = playerNames[selectionConfirmation.playerId] ?? 'Player';

    return (
      <Dialog
        open={open}
        fullScreen
        data-testid="private-draft-confirmation"
        slotProps={{
          backdrop: {
            sx: {
              bgcolor: 'rgba(0, 0, 0, 0.98)',
            },
          },
          paper: {
            sx: {
              bgcolor: '#050505',
              backgroundImage: 'none',
            },
          },
          transition: {
            onExited: handlePrivateDialogExited,
          },
        }}
      >
        <DialogContent sx={{ display: 'grid', placeItems: 'center', p: 3 }}>
          <Stack spacing={3} alignItems="center" textAlign="center" sx={{ maxWidth: 560 }}>
            <Typography variant="overline" color="text.secondary" fontWeight={800}>
              {playerName}&apos;s character
            </Typography>
            <CharacterIconImage
              characterId={selectionConfirmation.apparentCharacterId}
              characterName={apparentCharacter?.name ?? selectionConfirmation.apparentCharacterId}
              typeColor={getCharacterTypeColor(apparentCharacter?.type ?? 'Townsfolk')}
              size={160}
              borderColor={getCharacterTypeColor(apparentCharacter?.type ?? 'Townsfolk')}
              alignment={apparentCharacter?.defaultAlignment}
            />
            <Box>
              <Typography variant="h3" component="h2" fontWeight={1000}>
                {apparentCharacter?.name ?? selectionConfirmation.apparentCharacterId}
              </Typography>
              <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
                Your selection is confirmed.
              </Typography>
            </Box>
            <Alert severity="info" sx={{ width: '100%', textAlign: 'left' }}>
              Keep this screen private, then hand the device back to the Storyteller.
            </Alert>
            <Button variant="contained" size="large" onClick={() => setSelectionConfirmation(null)}>
              Confirm and return to Storyteller board
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>
    );
  }

  if (privateHandoffEntry) {
    return (
      <Dialog
        open={open}
        fullScreen
        data-testid="private-draft-handoff"
        slotProps={{
          backdrop: {
            sx: {
              bgcolor: 'rgba(0, 0, 0, 0.98)',
            },
          },
          paper: {
            sx: {
              bgcolor: '#050505',
              backgroundImage: 'none',
            },
          },
          transition: {
            onExited: handlePrivateDialogExited,
          },
        }}
      >
        <DialogContent sx={{ p: { xs: 1, sm: 3 }, display: 'grid', placeItems: 'center' }}>
          <Box sx={{ width: '100%', maxWidth: 1100 }}>
            <CharacterDraftRoller
              playerName={currentPlayerName}
              playerColor={playerColors[privateHandoffEntry.playerId]}
              scriptCharacters={draftableCharacters}
              offer={privateHandoffEntry.offer}
              onChoose={(characterId) => handleResolve(characterId, 'choice')}
              onMulligan={(characterId) => handleResolve(characterId, 'mulligan')}
              onRoll={() => {
                setRollMultipliersByPlayer((previous) => ({
                  ...previous,
                  [privateHandoffEntry.playerId]: getDefaultDraftTypeMultipliers(config.setupMode),
                }));
              }}
            />
          </Box>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Character Draft</DialogTitle>
      <DialogContent>
        {!draftState ? (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">
              The Storyteller chooses each player&apos;s turn. Seating is randomized after the final
              choice and must be reviewed before Demon bluffs.
            </Alert>
            {scriptCharacterIds.has('kazali') && (
              <Alert severity="warning">
                Kazali drafting is not yet available because its hidden post-draft Minion
                conversions require a separate Storyteller assignment step.
              </Alert>
            )}
            <FormControl fullWidth>
              <InputLabel id="game-draft-setup-mode-label">Setup mode</InputLabel>
              <Select
                labelId="game-draft-setup-mode-label"
                label="Setup mode"
                value={setupMode}
                onChange={(event) => {
                  setSetupMode(event.target.value as CharacterDraftSetupMode);
                  setCountEdits(undefined);
                }}
              >
                {availableSetupModes.map((mode) => (
                  <MenuItem key={mode} value={mode}>
                    {SETUP_MODE_LABELS[mode]}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel id="game-draft-presentation-mode-label">Drafting mode</InputLabel>
              <Select
                labelId="game-draft-presentation-mode-label"
                label="Drafting mode"
                value={presentationMode}
                onChange={(event) =>
                  setPresentationMode(event.target.value as DraftPresentationMode)
                }
              >
                {Object.values(DraftPresentationMode).map((mode) => (
                  <MenuItem key={mode} value={mode}>
                    {PRESENTATION_MODE_LABELS[mode]}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {countEditor}
            <Button
              variant="contained"
              startIcon={<CasinoIcon />}
              onClick={handleStart}
              disabled={!validCounts}
            >
              Generate draft
            </Button>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Box>
              <Typography variant="h6">Storyteller board</Typography>
              <Typography color="text.secondary">
                {completedCount} of {draftState.playerOrder.length} players complete
              </Typography>
            </Box>
            {pendingModifierId && pendingModifierControl && (
              <Alert severity="warning" data-testid="pending-variable-setup-choice">
                <Stack spacing={1}>
                  <Typography fontWeight={800}>
                    {characterById.get(pendingModifierId)?.name ?? pendingModifierId} was selected.
                    Choose its setup value before drafting another player.
                  </Typography>
                  <FormControl fullWidth>
                    <InputLabel id={`${pendingModifierId}-modifier-label`}>
                      {pendingModifierControl.label}
                    </InputLabel>
                    <Select
                      labelId={`${pendingModifierId}-modifier-label`}
                      label={pendingModifierControl.label}
                      value=""
                      onChange={(event) =>
                        handleModifierValue(pendingModifierId, Number(event.target.value))
                      }
                    >
                      {legalModifierValues.map((value) => (
                        <MenuItem key={value} value={value}>
                          {value > 0 ? `+${value}` : value}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Stack>
              </Alert>
            )}
            {needsVillageIdiotTarget && (
              <Alert severity="warning" data-testid="pending-village-idiot-copy-target">
                <Stack spacing={1}>
                  <Typography fontWeight={800}>
                    Village Idiot was selected. Choose how many copies should be in play before
                    drafting another player.
                  </Typography>
                  <FormControl fullWidth>
                    <InputLabel id="village-idiot-copy-target-label">
                      Village Idiot copies
                    </InputLabel>
                    <Select
                      labelId="village-idiot-copy-target-label"
                      label="Village Idiot copies"
                      value=""
                      onChange={(event) => handleVillageIdiotTarget(Number(event.target.value))}
                    >
                      {legalVillageIdiotTargets.map((copies) => (
                        <MenuItem key={copies} value={copies}>
                          {copies}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Stack>
              </Alert>
            )}
            <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
              {draftState.playerOrder.map((playerId) => {
                const entry = draftState.entries.find(
                  (candidate) => candidate.playerId === playerId,
                );
                const selectedCharacter = entry?.actualCharacterId
                  ? characterById.get(entry.actualCharacterId)
                  : undefined;
                const isActive = draftState.activePlayerId === playerId;
                const playerColor = playerColors[playerId] ?? '#9e9e9e';
                const selectedColor = selectedCharacter
                  ? getCharacterTypeColor(selectedCharacter.type)
                  : undefined;
                const selectedLabel =
                  entry?.actualCharacterId && entry.actualCharacterId !== entry.apparentCharacterId
                    ? `${selectedCharacter?.name ?? entry.actualCharacterId} (appears as ${
                        characterById.get(entry.apparentCharacterId ?? '')?.name ??
                        entry.apparentCharacterId
                      })`
                    : selectedCharacter?.name;
                const hasHiddenIdentity = hiddenCharacterRolls.some(
                  (roll) => roll.playerId === playerId,
                );
                return (
                  <Chip
                    key={playerId}
                    clickable={
                      !selectedCharacter &&
                      draftState.status === 'drafting' &&
                      !hasPendingSetupChoice
                    }
                    onClick={
                      !selectedCharacter &&
                      draftState.status === 'drafting' &&
                      !hasPendingSetupChoice
                        ? () => handleSelectPlayer(playerId)
                        : undefined
                    }
                    data-testid={`draft-player-${playerId}`}
                    icon={
                      hasHiddenIdentity ? (
                        <WarningAmberIcon data-testid={`draft-player-hidden-warning-${playerId}`} />
                      ) : undefined
                    }
                    label={`${playerNames[playerId] ?? 'Unknown'}: ${
                      selectedLabel ?? (isActive ? 'Drafting now' : 'Not drafted')
                    }`}
                    sx={{
                      bgcolor:
                        selectedColor ?? (isActive ? playerColor : 'action.disabledBackground'),
                      color: selectedColor || isActive ? '#fff' : 'text.secondary',
                      border: isActive ? `3px solid ${playerColor}` : '1px solid transparent',
                      fontWeight: isActive ? 900 : 700,
                      boxShadow: isActive ? `0 0 14px ${playerColor}` : 'none',
                      '& .MuiChip-icon': {
                        color: '#ffeb3b',
                        filter: 'drop-shadow(0 0 3px #000)',
                      },
                    }}
                  />
                );
              })}
            </Stack>
            <Box>
              <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                Current setup targets
              </Typography>
              <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
                {(
                  [
                    ['Townsfolk', setupTargets?.townsfolk ?? 0],
                    ['Outsider', setupTargets?.outsiders ?? 0],
                    ['Minion', setupTargets?.minions ?? 0],
                    ['Demon', setupTargets?.demons ?? 0],
                  ] as const
                ).map(([type, count]) => (
                  <Chip
                    key={type}
                    label={`${type}: ${count}`}
                    sx={{
                      bgcolor: getCharacterTypeColor(type),
                      color: '#fff',
                      fontWeight: 800,
                    }}
                  />
                ))}
              </Stack>
            </Box>
            {countEditor}
            {draftState.status === 'blocked' && (
              <Alert severity="warning">{draftState.blockedReason}</Alert>
            )}
            {(draftError || privateHandoffExpired) && (
              <Alert severity="warning" data-testid="draft-offer-expired">
                {draftError ??
                  'This private offer expired. Select the player again to generate a fresh offer.'}
              </Alert>
            )}
            {currentEntry && draftState.status === 'drafting' && (
              <Box>
                <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                  Roll multipliers
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  Nudge character-type odds for this roll without changing legal setups. Changes
                  regenerate this offer; an undrafted Lunatic may move. Resets after rolling.
                </Typography>
                {draftState.setupMode === 'legion' && (
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    Legion good drafts favor Townsfolk: first good player all Townsfolk, then a 15%
                    and 33% chance of one Outsider option. Multipliers adjust that chance; never
                    more than one Outsider option.
                  </Typography>
                )}
                <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
                  {(['Townsfolk', 'Outsider', 'Minion', 'Demon'] as const).map((type) => (
                    <FormControl key={type} sx={{ flex: '1 1 130px' }}>
                      <InputLabel id={`draft-multiplier-${type}-label`}>
                        {type} multiplier
                      </InputLabel>
                      <Select
                        labelId={`draft-multiplier-${type}-label`}
                        label={`${type} multiplier`}
                        value={rollMultipliers[type] ?? 1}
                        disabled={hasPendingSetupChoice}
                        onChange={(event) => handleRollMultiplier(type, Number(event.target.value))}
                      >
                        {[0.5, 1, 2, 3].map((value) => (
                          <MenuItem key={value} value={value}>
                            {value}x
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  ))}
                </Stack>
              </Box>
            )}
            {currentEntry && draftState.status === 'drafting' && (
              <Alert
                severity={hiddenIdentityOptions.length > 0 ? 'error' : 'info'}
                icon={
                  hiddenIdentityOptions.length > 0 ? (
                    <WarningAmberIcon sx={{ fontSize: 52 }} />
                  ) : undefined
                }
                data-testid="game-draft-current-player"
                sx={{
                  flexDirection: { xs: 'column', sm: 'row' },
                  border:
                    hiddenIdentityOptions.length > 0
                      ? '6px solid #ff1744'
                      : `3px solid ${playerColors[currentEntry.playerId] ?? '#90caf9'}`,
                  boxShadow: hiddenIdentityOptions.length > 0 ? '0 0 24px #ff1744' : 'none',
                  '& .MuiAlert-icon': {
                    color: hiddenIdentityOptions.length > 0 ? '#d50000' : undefined,
                    alignItems: 'center',
                  },
                  '& .MuiAlert-message': { minWidth: 0, width: '100%' },
                }}
              >
                <Typography
                  variant="h6"
                  fontWeight={900}
                  sx={{
                    color:
                      hiddenIdentityOptions.length > 0
                        ? '#b00020'
                        : playerColors[currentEntry.playerId],
                  }}
                >
                  Drafting now: {currentPlayerName}
                </Typography>
                <Typography variant="body2">
                  {currentEntry.offer.legalCandidateCount} viable characters
                  {currentEntry.offer.rolledCharacterTypes.length
                    ? ` · Secret type roll: ${currentEntry.offer.rolledCharacterTypes.join(' or ')}`
                    : ''}
                </Typography>
                {hiddenIdentityOptions.length > 0 && (
                  <Stack
                    spacing={2}
                    sx={{ mt: 2 }}
                    data-testid="current-player-hidden-identity-warning"
                  >
                    <Typography variant="h5" fontWeight={1000} sx={{ color: '#b00020' }}>
                      HIDDEN CHARACTER — STORYTELLER EYES ONLY
                    </Typography>
                    {hiddenIdentityOptions.map(
                      ({ actualCharacterId, actualCharacter, apparentCharacters }) => (
                        <Stack
                          key={actualCharacterId}
                          direction={{ xs: 'column', sm: 'row' }}
                          spacing={2}
                          alignItems="center"
                          sx={{
                            p: 2,
                            bgcolor: '#2b0000',
                            color: '#fff',
                            borderRadius: 2,
                          }}
                        >
                          <CharacterIconImage
                            characterId={actualCharacterId}
                            characterName={actualCharacter?.name ?? actualCharacterId}
                            typeColor={getCharacterTypeColor(actualCharacter?.type ?? 'Minion')}
                            size={104}
                            borderColor="#ff1744"
                            alignment={actualCharacter?.defaultAlignment}
                          />
                          <Box sx={{ minWidth: 0, width: '100%' }}>
                            <Typography variant="h5" fontWeight={1000}>
                              {actualCharacter?.name ?? actualCharacterId}
                            </Typography>
                            <Typography variant="body1" fontWeight={800}>
                              Player&apos;s fake draft shows{' '}
                              {apparentCharacters
                                .map(({ id, character }) => character?.name ?? id)
                                .join(', ')}
                              .{' '}
                              {apparentCharacters.length ===
                              currentEntry.offer.offeredCharacterIds.length +
                                (currentEntry.offer.mulliganCharacterId ? 1 : 0)
                                ? 'Any selection secretly assigns '
                                : 'Choosing one of these fake characters secretly assigns '}
                              {actualCharacter?.name ?? actualCharacterId}.
                            </Typography>
                            {actualCharacterId === 'lunatic' && (
                              <>
                                <FormControlLabel
                                  disabled={hasPendingSetupChoice}
                                  control={
                                    <Checkbox
                                      checked={isGameCharacterDraftLunaticDemonsForced(
                                        currentEntry.offer,
                                      )}
                                      onChange={(_, checked) => handleForceLunatic(checked)}
                                      color="warning"
                                      sx={{ color: '#ffb74d' }}
                                    />
                                  }
                                  label="Force 3x Demons Rolled"
                                  sx={{ mt: 1 }}
                                />
                                <Typography variant="body2" sx={{ mt: 1 }}>
                                  When checked, offer up to three distinct fake Demons and a Demon
                                  mulligan when a fourth is available; every choice secretly assigns
                                  Lunatic. Uncheck to restore the secret character type offer.
                                </Typography>
                              </>
                            )}
                          </Box>
                        </Stack>
                      ),
                    )}
                  </Stack>
                )}
              </Alert>
            )}
            {!currentEntry && draftState.status === 'drafting' && !hasPendingSetupChoice && (
              <Alert severity="info">
                Select any grey player pill to generate their private offer.
              </Alert>
            )}
            {draftState.status === 'complete' && !hasPendingSetupChoice && (
              <Alert severity="success">
                Every player has drafted. Confirm the draft to randomize and review seating.
              </Alert>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => {
            setPrivateHandoff(null);
            setSelectionConfirmation(null);
            setDraftError(undefined);
            onClose();
          }}
        >
          Close
        </Button>
        {draftState?.status === 'drafting' && currentEntry && (
          <>
            <Button
              startIcon={<RefreshIcon />}
              disabled={hasPendingSetupChoice}
              onClick={() =>
                onDraftChange(
                  regenerateGameCharacterDraftOffer(draftState, {
                    ...config,
                    typeMultipliers: rollMultipliersByPlayer[currentEntry.playerId],
                  }),
                )
              }
            >
              Regenerate offer
            </Button>
            <Button
              variant="contained"
              disabled={hasPendingSetupChoice}
              onClick={() => {
                if (document.activeElement instanceof HTMLElement) {
                  document.activeElement.blur();
                }
                isResolvingRef.current = false;
                setDraftError(undefined);
                const handoff = {
                  playerId: currentEntry.playerId,
                  revision: draftState.revision,
                };
                setPrivateHandoff(handoff);
              }}
            >
              Hand device to {currentPlayerName}
            </Button>
          </>
        )}
        {draftState?.status === 'complete' && !hasPendingSetupChoice && (
          <Button variant="contained" color="warning" onClick={() => onDraftComplete(draftState)}>
            Confirm draft and review seating
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
