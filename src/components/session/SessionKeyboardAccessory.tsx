import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  formatWeightInputDisplay,
  parseWeightInputToKg,
} from '@/domain/sessionTools';
import {
  kmToMeters,
  metersToKm,
  metersToMi,
  miToMeters,
  resolveExerciseWeightUnit,
  roundClean,
} from '@/domain/units';
import {
  sanitizeDecimalInput,
  sanitizeIntegerInput,
  validateDistanceM,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
} from '@/domain/validation';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export const SESSION_KEYBOARD_ACCESSORY_ID = 'hyper-session-numeric-accessory';

export type SessionInputField =
  | 'weight'
  | 'reps'
  | 'duration'
  | 'distance'
  | 'intensity';

export interface FocusedSessionInput {
  readonly sessionExerciseId: string;
  readonly setId: string;
  readonly field: SessionInputField;
  readonly draftText: string;
}

export interface ToolbarDraftSync {
  readonly seq: number;
  readonly setId: string;
  readonly field: SessionInputField;
  readonly text: string;
}

export interface SessionKeyboardAccessoryProps {
  readonly focusedInput: FocusedSessionInput | null;
  readonly onSyncDraft: (
    setId: string,
    field: SessionInputField,
    text: string,
  ) => void;
  readonly onOpenPlateCalculator: (
    sessionExerciseId: string,
    setId: string,
  ) => void;
  readonly onOpenRirPicker: (
    sessionExerciseId: string,
    setId: string,
  ) => void;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function triggerErrorHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
      () => {},
    );
  }
}

function formatCardioDuration(durationSec: number): string {
  const totalSec = Math.max(0, Math.round(durationSec));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseCardioDurationDraftSec(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) {
      return null;
    }
    const mins = parts[0].trim().length === 0 ? 0 : Number.parseInt(parts[0], 10);
    const secs = Number.parseInt(parts[1], 10);
    if (
      !Number.isFinite(mins) ||
      !Number.isFinite(secs) ||
      mins < 0 ||
      secs < 0 ||
      secs > 59
    ) {
      return null;
    }
    return mins * 60 + secs;
  }
  const minsDecimal = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(minsDecimal) || minsDecimal < 0) {
    return null;
  }
  return Math.round(minsDecimal * 60);
}

