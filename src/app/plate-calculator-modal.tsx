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
import { getSetting, setSetting } from '@/db/repositories/settingsRepository';
import {
  DEFAULT_AVAILABLE_PLATES_KG,
  calculateBarbellPlates,
} from '@/domain/plates';
import { roundClean } from '@/domain/units';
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
import type { SessionExerciseItem, SessionSet } from '@/types/domain';

const TARE_OPTIONS_KG: readonly number[] = [20, 15, 10, 0];
const CATALOG_PLATES_KG: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];

interface PlateVisualSpec {
  readonly height: number;
  readonly width: number;
  readonly color: string;
  readonly textColor: string;
}

function getPlateVisualSpec(weightKg: number, isDark: boolean): PlateVisualSpec {
  if (weightKg >= 25) {
    return { height: 96, width: 24, color: '#EF4444', textColor: '#FFFFFF' };
  }
  if (weightKg >= 20) {
    return { height: 90, width: 22, color: '#3B82F6', textColor: '#FFFFFF' };
  }
  if (weightKg >= 15) {
    return { height: 80, width: 20, color: '#EAB308', textColor: '#09090B' };
  }
  if (weightKg >= 10) {
    return { height: 70, width: 18, color: '#22C55E', textColor: '#09090B' };
  }
  if (weightKg >= 5) {
    return {
      height: 56,
      width: 16,
      color: isDark ? '#E4E4E7' : '#334155',
      textColor: isDark ? '#09090B' : '#FFFFFF',
    };
  }
  if (weightKg >= 2.5) {
    return { height: 46, width: 14, color: '#A855F7', textColor: '#FFFFFF' };
  }
  if (weightKg >= 1.25) {
    return { height: 38, width: 12, color: '#2DD4BF', textColor: '#09090B' };
  }
  return { height: 32, width: 11, color: '#94A3B8', textColor: '#09090B' };
}

function resolveTargetSet(
  exerciseItem: SessionExerciseItem | undefined,
  requestedSetId?: string,
): { set: SessionSet | undefined; label: string | null } {
  if (!exerciseItem || exerciseItem.sets.length === 0) {
    return { set: undefined, label: null };
  }

  let targetSet: SessionSet | undefined;
  if (requestedSetId) {
    targetSet = exerciseItem.sets.find((s) => s.id === requestedSetId);
  }
  if (!targetSet) {
    targetSet =
      exerciseItem.sets.find((s) => !s.isCompleted && s.setType !== 'W') ??
      exerciseItem.sets.find((s) => !s.isCompleted) ??
      exerciseItem.sets[exerciseItem.sets.length - 1];
  }
  if (!targetSet) {
    return { set: undefined, label: null };
  }

  const index = exerciseItem.sets.findIndex((s) => s.id === targetSet.id);
  const label =
    targetSet.setType === 'W'
      ? `Riscaldamento #${index + 1}`
      : `Serie #${index + 1}`;
  return { set: targetSet, label };
}

