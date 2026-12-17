import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import {
  SESSION_KEYBOARD_ACCESSORY_ID,
  type FocusedSessionInput,
  type SessionInputField,
  type ToolbarDraftSync,
} from '@/components/session/SessionKeyboardToolbar';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  RIR_QUICK_OPTIONS,
  formatRestDurationCompact,
  formatRirBadgeLabel,
  formatWeightInputDisplay,
  parseWeightInputToKg,
  type SupersetBadgeInfo,
} from '@/domain/sessionTools';
import {
  kmToMeters,
  metersToKm,
  metersToMi,
  miToMeters,
  resolveExerciseWeightUnit,
  roundClean,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import type {
  SetFieldPatch,
  ToggleSetCompletedResult,
} from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  getMuscleLabel,
  type Exercise,
  type PreviousSetReference,
  type SessionExerciseItem,
  type SessionSet,
  type SetType,
  type Side,
} from '@/types/domain';

export interface ExerciseSessionCardProps {
  item: SessionExerciseItem;
  isFirst: boolean;
  isLast: boolean;
  canLinkSuperset: boolean;
  supersetBadge?: SupersetBadgeInfo;
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  toolbarSync: ToolbarDraftSync | null;
  onFocusInput: (input: FocusedSessionInput) => void;
  onBlurInput: (setId: string, field: SessionInputField) => void;
  onDraftChange: (setId: string, field: SessionInputField, text: string) => void;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onOpenPlateCalculator: (sessionExerciseId: string) => void;
  onOpenWarmupGenerator: (sessionExerciseId: string) => void;
  onOpenRestPicker: (sessionExerciseId: string) => void;
  onRequestLinkSuperset: (sessionExerciseId: string) => void;
  onUnlinkSuperset: (sessionExerciseId: string) => void;
  onUpdateNotes: (notes: string | null) => void;
  onToggleUnitOverride: (unit: WeightUnit | null) => void;
  onToggleSkipped: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemoveExercise: () => void;
  onAddSet: () => void;
  onAddDropSetChild: (parentSetId: string) => void;
  onAddMyoRepSet: (parentSetId: string) => void;
  onDeleteSet: (setId: string) => void;
  onUpdateSetFields: (setId: string, patch: SetFieldPatch) => void;
  onCopyPrevious: (setId: string, prev: PreviousSetReference) => void;
  onToggleSetCompleted: (setId: string) => ToggleSetCompletedResult;
}

const SET_TYPE_OPTIONS: readonly { type: SetType; label: string }[] = [
  { type: 'N', label: 'Normale (N)' },
  { type: 'W', label: 'Riscaldamento (W)' },
  { type: 'D', label: 'Drop-set (D)' },
  { type: 'M', label: 'Myo-reps (M)' },
  { type: 'F', label: 'Cedimento (F)' },
];

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function getTrackingBadge(exercise: Exercise): string | null {
  if (exercise.trackingMode === 'dumbbell') {
    return exercise.dumbbellWeightMode === 'total_pair'
      ? 'Manubri Coppia'
      : 'Manubri ×2';
  }
  if (exercise.trackingMode === 'bodyweight') {
    return 'Corpo Libero';
  }
  if (exercise.trackingMode === 'timed') {
    return 'A Tempo';
  }
  if (exercise.trackingMode === 'cardio') {
    return 'Cardio';
  }
  return null;
}

function parseIntegerInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { valid: false, value: null };
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: parsed };
}

function parseDecimalInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (trimmed === '.') {
    return { valid: false, value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: roundClean(parsed, 2) };
}

function formatCardioDuration(durationSec: number | null): string {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return '';
  }
  const totalSec = Math.round(durationSec);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseCardioDurationToSec(
  raw: string,
): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) {
      return { valid: false, value: null };
    }
    const minsRaw = parts[0].trim();
    const secsRaw = parts[1].trim();
    if (secsRaw.length === 0) {
      return { valid: false, value: null };
    }
    const mins = minsRaw.length === 0 ? 0 : Number.parseInt(minsRaw, 10);
    const secs = Number.parseInt(secsRaw, 10);
    if (
      !Number.isFinite(mins) ||
      !Number.isFinite(secs) ||
      mins < 0 ||
      secs < 0 ||
      secs > 59
    ) {
      return { valid: false, value: null };
    }
    return { valid: true, value: mins * 60 + secs };
  }

  const parsedMinutes = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsedMinutes) || parsedMinutes < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Math.round(parsedMinutes * 60) };
}

function formatDistanceDisplay(
  distanceM: number | null,
  unit: DistanceUnit,
): string {
  if (distanceM === null || !Number.isFinite(distanceM) || distanceM <= 0) {
    return '';
  }
  const converted =
    unit === 'mi' ? metersToMi(distanceM, 2) : metersToKm(distanceM, 2);
  return String(converted);
}

function formatPreviousSummary(
  prev: PreviousSetReference | undefined,
  exercise: Exercise,
  weightUnit: WeightUnit,
  distanceUnit: DistanceUnit,
): string {
  if (!prev) {
    return '—';
  }

  switch (exercise.trackingMode) {
    case 'strength':
    case 'dumbbell': {
      const w = formatWeightInputDisplay(prev.weightKg, weightUnit, false);
      const r = prev.reps !== null ? String(prev.reps) : '';
      if (w && r) {
        return `${w}×${r}`;
      }
      return r ? `×${r}` : '—';
    }

    case 'bodyweight': {
      const r = prev.reps !== null ? String(prev.reps) : '';
      if (prev.weightKg !== null && prev.weightKg !== 0) {
        const w = formatWeightInputDisplay(prev.weightKg, weightUnit, true);
        return r ? `${w}×${r}` : w;
      }
      return r ? `BW×${r}` : '—';
    }

    case 'timed': {
      const sec = prev.durationSec !== null ? `${prev.durationSec}s` : '';
      if (prev.weightKg !== null && prev.weightKg > 0) {
        const w = formatWeightInputDisplay(prev.weightKg, weightUnit, false);
        return sec ? `${w}·${sec}` : w;
      }
      return sec || '—';
    }

    case 'cardio': {
      const dur = formatCardioDuration(prev.durationSec);
      const dist = formatDistanceDisplay(prev.distanceM, distanceUnit);
      if (dur && dist) {
        return `${dur}·${dist}`;
      }
      if (dur) {
        return dur;
      }
      if (dist) {
        return `${dist}${distanceUnit}`;
      }
      return '—';
    }
  }
}

