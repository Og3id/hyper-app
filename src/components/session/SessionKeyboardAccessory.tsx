import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  InfoHintButton,
  type InfoHintPoint,
} from '@/components/ui/InfoHintButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  SESSION_KEYBOARD_BAR_HEIGHT,
  SESSION_KEYBOARD_BAR_HORIZONTAL_MARGIN,
  SESSION_KEYBOARD_DOCK_CLEARANCE,
  resolveSessionKeyboardBarLayout,
  resolveSessionKeyboardControls,
  type BlurFieldTarget,
  type FocusedSessionInput,
  type SessionInputField,
} from '@/domain/sessionKeyboard';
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
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  borderWidths,
  continuousCurve,
  touchTargets,
  typography,
} from '@/theme/tokens';

const CAPSULE_RADIUS = 9999;

const RIR_INFO_HINT_POINTS: readonly InfoHintPoint[] = [
  {
    icon: 'flame.fill',
    tone: 'brand',
    text: 'RIR (Ripetizioni in Riserva) indica quante ripetizioni pulite avresti ancora prima del cedimento muscolare (es. RIR 2 = 2 rip ancora possibili).',
  },
  {
    icon: 'slider.horizontal.3',
    tone: 'positive',
    text: 'Aiuta a dosare lo stimolo settimana dopo settimana, progredendo con qualità senza accumulare fatica eccessiva.',
  },
  {
    icon: 'checkmark.circle.fill',
    tone: 'neutral',
    text: 'RIR 0 corrisponde al cedimento tecnico; nella maggior parte delle serie allenanti lavorare tra RIR 1 e 3 offre il miglior equilibrio.',
  },
] as const;

export type { BlurFieldTarget, FocusedSessionInput, SessionInputField };

export interface ToolbarDraftSync {
  readonly seq: number;
  readonly setId: string;
  readonly field: SessionInputField;
  readonly text: string;
}