function resolveInitialTargetWeightKg(
  exerciseItem: SessionExerciseItem | undefined,
  targetSet: SessionSet | undefined,
  fallbackTareKg: number,
): number {
  if (targetSet?.weightKg !== null && targetSet?.weightKg !== undefined && targetSet.weightKg > 0) {
    return roundClean(targetSet.weightKg, 2);
  }
  if (exerciseItem) {
    const anyFilled =
      exerciseItem.sets.find(
        (s) => !s.isCompleted && s.weightKg !== null && s.weightKg > 0,
      ) ??
      [...exerciseItem.sets]
        .reverse()
        .find((s) => s.weightKg !== null && s.weightKg > 0);
    if (anyFilled?.weightKg) {
      return roundClean(anyFilled.weightKg, 2);
    }
    const prevFilled = exerciseItem.previousSets.find(
      (p) => p.setType !== 'W' && p.weightKg !== null && p.weightKg > 0,
    );
    if (prevFilled?.weightKg) {
      return roundClean(prevFilled.weightKg, 2);
    }
  }
  return Math.max(60, fallbackTareKg + 40);
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export default function PlateCalculatorModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{
    sessionExerciseId?: string;
    setId?: string;
  }>();

  const session = useActiveSessionStore((state) => state.session);
  const updateSetFields = useActiveSessionStore(
    (state) => state.updateSetFields,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const exerciseItem = session?.exercises.find(
    (ex) => ex.id === params.sessionExerciseId,
  );
  const { set: targetSet, label: targetSetLabel } = resolveTargetSet(
    exerciseItem,
    params.setId,
  );

  const [barbellTareKg, setBarbellTareKg] = useState<number>(() => {
    const saved = getSetting('barbell_tare_kg');
    return typeof saved === 'number' && Number.isFinite(saved) && saved >= 0
      ? saved
      : 20;
  });

  const [availablePlatesKg, setAvailablePlatesKg] = useState<number[]>(() => {
    const saved = getSetting('available_plates_kg');
    if (Array.isArray(saved)) {
      return saved
        .filter(
          (p): p is number =>
            typeof p === 'number' && Number.isFinite(p) && p > 0,
        )
        .sort((a, b) => b - a);
    }
    return [...DEFAULT_AVAILABLE_PLATES_KG];
  });

  const [targetWeightText, setTargetWeightText] = useState<string>(() =>
    String(
      resolveInitialTargetWeightKg(exerciseItem, targetSet, barbellTareKg),
    ),
  );

  const parsedTarget = Number(targetWeightText.trim().replace(',', '.'));
  const safeTargetWeightKg =
    Number.isFinite(parsedTarget) && parsedTarget >= 0 ? parsedTarget : 0;

  const result = calculateBarbellPlates(
    safeTargetWeightKg,
    barbellTareKg,
    availablePlatesKg,
  );

  const allPlateChips = Array.from(
    new Set([...CATALOG_PLATES_KG, ...availablePlatesKg]),
  ).sort((a, b) => b - a);

  const handleSelectTare = (tare: number) => {
    triggerLightHaptic();
    setBarbellTareKg(tare);
    setSetting('barbell_tare_kg', tare);
  };

  const handleTogglePlate = (plateKg: number) => {
    triggerLightHaptic();
    const exists = availablePlatesKg.some((p) => Math.abs(p - plateKg) < 1e-4);
    const nextPlates = exists
      ? availablePlatesKg.filter((p) => Math.abs(p - plateKg) >= 1e-4)
      : [...availablePlatesKg, plateKg].sort((a, b) => b - a);
    setAvailablePlatesKg(nextPlates);
    setSetting('available_plates_kg', nextPlates);
  };

  const handleStepTarget = (deltaKg: number) => {
    triggerLightHaptic();
    const next = Math.max(0, roundClean(safeTargetWeightKg + deltaKg, 2));
    setTargetWeightText(String(next));
  };

  const handleApplyToSet = () => {
    if (!exerciseItem || !targetSet) {
      router.back();
      return;
    }
    Keyboard.dismiss();
    const weightToApply = result.achievableWeightKg;
    updateSetFields(exerciseItem.id, targetSet.id, {
      weightKg: weightToApply,
    });
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    }
    showToast({
      title: `${weightToApply} kg applicati`,
      subtitle: targetSetLabel
        ? `${exerciseItem.exercise.name} · ${targetSetLabel}`
        : exerciseItem.exercise.name,
      symbol: 'scalemass.fill',
      tone: 'positive',
    });
    router.back();
  };

  const expandedPlatesForGraphic: number[] = [];
  for (const alloc of result.platesPerSide) {
    for (let i = 0; i < alloc.count; i += 1) {
      expandedPlatesForGraphic.push(alloc.weightKg);
    }
  }

  const footerBottomPadding = Math.max(insets.bottom, spacing.lg);

  return (
    <ScreenBackground glowPlacement="none">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topHeader}>
          <View style={styles.titleBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              CALCOLATORE DISCHI
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.h1, { color: theme.text.primary }]}
            >
              Bilanciere
            </Text>
            {exerciseItem ? (
              <Text
                numberOfLines={1}
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                {exerciseItem.exercise.name}
                {targetSetLabel ? ` · ${targetSetLabel}` : ''}
              </Text>
            ) : null}
          </View>

          <LiquidGlassButton
            variant="circle"
            tone="neutral"
            icon="xmark"
            iconSize={16}
            iconWeight="bold"
            accessibilityLabel="Chiudi calcolatore dischi"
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
          {/* Target Load Card */}
          <SurfaceCard contentStyle={styles.cardSection}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              CARICO TARGET TOTALE (KG)
            </Text>

            <View style={styles.targetInputRow}>
              <Pressable
                onPress={() => handleStepTarget(-2.5)}
                accessibilityRole="button"
                accessibilityLabel="Riduci carico target di 2.5 kg"
                style={({ pressed }) => [
                  styles.stepCircleBtn,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <MonoText variant="caption" color={theme.text.primary}>
                  -2.5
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
                  value={targetWeightText}
                  onChangeText={setTargetWeightText}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  selectTextOnFocus
                  placeholder="0"
                  placeholderTextColor={theme.text.muted}
                  accessibilityLabel="Carico target in chilogrammi"
                  style={[styles.targetInput, { color: theme.text.primary }]}
                />
                <MonoText variant="body" color={theme.text.secondary}>
                  kg
                </MonoText>
              </View>

              <Pressable
                onPress={() => handleStepTarget(2.5)}
                accessibilityRole="button"
                accessibilityLabel="Aumenta carico target di 2.5 kg"
                style={({ pressed }) => [
                  styles.stepCircleBtn,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <MonoText variant="caption" color={theme.accent.positive}>
                  +2.5
                </MonoText>
              </Pressable>
            </View>

            {/* Barbell Tare Selector */}
            <View style={styles.subSection}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                TARA BILANCIERE
              </Text>
              <View style={styles.tareRow}>
                {TARE_OPTIONS_KG.map((tare) => {
                  const isSelected = Math.abs(barbellTareKg - tare) < 1e-4;
                  return (
                    <Pressable
                      key={tare}
                      onPress={() => handleSelectTare(tare)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`Tara bilanciere ${tare} kg`}
                      style={({ pressed }) => [
                        styles.tareChip,
                        {
                          backgroundColor: isSelected
                            ? theme.button.primaryBg
                            : theme.surface.cardSubtle,
                          borderColor: isSelected
                            ? theme.button.primaryBg
                            : theme.surface.border,
                          opacity: pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <MonoText
                        variant="caption"
                        color={
                          isSelected
                            ? theme.button.primaryText
                            : theme.text.primary
                        }
                        style={styles.boldText}
                      >
                        {tare} kg
                      </MonoText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </SurfaceCard>

          {/* Graphical Barbell Side + Breakdown */}
          <SurfaceCard highlighted contentStyle={styles.cardSection}>
            <View style={styles.resultHeaderRow}>
              <View>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  PER LATO
                </Text>
                <MonoText variant="h2" color={theme.text.primary}>
                  {result.perSideWeightKg} kg
                </MonoText>
              </View>

              <View style={styles.resultRightSummary}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  TOTALE CARICATO
                </Text>
                <MonoText
                  variant="h2"
                  color={
                    result.isExact
                      ? theme.accent.positive
                      : theme.accent.warning
                  }
                >
                  {result.achievableWeightKg} kg
                </MonoText>
              </View>
            </View>

            {/* Barbell Side Illustration */}
            <View
              style={[
                styles.barbellStage,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(0, 0, 0, 0.45)'
                    : '#E8EBEF',
                  borderColor: theme.surface.border,
                },
              ]}
            >
              {/* Inner shaft */}
              <View
                style={[
                  styles.barShaft,
                  {
                    backgroundColor: theme.isDark ? '#52525B' : '#64748B',
                  },
                ]}
              />
              {/* Collar stop */}
              <View
                style={[
                  styles.barCollar,
                  {
                    backgroundColor: theme.isDark ? '#71717A' : '#475569',
                  },
                ]}
              />

              {/* Stacked plates */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.platesStack}
              >
                {expandedPlatesForGraphic.length > 0 ? (
                  expandedPlatesForGraphic.map((weightKg, idx) => {
                    const spec = getPlateVisualSpec(weightKg, theme.isDark);
                    return (
                      <View
                        key={`${weightKg}-${idx}`}
                        style={[
                          styles.plateRect,
                          {
                            height: spec.height,
                            width: spec.width,
                            backgroundColor: spec.color,
                          },
                        ]}
                      >
                        {spec.width >= 16 ? (
                          <MonoText
                            variant="micro"
                            color={spec.textColor}
                            style={styles.plateLabelVertical}
                          >
                            {weightKg}
                          </MonoText>
                        ) : null}
                      </View>
                    );
                  })
                ) : (
                  <View style={styles.emptySleeveHint}>
                    <Text
                      style={[typography.caption, { color: theme.text.muted }]}
                    >
                      Solo bilanciere
                    </Text>
                  </View>
                )}

                {/* Outer sleeve tip */}
                <View
                  style={[
                    styles.barSleeveTip,
                    {
                      backgroundColor: theme.isDark ? '#52525B' : '#64748B',
                    },
                  ]}
                />
              </ScrollView>
            </View>

            {/* Exact / Non-Exact Status Banner */}
            {!result.isExact ? (
              <View
                style={[
                  styles.warningBanner,
                  {
                    backgroundColor: theme.accent.warningSoft,
                    borderColor: theme.accent.warning,
                  },
                ]}
              >
                <AppSymbol
                  name="exclamationmark.triangle.fill"
                  size={15}
                  color={theme.accent.warning}
                  weight="semibold"
                />
                <View style={styles.warningTextWrap}>
                  <Text
                    style={[
                      typography.caption,
                      styles.boldText,
                      { color: theme.accent.warning },
                    ]}
                  >
                    Carico non raggiungibile esattamente con i dischi attivi
                  </Text>
                  <MonoText variant="caption" color={theme.text.primary}>
                    Caricabile: {result.achievableWeightKg} kg · Scarto:{' '}
                    {result.remainderKg} kg
                  </MonoText>
                </View>
              </View>
            ) : null}

            {/* Textual Per-Side Plate Breakdown */}
            <View style={styles.breakdownList}>
              {result.platesPerSide.length > 0 ? (
                result.platesPerSide.map((alloc) => {
                  const spec = getPlateVisualSpec(alloc.weightKg, theme.isDark);
                  return (
                    <View
                      key={alloc.weightKg}
                      style={[
                        styles.breakdownRow,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <View style={styles.breakdownLeft}>
                        <View
                          style={[
                            styles.plateDot,
                            { backgroundColor: spec.color },
                          ]}
                        />
                        <MonoText variant="body" color={theme.text.primary}>
                          {alloc.count} × {alloc.weightKg} kg
                        </MonoText>
                      </View>
                      <MonoText variant="caption" color={theme.text.secondary}>
                        {roundClean(alloc.count * alloc.weightKg, 2)} kg / lato
                      </MonoText>
                    </View>
                  );
                })
              ) : (
                <Text
                  style={[
                    typography.caption,
                    styles.emptyBreakdownText,
                    { color: theme.text.secondary },
                  ]}
                >
                  Nessun disco da caricare (tara bilanciere: {barbellTareKg} kg).
                </Text>
              )}
            </View>
          </SurfaceCard>

          {/* Available Plates Inventory */}
          <SurfaceCard contentStyle={styles.cardSection}>
            <View style={styles.inventoryHeader}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                DISCHI DISPONIBILI IN PALESTRA (KG)
              </Text>
              <Text style={[typography.micro, { color: theme.text.muted }]}>
                Salvato
              </Text>
            </View>

            <View style={styles.platesGrid}>
              {allPlateChips.map((plateKg) => {
                const isEnabled = availablePlatesKg.some(
                  (p) => Math.abs(p - plateKg) < 1e-4,
                );
                const spec = getPlateVisualSpec(plateKg, theme.isDark);
                return (
                  <Pressable
                    key={plateKg}
                    onPress={() => handleTogglePlate(plateKg)}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isEnabled }}
                    accessibilityLabel={`Disco da ${plateKg} kg ${isEnabled ? 'attivo' : 'disattivo'}`}
                    style={({ pressed }) => [
                      styles.plateChip,
                      {
                        backgroundColor: isEnabled
                          ? theme.surface.cardSubtle
                          : 'transparent',
                        borderColor: isEnabled
                          ? spec.color
                          : theme.surface.border,
                        borderWidth: isEnabled ? 1.5 : 0.75,
                        opacity: pressed ? 0.72 : isEnabled ? 1 : 0.48,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.plateDotSmall,
                        {
                          backgroundColor: isEnabled
                            ? spec.color
                            : theme.text.muted,
                        },
                      ]}
                    />
                    <MonoText
                      variant="caption"
                      color={
                        isEnabled ? theme.text.primary : theme.text.secondary
                      }
                      style={styles.boldText}
                    >
                      {plateKg}
                    </MonoText>
                  </Pressable>
                );
              })}
            </View>
          </SurfaceCard>
        </ScrollView>

        {/* Bottom Apply Footer */}
        {exerciseItem && targetSet ? (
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
              onPress={handleApplyToSet}
              accessibilityRole="button"
              accessibilityLabel={`Applica ${result.achievableWeightKg} kg alla serie`}
              style={({ pressed }) => [
                styles.applyButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.86 : 1,
                },
              ]}
            >
              <AppSymbol
                name="checkmark"
                size={15}
                color={theme.button.primaryText}
                weight="bold"
              />
              <Text
                style={[
                  typography.body,
                  styles.applyLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Applica alla serie ({result.achievableWeightKg} kg)
              </Text>
            </Pressable>
          </View>
        ) : null}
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
    gap: 2,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  cardSection: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  targetInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepCircleBtn: {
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
  subSection: {
    gap: spacing.sm,
  },
  tareRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tareChip: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boldText: {
    fontWeight: '700',
  },
  resultHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resultRightSummary: {
    alignItems: 'flex-end',
  },
  barbellStage: {
    height: 124,
    borderRadius: radii.cardCompact,
    borderWidth: 0.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    overflow: 'hidden',
  },
  barShaft: {
    width: 28,
    height: 10,
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
  },
  barCollar: {
    width: 10,
    height: 28,
    borderRadius: 3,
    marginRight: 4,
  },
  platesStack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingRight: spacing.md,
  },
  plateRect: {
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateLabelVertical: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '700',
  },
  barSleeveTip: {
    width: 34,
    height: 14,
    borderTopRightRadius: 5,
    borderBottomRightRadius: 5,
    marginLeft: 2,
  },
  emptySleeveHint: {
    paddingHorizontal: spacing.md,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.input,
    borderWidth: 0.75,
  },
  warningTextWrap: {
    flex: 1,
    gap: 2,
  },
  breakdownList: {
    gap: spacing.xs + 2,
  },
  breakdownRow: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  breakdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  plateDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  plateDotSmall: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  emptyBreakdownText: {
    textAlign: 'center',
    paddingVertical: spacing.xs,
  },
  inventoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  platesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  plateChip: {
    minWidth: 72,
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerBar: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.md,
  },
  applyButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  applyLabel: {
    fontWeight: '700',
  },
});