function getNextUnilateralSide(current: Side): Side {
  if (current === 'left') {
    return 'right';
  }
  return 'left';
}

function getSideBadgeLabel(side: Side): string {
  if (side === 'left') {
    return 'SX';
  }
  if (side === 'right') {
    return 'DX';
  }
  return '2L';
}

function computeDisplayIndices(sets: readonly SessionSet[]): number[] {
  let workingCounter = 0;
  return sets.map((s, idx) => {
    if (s.setType === 'W' || s.parentSetId !== null) {
      return idx + 1;
    }
    workingCounter += 1;
    return workingCounter;
  });
}

function matchPreviousSets(
  sets: readonly SessionSet[],
  previousSets: readonly PreviousSetReference[],
): (PreviousSetReference | undefined)[] {
  const prevWarmups = previousSets.filter((p) => p.setType === 'W');
  const prevWorking = previousSets.filter((p) => p.setType !== 'W');
  let warmupIdx = 0;
  let workingIdx = 0;

  return sets.map((s) => {
    if (s.parentSetId !== null) {
      return undefined;
    }
    if (s.setType === 'W') {
      const match = prevWarmups[warmupIdx];
      warmupIdx += 1;
      return match;
    }
    const match = prevWorking[workingIdx];
    workingIdx += 1;
    return match;
  });
}

interface SetRowItemProps {
  sessionExerciseId: string;
  setItem: SessionSet;
  displayIndex: number;
  previousSet: PreviousSetReference | undefined;
  exercise: Exercise;
  weightUnit: WeightUnit;
  distanceUnit: DistanceUnit;
  disabled: boolean;
  toolbarSync: ToolbarDraftSync | null;
  onFocusInput: (input: FocusedSessionInput) => void;
  onBlurInput: (setId: string, field: SessionInputField) => void;
  onDraftChange: (setId: string, field: SessionInputField, text: string) => void;
  onOpenSetTypeMenu: () => void;
  onOpenRirMenu: () => void;
  onToggleSide: () => void;
  onCopyPrevious: (prev: PreviousSetReference) => void;
  onUpdateFields: (patch: SetFieldPatch) => void;
  onToggleCompleted: () => void;
}

