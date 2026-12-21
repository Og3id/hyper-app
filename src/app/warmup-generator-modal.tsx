import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  formatWeightInputDisplay,
  getQuickWeightStep,
  parseWeightInputToKg,
} from '@/domain/sessionTools';
import {
  getBarbellTareInKgForUnit,
  getPlatesInKgForUnit,
} from '@/domain/plates';
import {
  formatWeight,
  resolveExerciseWeightUnit,
  roundClean,
  type WeightUnit,
} from '@/domain/units';
import {
  sanitizeDecimalInput,
  sanitizeIntegerInput,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
} from '@/domain/validation';
import {
  generateWarmupPlan,
  type WarmupSetPrescription,
} from '@/domain/warmup';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { SessionExerciseItem, TrackingMode } from '@/types/domain';

interface InitialWarmupTarget {
  readonly weightKg: number | null;
  readonly reps: number;
  readonly durationSec: number;
  readonly intensityValue: number | null;
}

function formatClockMMSS(totalSec: number): string {
  const safe = Number.isFinite(totalSec) ? Math.max(0, Math.round(totalSec)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseCardioDurationInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) {
      return null;
    }
    const mins = parts[0].trim() === '' ? 0 : Number.parseInt(parts[0].trim(), 10);
    const secs = Number.parseInt(parts[1].trim(), 10);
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
  const mins = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(mins) || mins < 0) {
    return null;
  }
  return Math.round(mins * 60);
}

function sanitizeSignedWeightText(raw: string): string {
  const trimmedStart = raw.trimStart();
  const hasLeadingPlus = trimmedStart.startsWith('+');
  const sanitized = sanitizeDecimalInput(
    hasLeadingPlus ? trimmedStart.slice(1) : raw,
    {
      allowNegative: !hasLeadingPlus,
      maxDecimals: 2,
    },
  );
  if (hasLeadingPlus) {
    return `+${sanitized}`;
  }
  return sanitized;
}

function sanitizeCardioDurationText(raw: string): string {
  const colonIndex = raw.indexOf(':');
  if (colonIndex >= 0) {
    const minsClean = sanitizeIntegerInput(raw.slice(0, colonIndex));
    const secsClean = raw
      .slice(colonIndex + 1)
      .replace(/[^0-9]/g, '')
      .slice(0, 2);
    return `${minsClean}:${secsClean}`;
  }
  return sanitizeDecimalInput(raw, { maxDecimals: 2 });
}

