import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { getSetting } from '@/db/repositories/settingsRepository';
import { DEFAULT_AVAILABLE_PLATES_KG } from '@/domain/plates';
import {
  formatWeightInputDisplay,
  getQuickWeightStep,
  parseWeightInputToKg,
} from '@/domain/sessionTools';
import {
  formatWeight,
  resolveExerciseWeightUnit,
  roundClean,
} from '@/domain/units';
import { generateWarmupPlan } from '@/domain/warmup';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { SessionExerciseItem } from '@/types/domain';

function resolveInitialWorkingTarget(
  exerciseItem: SessionExerciseItem | undefined,
): { weightKg: number | null; reps: number } {
  if (!exerciseItem) {
    return { weightKg: null, reps: 8 };
  }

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
    };
  }

  return { weightKg: null, reps: 8 };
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
  const insertWarmupSets = useActiveSessionStore(
    (state) => state.insertWarmupSets,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const exerciseItem = session?.exercises.find(
    (ex) => ex.id === params.sessionExerciseId,
  );

  const effectiveUnit = exerciseItem
    ? resolveExerciseWeightUnit(
        exerciseItem.weightUnitOverride,
        globalWeightUnit,
      )
    : globalWeightUnit;
  const quickStep = getQuickWeightStep(effectiveUnit);

  const initialTarget = resolveInitialWorkingTarget(exerciseItem);

  const [weightText, setWeightText] = useState<string>(() =>
    formatWeightInputDisplay(initialTarget.weightKg, effectiveUnit, false),
  );
  const [repsText, setRepsText] = useState<string>(() =>
    String(initialTarget.reps),
  );

  const existingUncompletedWarmupsCount =
    exerciseItem?.sets.filter((s) => s.setType === 'W' && !s.isCompleted)
      .length ?? 0;

  const [replaceExisting, setReplaceExisting] = useState<boolean>(true);

  const [{ barbellTareKg, availablePlatesKg }] = useState<{
    readonly barbellTareKg: number;
    readonly availablePlatesKg: readonly number[];
  }>(() => {
    const rawTare = getSetting('barbell_tare_kg');
    const safeTare =
      typeof rawTare === 'number' && Number.isFinite(rawTare) && rawTare >= 0
        ? rawTare
        : 20;

    const rawPlates = getSetting('available_plates_kg');
    const safePlates = Array.isArray(rawPlates)
      ? rawPlates
          .filter(
            (p): p is number =>
              typeof p === 'number' && Number.isFinite(p) && p > 0,
          )
          .sort((a, b) => b - a)
      : DEFAULT_AVAILABLE_PLATES_KG;

    return {
      barbellTareKg: safeTare,
      availablePlatesKg: safePlates,
    };
  });

  const parsedWeight = parseWeightInputToKg(weightText, effectiveUnit, false);
  const targetWorkingWeightKg =
    parsedWeight.valid && parsedWeight.value !== null ? parsedWeight.value : 0;

  const parsedReps = Number.parseInt(repsText.trim(), 10);
  const targetReps =
    Number.isFinite(parsedReps) && parsedReps > 0 ? parsedReps : 8;

  const plan = exerciseItem
    ? generateWarmupPlan({
        targetWorkingWeightKg,
        targetReps,
        trackingMode: exerciseItem.exercise.trackingMode,
        equipment: exerciseItem.exercise.equipment,
        barbellTareKg,
        availablePlatesKg,
      })
    : { sets: [], reason: 'Esercizio non trovato nella sessione attiva.' };

  const handleStepWeight = (deltaDisplay: number) => {
    triggerLightHaptic();
    const currentDisplay = Number(weightText.trim().replace(',', '.'));
    const safeCurrent =
      Number.isFinite(currentDisplay) && currentDisplay > 0
        ? currentDisplay
        : 0;
    const nextDisplay = Math.max(0, roundClean(safeCurrent + deltaDisplay, 2));
    setWeightText(String(nextDisplay));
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
      plan.sets.map((s) => ({ weightKg: s.weightKg, reps: s.reps })),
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

  const footerBottomPadding = Math.max(insets.bottom, spacing.lg);
  const isBarbell = exerciseItem?.exercise.equipment === 'barbell';

  return (
    <ScreenBackground glowPlacement="none">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topHeader}>
          <View style={styles.titleBlock}>
            <View style={styles.kickerRow}>
              <AppSymbol
                name="flame.fill"
                size={12}
                color={theme.accent.warning}
                weight="semibold"
              />
              <Text style={[typography.micro, { color: theme.accent.warning }]}>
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
            onPress={() => router.back()}
          />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: spacing.xxl },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Target Working Load Input */}
          <SurfaceCard contentStyle={styles.cardSection}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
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
                  onChangeText={setWeightText}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  selectTextOnFocus
                  placeholder="80"
                  placeholderTextColor={theme.text.muted}
                  accessibilityLabel={`Carico allenante in ${effectiveUnit}`}
                  style={[styles.targetInput, { color: theme.text.primary }]}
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

            <View style={styles.repsMetaRow}>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Ripetizioni target serie allenante
              </Text>
              <TextInput
                value={repsText}
                onChangeText={setRepsText}
                keyboardType="number-pad"
                returnKeyType="done"
                selectTextOnFocus
                placeholder="8"
                placeholderTextColor={theme.text.muted}
                accessibilityLabel="Ripetizioni target"
                style={[
                  styles.repsMiniInput,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    color: theme.text.primary,
                  },
                ]}
              />
            </View>

            {isBarbell ? (
              <Text style={[typography.micro, { color: theme.text.muted }]}>
                BILANCIERE · TARA {barbellTareKg} KG INCLUSA
              </Text>
            ) : null}
          </SurfaceCard>

          {/* Preview of Generated Warmup Sets */}
          <SurfaceCard highlighted contentStyle={styles.cardSection}>
            <View style={styles.previewHeader}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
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
                    key={`${preset.weightKg}-${idx}`}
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

                    <MonoText
                      variant="body"
                      color={theme.text.primary}
                      style={styles.previewMainValue}
                    >
                      {formatWeight(preset.weightKg, effectiveUnit, 2)} ×{' '}
                      {preset.reps} rip
                    </MonoText>

                    <View
                      style={[
                        styles.percentPill,
                        { backgroundColor: theme.accent.warningSoft },
                      ]}
                    >
                      <MonoText variant="micro" color={theme.accent.warning}>
                        {preset.percentageOfTarget}%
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
                  color={theme.text.secondary}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.emptyReasonText,
                    { color: theme.text.secondary },
                  ]}
                >
                  {plan.reason ??
                    'Inserisci un carico allenante per calcolare il riscaldamento.'}
                </Text>
              </View>
            )}

            <Text style={[typography.caption, { color: theme.text.muted }]}>
              Le serie W sono escluse da volume totale, conteggio serie
              settimanali e PR.
            </Text>
          </SurfaceCard>

          {/* Existing Uncompleted Warmups Handling */}
          {existingUncompletedWarmupsCount > 0 ? (
            <SurfaceCard contentStyle={styles.cardSection}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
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
              backgroundColor: theme.bg.canvas,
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
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.xl,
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
  repsMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  repsMiniInput: {
    minWidth: 64,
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
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    paddingHorizontal: spacing.md,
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
  previewMainValue: {
    flex: 1,
    fontWeight: '600',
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