function SetRowItem({
  sessionExerciseId,
  setItem,
  displayIndex,
  previousSet,
  exercise,
  weightUnit,
  distanceUnit,
  disabled,
  toolbarSync,
  onFocusInput,
  onBlurInput,
  onDraftChange,
  onOpenSetTypeMenu,
  onOpenRirMenu,
  onToggleSide,
  onCopyPrevious,
  onUpdateFields,
  onToggleCompleted,
}: SetRowItemProps) {
  const { theme } = useAppTheme();
  const mode = exercise.trackingMode;
  const isBodyweight = mode === 'bodyweight';
  const isTimed = mode === 'timed';
  const isCardio = mode === 'cardio';
  const isChildRow = setItem.parentSetId !== null;
  const accessoryId =
    Platform.OS === 'ios' ? SESSION_KEYBOARD_ACCESSORY_ID : undefined;

  const [weightDraftState, setWeightDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [repsDraftState, setRepsDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [durationDraft, setDurationDraft] = useState('');
  const [distanceDraft, setDistanceDraft] = useState('');
  const [intensityDraft, setIntensityDraft] = useState('');
  const [focusedField, setFocusedField] = useState<SessionInputField | null>(
    null,
  );

  const currentSyncSeq = toolbarSync?.seq ?? 0;

  const activeWeightDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'weight' &&
    toolbarSync.seq > weightDraftState.baseSyncSeq
      ? toolbarSync.text
      : weightDraftState.text;

  const activeRepsDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'reps' &&
    toolbarSync.seq > repsDraftState.baseSyncSeq
      ? toolbarSync.text
      : repsDraftState.text;

  const externalWeightText = formatWeightInputDisplay(
    setItem.weightKg,
    weightUnit,
    isBodyweight,
  );
  const externalRepsText =
    setItem.reps !== null ? String(setItem.reps) : '';
  const externalDurationText = isCardio
    ? formatCardioDuration(setItem.durationSec)
    : setItem.durationSec !== null
      ? String(setItem.durationSec)
      : '';
  const externalDistanceText = formatDistanceDisplay(
    setItem.distanceM,
    distanceUnit,
  );
  const externalIntensityText =
    setItem.intensityValue !== null ? String(setItem.intensityValue) : '';

  const weightText =
    focusedField === 'weight' ? activeWeightDraft : externalWeightText;
  const repsText =
    focusedField === 'reps' ? activeRepsDraft : externalRepsText;
  const durationText =
    focusedField === 'duration' ? durationDraft : externalDurationText;
  const distanceText =
    focusedField === 'distance' ? distanceDraft : externalDistanceText;
  const intensityText =
    focusedField === 'intensity' ? intensityDraft : externalIntensityText;

  const badgeColors = theme.setBadges[setItem.setType];
  const badgeLabel =
    setItem.setType === 'N' ? String(displayIndex) : setItem.setType;
  const hasPr =
    setItem.isCompleted &&
    (setItem.isPrWeight || setItem.isPrE1rm || setItem.isPrSetVolume);
  const hasRir = setItem.rir !== null && Number.isFinite(setItem.rir);

  const previousLabel = formatPreviousSummary(
    previousSet,
    exercise,
    weightUnit,
    distanceUnit,
  );

  const handleWeightFocus = () => {
    setWeightDraftState({
      text: externalWeightText,
      baseSyncSeq: currentSyncSeq,
    });
    setFocusedField('weight');
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'weight',
      draftText: externalWeightText,
    });
  };

  const handleWeightChange = (text: string) => {
    setWeightDraftState({ text, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'weight', text);
    const parsed = parseWeightInputToKg(text, weightUnit, isBodyweight);
    if (parsed.valid) {
      onUpdateFields({ weightKg: parsed.value });
    }
  };

  const handleWeightBlur = () => {
    const trimmed = activeWeightDraft.trim();
    if (trimmed.length === 0 || trimmed === '+' || trimmed === '-') {
      onUpdateFields({ weightKg: null });
      setWeightDraftState({ text: '', baseSyncSeq: currentSyncSeq });
    } else {
      const parsed = parseWeightInputToKg(
        activeWeightDraft,
        weightUnit,
        isBodyweight,
      );
      if (parsed.valid) {
        onUpdateFields({ weightKg: parsed.value });
      }
    }
    setFocusedField(null);
    onBlurInput(setItem.id, 'weight');
  };

  const handleRepsFocus = () => {
    setRepsDraftState({ text: externalRepsText, baseSyncSeq: currentSyncSeq });
    setFocusedField('reps');
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'reps',
      draftText: externalRepsText,
    });
  };

  const handleRepsChange = (text: string) => {
    setRepsDraftState({ text, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'reps', text);
    const parsed = parseIntegerInput(text);
    if (parsed.valid) {
      onUpdateFields({ reps: parsed.value });
    }
  };

  const handleRepsBlur = () => {
    const parsed = parseIntegerInput(activeRepsDraft);
    if (parsed.valid) {
      onUpdateFields({ reps: parsed.value });
    }
    setFocusedField(null);
    onBlurInput(setItem.id, 'reps');
  };

  const handleDurationFocus = () => {
    setDurationDraft(externalDurationText);
    setFocusedField('duration');
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'duration',
      draftText: externalDurationText,
    });
  };

  const handleDurationChange = (text: string) => {
    setDurationDraft(text);
    onDraftChange(setItem.id, 'duration', text);
    const parsed = isCardio
      ? parseCardioDurationToSec(text)
      : parseIntegerInput(text);
    if (parsed.valid) {
      onUpdateFields({ durationSec: parsed.value });
    }
  };

  const handleDurationBlur = () => {
    const parsed = isCardio
      ? parseCardioDurationToSec(durationDraft)
      : parseIntegerInput(durationDraft);
    if (parsed.valid) {
      onUpdateFields({ durationSec: parsed.value });
    }
    setFocusedField(null);
    onBlurInput(setItem.id, 'duration');
  };

  const handleDistanceFocus = () => {
    setDistanceDraft(externalDistanceText);
    setFocusedField('distance');
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'distance',
      draftText: externalDistanceText,
    });
  };

  const handleDistanceChange = (text: string) => {
    setDistanceDraft(text);
    onDraftChange(setItem.id, 'distance', text);
    const parsed = parseDecimalInput(text);
    if (parsed.valid) {
      const meters =
        parsed.value === null
          ? null
          : distanceUnit === 'mi'
            ? miToMeters(parsed.value, 1)
            : kmToMeters(parsed.value, 1);
      onUpdateFields({ distanceM: meters });
    }
  };

  const handleDistanceBlur = () => {
    const parsed = parseDecimalInput(distanceDraft);
    if (parsed.valid) {
      const meters =
        parsed.value === null
          ? null
          : distanceUnit === 'mi'
            ? miToMeters(parsed.value, 1)
            : kmToMeters(parsed.value, 1);
      onUpdateFields({ distanceM: meters });
    }
    setFocusedField(null);
    onBlurInput(setItem.id, 'distance');
  };

  const handleIntensityFocus = () => {
    setIntensityDraft(externalIntensityText);
    setFocusedField('intensity');
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'intensity',
      draftText: externalIntensityText,
    });
  };

  const handleIntensityChange = (text: string) => {
    setIntensityDraft(text);
    onDraftChange(setItem.id, 'intensity', text);
    const parsed = parseDecimalInput(text);
    if (parsed.valid) {
      onUpdateFields({ intensityValue: parsed.value });
    }
  };

  const handleIntensityBlur = () => {
    const parsed = parseDecimalInput(intensityDraft);
    if (parsed.valid) {
      onUpdateFields({ intensityValue: parsed.value });
    }
    setFocusedField(null);
    onBlurInput(setItem.id, 'intensity');
  };

  const inputBaseStyle = [
    styles.cellInput,
    {
      backgroundColor: setItem.isCompleted
        ? theme.isDark
          ? 'rgba(0, 0, 0, 0.24)'
          : 'rgba(255, 255, 255, 0.72)'
        : theme.surface.cardSubtle,
      borderColor: theme.surface.border,
      color: theme.text.primary,
    },
  ];

  const weightPlaceholder =
    previousSet && previousSet.weightKg !== null
      ? formatWeightInputDisplay(previousSet.weightKg, weightUnit, isBodyweight)
      : isBodyweight
        ? '0'
        : isTimed
          ? 'opz'
          : '0';

  const repsPlaceholder =
    previousSet && previousSet.reps !== null ? String(previousSet.reps) : '0';

  const durationPlaceholder = isCardio
    ? previousSet && previousSet.durationSec !== null
      ? formatCardioDuration(previousSet.durationSec)
      : '20:00'
    : previousSet && previousSet.durationSec !== null
      ? String(previousSet.durationSec)
      : '60';

  const distancePlaceholder =
    previousSet && previousSet.distanceM !== null
      ? formatDistanceDisplay(previousSet.distanceM, distanceUnit)
      : '0.0';

  const intensityPlaceholder =
    previousSet && previousSet.intensityValue !== null
      ? String(previousSet.intensityValue)
      : '—';

  const connectorColor =
    setItem.setType === 'D' || setItem.setType === 'M'
      ? badgeColors.text
      : theme.surface.borderHighlight;

  return (
    <View style={isChildRow ? styles.childRowOuter : undefined}>
      {isChildRow ? (
        <View pointerEvents="none" style={styles.childConnectorCol}>
          <View
            style={[
              styles.childConnectorBranch,
              {
                borderLeftColor: connectorColor,
                borderBottomColor: connectorColor,
              },
            ]}
          />
        </View>
      ) : null}

      <View
        style={[
          styles.setRowWrapper,
          isChildRow && styles.childRowWrapperFlex,
          {
            backgroundColor: setItem.isCompleted
              ? theme.accent.positiveSoft
              : 'transparent',
            borderColor: setItem.isCompleted
              ? theme.accent.positive
              : theme.surface.border,
            borderWidth: setItem.isCompleted ? 0.75 : 0,
          },
        ]}
      >
        <View style={styles.setRowMain}>
          {/* Set type badge + optional unilateral SX/DX toggle */}
          <View
            style={[
              styles.setBadgeCluster,
              exercise.isUnilateral && styles.setBadgeClusterUnilateral,
            ]}
          >
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                onOpenSetTypeMenu();
              }}
              disabled={disabled}
              hitSlop={
                exercise.isUnilateral
                  ? { top: 6, bottom: 6, left: 10, right: 2 }
                  : { top: 6, bottom: 6, left: 6, right: 6 }
              }
              accessibilityRole="button"
              accessibilityLabel={`Tipo serie ${setItem.setType}, tocca per cambiare`}
              style={({ pressed }) => [
                styles.setTypePill,
                {
                  backgroundColor: badgeColors.bg,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <MonoText variant="micro" color={badgeColors.text}>
                {badgeLabel}
              </MonoText>
            </Pressable>

            {exercise.isUnilateral ? (
              <Pressable
                onPress={() => {
                  triggerLightHaptic();
                  onToggleSide();
                }}
                disabled={disabled}
                hitSlop={{ top: 6, bottom: 6, left: 2, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={`Lato ${getSideBadgeLabel(setItem.side)}, tocca per cambiare`}
                style={({ pressed }) => [
                  styles.sideTogglePill,
                  {
                    backgroundColor:
                      setItem.side === 'right'
                        ? theme.accent.restSoft
                        : theme.surface.cardSubtle,
                    borderColor:
                      setItem.side === 'right'
                        ? theme.accent.rest
                        : theme.surface.border,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <MonoText
                  variant="micro"
                  color={
                    setItem.side === 'right'
                      ? theme.accent.rest
                      : theme.text.secondary
                  }
                >
                  {getSideBadgeLabel(setItem.side)}
                </MonoText>
              </Pressable>
            ) : null}
          </View>

          {/* Previous column (tap to copy) */}
          <Pressable
            onPress={() => {
              if (!previousSet || disabled) {
                return;
              }
              triggerLightHaptic();
              onCopyPrevious(previousSet);
            }}
            disabled={!previousSet || disabled}
            hitSlop={{
              top: 6,
              bottom: 6,
              left: exercise.isUnilateral ? 0 : 2,
              right: 2,
            }}
            accessibilityRole={previousSet ? 'button' : 'text'}
            accessibilityLabel={
              previousSet
                ? `Precedente ${previousLabel}, tocca per copiare`
                : 'Nessun dato precedente'
            }
            style={({ pressed }) => [
              styles.previousCol,
              exercise.isUnilateral && styles.previousColCompact,
              isChildRow && styles.previousColChild,
              previousSet && pressed && { opacity: 0.6 },
            ]}
          >
            <MonoText
              variant="caption"
              color={previousSet ? theme.text.secondary : theme.text.muted}
              numberOfLines={1}
            >
              {isChildRow
                ? setItem.setType === 'D'
                  ? 'Drop'
                  : setItem.setType === 'M'
                    ? 'Myo'
                    : '—'
                : previousLabel}
            </MonoText>
          </Pressable>

          {/* Adaptive inputs by tracking mode */}
          {isCardio ? (
            <View style={styles.cardioInputsCluster}>
              <TextInput
                value={durationText}
                onChangeText={handleDurationChange}
                onFocus={handleDurationFocus}
                onBlur={handleDurationBlur}
                editable={!disabled}
                placeholder={durationPlaceholder}
                placeholderTextColor={theme.text.muted}
                keyboardType={
                  Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'
                }
                inputAccessoryViewID={accessoryId}
                returnKeyType="done"
                selectTextOnFocus
                accessibilityLabel="Durata minuti e secondi"
                style={[inputBaseStyle, styles.cardioDurInput]}
              />
              <TextInput
                value={distanceText}
                onChangeText={handleDistanceChange}
                onFocus={handleDistanceFocus}
                onBlur={handleDistanceBlur}
                editable={!disabled}
                placeholder={distancePlaceholder}
                placeholderTextColor={theme.text.muted}
                keyboardType="decimal-pad"
                inputAccessoryViewID={accessoryId}
                returnKeyType="done"
                selectTextOnFocus
                accessibilityLabel={`Distanza in ${distanceUnit}`}
                style={[inputBaseStyle, styles.cardioSubInput]}
              />
              <TextInput
                value={intensityText}
                onChangeText={handleIntensityChange}
                onFocus={handleIntensityFocus}
                onBlur={handleIntensityBlur}
                editable={!disabled}
                placeholder={intensityPlaceholder}
                placeholderTextColor={theme.text.muted}
                keyboardType="decimal-pad"
                inputAccessoryViewID={accessoryId}
                returnKeyType="done"
                selectTextOnFocus
                accessibilityLabel="Intensità o livello"
                style={[inputBaseStyle, styles.cardioSubInput]}
              />
            </View>
          ) : (
            <View style={styles.standardInputsCluster}>
              <TextInput
                value={weightText}
                onChangeText={handleWeightChange}
                onFocus={handleWeightFocus}
                onBlur={handleWeightBlur}
                editable={!disabled}
                placeholder={weightPlaceholder}
                placeholderTextColor={theme.text.muted}
                keyboardType={
                  isBodyweight
                    ? Platform.OS === 'ios'
                      ? 'numbers-and-punctuation'
                      : 'decimal-pad'
                    : 'decimal-pad'
                }
                inputAccessoryViewID={accessoryId}
                returnKeyType="done"
                selectTextOnFocus
                accessibilityLabel={
                  isBodyweight
                    ? `Sovraccarico o assistenza in ${weightUnit}`
                    : `Carico in ${weightUnit}`
                }
                style={[inputBaseStyle, styles.flexInput]}
              />

              {isTimed ? (
                <TextInput
                  value={durationText}
                  onChangeText={handleDurationChange}
                  onFocus={handleDurationFocus}
                  onBlur={handleDurationBlur}
                  editable={!disabled}
                  placeholder={durationPlaceholder}
                  placeholderTextColor={theme.text.muted}
                  keyboardType="number-pad"
                  inputAccessoryViewID={accessoryId}
                  returnKeyType="done"
                  selectTextOnFocus
                  accessibilityLabel="Durata in secondi"
                  style={[inputBaseStyle, styles.flexInput]}
                />
              ) : (
                <TextInput
                  value={repsText}
                  onChangeText={handleRepsChange}
                  onFocus={handleRepsFocus}
                  onBlur={handleRepsBlur}
                  editable={!disabled}
                  placeholder={repsPlaceholder}
                  placeholderTextColor={theme.text.muted}
                  keyboardType="number-pad"
                  inputAccessoryViewID={accessoryId}
                  returnKeyType="done"
                  selectTextOnFocus
                  accessibilityLabel="Ripetizioni"
                  style={[inputBaseStyle, styles.flexInput]}
                />
              )}
            </View>
          )}

          {/* Complete checkmark button >= 44x44 */}
          <Pressable
            onPress={onToggleCompleted}
            disabled={disabled}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: setItem.isCompleted }}
            accessibilityLabel={
              setItem.isCompleted
                ? 'Serie completata, tocca per annullare'
                : 'Segna serie come completata'
            }
            style={({ pressed }) => [
              styles.checkButton,
              {
                backgroundColor: setItem.isCompleted
                  ? theme.accent.positive
                  : theme.surface.cardSubtle,
                borderColor: setItem.isCompleted
                  ? theme.accent.positive
                  : theme.surface.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppSymbol
              name="checkmark"
              size={15}
              color={
                setItem.isCompleted
                  ? theme.isDark
                    ? '#000000'
                    : '#FFFFFF'
                  : theme.text.muted
              }
              weight="bold"
            />
          </Pressable>
        </View>

        {/* Discrete PR & RIR Badges Row (Progressive Disclosure) */}
        {hasPr || hasRir ? (
          <View style={styles.metaBadgesRow}>
            {hasRir ? (
              <Pressable
                onPress={() => {
                  triggerLightHaptic();
                  onOpenRirMenu();
                }}
                disabled={disabled}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`${formatRirBadgeLabel(setItem.rir)}, tocca per modificare`}
                style={({ pressed }) => [
                  styles.rirBadgePill,
                  {
                    backgroundColor: theme.accent.restSoft,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <MonoText variant="micro" color={theme.accent.rest}>
                  {formatRirBadgeLabel(setItem.rir)}
                </MonoText>
              </Pressable>
            ) : null}

            {hasPr ? (
              <View
                style={[styles.prPill, { backgroundColor: theme.accent.prSoft }]}
              >
                <AppSymbol
                  name="trophy.fill"
                  size={11}
                  color={theme.accent.pr}
                  weight="semibold"
                />
                <Text style={[typography.micro, { color: theme.accent.pr }]}>
                  {[
                    setItem.isPrWeight ? 'PR Carico' : null,
                    setItem.isPrE1rm ? 'PR 1RM' : null,
                    setItem.isPrSetVolume ? 'PR Volume' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function ExerciseSessionCard({
  item,
  isFirst,
  isLast,
  canLinkSuperset,
  supersetBadge,
  globalWeightUnit,
  globalDistanceUnit,
  toolbarSync,
  onFocusInput,
  onBlurInput,
  onDraftChange,
  onOpenExerciseDetail,
  onOpenPlateCalculator,
  onOpenWarmupGenerator,
  onOpenRestPicker,
  onRequestLinkSuperset,
  onUnlinkSuperset,
  onUpdateNotes,
  onToggleUnitOverride,
  onToggleSkipped,
  onMoveUp,
  onMoveDown,
  onRemoveExercise,
  onAddSet,
  onAddDropSetChild,
  onAddMyoRepSet,
  onDeleteSet,
  onUpdateSetFields,
  onCopyPrevious,
  onToggleSetCompleted,
}: ExerciseSessionCardProps) {
  const { theme } = useAppTheme();
  const showToast = useUiPreviewStore((state) => state.showToast);

  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  const startEditingNote = () => {
    setNoteDraft(item.notes ?? '');
    setIsEditingNote(true);
  };

  const effectiveWeightUnit = resolveExerciseWeightUnit(
    item.weightUnitOverride,
    globalWeightUnit,
  );
  const nextWeightUnit: WeightUnit =
    effectiveWeightUnit === 'kg' ? 'lb' : 'kg';
  const trackingBadge = getTrackingBadge(item.exercise);
  const mode = item.exercise.trackingMode;
  const isBarbell = item.exercise.equipment === 'barbell';
  const supportsPlateCalc = isBarbell || mode === 'strength';
  const hasPositiveBodyweightLoad =
    mode === 'bodyweight' &&
    (item.sets.some((s) => s.weightKg !== null && s.weightKg > 0) ||
      item.previousSets.some((p) => p.weightKg !== null && p.weightKg > 0));
  const showWarmupHeaderButton =
    mode === 'strength' || mode === 'dumbbell' || hasPositiveBodyweightLoad;
  const isResistanceMode = mode !== 'cardio' && mode !== 'timed';

  const openExerciseMenu = () => {
    triggerLightHaptic();

    interface MenuAction {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }

    const actions: MenuAction[] = [];

    if (supportsPlateCalc) {
      actions.push({
        label: 'Calcolatore dischi',
        onPress: () => onOpenPlateCalculator(item.id),
      });
    }

    if (mode === 'bodyweight' && !showWarmupHeaderButton) {
      actions.push({
        label: 'Riscaldamento progressivo',
        onPress: () => onOpenWarmupGenerator(item.id),
      });
    }

    actions.push({
      label: `Imposta recupero esercizio (${formatRestDurationCompact(item.restSec)})`,
      onPress: () => onOpenRestPicker(item.id),
    });

    if (item.supersetGroupId) {
      actions.push({
        label: 'Scollega Superserie',
        onPress: () => onUnlinkSuperset(item.id),
      });
    } else if (canLinkSuperset) {
      actions.push({
        label: 'Collega in Superserie',
        onPress: () => onRequestLinkSuperset(item.id),
      });
    }

    actions.push(
      {
        label: item.notes ? 'Modifica nota' : 'Aggiungi nota',
        onPress: startEditingNote,
      },
      {
        label: `Cambia unità esercizio (${nextWeightUnit.toUpperCase()})`,
        onPress: () => {
          const override =
            nextWeightUnit === globalWeightUnit ? null : nextWeightUnit;
          onToggleUnitOverride(override);
        },
      },
      {
        label: item.isSkipped ? 'Ripristina esercizio' : 'Salta esercizio',
        onPress: onToggleSkipped,
      },
    );

    if (!isFirst) {
      actions.push({ label: 'Sposta su', onPress: onMoveUp });
    }
    if (!isLast) {
      actions.push({ label: 'Sposta giù', onPress: onMoveDown });
    }

    actions.push({
      label: 'Rimuovi esercizio',
      destructive: true,
      onPress: () => {
        Alert.alert(
          'Rimuovi esercizio',
          `Vuoi rimuovere "${item.exercise.name}" dalla sessione?`,
          [
            { text: 'Annulla', style: 'cancel' },
            {
              text: 'Rimuovi',
              style: 'destructive',
              onPress: onRemoveExercise,
            },
          ],
        );
      },
    });

    if (Platform.OS === 'ios') {
      const options = [...actions.map((a) => a.label), 'Annulla'];
      const cancelButtonIndex = options.length - 1;
      const destructiveButtonIndex = actions.findIndex((a) => a.destructive);

      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: item.exercise.name,
          options,
          cancelButtonIndex,
          destructiveButtonIndex:
            destructiveButtonIndex >= 0 ? destructiveButtonIndex : undefined,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < actions.length) {
            actions[buttonIndex].onPress();
          }
        },
      );
      return;
    }

    Alert.alert(item.exercise.name, undefined, [
      ...actions.map((action) => ({
        text: action.label,
        style: action.destructive
          ? ('destructive' as const)
          : ('default' as const),
        onPress: action.onPress,
      })),
      { text: 'Annulla', style: 'cancel' },
    ]);
  };

  const openSetTypeMenu = (setItem: SessionSet) => {
    interface SetMenuAction {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }

    const actions: SetMenuAction[] = SET_TYPE_OPTIONS.map((o) => ({
      label: o.label,
      onPress: () => onUpdateSetFields(setItem.id, { setType: o.type }),
    }));

    const canAddDrop =
      isResistanceMode &&
      (setItem.setType === 'N' ||
        setItem.setType === 'F' ||
        setItem.setType === 'D');

    if (canAddDrop) {
      actions.push({
        label: '+ Aggiungi Drop-set',
        onPress: () => onAddDropSetChild(setItem.id),
      });
    }

    if (isResistanceMode) {
      actions.push({
        label: '+ Aggiungi Myo-rep',
        onPress: () => onAddMyoRepSet(setItem.id),
      });
    }

    const canDelete = item.sets.length > 1;
    if (canDelete) {
      actions.push({
        label: 'Elimina serie',
        destructive: true,
        onPress: () => onDeleteSet(setItem.id),
      });
    }

    if (Platform.OS === 'ios') {
      const options = [...actions.map((a) => a.label), 'Annulla'];
      const cancelButtonIndex = options.length - 1;
      const destructiveButtonIndex = actions.findIndex((a) => a.destructive);

      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: 'Tipo di serie',
          options,
          cancelButtonIndex,
          destructiveButtonIndex:
            destructiveButtonIndex >= 0 ? destructiveButtonIndex : undefined,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < actions.length) {
            actions[buttonIndex].onPress();
          }
        },
      );
      return;
    }

    Alert.alert('Tipo di serie', undefined, [
      ...actions.map((action) => ({
        text: action.label,
        style: action.destructive
          ? ('destructive' as const)
          : ('default' as const),
        onPress: action.onPress,
      })),
      { text: 'Annulla', style: 'cancel' as const },
    ]);
  };

  const openRirMenu = (setItem: SessionSet) => {
    const options = [
      ...RIR_QUICK_OPTIONS.map((o) =>
        o.value === null ? 'Rimuovi RIR' : `RIR ${o.label}`,
      ),
      'Annulla',
    ];
    const cancelButtonIndex = options.length - 1;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: 'Ripetizioni in Riserva (RIR)',
          options,
          cancelButtonIndex,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < RIR_QUICK_OPTIONS.length) {
            onUpdateSetFields(setItem.id, {
              rir: RIR_QUICK_OPTIONS[buttonIndex].value,
            });
          }
        },
      );
      return;
    }

    Alert.alert('Ripetizioni in Riserva (RIR)', undefined, [
      ...RIR_QUICK_OPTIONS.map((o) => ({
        text: o.value === null ? 'Rimuovi RIR' : `RIR ${o.label}`,
        onPress: () => onUpdateSetFields(setItem.id, { rir: o.value }),
      })),
      { text: 'Annulla', style: 'cancel' as const },
    ]);
  };

  const handleSaveNote = () => {
    onUpdateNotes(noteDraft);
    setIsEditingNote(false);
  };

  const handleToggleCompleted = (setId: string) => {
    const result = onToggleSetCompleted(setId);
    if (result.validationError) {
      showToast({
        title: 'Dati incompleti',
        subtitle: result.validationError,
        symbol: 'exclamationmark.circle.fill',
        tone: 'neutral',
      });
    }
  };

  const displayIndices = computeDisplayIndices(item.sets);
  const matchedPreviousSets = matchPreviousSets(item.sets, item.previousSets);

  return (
    <SurfaceCard
      style={item.isSkipped ? styles.skippedCard : undefined}
      contentStyle={styles.cardInner}
    >
      {/* Header row */}
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => {
            triggerLightHaptic();
            onOpenExerciseDetail(item.exerciseId);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Apri dettagli ${item.exercise.name}`}
          style={({ pressed }) => [
            styles.titlePressable,
            { opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={styles.titleRow}>
            <ExerciseThumbnail exercise={item.exercise} size={38} />
            <Text
              numberOfLines={2}
              style={[
                typography.h2,
                styles.exerciseTitleText,
                item.isSkipped && styles.skippedTitle,
                { color: theme.text.primary },
              ]}
            >
              {item.exercise.name}
            </Text>
          </View>

          <View style={styles.badgesRow}>
            {supersetBadge ? (
              <View
                style={[
                  styles.supersetBadgePill,
                  {
                    backgroundColor: theme.accent.restSoft,
                    borderColor: theme.accent.rest,
                  },
                ]}
              >
                <AppSymbol
                  name="link"
                  size={10}
                  color={theme.accent.rest}
                  weight="bold"
                />
                <MonoText variant="micro" color={theme.accent.rest}>
                  {supersetBadge.label}
                </MonoText>
              </View>
            ) : null}

            <Pressable
              onPress={() => {
                triggerLightHaptic();
                onOpenRestPicker(item.id);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Recupero esercizio ${formatRestDurationCompact(item.restSec)}, tocca per modificare`}
              style={({ pressed }) => [
                styles.restPill,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <AppSymbol
                name="timer"
                size={11}
                color={theme.accent.rest}
                weight="semibold"
              />
              <MonoText variant="micro" color={theme.text.primary}>
                {formatRestDurationCompact(item.restSec)}
              </MonoText>
            </Pressable>

            <View
              style={[
                styles.badgePill,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                {getMuscleLabel(item.exercise.primaryMuscle)}
              </Text>
            </View>

            {trackingBadge ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.accent.restSoft },
                ]}
              >
                <Text style={[typography.micro, { color: theme.accent.rest }]}>
                  {trackingBadge}
                </Text>
              </View>
            ) : null}

            {item.exercise.isUnilateral ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  Unilaterale
                </Text>
              </View>
            ) : null}

            {item.weightUnitOverride ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.accent.warningSoft },
                ]}
              >
                <MonoText variant="micro" color={theme.accent.warning}>
                  {item.weightUnitOverride.toUpperCase()}
                </MonoText>
              </View>
            ) : null}

            {item.isSkipped ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.accent.dangerSoft },
                ]}
              >
                <Text style={[typography.micro, { color: theme.accent.danger }]}>
                  Saltato
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>

        <View style={styles.headerActionsCluster}>
          {showWarmupHeaderButton ? (
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                onOpenWarmupGenerator(item.id);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Genera riscaldamento per ${item.exercise.name}`}
              style={({ pressed }) => [
                styles.headerToolButton,
                {
                  backgroundColor: theme.accent.warningSoft,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="flame.fill"
                size={15}
                color={theme.accent.warning}
                weight="semibold"
              />
            </Pressable>
          ) : null}

          {isBarbell ? (
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                onOpenPlateCalculator(item.id);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Calcolatore dischi per ${item.exercise.name}`}
              style={({ pressed }) => [
                styles.headerToolButton,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="scalemass"
                size={15}
                color={theme.text.primary}
                weight="semibold"
              />
            </Pressable>
          ) : null}

          <Pressable
            onPress={openExerciseMenu}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={`Azioni per ${item.exercise.name}`}
            style={({ pressed }) => [
              styles.menuButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="ellipsis"
              size={16}
              color={theme.text.primary}
              weight="bold"
            />
          </Pressable>
        </View>
      </View>

      {/* Inline persistent note */}
      {isEditingNote ? (
        <View
          style={[
            styles.noteEditorRow,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.borderHighlight,
            },
          ]}
        >
          <TextInput
            value={noteDraft}
            onChangeText={setNoteDraft}
            onBlur={handleSaveNote}
            onSubmitEditing={handleSaveNote}
            placeholder="Nota tecnica (es. panca foro 3, presa stretta)..."
            placeholderTextColor={theme.text.muted}
            returnKeyType="done"
            autoFocus
            style={[
              typography.caption,
              styles.noteInput,
              { color: theme.text.primary },
            ]}
          />
          <Pressable
            onPress={handleSaveNote}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Salva nota"
            style={styles.noteSaveBtn}
          >
            <Text
              style={[
                typography.caption,
                { color: theme.accent.positive, fontWeight: '700' },
              ]}
            >
              Salva
            </Text>
          </Pressable>
        </View>
      ) : item.notes ? (
        <Pressable
          onPress={startEditingNote}
          accessibilityRole="button"
          accessibilityLabel="Modifica nota esercizio"
          style={[
            styles.noteDisplay,
            { backgroundColor: theme.surface.cardSubtle },
          ]}
        >
          <AppSymbol
            name="note.text"
            size={13}
            color={theme.text.secondary}
            weight="semibold"
          />
          <Text
            style={[
              typography.caption,
              styles.noteDisplayText,
              { color: theme.text.secondary },
            ]}
          >
            {item.notes}
          </Text>
        </Pressable>
      ) : null}

      {/* Adaptive Table Header */}
      {!item.isSkipped ? (
        <>
          <View style={styles.tableHeaderRow}>
            <Text
              style={[
                typography.micro,
                styles.setHeaderCol,
                item.exercise.isUnilateral && styles.setHeaderColUnilateral,
                { color: theme.text.muted },
              ]}
            >
              SET
            </Text>
            <Text
              style={[
                typography.micro,
                styles.previousHeaderCol,
                item.exercise.isUnilateral && styles.previousHeaderColCompact,
                { color: theme.text.muted },
              ]}
            >
              PREC.
            </Text>

            {mode === 'cardio' ? (
              <View style={styles.cardioInputsCluster}>
                <Text
                  style={[
                    typography.micro,
                    styles.cardioDurHeader,
                    { color: theme.text.muted },
                  ]}
                >
                  MIN:SEC
                </Text>
                <Text
                  style={[
                    typography.micro,
                    styles.cardioSubHeader,
                    { color: theme.text.muted },
                  ]}
                >
                  {globalDistanceUnit.toUpperCase()}
                </Text>
                <Text
                  style={[
                    typography.micro,
                    styles.cardioSubHeader,
                    { color: theme.text.muted },
                  ]}
                >
                  INT.
                </Text>
              </View>
            ) : (
              <View style={styles.standardInputsCluster}>
                <Text
                  style={[
                    typography.micro,
                    styles.flexHeader,
                    { color: theme.text.muted },
                  ]}
                >
                  {mode === 'bodyweight'
                    ? `+/- ${effectiveWeightUnit.toUpperCase()}`
                    : mode === 'timed'
                      ? `${effectiveWeightUnit.toUpperCase()} OPZ.`
                      : effectiveWeightUnit.toUpperCase()}
                </Text>
                <Text
                  style={[
                    typography.micro,
                    styles.flexHeader,
                    { color: theme.text.muted },
                  ]}
                >
                  {mode === 'timed' ? 'SEC' : 'RIP'}
                </Text>
              </View>
            )}

            <View style={styles.checkHeaderCol}>
              <AppSymbol
                name="checkmark"
                size={11}
                color={theme.text.muted}
                weight="bold"
              />
            </View>
          </View>

          {/* Set Rows */}
          <View style={styles.setsList}>
            {item.sets.map((setRow, index) => (
              <SetRowItem
                key={setRow.id}
                sessionExerciseId={item.id}
                setItem={setRow}
                displayIndex={displayIndices[index]}
                previousSet={matchedPreviousSets[index]}
                exercise={item.exercise}
                weightUnit={effectiveWeightUnit}
                distanceUnit={globalDistanceUnit}
                disabled={item.isSkipped}
                toolbarSync={toolbarSync}
                onFocusInput={onFocusInput}
                onBlurInput={onBlurInput}
                onDraftChange={onDraftChange}
                onOpenSetTypeMenu={() => openSetTypeMenu(setRow)}
                onOpenRirMenu={() => openRirMenu(setRow)}
                onToggleSide={() =>
                  onUpdateSetFields(setRow.id, {
                    side: getNextUnilateralSide(setRow.side),
                  })
                }
                onCopyPrevious={(prev) => onCopyPrevious(setRow.id, prev)}
                onUpdateFields={(patch) => onUpdateSetFields(setRow.id, patch)}
                onToggleCompleted={() => handleToggleCompleted(setRow.id)}
              />
            ))}
          </View>

          {/* Add Set Button */}
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              onAddSet();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Aggiungi serie a ${item.exercise.name}`}
            style={({ pressed }) => [
              styles.addSetButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="plus"
              size={14}
              color={theme.accent.positive}
              weight="bold"
            />
            <Text
              style={[
                typography.caption,
                styles.addSetLabel,
                { color: theme.text.primary },
              ]}
            >
              Aggiungi Serie
            </Text>
          </Pressable>
        </>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  skippedCard: {
    opacity: 0.56,
  },
  cardInner: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titlePressable: {
    flex: 1,
    gap: 6,
    minHeight: touchTargets.min,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  exerciseTitleText: {
    flex: 1,
  },
  skippedTitle: {
    textDecorationLine: 'line-through',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  supersetBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
    borderWidth: 0.75,
  },
  restPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
    borderWidth: 0.5,
  },
  headerActionsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerToolButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteEditorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.input,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    minHeight: touchTargets.min,
    gap: spacing.sm,
  },
  noteInput: {
    flex: 1,
    paddingVertical: spacing.sm,
  },
  noteSaveBtn: {
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.input,
  },
  noteDisplayText: {
    flex: 1,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xs,
  },
  setHeaderCol: {
    width: 34,
  },
  setHeaderColUnilateral: {
    width: 70,
  },
  previousHeaderCol: {
    width: 66,
    textAlign: 'center',
  },
  previousHeaderColCompact: {
    width: 54,
  },
  standardInputsCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  cardioInputsCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  flexHeader: {
    flex: 1,
    textAlign: 'center',
  },
  cardioDurHeader: {
    flex: 1.25,
    textAlign: 'center',
  },
  cardioSubHeader: {
    flex: 1,
    textAlign: 'center',
  },
  checkHeaderCol: {
    width: touchTargets.min,
    alignItems: 'center',
  },
  setsList: {
    gap: spacing.sm,
  },
  childRowOuter: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingLeft: 6,
  },
  childConnectorCol: {
    width: 14,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    paddingTop: 2,
  },
  childConnectorBranch: {
    width: 10,
    height: 26,
    borderLeftWidth: 1.5,
    borderBottomWidth: 1.5,
    borderBottomLeftRadius: 6,
    opacity: 0.72,
  },
  childRowWrapperFlex: {
    flex: 1,
  },
  setRowWrapper: {
    borderRadius: radii.input + 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    gap: 6,
  },
  setRowMain: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  setBadgeCluster: {
    width: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  setBadgeClusterUnilateral: {
    width: 70,
  },
  setTypePill: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 6,
    borderRadius: radii.badge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideTogglePill: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 5,
    borderRadius: radii.badge,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previousCol: {
    width: 66,
    minHeight: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  previousColCompact: {
    width: 54,
  },
  previousColChild: {
    width: 50,
  },
  cellInput: {
    minHeight: touchTargets.min,
    borderRadius: radii.input - 2,
    borderWidth: 0.5,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 4,
    paddingVertical: 0,
  },
  flexInput: {
    flex: 1,
  },
  cardioDurInput: {
    flex: 1.25,
  },
  cardioSubInput: {
    flex: 1,
  },
  checkButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.input - 2,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 40,
    paddingBottom: 2,
  },
  rirBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  prPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  addSetButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addSetLabel: {
    fontWeight: '600',
  },
});