function resolveInitialWorkingTarget(
  exerciseItem: SessionExerciseItem | undefined,
): InitialWarmupTarget {
  if (!exerciseItem) {
    return { weightKg: null, reps: 8, durationSec: 60, intensityValue: null };
  }

  const mode = exerciseItem.exercise.trackingMode;

  if (mode === 'timed') {
    const working = exerciseItem.sets.find(
      (s) => s.setType !== 'W' && s.durationSec !== null && s.durationSec > 0,
    );
    if (working) {
      return {
        weightKg: working.weightKg ?? 0,
        reps: 1,
        durationSec: working.durationSec ?? 60,
        intensityValue: null,
      };
    }
    const prev = exerciseItem.previousSets.find(
      (p) => p.setType !== 'W' && p.durationSec !== null && p.durationSec > 0,
    );
    if (prev) {
      return {
        weightKg: prev.weightKg ?? 0,
        reps: 1,
        durationSec: prev.durationSec ?? 60,
        intensityValue: null,
      };
    }
    return { weightKg: 0, reps: 1, durationSec: 60, intensityValue: null };
  }

  if (mode === 'cardio') {
    const working = exerciseItem.sets.find(
      (s) =>
        s.setType !== 'W' &&
        ((s.durationSec !== null && s.durationSec > 0) ||
          (s.intensityValue !== null && s.intensityValue > 0)),
    );
    if (working) {
      return {
        weightKg: null,
        reps: 1,
        durationSec: working.durationSec ?? 1200,
        intensityValue: working.intensityValue,
      };
    }
    const prev = exerciseItem.previousSets.find(
      (p) =>
        p.setType !== 'W' &&
        ((p.durationSec !== null && p.durationSec > 0) ||
          (p.intensityValue !== null && p.intensityValue > 0)),
    );
    if (prev) {
      return {
        weightKg: null,
        reps: 1,
        durationSec: prev.durationSec ?? 1200,
        intensityValue: prev.intensityValue,
      };
    }
    return { weightKg: null, reps: 1, durationSec: 1200, intensityValue: null };
  }

  if (mode === 'bodyweight') {
    const working = exerciseItem.sets.find(
      (s) =>
        s.setType !== 'W' &&
        ((s.reps !== null && s.reps > 0) ||
          (s.weightKg !== null && s.weightKg !== 0)),
    );
    if (working) {
      return {
        weightKg: working.weightKg ?? 0,
        reps: working.reps && working.reps > 0 ? working.reps : 10,
        durationSec: 60,
        intensityValue: null,
      };
    }
    const prev = exerciseItem.previousSets.find(
      (p) =>
        p.setType !== 'W' &&
        ((p.reps !== null && p.reps > 0) ||
          (p.weightKg !== null && p.weightKg !== 0)),
    );
    if (prev) {
      return {
        weightKg: prev.weightKg ?? 0,
        reps: prev.reps && prev.reps > 0 ? prev.reps : 10,
        durationSec: 60,
        intensityValue: null,
      };
    }
    return { weightKg: 0, reps: 10, durationSec: 60, intensityValue: null };
  }

  // strength / dumbbell
  const firstWorkingSet = exerciseItem.sets.find(
    (s) => s.setType !== 'W' && s.weightKg !== null && s.weightKg > 0,
  );
  if (firstWorkingSet) {
    return {
      weightKg: firstWorkingSet.weightKg,
      reps:
        firstWorkingSet.reps !== null && firstWorkingSet.reps > 0
          ? firstWorkingSet.reps
          : 8,
      durationSec: 60,
      intensityValue: null,
    };
  }

  const firstPrevWorking = exerciseItem.previousSets.find(
    (p) => p.setType !== 'W' && p.weightKg !== null && p.weightKg > 0,
  );
  if (firstPrevWorking) {
    return {
      weightKg: firstPrevWorking.weightKg,
      reps:
        firstPrevWorking.reps !== null && firstPrevWorking.reps > 0
          ? firstPrevWorking.reps
          : 8,
      durationSec: 60,
      intensityValue: null,
    };
  }

  return { weightKg: null, reps: 8, durationSec: 60, intensityValue: null };
}

function formatPrescriptionLine(
  preset: WarmupSetPrescription,
  mode: TrackingMode,
  unit: WeightUnit,
): string {
  if (mode === 'timed') {
    const dur = `${preset.durationSec ?? 0}s`;
    if (preset.weightKg > 0) {
      return `+${formatWeight(preset.weightKg, unit, 2)} · ${dur}`;
    }
    return dur;
  }

  if (mode === 'cardio') {
    const dur = formatClockMMSS(preset.durationSec ?? 0);
    if (
      preset.intensityValue !== null &&
      preset.intensityValue !== undefined
    ) {
      return `${dur} · Int. ${preset.intensityValue}`;
    }
    return dur;
  }

  if (mode === 'bodyweight') {
    if (preset.weightKg !== 0) {
      const signed = formatWeightInputDisplay(preset.weightKg, unit, true);
      return `${signed} ${unit} × ${preset.reps} rip`;
    }
    return `BW × ${preset.reps} rip`;
  }

  return `${formatWeight(preset.weightKg, unit, 2)} × ${preset.reps} rip`;
}