export interface SessionKeyboardAccessoryProps {
  readonly focusedInput: FocusedSessionInput | null;
  readonly keyboardVisible: boolean;
  readonly keyboardHeight: number;
  readonly onInteract?: () => void;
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
  keyboardVisible,
  keyboardHeight,
  onInteract,
  onSyncDraft,
  onOpenPlateCalculator,
  onOpenRirPicker,
}: SessionKeyboardAccessoryProps) {
  const { theme } = useAppTheme();
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const reduceMotion = useReducedMotion();
  const animatedKeyboard = useAnimatedKeyboard();
  const [rirInfoOpen, setRirInfoOpen] = useState(false);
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

  const exerciseItem =
    session && focusedInput
      ? session.exercises.find((ex) => ex.id === focusedInput.sessionExerciseId)
      : undefined;

  const setItem =
    exerciseItem && focusedInput
      ? exerciseItem.sets.find((s) => s.id === focusedInput.setId)
      : undefined;

  const hasActiveTarget = Boolean(focusedInput && exerciseItem && setItem);
  const targetActive = useSharedValue(hasActiveTarget ? 1 : 0);
  const toolsScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const activeField = focusedInput?.field ?? null;

  useEffect(() => {
    const next = hasActiveTarget ? 1 : 0;
    if (reduceMotion) {
      targetActive.value = next;
    } else if (next === 1) {
      targetActive.value = withTiming(1, {
        duration: 150,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      targetActive.value = withTiming(0, {
        duration: 120,
        easing: Easing.in(Easing.cubic),
      });
    }
  }, [hasActiveTarget, reduceMotion, targetActive]);

  useEffect(() => {
    if (activeField !== null) {
      toolsScrollRef.current?.scrollTo({ x: 0, animated: false });
    }
  }, [activeField]);

  const iosAnimatedDockStyle = useAnimatedStyle(() => {
    const h = Math.max(0, animatedKeyboard.height.value);
    const translateY = -(h + Math.min(h, SESSION_KEYBOARD_DOCK_CLEARANCE));
    const heightOpacity = h <= 0 ? 0 : Math.min(1, h / 48);
    const openProgress = h <= 0 ? 0 : Math.min(1, h / 180);
    const visibility = targetActive.value * heightOpacity;
    const scaleProgress = targetActive.value * openProgress;
    const scale = reduceMotion ? 1 : 0.97 + 0.03 * scaleProgress;

    return {
      opacity: visibility,
      transform: [{ translateY }, { scale }],
    };
  });

  const androidAnimatedDockStyle = useAnimatedStyle(() => {
    const v = targetActive.value;
    const scale = reduceMotion ? 1 : 0.97 + 0.03 * v;

    return {
      opacity: v,
      transform: [{ scale }],
    };
  });

  const platformKey =
    Platform.OS === 'ios'
      ? 'ios'
      : Platform.OS === 'android'
        ? 'android'
        : 'web';
  const barLayout = resolveSessionKeyboardBarLayout({
    platform: platformKey,
    hasActiveTarget,
    keyboardVisible,
    keyboardHeight,
  });

  if (platformKey === 'web') {
    return null;
  }

  if (
    platformKey === 'android' &&
    !rirInfoOpen &&
    (!barLayout.visible || !hasActiveTarget)
  ) {
    return null;
  }

  const trackingMode = exerciseItem?.exercise.trackingMode ?? 'strength';
  const isCardio = trackingMode === 'cardio';
  const allowSignedLoad =
    trackingMode === 'bodyweight' || trackingMode === 'timed';
  const effectiveWeightUnit = resolveExerciseWeightUnit(
    exerciseItem?.weightUnitOverride ?? null,
    globalWeightUnit,
  );

  const controls = resolveSessionKeyboardControls({
    field: focusedInput?.field ?? 'weight',
    weightUnit: effectiveWeightUnit,
    trackingMode,
  });

  const showValidationToast = (message: string) => {
    triggerErrorHaptic();
    showToast({
      title: 'Valore fuori limite',
      subtitle: message,
      symbol: 'exclamationmark.circle.fill',
      tone: 'neutral',
    });
  };

  const handleStep = (delta: number) => {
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

      const rawNextDisplay = roundClean(baseDisplay + delta, 2);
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
      updateSetFields(
        exerciseItem.id,
        setItem.id,
        {
          weightKg: validation.value,
        },
        { propagateWeightDown: true },
      );
      onSyncDraft(setItem.id, 'weight', formatted);
      return;
    }

    if (field === 'reps') {
      const cleanedDraft = sanitizeIntegerInput(draftText);
      const baseReps =
        cleanedDraft.length > 0
          ? Number.parseInt(cleanedDraft, 10)
          : (setItem.reps ?? 0);
      const candidate = Math.max(0, baseReps + delta);
      const validation = validateReps(candidate);
      if (!validation.ok) {
        showValidationToast(validation.error);
        return;
      }

      triggerLightHaptic();
      updateSetFields(
        exerciseItem.id,
        setItem.id,
        { reps: validation.value },
        { propagateRepsDown: true },
      );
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

      const candidateSec = Math.max(0, baseSec + delta);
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

      const nextDisplay = roundClean(Math.max(0, baseDisplay + delta), 2);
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
      const candidate = roundClean(Math.max(0, baseIntensity + delta), 2);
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
    if (!controls.showPlatesButton || !focusedInput || !exerciseItem || !setItem) {
      return;
    }
    const targetExerciseId = exerciseItem.id;
    const targetSetId = setItem.id;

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
            updateSetFields(
              targetExerciseId,
              targetSetId,
              {
                weightKg: check.value,
              },
              { propagateWeightDown: true },
            );
          }
        }
      }
    }

    triggerLightHaptic();
    onOpenPlateCalculator(targetExerciseId, targetSetId);
  };

  const handlePressRir = () => {
    if (!controls.showRir || !exerciseItem || !setItem) {
      return;
    }
    const targetExerciseId = exerciseItem.id;
    const targetSetId = setItem.id;
    triggerLightHaptic();
    onOpenRirPicker(targetExerciseId, targetSetId);
  };

  const handlePressDone = () => {
    triggerLightHaptic();
    Keyboard.dismiss();
  };

  const hasRirValue =
    setItem !== undefined && setItem.rir !== null && Number.isFinite(setItem.rir);
  const rirLabel = hasRirValue ? `RIR ${setItem.rir}` : 'RIR';

  const pressedFill = theme.isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(0, 0, 0, 0.10)';
  const isInteractive = hasActiveTarget && keyboardVisible;
  const showInnerDivider =
    controls.showStepButtons && (controls.showPlatesButton || controls.showRir);

  return (
    <Animated.View
      pointerEvents={isInteractive ? 'auto' : 'none'}
      onTouchStart={() => onInteract?.()}
      style={[
        styles.floatingDock,
        platformKey === 'ios'
          ? [
              {
                bottom: -SESSION_KEYBOARD_BAR_HEIGHT,
                height: SESSION_KEYBOARD_BAR_HEIGHT,
              },
              iosAnimatedDockStyle,
            ]
          : [
              {
                bottom: barLayout.bottomOffset,
                height: barLayout.barHeight,
              },
              androidAnimatedDockStyle,
            ],
      ]}
    >
      <View
        style={[
          styles.capsuleShadow,
          {
            backgroundColor: theme.overlay.keyboardAccessorySurface,
            shadowOpacity: theme.isDark ? 0.36 : 0.14,
          },
        ]}
      >
        <View
          style={[
            styles.capsuleSurface,
            {
              backgroundColor: theme.overlay.keyboardAccessorySurface,
              borderColor: theme.overlay.keyboardAccessoryBorder,
            },
          ]}
        >
          <ScrollView
            ref={toolsScrollRef}
            horizontal
            bounces
            alwaysBounceHorizontal
            overScrollMode="never"
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            style={styles.toolsScroll}
            contentContainerStyle={styles.toolsScrollContent}
          >
            {controls.showStepButtons
              ? controls.stepOptions.map((option) => (
                  <Pressable
                    key={option.label}
                    onPressIn={() => onInteract?.()}
                    onPress={() => handleStep(option.delta)}
                    accessibilityRole="button"
                    accessibilityLabel={option.accessibilityLabel}
                    style={({ pressed }) => [
                      styles.stepButton,
                      pressed
                        ? { backgroundColor: pressedFill, opacity: 0.88 }
                        : null,
                    ]}
                  >
                    <MonoText
                      variant="body"
                      color={theme.text.primary}
                      style={styles.stepLabel}
                    >
                      {option.label}
                    </MonoText>
                  </Pressable>
                ))
              : null}

            {showInnerDivider ? (
              <View
                style={[
                  styles.innerDivider,
                  { backgroundColor: theme.surface.borderHighlight },
                ]}
              />
            ) : null}

            {controls.showPlatesButton ? (
              <Pressable
                onPressIn={() => onInteract?.()}
                onPress={handlePressPlates}
                accessibilityRole="button"
                accessibilityLabel="Apri calcolatore dischi"
                style={({ pressed }) => [
                  styles.utilityButton,
                  pressed
                    ? { backgroundColor: pressedFill, opacity: 0.88 }
                    : null,
                ]}
              >
                <AppSymbol
                  name="scalemass.fill"
                  size={15}
                  color={theme.brand.accentText}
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

            {controls.showRir || rirInfoOpen ? (
              <View style={styles.rirGroup}>
                {controls.showRir ? (
                  <Pressable
                    onPressIn={() => onInteract?.()}
                    onPress={handlePressRir}
                    accessibilityRole="button"
                    accessibilityLabel="Imposta ripetizioni in riserva RIR"
                    style={({ pressed }) => [
                      styles.rirButton,
                      pressed
                        ? {
                            backgroundColor: hasRirValue
                              ? theme.brand.soft
                              : pressedFill,
                            opacity: 0.88,
                          }
                        : null,
                    ]}
                  >
                    <MonoText
                      variant="caption"
                      color={
                        hasRirValue
                          ? theme.brand.accentText
                          : theme.text.primary
                      }
                      style={styles.rirLabel}
                    >
                      {rirLabel}
                    </MonoText>
                  </Pressable>
                ) : null}

                <View style={styles.rirInfoWrap}>
                  <InfoHintButton
                    title="Cos'è il RIR"
                    headerIcon="flame.fill"
                    points={RIR_INFO_HINT_POINTS}
                    hapticsEnabled={hapticsEnabled}
                    size={14}
                    zIndex={115}
                    accessibilityLabel="Spiegazione RIR, ripetizioni in riserva"
                    onBeforeOpen={() => onInteract?.()}
                    onOpenChange={setRirInfoOpen}
                  />
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.trailingDivider,
              { backgroundColor: theme.surface.borderHighlight },
            ]}
          />

          <Pressable
            onPress={handlePressDone}
            accessibilityRole="button"
            accessibilityLabel="Conferma valore e chiudi tastiera"
            style={({ pressed }) => [
              styles.dismissButton,
              pressed
                ? { backgroundColor: theme.brand.soft, opacity: 0.85 }
                : null,
            ]}
          >
            <AppSymbol
              name="keyboard.chevron.compact.down"
              size={19}
              color={theme.brand.accentText}
              weight="semibold"
            />
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  floatingDock: {
    position: 'absolute',
    left: SESSION_KEYBOARD_BAR_HORIZONTAL_MARGIN,
    right: SESSION_KEYBOARD_BAR_HORIZONTAL_MARGIN,
    zIndex: 90,
    elevation: 20,
  },
  capsuleShadow: {
    width: '100%',
    height: SESSION_KEYBOARD_BAR_HEIGHT,
    borderRadius: CAPSULE_RADIUS,
    ...continuousCurve,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
    elevation: 8,
  },
  capsuleSurface: {
    width: '100%',
    height: SESSION_KEYBOARD_BAR_HEIGHT,
    borderRadius: CAPSULE_RADIUS,
    ...continuousCurve,
    borderWidth: borderWidths.sheet,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
  },
  toolsScroll: {
    flex: 1,
    height: SESSION_KEYBOARD_BAR_HEIGHT,
  },
  toolsScrollContent: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 2,
  },
  stepButton: {
    height: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 10,
    borderRadius: CAPSULE_RADIUS,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    fontWeight: '600',
  },
  innerDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
    opacity: 0.7,
  },
  utilityButton: {
    height: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 12,
    borderRadius: CAPSULE_RADIUS,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  utilityLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
  },
  rirGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rirButton: {
    height: touchTargets.min,
    minWidth: 46,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: CAPSULE_RADIUS,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rirInfoWrap: {
    paddingRight: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rirLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
  },
  trailingDivider: {
    width: 1,
    height: 22,
    opacity: 0.85,
  },
  dismissButton: {
    width: 48,
    height: touchTargets.min,
    marginHorizontal: 2,
    borderRadius: CAPSULE_RADIUS,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
