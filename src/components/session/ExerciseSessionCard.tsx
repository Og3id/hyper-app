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

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  kgToLb,
  kmToMeters,
  lbToKg,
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
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onUpdateNotes: (notes: string | null) => void;
  onToggleUnitOverride: (unit: WeightUnit | null) => void;
  onToggleSkipped: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemoveExercise: () => void;
  onAddSet: () => void;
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

function formatWeightDisplay(
  weightKg: number | null,
  unit: WeightUnit,
  signed = false,
): string {
  if (weightKg === null || !Number.isFinite(weightKg)) {
    return '';
  }
  const value =
    unit === 'lb' ? kgToLb(weightKg, 1) : roundClean(weightKg, 2);
  if (signed && value > 0) {
    return `+${String(value)}`;
  }
  return String(value);
}

function parseWeightInputToKg(
  raw: string,
  unit: WeightUnit,
  allowNegative: boolean,
): { valid: boolean; value: number | null } {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (trimmed === '-' || trimmed === '+' || trimmed === '.' || trimmed === '-.') {
    return { valid: false, value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { valid: false, value: null };
  }
  if (!allowNegative && parsed < 0) {
    return { valid: false, value: null };
  }
  const inKg =
    unit === 'lb'
      ? (parsed < 0 ? -lbToKg(Math.abs(parsed), 2) : lbToKg(parsed, 2))
      : roundClean(parsed, 2);
  return { valid: true, value: inKg };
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
      const w = formatWeightDisplay(prev.weightKg, weightUnit, false);
      const r = prev.reps !== null ? String(prev.reps) : '';
      if (w && r) {
        return `${w}×${r}`;
      }
      return r ? `×${r}` : '—';
    }

    case 'bodyweight': {
      const r = prev.reps !== null ? String(prev.reps) : '';
      if (prev.weightKg !== null && prev.weightKg !== 0) {
        const w = formatWeightDisplay(prev.weightKg, weightUnit, true);
        return r ? `${w}×${r}` : w;
      }
      return r ? `BW×${r}` : '—';
    }

    case 'timed': {
      const sec = prev.durationSec !== null ? `${prev.durationSec}s` : '';
      if (prev.weightKg !== null && prev.weightKg > 0) {
        const w = formatWeightDisplay(prev.weightKg, weightUnit, false);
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
    if (s.setType === 'W') {
      return idx + 1;
    }
    workingCounter += 1;
    return workingCounter;
  });
}

interface SetRowItemProps {
  setItem: SessionSet;
  displayIndex: number;
  previousSet: PreviousSetReference | undefined;
  exercise: Exercise;
  weightUnit: WeightUnit;
  distanceUnit: DistanceUnit;
  disabled: boolean;
  onOpenSetTypeMenu: () => void;
  onToggleSide: () => void;
  onCopyPrevious: (prev: PreviousSetReference) => void;
  onUpdateFields: (patch: SetFieldPatch) => void;
  onToggleCompleted: () => void;
}