export function SessionKeyboardAccessory({
  focusedInput,
  onSyncDraft,
  onOpenPlateCalculator,
  onOpenRirPicker,
}: SessionKeyboardAccessoryProps) {
  const { theme, isHighContrast } = useAppTheme();
  const session = useActiveSessionStore((state) => state.session);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const globalDistanceUnit = useActiveSessionStore(
    (state) => state.globalDistanceUnit,
  );
  const userBodyWeightKg = useActiveSessionStore(
    (state) => state.userBodyWeightKg,
  );
  const updateSetFields = useActiveSessionStore(
    (state) => state.updateSetFields,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const [androidKeyboardVisible, setAndroidKeyboardVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      setAndroidKeyboardVisible(true);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setAndroidKeyboardVisible(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const exerciseItem =
    session && focusedInput
      ? session.exercises.find((ex) => ex.id === focusedInput.sessionExerciseId)
      : undefined;

  const setItem =
    exerciseItem && focusedInput
      ? exerciseItem.sets.find((s) => s.id === focusedInput.setId)
      : undefined;

  const trackingMode = exerciseItem?.exercise.trackingMode ?? 'strength';
  const isCardio = trackingMode === 'cardio';
  const hasLoadControl = !isCardio;
  const allowSignedLoad =
    trackingMode === 'bodyweight' || trackingMode === 'timed';
  const effectiveWeightUnit = resolveExerciseWeightUnit(
    exerciseItem?.weightUnitOverride ?? null,
    globalWeightUnit,
  );

  const weightStep = effectiveWeightUnit === 'lb' ? 5 : 2.5;
  const activeField = focusedInput?.field ?? 'weight';

  let minusLabel = `-${weightStep}`;
  let plusLabel = `+${weightStep}`;
  if (activeField === 'reps') {
    minusLabel = '-1';
    plusLabel = '+1';
  } else if (activeField === 'duration') {
    minusLabel = '-5s';
    plusLabel = '+5s';
  } else if (activeField === 'distance') {
    minusLabel = '-0.5';
    plusLabel = '+0.5';
  } else if (activeField === 'intensity') {
    minusLabel = '-1';
    plusLabel = '+1';
  }

  const showValidationToast = (message: string) => {
    triggerErrorHaptic();
    showToast({
      title: 'Valore fuori limite',
      subtitle: message,
      symbol: 'exclamationmark.circle.fill',
      tone: 'neutral',
    });
  };

  const handleStep = (direction: -1 | 1) => {
    if (!focusedInput || !exerciseItem || !setItem) {
      return;
    }

    const { field, draftText } = focusedInput;

    if (field === 'weight') {
      const cleanedDraft = sanitizeDecimalInput(draftText.replace(/^\+/, ''), {
        allowNegative: allowSignedLoad,
        maxDecimals: 2,
      });
      let baseDisplay = 0;
      const numericDraft = Number(cleanedDraft.replace(',', '.'));
      if (
        cleanedDraft.length > 0 &&
        cleanedDraft !== '-' &&
        cleanedDraft !== '.' &&
        Number.isFinite(numericDraft)
      ) {
        baseDisplay = numericDraft;
      } else if (setItem.weightKg !== null) {
        const storedText = formatWeightInputDisplay(
          setItem.weightKg,
          effectiveWeightUnit,
          allowSignedLoad,
        );
        const parsedStored = Number(storedText.replace(/^\+/, '').replace(',', '.'));
        baseDisplay = Number.isFinite(parsedStored) ? parsedStored : 0;
      }

      const rawNextDisplay = roundClean(baseDisplay + direction * weightStep, 2);
      const clampedNextDisplay = allowSignedLoad
        ? rawNextDisplay
        : Math.max(0, rawNextDisplay);
      const parsedKg = parseWeightInputToKg(
        String(clampedNextDisplay),
        effectiveWeightUnit,
        allowSignedLoad,
      );
      if (!parsedKg.valid || parsedKg.value === null) {
        showValidationToast('Carico: valore non valido.');
        return;
      }

      const validation = validateLoadKg(parsedKg.value, {
        trackingMode,
        userBodyWeightKg,
      });
      if (!validation.ok) {
        showValidationToast(validation.error);
        return;
      }

      triggerLightHaptic();
      const formatted = formatWeightInputDisplay(
        validation.value,
        effectiveWeightUnit,
        allowSignedLoad,
      );
      updateSetFields(exerciseItem.id, setItem.id, {
        weightKg: validation.value,
      });
      onSyncDraft(setItem.id, 'weight', formatted);
      return;
    }

    if (field === 'reps') {
      const cleanedDraft = sanitizeIntegerInput(draftText);
      const baseReps =
        cleanedDraft.length > 0
          ? Number.parseInt(cleanedDraft, 10)
          : (setItem.reps ?? 0);
      const candidate = Math.max(0, baseReps + direction);
      const validation = validateReps(candidate);
      if (!validation.ok) {
        showValidationToast(validation.error);
        return;
      }

      triggerLightHaptic();
      updateSetFields(exerciseItem.id, setItem.id, { reps: validation.value });
      onSyncDraft(setItem.id, 'reps', String(validation.value));
      return;
    }

    if (field === 'duration') {
      let baseSec = setItem.durationSec ?? 0;
      if (isCardio) {
        const parsedCardio = parseCardioDurationDraftSec(draftText);
        if (parsedCardio !== null) {
          baseSec = parsedCardio;
        }
      } else {
        const cleanedDraft = sanitizeIntegerInput(draftText);
        if (cleanedDraft.length > 0) {
          baseSec = Number.parseInt(cleanedDraft, 10);
        }
      }

      const candidateSec = Math.max(0, baseSec + direction * 5);
      const validation = validateDurationSec(candidateSec);
      if (!validation.ok) {
        showValidationToast(validation.error);
        return;
      }

      triggerLightHaptic();
      updateSetFields(exerciseItem.id, setItem.id, {
        durationSec: validation.value,
      });
      const nextText = isCardio
        ? formatCardioDuration(validation.value)
        : String(validation.value);
      onSyncDraft(setItem.id, 'duration', nextText);
      return;
    }

    if (field === 'distance') {
      const cleanedDraft = sanitizeDecimalInput(draftText, { maxDecimals: 2 });
      let baseDisplay = 0;
      const numericDraft = Number(cleanedDraft.replace(',', '.'));
      if (cleanedDraft.length > 0 && Number.isFinite(numericDraft)) {
        baseDisplay = numericDraft;
      } else if (setItem.distanceM !== null) {
        baseDisplay =
          globalDistanceUnit === 'mi'
            ? metersToMi(setItem.distanceM, 2)
            : metersToKm(setItem.distanceM, 2);
      }

      const nextDisplay = roundClean(Math.max(0, baseDisplay + direction * 0.5), 2);
      const nextMeters =
        globalDistanceUnit === 'mi'
          ? miToMeters(nextDisplay, 1)
          : kmToMeters(nextDisplay, 1);
      const validation = validateDistanceM(nextMeters);
      if (!validation.ok) {
        showValidationToast(validation.error);
        return;
      }

      triggerLightHaptic();
      updateSetFields(exerciseItem.id, setItem.id, {
        distanceM: validation.value,
      });
      const displayStr =
        globalDistanceUnit === 'mi'
          ? String(metersToMi(validation.value, 2))
          : String(metersToKm(validation.value, 2));
      onSyncDraft(setItem.id, 'distance', displayStr);
      return;
    }

    if (field === 'intensity') {
      const cleanedDraft = sanitizeDecimalInput(draftText, { maxDecimals: 2 });
      const numericDraft = Number(cleanedDraft.replace(',', '.'));
      const baseIntensity =
        cleanedDraft.length > 0 && Number.isFinite(numericDraft)
          ? numericDraft
          : (setItem.intensityValue ?? 0);
      const candidate = roundClean(Math.max(0, baseIntensity + direction), 2);
      const validation = validateIntensity(candidate);
      if (!validation.ok) {
        showValidationToast(validation.error);
        return;
      }

      triggerLightHaptic();
      updateSetFields(exerciseItem.id, setItem.id, {
        intensityValue: validation.value,
      });
      onSyncDraft(setItem.id, 'intensity', String(validation.value));
    }
  };

  const handlePressPlates = () => {
    if (!focusedInput || !exerciseItem || !setItem || !hasLoadControl) {
      return;
    }

    if (focusedInput.field === 'weight') {
      const trimmed = focusedInput.draftText.trim();
      if (trimmed.length > 0 && trimmed !== '+' && trimmed !== '-') {
        const parsed = parseWeightInputToKg(
          trimmed,
          effectiveWeightUnit,
          allowSignedLoad,
        );
        if (parsed.valid && parsed.value !== null) {
          const check = validateLoadKg(parsed.value, {
            trackingMode,
            userBodyWeightKg,
          });
          if (check.ok) {
            updateSetFields(exerciseItem.id, setItem.id, {
              weightKg: check.value,
            });
          }
        }
      }
    }

    triggerLightHaptic();
    onOpenPlateCalculator(exerciseItem.id, setItem.id);
  };

  const handlePressRir = () => {
    if (!focusedInput || !exerciseItem || !setItem) {
      return;
    }
    triggerLightHaptic();
    onOpenRirPicker(exerciseItem.id, setItem.id);
  };

  const handlePressDone = () => {
    triggerLightHaptic();
    Keyboard.dismiss();
  };

  const controlsDisabled = !focusedInput || !exerciseItem || !setItem;
  const hasRirValue =
    setItem !== undefined && setItem.rir !== null && Number.isFinite(setItem.rir);
  const rirLabel = hasRirValue ? `RIR ${setItem.rir}` : 'RIR';

  const barBg = theme.isDark ? '#121214' : '#F4F4F5';
  const chipBg = theme.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : '#FFFFFF';
  const chipBorder = isHighContrast
    ? 'rgba(9, 9, 11, 0.18)'
    : 'rgba(255, 255, 255, 0.12)';

  const accessoryBar = (
    <View
      style={[
        styles.barContainer,
        {
          backgroundColor: barBg,
          borderTopColor: theme.surface.border,
        },
      ]}
    >
      <Pressable
        onPress={() => handleStep(-1)}
        disabled={controlsDisabled}
        accessibilityRole="button"
        accessibilityLabel={`Riduci di ${minusLabel.replace('-', '')}`}
        style={({ pressed }) => [
          styles.stepButton,
          {
            backgroundColor: chipBg,
            borderColor: chipBorder,
            opacity: controlsDisabled ? 0.4 : pressed ? 0.72 : 1,
          },
        ]}
      >
        <MonoText variant="caption" color={theme.text.primary} style={styles.boldLabel}>
          {minusLabel}
        </MonoText>
      </Pressable>

      <Pressable
        onPress={() => handleStep(1)}
        disabled={controlsDisabled}
        accessibilityRole="button"
        accessibilityLabel={`Aumenta di ${plusLabel.replace('+', '')}`}
        style={({ pressed }) => [
          styles.stepButton,
          {
            backgroundColor: chipBg,
            borderColor: chipBorder,
            opacity: controlsDisabled ? 0.4 : pressed ? 0.72 : 1,
          },
        ]}
      >
        <MonoText variant="caption" color={theme.text.primary} style={styles.boldLabel}>
          {plusLabel}
        </MonoText>
      </Pressable>

      {hasLoadControl ? (
        <Pressable
          onPress={handlePressPlates}
          disabled={controlsDisabled}
          accessibilityRole="button"
          accessibilityLabel="Apri calcolatore dischi"
          style={({ pressed }) => [
            styles.utilityButton,
            {
              backgroundColor: chipBg,
              borderColor: chipBorder,
              opacity: controlsDisabled ? 0.4 : pressed ? 0.72 : 1,
            },
          ]}
        >
          <AppSymbol
            name="scalemass.fill"
            size={13}
            color={theme.text.secondary}
            weight="semibold"
          />
          <Text
            numberOfLines={1}
            style={[
              typography.caption,
              styles.utilityLabel,
              { color: theme.text.primary },
            ]}
          >
            Dischi
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        onPress={handlePressRir}
        disabled={controlsDisabled}
        accessibilityRole="button"
        accessibilityLabel="Imposta ripetizioni in riserva RIR"
        style={({ pressed }) => [
          styles.rirButton,
          {
            backgroundColor: hasRirValue ? theme.accent.restSoft : chipBg,
            borderColor: hasRirValue ? theme.accent.rest : chipBorder,
            opacity: controlsDisabled ? 0.4 : pressed ? 0.72 : 1,
          },
        ]}
      >
        <MonoText
          variant="caption"
          color={hasRirValue ? theme.accent.rest : theme.text.primary}
          style={styles.boldLabel}
        >
          {rirLabel}
        </MonoText>
      </Pressable>

      <Pressable
        onPress={handlePressDone}
        accessibilityRole="button"
        accessibilityLabel="Conferma valore e chiudi tastiera"
        style={({ pressed }) => [
          styles.doneButton,
          {
            backgroundColor: theme.button.primaryBg,
            opacity: pressed ? 0.82 : 1,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            typography.caption,
            styles.doneLabel,
            { color: theme.button.primaryText },
          ]}
        >
          Fatto
        </Text>
      </Pressable>
    </View>
  );

  if (Platform.OS === 'ios') {
    return (
      <InputAccessoryView nativeID={SESSION_KEYBOARD_ACCESSORY_ID}>
        {accessoryBar}
      </InputAccessoryView>
    );
  }

  if (Platform.OS === 'android' && focusedInput && androidKeyboardVisible) {
    return <View style={styles.androidDock}>{accessoryBar}</View>;
  }

  return null;
}

const styles = StyleSheet.create({
  androidDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 70,
  },
  barContainer: {
    width: '100%',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stepButton: {
    minHeight: touchTargets.min,
    minWidth: 48,
    paddingHorizontal: 8,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityButton: {
    flex: 1,
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 8,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  utilityLabel: {
    fontWeight: '600',
  },
  rirButton: {
    minHeight: touchTargets.min,
    minWidth: 50,
    paddingHorizontal: 10,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    minHeight: touchTargets.min,
    minWidth: 66,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boldLabel: {
    fontWeight: '700',
  },
  doneLabel: {
    fontWeight: '700',
  },
});