function formatWarmupRestLabel(restSec: number): string {
  if (!Number.isFinite(restSec) || restSec <= 0) {
    return 'Rec. Off';
  }
  return `Rec. ${formatClockMMSS(restSec)}`;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export default function WarmupGeneratorModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{ sessionExerciseId?: string }>();

  const session = useActiveSessionStore((state) => state.session);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const userBodyWeightKg = useActiveSessionStore(
    (state) => state.userBodyWeightKg,
  );
  const insertWarmupSets = useActiveSessionStore(
    (state) => state.insertWarmupSets,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const exerciseItem = session?.exercises.find(
    (ex) => ex.id === params.sessionExerciseId,
  );
  const mode: TrackingMode = exerciseItem?.exercise.trackingMode ?? 'strength';

  const effectiveUnit = exerciseItem
    ? resolveExerciseWeightUnit(
        exerciseItem.weightUnitOverride,
        globalWeightUnit,
      )
    : globalWeightUnit;
  const quickStep = getQuickWeightStep(effectiveUnit);

  const initialTarget = resolveInitialWorkingTarget(exerciseItem);

  const [weightText, setWeightText] = useState<string>(() => {
    if (mode === 'bodyweight' || mode === 'timed') {
      return initialTarget.weightKg && initialTarget.weightKg !== 0
        ? formatWeightInputDisplay(initialTarget.weightKg, effectiveUnit, true)
        : '0';
    }
    return formatWeightInputDisplay(
      initialTarget.weightKg,
      effectiveUnit,
      false,
    );
  });
  const [repsText, setRepsText] = useState<string>(() =>
    String(initialTarget.reps),
  );
  const [durationText, setDurationText] = useState<string>(() =>
    mode === 'cardio'
      ? formatClockMMSS(initialTarget.durationSec)
      : String(initialTarget.durationSec),
  );
  const [intensityText, setIntensityText] = useState<string>(() =>
    initialTarget.intensityValue !== null
      ? String(initialTarget.intensityValue)
      : '',
  );

  const existingUncompletedWarmupsCount =
    exerciseItem?.sets.filter((s) => s.setType === 'W' && !s.isCompleted)
      .length ?? 0;

  const [replaceExisting, setReplaceExisting] = useState<boolean>(true);

  const settingsBarbellTareKg = useSettingsStore(
    (state) => state.settings.barbell_tare_kg,
  );
  const settingsBarbellTareLb = useSettingsStore(
    (state) => state.settings.barbell_tare_lb,
  );
  const settingsAvailablePlatesKg = useSettingsStore(
    (state) => state.settings.available_plates_kg,
  );
  const settingsAvailablePlatesLb = useSettingsStore(
    (state) => state.settings.available_plates_lb,
  );

  const barbellTareKg = getBarbellTareInKgForUnit(
    { kg: settingsBarbellTareKg, lb: settingsBarbellTareLb },
    effectiveUnit,
  );
  const availablePlatesKg = getPlatesInKgForUnit(
    { kg: settingsAvailablePlatesKg, lb: settingsAvailablePlatesLb },
    effectiveUnit,
  );

  // Header-only swipe-down dismiss gesture
  const sheetTranslateY = useSharedValue(0);

  const handleClose = () => {
    Keyboard.dismiss();
    triggerLightHaptic();
    router.back();
  };

  const headerPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      sheetTranslateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(handleClose)();
      } else {
        sheetTranslateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        sheetTranslateY.value = withTiming(0, { duration: 180 });
      }
    });

  const sheetDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.value }],
  }));

  // Validate inputs via src/domain/validation.ts
  const allowSignedLoad = mode === 'bodyweight' || mode === 'timed';
  let inputValidationError: string | null = null;

  let targetWorkingWeightKg = 0;
  if (mode !== 'cardio') {
    const trimmedWeight = weightText.trim();
    if (
      trimmedWeight.length === 0 ||
      (allowSignedLoad && (trimmedWeight === '+' || trimmedWeight === '-'))
    ) {
      targetWorkingWeightKg = 0;
    } else {
      const parsed = parseWeightInputToKg(
        trimmedWeight,
        effectiveUnit,
        allowSignedLoad,
      );
      if (!parsed.valid || parsed.value === null) {
        inputValidationError = 'Carico: inserisci un valore numerico valido.';
      } else {
        const loadCheck = validateLoadKg(parsed.value, {
          trackingMode: mode,
          userBodyWeightKg,
        });
        if (!loadCheck.ok) {
          inputValidationError = loadCheck.error;
        } else {
          targetWorkingWeightKg = loadCheck.value;
        }
      }
    }
  }

  let targetReps = 0;
  if (mode === 'strength' || mode === 'dumbbell' || mode === 'bodyweight') {
    if (repsText.trim().length === 0) {
      targetReps = mode === 'bodyweight' ? 0 : 8;
    } else {
      const repsCheck = validateReps(repsText);
      if (!repsCheck.ok) {
        inputValidationError = inputValidationError ?? repsCheck.error;
      } else {
        targetReps = repsCheck.value;
      }
    }
  }

  let targetDurationSec: number | null = null;
  if (mode === 'timed') {
    if (durationText.trim().length > 0) {
      const durCheck = validateDurationSec(durationText);
      if (!durCheck.ok) {
        inputValidationError = inputValidationError ?? durCheck.error;
      } else {
        targetDurationSec = durCheck.value;
      }
    }
  } else if (mode === 'cardio') {
    if (durationText.trim().length > 0) {
      const parsedSec = parseCardioDurationInput(durationText);
      if (parsedSec === null) {
        inputValidationError =
          inputValidationError ??
          'Durata: usa il formato MM:SS oppure i minuti.';
      } else {
        const durCheck = validateDurationSec(parsedSec);
        if (!durCheck.ok) {
          inputValidationError = inputValidationError ?? durCheck.error;
        } else {
          targetDurationSec = durCheck.value;
        }
      }
    }
  }

  let targetIntensityValue: number | null = null;
  if (mode === 'cardio' && intensityText.trim().length > 0) {
    const intCheck = validateIntensity(intensityText);
    if (!intCheck.ok) {
      inputValidationError = inputValidationError ?? intCheck.error;
    } else {
      targetIntensityValue = intCheck.value;
    }
  }

  const plan = !exerciseItem
    ? { sets: [], reason: 'Esercizio non trovato nella sessione attiva.' }
    : inputValidationError
      ? { sets: [], reason: inputValidationError }
      : generateWarmupPlan({
          targetWorkingWeightKg,
          targetReps,
          trackingMode: mode,
          equipment: exerciseItem.exercise.equipment,
          barbellTareKg,
          availablePlatesKg,
          targetDurationSec,
          targetIntensityValue,
          userBodyWeightKg,
          workingRestSec: exerciseItem.restSec,
          baseWarmupRestSec: exerciseItem.warmupRestSec,
        });

  const handleStepWeight = (deltaDisplay: number) => {
    triggerLightHaptic();
    const currentDisplay = Number(weightText.trim().replace(',', '.'));
    const safeCurrent = Number.isFinite(currentDisplay) ? currentDisplay : 0;
    const rawNext = roundClean(safeCurrent + deltaDisplay, 2);
    const nextDisplay = allowSignedLoad ? rawNext : Math.max(0, rawNext);
    setWeightText(
      allowSignedLoad && nextDisplay > 0
        ? `+${nextDisplay}`
        : String(nextDisplay),
    );
  };

  const handleStepReps = (delta: number) => {
    triggerLightHaptic();
    const current = Number.parseInt(repsText.trim(), 10);
    const safeCurrent = Number.isFinite(current) && current > 0 ? current : 8;
    const next = Math.max(1, Math.min(500, safeCurrent + delta));
    setRepsText(String(next));
  };

  const handleStepDuration = (deltaSec: number) => {
    triggerLightHaptic();
    if (mode === 'cardio') {
      const current = parseCardioDurationInput(durationText) ?? 600;
      const next = Math.max(30, Math.min(86_400, current + deltaSec));
      setDurationText(formatClockMMSS(next));
      return;
    }
    const current = Number.parseInt(durationText.trim(), 10);
    const safeCurrent = Number.isFinite(current) && current > 0 ? current : 30;
    const next = Math.max(5, Math.min(86_400, safeCurrent + deltaSec));
    setDurationText(String(next));
  };

  const handleInsert = () => {
    if (!exerciseItem || plan.sets.length === 0) {
      return;
    }
    Keyboard.dismiss();
    const shouldReplace =
      existingUncompletedWarmupsCount > 0 ? replaceExisting : false;
    insertWarmupSets(
      exerciseItem.id,
      plan.sets.map((s) => ({
        weightKg: mode === 'cardio' ? null : s.weightKg,
        reps: mode === 'timed' || mode === 'cardio' ? null : s.reps,
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        intensityValue: s.intensityValue ?? null,
      })),
      shouldReplace,
    );
    showToast({
      title: `${plan.sets.length} serie di riscaldamento inserite`,
      subtitle: exerciseItem.exercise.name,
      symbol: 'flame.fill',
      tone: 'positive',
    });
    router.back();
  };

  const footerBottomPadding = Math.max(insets.bottom, 12);
  const isBarbell = exerciseItem?.exercise.equipment === 'barbell';
  const opaqueSheetBg = theme.overlay.sheetSurface;

  return (
    <GestureHandlerRootView
      style={[styles.flex, { backgroundColor: opaqueSheetBg }]}
    >
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Animated.View
        style={[
          styles.flex,
          { backgroundColor: opaqueSheetBg },
          sheetDragStyle,
        ]}
      >
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Swipe-down ONLY from top header strip */}
          <GestureDetector gesture={headerPanGesture}>
            <View
              collapsable={false}
              style={[styles.headerStrip, { backgroundColor: opaqueSheetBg }]}
            >
              <View style={styles.grabberWrap}>
                <View
                  style={[
                    styles.grabberPill,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.36)'
                        : 'rgba(0, 0, 0, 0.28)',
                    },
                  ]}
                />
              </View>

              <View style={styles.topHeader}>
                <View style={styles.titleBlock}>
                  <View style={styles.kickerRow}>
                    <AppSymbol
                      name="flame.fill"
                      size={12}
                      color={theme.accent.warning}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.micro,
                        { color: theme.accent.warning },
                      ]}
                    >
                      RISCALDAMENTO PROGRESSIVO
                    </Text>
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[typography.h1, { color: theme.text.primary }]}
                  >
                    {exerciseItem?.exercise.name ?? 'Riscaldamento'}
                  </Text>
                </View>

                <LiquidGlassButton
                  variant="circle"
                  tone="neutral"
                  icon="xmark"
                  iconSize={16}
                  iconWeight="bold"
                  accessibilityLabel="Chiudi generatore riscaldamento"
                  onPress={handleClose}
                />
              </View>
            </View>
          </GestureDetector>

          <ScrollView
            bounces={false}
            alwaysBounceVertical={false}
            overScrollMode="never"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: 12 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Adaptive Target Inputs Card */}
            <SurfaceCard contentStyle={styles.cardSection}>
              {mode === 'strength' || mode === 'dumbbell' ? (
                <>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    CARICO ALLENANTE TARGET ({effectiveUnit.toUpperCase()})
                  </Text>

                  <View style={styles.targetRow}>
                    <Pressable
                      onPress={() => handleStepWeight(-quickStep)}
                      accessibilityRole="button"
                      accessibilityLabel={`Riduci target di ${quickStep} ${effectiveUnit}`}
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.text.primary}>
                        -{quickStep}
                      </MonoText>
                    </Pressable>

                    <View
                      style={[
                        styles.targetInputBox,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.borderHighlight,
                        },
                      ]}
                    >
                      <TextInput
                        value={weightText}
                        onChangeText={(t) =>
                          setWeightText(
                            sanitizeDecimalInput(t, { maxDecimals: 2 }),
                          )
                        }
                        keyboardType="decimal-pad"
                        returnKeyType="done"
                        selectTextOnFocus
                        placeholder="80"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel={`Carico allenante in ${effectiveUnit}`}
                        style={[
                          styles.targetInput,
                          { color: theme.text.primary },
                        ]}
                      />
                      <MonoText variant="body" color={theme.text.secondary}>
                        {effectiveUnit}
                      </MonoText>
                    </View>

                    <Pressable
                      onPress={() => handleStepWeight(quickStep)}
                      accessibilityRole="button"
                      accessibilityLabel={`Aumenta target di ${quickStep} ${effectiveUnit}`}
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.accent.positive}>
                        +{quickStep}
                      </MonoText>
                    </Pressable>
                  </View>

                  <View style={styles.metaRow}>
                    <Text
                      style={[
                        typography.caption,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Ripetizioni target serie allenante
                    </Text>
                    <TextInput
                      value={repsText}
                      onChangeText={(t) => setRepsText(sanitizeIntegerInput(t))}
                      keyboardType="number-pad"
                      returnKeyType="done"
                      selectTextOnFocus
                      placeholder="8"
                      placeholderTextColor={theme.text.muted}
                      accessibilityLabel="Ripetizioni target"
                      style={[
                        styles.miniInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </View>

                  {isBarbell ? (
                    <Text
                      style={[typography.micro, { color: theme.text.muted }]}
                    >
                      BILANCIERE · TARA{' '}
                      {formatWeight(barbellTareKg, effectiveUnit, 1).toUpperCase()}{' '}
                      INCLUSA
                    </Text>
                  ) : null}
                </>
              ) : null}

              {mode === 'bodyweight' ? (
                <>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    RIPETIZIONI TARGET (CORPO LIBERO)
                  </Text>

                  <View style={styles.targetRow}>
                    <Pressable
                      onPress={() => handleStepReps(-2)}
                      accessibilityRole="button"
                      accessibilityLabel="Riduci ripetizioni target di 2"
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.text.primary}>
                        -2
                      </MonoText>
                    </Pressable>

                    <View
                      style={[
                        styles.targetInputBox,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.borderHighlight,
                        },
                      ]}
                    >
                      <TextInput
                        value={repsText}
                        onChangeText={(t) =>
                          setRepsText(sanitizeIntegerInput(t))
                        }
                        keyboardType="number-pad"
                        returnKeyType="done"
                        selectTextOnFocus
                        placeholder="10"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Ripetizioni target"
                        style={[
                          styles.targetInput,
                          { color: theme.text.primary },
                        ]}
                      />
                      <MonoText variant="body" color={theme.text.secondary}>
                        rip
                      </MonoText>
                    </View>

                    <Pressable
                      onPress={() => handleStepReps(2)}
                      accessibilityRole="button"
                      accessibilityLabel="Aumenta ripetizioni target di 2"
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.accent.positive}>
                        +2
                      </MonoText>
                    </Pressable>
                  </View>

                  <View style={styles.metaRow}>
                    <Text
                      style={[
                        typography.caption,
                        styles.metaLabelFlex,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Zavorra / assistenza (+/- {effectiveUnit})
                    </Text>
                    <TextInput
                      value={weightText}
                      onChangeText={(t) =>
                        setWeightText(sanitizeSignedWeightText(t))
                      }
                      keyboardType={
                        Platform.OS === 'ios'
                          ? 'numbers-and-punctuation'
                          : 'decimal-pad'
                      }
                      returnKeyType="done"
                      selectTextOnFocus
                      placeholder="0"
                      placeholderTextColor={theme.text.muted}
                      accessibilityLabel={`Sovraccarico o assistenza in ${effectiveUnit}`}
                      style={[
                        styles.miniInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </View>

                  <Text style={[typography.micro, { color: theme.text.muted }]}>
                    0 = RIPETIZIONI PROGRESSIVE · +/- PER ZAVORRA O ASSISTENZA
                  </Text>
                </>
              ) : null}

              {mode === 'timed' ? (
                <>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    DURATA TARGET (SECONDI)
                  </Text>

                  <View style={styles.targetRow}>
                    <Pressable
                      onPress={() => handleStepDuration(-10)}
                      accessibilityRole="button"
                      accessibilityLabel="Riduci durata target di 10 secondi"
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.text.primary}>
                        -10s
                      </MonoText>
                    </Pressable>

                    <View
                      style={[
                        styles.targetInputBox,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.borderHighlight,
                        },
                      ]}
                    >
                      <TextInput
                        value={durationText}
                        onChangeText={(t) =>
                          setDurationText(sanitizeIntegerInput(t))
                        }
                        keyboardType="number-pad"
                        returnKeyType="done"
                        selectTextOnFocus
                        placeholder="60"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Durata target in secondi"
                        style={[
                          styles.targetInput,
                          { color: theme.text.primary },
                        ]}
                      />
                      <MonoText variant="body" color={theme.text.secondary}>
                        sec
                      </MonoText>
                    </View>

                    <Pressable
                      onPress={() => handleStepDuration(10)}
                      accessibilityRole="button"
                      accessibilityLabel="Aumenta durata target di 10 secondi"
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.accent.positive}>
                        +10s
                      </MonoText>
                    </Pressable>
                  </View>

                  <View style={styles.metaRow}>
                    <Text
                      style={[
                        typography.caption,
                        styles.metaLabelFlex,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Carico aggiuntivo opzionale ({effectiveUnit})
                    </Text>
                    <TextInput
                      value={weightText}
                      onChangeText={(t) =>
                        setWeightText(sanitizeSignedWeightText(t))
                      }
                      keyboardType={
                        Platform.OS === 'ios'
                          ? 'numbers-and-punctuation'
                          : 'decimal-pad'
                      }
                      returnKeyType="done"
                      selectTextOnFocus
                      placeholder="0"
                      placeholderTextColor={theme.text.muted}
                      accessibilityLabel={`Carico aggiuntivo in ${effectiveUnit}`}
                      style={[
                        styles.miniInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </View>
                </>
              ) : null}

              {mode === 'cardio' ? (
                <>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    DURATA TARGET (MM:SS)
                  </Text>

                  <View style={styles.targetRow}>
                    <Pressable
                      onPress={() => handleStepDuration(-60)}
                      accessibilityRole="button"
                      accessibilityLabel="Riduci durata target di 1 minuto"
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.text.primary}>
                        -1m
                      </MonoText>
                    </Pressable>

                    <View
                      style={[
                        styles.targetInputBox,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.borderHighlight,
                        },
                      ]}
                    >
                      <TextInput
                        value={durationText}
                        onChangeText={(t) =>
                          setDurationText(sanitizeCardioDurationText(t))
                        }
                        keyboardType={
                          Platform.OS === 'ios'
                            ? 'numbers-and-punctuation'
                            : 'default'
                        }
                        returnKeyType="done"
                        selectTextOnFocus
                        placeholder="20:00"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Durata cardio target"
                        style={[
                          styles.targetInput,
                          { color: theme.text.primary },
                        ]}
                      />
                    </View>

                    <Pressable
                      onPress={() => handleStepDuration(60)}
                      accessibilityRole="button"
                      accessibilityLabel="Aumenta durata target di 1 minuto"
                      style={({ pressed }) => [
                        styles.stepBtn,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.accent.positive}>
                        +1m
                      </MonoText>
                    </Pressable>
                  </View>

                  <View style={styles.metaRow}>
                    <Text
                      style={[
                        typography.caption,
                        styles.metaLabelFlex,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Intensità / livello target (opzionale)
                    </Text>
                    <TextInput
                      value={intensityText}
                      onChangeText={(t) =>
                        setIntensityText(
                          sanitizeDecimalInput(t, { maxDecimals: 2 }),
                        )
                      }
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      selectTextOnFocus
                      placeholder="—"
                      placeholderTextColor={theme.text.muted}
                      accessibilityLabel="Intensità target"
                      style={[
                        styles.miniInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </View>
                </>
              ) : null}
            </SurfaceCard>

            {/* Preview of Generated Warmup Sets with Progressive Rest */}
            <SurfaceCard highlighted contentStyle={styles.cardSection}>
              <View style={styles.previewHeader}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  SERIE DI AVVICINAMENTO GENERATE
                </Text>
                <MonoText variant="micro" color={theme.accent.warning}>
                  {plan.sets.length} SERIE W
                </MonoText>
              </View>

              {plan.sets.length > 0 ? (
                <View style={styles.previewList}>
                  {plan.sets.map((preset, idx) => (
                    <View
                      key={`${preset.weightKg}-${preset.reps}-${preset.durationSec ?? 0}-${idx}`}
                      style={[
                        styles.previewRow,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <View
                        style={[
                          styles.wBadge,
                          { backgroundColor: theme.setBadges.W.bg },
                        ]}
                      >
                        <MonoText variant="micro" color={theme.setBadges.W.text}>
                          W{idx + 1}
                        </MonoText>
                      </View>

                      <View style={styles.previewCenterCol}>
                        <MonoText
                          variant="body"
                          color={theme.text.primary}
                          style={styles.previewMainValue}
                        >
                          {formatPrescriptionLine(preset, mode, effectiveUnit)}
                        </MonoText>
                        <View style={styles.previewRestRow}>
                          <AppSymbol
                            name="timer"
                            size={11}
                            color={theme.accent.rest}
                            weight="semibold"
                          />
                          <MonoText variant="micro" color={theme.accent.rest}>
                            {formatWarmupRestLabel(preset.restSec)}
                          </MonoText>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.percentPill,
                          { backgroundColor: theme.accent.warningSoft },
                        ]}
                      >
                        <MonoText variant="micro" color={theme.accent.warning}>
                          {preset.percentageOfTarget > 0
                            ? `${preset.percentageOfTarget}%`
                            : 'BW'}
                        </MonoText>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View
                  style={[
                    styles.emptyReasonBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="info.circle"
                    size={16}
                    color={
                      inputValidationError
                        ? theme.accent.danger
                        : theme.text.secondary
                    }
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.caption,
                      styles.emptyReasonText,
                      {
                        color: inputValidationError
                          ? theme.accent.danger
                          : theme.text.secondary,
                      },
                    ]}
                  >
                    {plan.reason ??
                      'Inserisci un target valido per calcolare il riscaldamento.'}
                  </Text>
                </View>
              )}

              <Text style={[typography.caption, { color: theme.text.muted }]}>
                Le serie W sono escluse da volume totale, conteggio serie
                settimanali e PR. I recuperi crescono progressivamente prima
                delle serie allenanti.
              </Text>
            </SurfaceCard>

            {/* Existing Uncompleted Warmups Handling */}
            {existingUncompletedWarmupsCount > 0 ? (
              <SurfaceCard contentStyle={styles.cardSection}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  SERIE W NON COMPLETATE GIÀ PRESENTI (
                  {existingUncompletedWarmupsCount})
                </Text>
                <View style={styles.modeToggleRow}>
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      setReplaceExisting(true);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: replaceExisting }}
                    style={({ pressed }) => [
                      styles.modeToggleBtn,
                      {
                        backgroundColor: replaceExisting
                          ? theme.button.primaryBg
                          : theme.surface.cardSubtle,
                        borderColor: replaceExisting
                          ? theme.button.primaryBg
                          : theme.surface.border,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        styles.boldText,
                        {
                          color: replaceExisting
                            ? theme.button.primaryText
                            : theme.text.primary,
                        },
                      ]}
                    >
                      Sostituisci W
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      setReplaceExisting(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !replaceExisting }}
                    style={({ pressed }) => [
                      styles.modeToggleBtn,
                      {
                        backgroundColor: !replaceExisting
                          ? theme.button.primaryBg
                          : theme.surface.cardSubtle,
                        borderColor: !replaceExisting
                          ? theme.button.primaryBg
                          : theme.surface.border,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        styles.boldText,
                        {
                          color: !replaceExisting
                            ? theme.button.primaryText
                            : theme.text.primary,
                        },
                      ]}
                    >
                      Aggiungi in testa
                    </Text>
                  </Pressable>
                </View>
              </SurfaceCard>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.footerBar,
              {
                paddingBottom: footerBottomPadding,
                backgroundColor: opaqueSheetBg,
                borderTopColor: theme.surface.border,
                borderTopWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <Pressable
              onPress={handleInsert}
              disabled={plan.sets.length === 0}
              accessibilityRole="button"
              accessibilityState={{ disabled: plan.sets.length === 0 }}
              accessibilityLabel="Inserisci riscaldamento nell'esercizio"
              style={({ pressed }) => [
                styles.insertButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity:
                    plan.sets.length === 0 ? 0.35 : pressed ? 0.86 : 1,
                },
              ]}
            >
              <AppSymbol
                name="flame.fill"
                size={15}
                color={theme.button.primaryText}
                weight="semibold"
              />
              <Text
                style={[
                  typography.body,
                  styles.insertLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Inserisci riscaldamento
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerStrip: {
    width: '100%',
  },
  grabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  grabberPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  titleBlock: {
    flex: 1,
    gap: 4,
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  cardSection: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepBtn: {
    minWidth: 54,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  targetInputBox: {
    flex: 1,
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.input,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  targetInput: {
    minWidth: 72,
    textAlign: 'center',
    fontSize: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  metaLabelFlex: {
    flex: 1,
  },
  miniInput: {
    minWidth: 72,
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    borderWidth: 0.5,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: spacing.sm,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewList: {
    gap: spacing.xs + 2,
  },
  previewRow: {
    minHeight: touchTargets.sessionControl + 8,
    borderRadius: radii.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  wBadge: {
    minWidth: 34,
    height: 28,
    borderRadius: radii.badge,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  previewCenterCol: {
    flex: 1,
    gap: 2,
  },
  previewMainValue: {
    fontWeight: '600',
  },
  previewRestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  percentPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.badge,
  },
  emptyReasonBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.input,
  },
  emptyReasonText: {
    flex: 1,
  },
  modeToggleRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  modeToggleBtn: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  boldText: {
    fontWeight: '700',
  },
  footerBar: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.md,
  },
  insertButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  insertLabel: {
    fontWeight: '700',
  },
});