function SetRowItem({
  setItem,
  displayIndex,
  previousSet,
  exercise,
  weightUnit,
  distanceUnit,
  disabled,
  onOpenSetTypeMenu,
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

  const [weightDraft, setWeightDraft] = useState('');
  const [repsDraft, setRepsDraft] = useState('');
  const [durationDraft, setDurationDraft] = useState('');
  const [distanceDraft, setDistanceDraft] = useState('');
  const [intensityDraft, setIntensityDraft] = useState('');
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const externalWeightText = formatWeightDisplay(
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
    focusedField === 'weight' ? weightDraft : externalWeightText;
  const repsText = focusedField === 'reps' ? repsDraft : externalRepsText;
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

  const previousLabel = formatPreviousSummary(
    previousSet,
    exercise,
    weightUnit,
    distanceUnit,
  );

  const handleWeightFocus = () => {
    setWeightDraft(externalWeightText);
    setFocusedField('weight');
  };

  const handleWeightChange = (text: string) => {
    setWeightDraft(text);
    const parsed = parseWeightInputToKg(text, weightUnit, isBodyweight);
    if (parsed.valid) {
      onUpdateFields({ weightKg: parsed.value });
    }
  };

  const handleWeightBlur = () => {
    const trimmed = weightDraft.trim();
    if (trimmed.length === 0 || trimmed === '+' || trimmed === '-') {
      onUpdateFields({ weightKg: null });
      setWeightDraft('');
    } else {
      const parsed = parseWeightInputToKg(
        weightDraft,
        weightUnit,
        isBodyweight,
      );
      if (parsed.valid) {
        onUpdateFields({ weightKg: parsed.value });
      }
    }
    setFocusedField(null);
  };

  const handleRepsFocus = () => {
    setRepsDraft(externalRepsText);
    setFocusedField('reps');
  };

  const handleRepsChange = (text: string) => {
    setRepsDraft(text);
    const parsed = parseIntegerInput(text);
    if (parsed.valid) {
      onUpdateFields({ reps: parsed.value });
    }
  };

  const handleRepsBlur = () => {
    const parsed = parseIntegerInput(repsDraft);
    if (parsed.valid) {
      onUpdateFields({ reps: parsed.value });
    }
    setFocusedField(null);
  };

  const handleDurationFocus = () => {
    setDurationDraft(externalDurationText);
    setFocusedField('duration');
  };

  const handleDurationChange = (text: string) => {
    setDurationDraft(text);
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
  };

  const handleDistanceFocus = () => {
    setDistanceDraft(externalDistanceText);
    setFocusedField('distance');
  };

  const handleDistanceChange = (text: string) => {
    setDistanceDraft(text);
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
  };

  const handleIntensityFocus = () => {
    setIntensityDraft(externalIntensityText);
    setFocusedField('intensity');
  };

  const handleIntensityChange = (text: string) => {
    setIntensityDraft(text);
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
      ? formatWeightDisplay(previousSet.weightKg, weightUnit, isBodyweight)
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

  return (
    <View
      style={[
        styles.setRowWrapper,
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
            previousSet && pressed && { opacity: 0.6 },
          ]}
        >
          <MonoText
            variant="caption"
            color={previousSet ? theme.text.secondary : theme.text.muted}
            numberOfLines={1}
          >
            {previousLabel}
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

      {/* Discrete Amber PR Badge Row */}
      {hasPr ? (
        <View style={styles.prRow}>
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
        </View>
      ) : null}
    </View>
  );
}

export function ExerciseSessionCard({
  item,
  isFirst,
  isLast,
  globalWeightUnit,
  globalDistanceUnit,
  onOpenExerciseDetail,
  onUpdateNotes,
  onToggleUnitOverride,
  onToggleSkipped,
  onMoveUp,
  onMoveDown,
  onRemoveExercise,
  onAddSet,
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

  const openExerciseMenu = () => {
    triggerLightHaptic();

    interface MenuAction {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }

    const actions: MenuAction[] = [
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
    ];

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
    const canDelete = item.sets.length > 1;
    const options = [
      ...SET_TYPE_OPTIONS.map((o) => o.label),
      ...(canDelete ? ['Elimina serie'] : []),
      'Annulla',
    ];
    const cancelButtonIndex = options.length - 1;
    const destructiveButtonIndex = canDelete ? options.length - 2 : undefined;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: 'Tipo di serie',
          options,
          cancelButtonIndex,
          destructiveButtonIndex,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < SET_TYPE_OPTIONS.length) {
            const nextType = SET_TYPE_OPTIONS[buttonIndex].type;
            onUpdateSetFields(setItem.id, { setType: nextType });
          } else if (canDelete && buttonIndex === destructiveButtonIndex) {
            onDeleteSet(setItem.id);
          }
        },
      );
      return;
    }

    Alert.alert('Tipo di serie', undefined, [
      ...SET_TYPE_OPTIONS.map((o) => ({
        text: o.label,
        onPress: () => onUpdateSetFields(setItem.id, { setType: o.type }),
      })),
      ...(canDelete
        ? [
            {
              text: 'Elimina serie',
              style: 'destructive' as const,
              onPress: () => onDeleteSet(setItem.id),
            },
          ]
        : []),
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
          <Text
            numberOfLines={2}
            style={[
              typography.h2,
              item.isSkipped && styles.skippedTitle,
              { color: theme.text.primary },
            ]}
          >
            {item.exercise.name}
          </Text>

          <View style={styles.badgesRow}>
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

        <Pressable
          onPress={openExerciseMenu}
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
                setItem={setRow}
                displayIndex={displayIndices[index]}
                previousSet={item.previousSets[index]}
                exercise={item.exercise}
                weightUnit={effectiveWeightUnit}
                distanceUnit={globalDistanceUnit}
                disabled={item.isSkipped}
                onOpenSetTypeMenu={() => openSetTypeMenu(setRow)}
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
  menuButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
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
    borderRadius: radii.input,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 52,
    paddingBottom: 2,
  },
  prPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  addSetButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  addSetLabel: {
    fontWeight: '600',
  },
});
