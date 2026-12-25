import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  SheetKeyboardDismissPill,
  useFormSheetKeyboardStyles,
} from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  calculateBarbellPlates,
  getBarbellTareForUnit,
  getBarbellTarePresetsForUnit,
  getCatalogPlatesForUnit,
  getPlatesForUnit,
} from '@/domain/plates';
import {
  kgToLb,
  lbToKg,
  resolveExerciseWeightUnit,
  roundClean,
  type WeightUnit,
} from '@/domain/units';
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
import type { SessionExerciseItem, SessionSet } from '@/types/domain';

interface PlateVisualSpec {
  readonly height: number;
  readonly width: number;
  readonly color: string;
  readonly textColor: string;
}

function getPlateVisualSpec(
  weightValue: number,
  unit: WeightUnit,
  isDark: boolean,
): PlateVisualSpec {
  const approxKg = unit === 'lb' ? lbToKg(weightValue, 2) : weightValue;
  if (approxKg >= 24) {
    return { height: 96, width: 24, color: '#EF4444', textColor: '#FFFFFF' };
  }
  if (approxKg >= 19) {
    return { height: 90, width: 22, color: '#3B82F6', textColor: '#FFFFFF' };
  }
  if (approxKg >= 14) {
    return { height: 80, width: 20, color: '#EAB308', textColor: '#09090B' };
  }
  if (approxKg >= 9.5) {
    return { height: 70, width: 18, color: '#22C55E', textColor: '#09090B' };
  }
  if (approxKg >= 4.2) {
    return {
      height: 56,
      width: 16,
      color: isDark ? '#E4E4E7' : '#334155',
      textColor: isDark ? '#09090B' : '#FFFFFF',
    };
  }
  if (approxKg >= 2.0) {
    return { height: 46, width: 14, color: '#A855F7', textColor: '#FFFFFF' };
  }
  if (approxKg >= 1.0) {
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

function resolveInitialTargetWeightDisplay(
  exerciseItem: SessionExerciseItem | undefined,
  targetSet: SessionSet | undefined,
  unit: WeightUnit,
  fallbackTareDisplay: number,
): number {
  const toDisplay = (kg: number): number =>
    unit === 'lb' ? kgToLb(kg, 1) : roundClean(kg, 2);

  if (
    targetSet?.weightKg !== null &&
    targetSet?.weightKg !== undefined &&
    targetSet.weightKg > 0
  ) {
    return toDisplay(targetSet.weightKg);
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
      return toDisplay(anyFilled.weightKg);
    }
    const prevFilled = exerciseItem.previousSets.find(
      (p) => p.setType !== 'W' && p.weightKg !== null && p.weightKg > 0,
    );
    if (prevFilled?.weightKg) {
      return toDisplay(prevFilled.weightKg);
    }
  }
  return unit === 'lb'
    ? Math.max(135, fallbackTareDisplay + 90)
    : Math.max(60, fallbackTareDisplay + 40);
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export default function PlateCalculatorModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isKeyboardOpen, containerStyle, footerStyle } =
    useFormSheetKeyboardStyles(insets.bottom);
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

  const globalWeightUnit = useSettingsStore(
    (state) => state.settings.weight_unit,
  );
  const barbellTareKg = useSettingsStore(
    (state) => state.settings.barbell_tare_kg,
  );
  const barbellTareLb = useSettingsStore(
    (state) => state.settings.barbell_tare_lb,
  );
  const availablePlatesKg = useSettingsStore(
    (state) => state.settings.available_plates_kg,
  );
  const availablePlatesLb = useSettingsStore(
    (state) => state.settings.available_plates_lb,
  );
  const setBarbellTareForUnit = useSettingsStore(
    (state) => state.setBarbellTareForUnit,
  );
  const toggleAvailablePlateForUnit = useSettingsStore(
    (state) => state.toggleAvailablePlateForUnit,
  );

  const activeUnit: WeightUnit = exerciseItem
    ? resolveExerciseWeightUnit(
        exerciseItem.weightUnitOverride,
        globalWeightUnit,
      )
    : globalWeightUnit;
  const activeUnitUpper = activeUnit.toUpperCase();
  const stepDelta = activeUnit === 'lb' ? 5 : 2.5;

  const activeTare = getBarbellTareForUnit(
    { kg: barbellTareKg, lb: barbellTareLb },
    activeUnit,
  );
  const activePlates = getPlatesForUnit(
    { kg: availablePlatesKg, lb: availablePlatesLb },
    activeUnit,
  );
  const tareOptions = getBarbellTarePresetsForUnit(activeUnit);
  const catalogPlates = getCatalogPlatesForUnit(activeUnit);

  const [targetWeightText, setTargetWeightText] = useState<string>(() =>
    String(
      resolveInitialTargetWeightDisplay(
        exerciseItem,
        targetSet,
        activeUnit,
        activeTare,
      ),
    ),
  );

  const parsedTarget = Number(targetWeightText.trim().replace(',', '.'));
  const safeTargetWeight =
    Number.isFinite(parsedTarget) && parsedTarget >= 0 ? parsedTarget : 0;

  const result = calculateBarbellPlates(
    safeTargetWeight,
    activeTare,
    activePlates,
  );

  const allPlateChips = Array.from(
    new Set([...catalogPlates, ...activePlates]),
  ).sort((a, b) => b - a);

  const handleSelectTare = (tare: number) => {
    triggerLightHaptic();
    setBarbellTareForUnit(activeUnit, tare);
  };

  const handleTogglePlate = (plateValue: number) => {
    triggerLightHaptic();
    toggleAvailablePlateForUnit(activeUnit, plateValue);
  };

  const handleStepTarget = (delta: number) => {
    triggerLightHaptic();
    const next = Math.max(0, roundClean(safeTargetWeight + delta, 2));
    setTargetWeightText(String(next));
  };

  const handleApplyToSet = () => {
    if (!exerciseItem || !targetSet) {
      router.back();
      return;
    }
    Keyboard.dismiss();
    const achievableDisplay = result.achievableWeightKg;
    const weightKgToApply =
      activeUnit === 'lb'
        ? lbToKg(achievableDisplay, 2)
        : achievableDisplay;
    updateSetFields(exerciseItem.id, targetSet.id, {
      weightKg: weightKgToApply,
    });
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    }
    showToast({
      title: `${achievableDisplay} ${activeUnit} applicati`,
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

  return (
    <ScreenBackground glowPlacement="none">
      <Animated.View style={[styles.flex, containerStyle]}>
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

          <View style={styles.headerActions}>
            {isKeyboardOpen ? <SheetKeyboardDismissPill /> : null}
            <LiquidGlassButton
              variant="circle"
              tone="neutral"
              icon="xmark"
              iconSize={16}
              iconWeight="bold"
              accessibilityLabel="Chiudi calcolatore dischi"
              onPress={() => {
                Keyboard.dismiss();
                router.back();
              }}
            />
          </View>
        </View>

        <ScrollView
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom:
                exerciseItem && targetSet
                  ? 12
                  : isKeyboardOpen
                    ? 12
                    : Math.max(insets.bottom, 12),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Target Load Card */}
          <SurfaceCard contentStyle={styles.cardSection}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              {`CARICO TARGET TOTALE (${activeUnitUpper})`}
            </Text>

            <View style={styles.targetInputRow}>
              <Pressable
                onPress={() => handleStepTarget(-stepDelta)}
                accessibilityRole="button"
                accessibilityLabel={`Riduci carico target di ${stepDelta} ${activeUnit}`}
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
                  {`-${stepDelta}`}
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
                  selectTextOnFocus
                  placeholder="0"
                  placeholderTextColor={theme.text.muted}
                  accessibilityLabel={
                    activeUnit === 'lb'
                      ? 'Carico target in libbre'
                      : 'Carico target in chilogrammi'
                  }
                  style={[styles.targetInput, { color: theme.text.primary }]}
                />
                <MonoText variant="body" color={theme.text.secondary}>
                  {activeUnit}
                </MonoText>
              </View>

              <Pressable
                onPress={() => handleStepTarget(stepDelta)}
                accessibilityRole="button"
                accessibilityLabel={`Aumenta carico target di ${stepDelta} ${activeUnit}`}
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
                  {`+${stepDelta}`}
                </MonoText>
              </Pressable>
            </View>

            {/* Barbell Tare Selector */}
            <View style={styles.subSection}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                TARA BILANCIERE
              </Text>
              <View style={styles.tareRow}>
                {tareOptions.map((tare) => {
                  const isSelected = Math.abs(activeTare - tare) < 0.05;
                  return (
                    <Pressable
                      key={`${activeUnit}-${tare}`}
                      onPress={() => handleSelectTare(tare)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`Tara bilanciere ${tare} ${activeUnit}`}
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
                        {`${tare} ${activeUnit}`}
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
                  {`${result.perSideWeightKg} ${activeUnit}`}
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
                  {`${result.achievableWeightKg} ${activeUnit}`}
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
                bounces={false}
                overScrollMode="never"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.platesStack}
              >
                {expandedPlatesForGraphic.length > 0 ? (
                  expandedPlatesForGraphic.map((plateWeight, idx) => {
                    const spec = getPlateVisualSpec(
                      plateWeight,
                      activeUnit,
                      theme.isDark,
                    );
                    return (
                      <View
                        key={`${plateWeight}-${idx}`}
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
                            {plateWeight}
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
                    {`Caricabile: ${result.achievableWeightKg} ${activeUnit} · Scarto: ${result.remainderKg} ${activeUnit}`}
                  </MonoText>
                </View>
              </View>
            ) : null}

            {/* Textual Per-Side Plate Breakdown */}
            <View style={styles.breakdownList}>
              {result.platesPerSide.length > 0 ? (
                result.platesPerSide.map((alloc) => {
                  const spec = getPlateVisualSpec(
                    alloc.weightKg,
                    activeUnit,
                    theme.isDark,
                  );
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
                          {`${alloc.count} × ${alloc.weightKg} ${activeUnit}`}
                        </MonoText>
                      </View>
                      <MonoText variant="caption" color={theme.text.secondary}>
                        {`${roundClean(alloc.count * alloc.weightKg, 2)} ${activeUnit} / lato`}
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
                  {`Nessun disco da caricare (tara bilanciere: ${activeTare} ${activeUnit}).`}
                </Text>
              )}
            </View>
          </SurfaceCard>

          {/* Available Plates Inventory */}
          <SurfaceCard contentStyle={styles.cardSection}>
            <View style={styles.inventoryHeader}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                {`DISCHI DISPONIBILI IN PALESTRA (${activeUnitUpper})`}
              </Text>
              <Text style={[typography.micro, { color: theme.text.muted }]}>
                Salvato
              </Text>
            </View>

            <View style={styles.platesGrid}>
              {allPlateChips.map((plateValue) => {
                const isEnabled = activePlates.some(
                  (p) => Math.abs(p - plateValue) < 0.015,
                );
                const spec = getPlateVisualSpec(
                  plateValue,
                  activeUnit,
                  theme.isDark,
                );
                return (
                  <Pressable
                    key={`${activeUnit}-${plateValue}`}
                    onPress={() => handleTogglePlate(plateValue)}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isEnabled }}
                    accessibilityLabel={`Disco da ${plateValue} ${activeUnit} ${isEnabled ? 'attivo' : 'disattivo'}`}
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
                      {plateValue}
                    </MonoText>
                  </Pressable>
                );
              })}
            </View>
          </SurfaceCard>
        </ScrollView>

        {/* Bottom Apply Footer */}
        {exerciseItem && targetSet ? (
          <Animated.View
            style={[
              styles.footerBar,
              {
                backgroundColor: theme.bg.canvas,
                borderTopColor: theme.surface.border,
                borderTopWidth: theme.surface.borderWidth,
              },
              footerStyle,
            ]}
          >
            <Pressable
              onPress={handleApplyToSet}
              accessibilityRole="button"
              accessibilityLabel={`Applica ${result.achievableWeightKg} ${activeUnit} alla serie`}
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
                {`Applica alla serie (${result.achievableWeightKg} ${activeUnit})`}
              </Text>
            </Pressable>
          </Animated.View>
        ) : null}
      </Animated.View>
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
