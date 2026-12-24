import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatCompactSetsNumber } from '@/components/history/historyHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  formatVolumeCompact,
  type MuscleVolumeAnalysisItem,
  type MuscleVolumeAnalysisResult,
  type MuscleVolumeExerciseBreakdown,
  type MuscleVolumePeriod,
  type MuscleVolumeZone,
} from '@/domain/profileStats';
import type { WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
  type ThemeTokens,
} from '@/theme/tokens';

const VOLUME_PERIOD_OPTIONS: readonly {
  readonly value: MuscleVolumePeriod;
  readonly label: string;
}[] = [
  { value: 'week', label: 'Questa sett.' },
  { value: '7d', label: '7G' },
  { value: '30d', label: '30G' },
] as const;

export interface MuscleVolumeAnalysisCardProps {
  readonly analysis: MuscleVolumeAnalysisResult;
  readonly period: MuscleVolumePeriod;
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onSelectPeriod: (period: MuscleVolumePeriod) => void;
  readonly maxCollapsedItems?: number;
  readonly showPeriodSelector?: boolean;
  readonly onSelectMuscle?: (muscleKey: string) => void;
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function getZoneVisuals(
  zone: MuscleVolumeZone,
  theme: ThemeTokens,
): {
  readonly color: string;
  readonly softBg: string;
  readonly label: string;
} {
  switch (zone) {
    case 'productive':
      return {
        color: theme.accent.positive,
        softBg: theme.accent.positiveSoft,
        label: 'MEV–MAV',
      };
    case 'above_mav':
      return {
        color: theme.accent.warning,
        softBg: theme.accent.warningSoft,
        label: 'Sopra MAV',
      };
    case 'below_mev':
      return {
        color: theme.brand.primary,
        softBg: theme.brand.soft,
        label: 'Sotto MEV',
      };
    case 'zero':
      return {
        color: theme.text.muted,
        softBg: theme.surface.cardSubtle,
        label: '0 serie',
      };
  }
}

function getPeriodHeaderSubtitle(period: MuscleVolumePeriod): string {
  switch (period) {
    case 'week':
      return 'SERIE ALLENANTI · LUN–DOM';
    case '7d':
      return 'SERIE ALLENANTI · ULTIMI 7 GIORNI';
    case '30d':
      return 'MEDIA SETTIMANALE · ULTIMI 30 GIORNI';
  }
}

function getPeriodSheetLabel(period: MuscleVolumePeriod): string {
  switch (period) {
    case 'week':
      return 'Questa settimana (Lun–Dom)';
    case '7d':
      return 'Ultimi 7 giorni';
    case '30d':
      return 'Ultimi 30 giorni · media/sett.';
  }
}

export interface MuscleVolumeDrilldownSheetProps {
  readonly item: MuscleVolumeAnalysisItem | null;
  readonly period: MuscleVolumePeriod;
  readonly isWeeklyAverage: boolean;
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onClose: () => void;
}

export function MuscleVolumeDrilldownSheet({
  item,
  period,
  isWeeklyAverage,
  weightUnit,
  hapticsEnabled,
  onClose,
}: MuscleVolumeDrilldownSheetProps) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);
  const translateY = useSharedValue(0);

  const visible = item !== null;

  useEffect(() => {
    translateY.value = 0;
  }, [visible, translateY]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const handleClose = () => {
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const topPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(handleClose)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  const sheetDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const zoneVisual = item ? getZoneVisuals(item.zone, theme) : null;
  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding = Math.max(insets.bottom, spacing.lg);

  return (
    <RootSheetPortal visible={visible} onRequestClose={onClose}>
      {item && zoneVisual ? (
        <View
          style={styles.overlayRoot}
          pointerEvents="box-none"
          accessibilityViewIsModal
        >
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(160)}
            exiting={reduceMotion ? undefined : FadeOut.duration(140)}
            style={[styles.backdrop, { backgroundColor: theme.overlay.scrim }]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Chiudi dettaglio esercizi del muscolo"
            />
          </Animated.View>

          <Animated.View
            entering={
              reduceMotion
                ? undefined
                : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
            }
            exiting={reduceMotion ? undefined : SlideOutDown.duration(180)}
            style={styles.sheetPositioner}
          >
            <Animated.View style={sheetDragStyle}>
              <View
                style={[
                  styles.sheetSurface,
                  {
                    backgroundColor: sheetBg,
                    borderColor: theme.overlay.sheetBorder,
                    borderTopWidth: theme.surface.borderWidth,
                    borderLeftWidth: theme.surface.borderWidth,
                    borderRightWidth: theme.surface.borderWidth,
                    borderBottomWidth: 0,
                    paddingBottom: bottomPadding,
                  },
                ]}
              >
                {/* 1 solo grabber + header area con swipe-down */}
                <GestureDetector gesture={topPanGesture}>
                  <View
                    collapsable={false}
                    style={[styles.sheetDragHeader, { backgroundColor: sheetBg }]}
                  >
                    <View style={styles.grabberWrap}>
                      <View
                        style={[
                          styles.grabber,
                          {
                            backgroundColor: isHighContrast
                              ? 'rgba(0, 0, 0, 0.28)'
                              : 'rgba(255, 255, 255, 0.36)',
                          },
                        ]}
                      />
                    </View>

                    <View
                      style={[
                        styles.sheetToolbar,
                        {
                          borderBottomWidth: theme.surface.borderWidth,
                          borderBottomColor: theme.surface.border,
                        },
                      ]}
                    >
                      <View style={styles.sheetTitleGroup}>
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.h2,
                            { color: theme.text.primary },
                          ]}
                        >
                          {item.label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.caption,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {getPeriodSheetLabel(period)}
                        </Text>
                      </View>

                      <Pressable
                        onPress={handleClose}
                        accessibilityRole="button"
                        accessibilityLabel="Chiudi"
                        style={({ pressed }) => [
                          styles.sheetDoneButton,
                          {
                            backgroundColor: theme.brand.primary,
                            opacity: pressed ? 0.82 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            styles.sheetDoneLabel,
                            { color: theme.brand.onPrimary },
                          ]}
                        >
                          Fine
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </GestureDetector>

                {/* Riepilogo compatto muscolo + target MEV/MAV */}
                <View style={styles.sheetSummaryRow}>
                  <View
                    style={[
                      styles.sheetSummaryCell,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Text
                      style={[typography.micro, { color: theme.text.secondary }]}
                    >
                      {isWeeklyAverage ? 'MEDIA / SETT.' : 'SERIE ALLENANTI'}
                    </Text>
                    <MonoText variant="h2" color={zoneVisual.color}>
                      {isWeeklyAverage
                        ? `${formatCompactSetsNumber(item.weeklyEquivalentSets)}/sett.`
                        : `${formatCompactSetsNumber(item.workingSets)} serie`}
                    </MonoText>
                    {isWeeklyAverage ? (
                      <MonoText variant="micro" color={theme.text.muted}>
                        {formatCompactSetsNumber(item.workingSets)} tot. in 30G
                      </MonoText>
                    ) : null}
                  </View>

                  <View
                    style={[
                      styles.sheetSummaryCell,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Text
                      style={[typography.micro, { color: theme.text.secondary }]}
                    >
                      TARGET MEV–MAV
                    </Text>
                    <MonoText variant="h2" color={theme.text.primary}>
                      {item.target.mev}–{item.target.mav}
                    </MonoText>
                    <Text
                      style={[typography.micro, { color: zoneVisual.color }]}
                    >
                      {zoneVisual.label}
                    </Text>
                  </View>
                </View>

                {/* Lista esercizi eseguiti nel periodo */}
                <View style={styles.sheetListHeader}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    ESERCIZI ESEGUITI ({item.exercises.length})
                  </Text>
                  <MonoText variant="micro" color={theme.text.secondary}>
                    {formatVolumeCompact(item.totalVolumeKg, weightUnit)}
                  </MonoText>
                </View>

                {item.exercises.length > 0 ? (
                  <FlatList<MuscleVolumeExerciseBreakdown>
                    data={item.exercises}
                    keyExtractor={(ex) => ex.exerciseId}
                    bounces={false}
                    alwaysBounceVertical={false}
                    overScrollMode="never"
                    showsVerticalScrollIndicator={false}
                    style={styles.sheetList}
                    contentContainerStyle={styles.sheetListContent}
                    ItemSeparatorComponent={() => (
                      <View
                        style={[
                          styles.sheetRowSeparator,
                          { backgroundColor: theme.surface.divider },
                        ]}
                      />
                    )}
                    renderItem={({ item: ex }) => (
                      <View style={styles.sheetExerciseRow}>
                        <View style={styles.sheetExerciseLeft}>
                          <Text
                            numberOfLines={1}
                            ellipsizeMode="tail"
                            style={[
                              typography.body,
                              styles.sheetExerciseName,
                              { color: theme.text.primary },
                            ]}
                          >
                            {ex.exerciseName}
                          </Text>
                          <MonoText
                            variant="micro"
                            color={theme.text.secondary}
                          >
                            {ex.sessionsCount}{' '}
                            {ex.sessionsCount === 1 ? 'seduta' : 'sedute'}
                            {isWeeklyAverage
                              ? ` · ${formatCompactSetsNumber(ex.weeklyAverageSets)}/sett.`
                              : ''}
                          </MonoText>
                        </View>

                        <View style={styles.sheetExerciseRight}>
                          <MonoText
                            variant="body"
                            color={theme.text.primary}
                            style={styles.sheetExerciseSets}
                          >
                            {formatCompactSetsNumber(ex.workingSets)} serie
                          </MonoText>
                          <MonoText
                            variant="micro"
                            color={theme.text.secondary}
                          >
                            {formatVolumeCompact(ex.totalVolumeKg, weightUnit)}
                          </MonoText>
                        </View>
                      </View>
                    )}
                  />
                ) : (
                  <View style={styles.sheetEmptyWrap}>
                    <View
                      style={[
                        styles.sheetEmptyCard,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="dumbbell"
                        size={18}
                        color={theme.text.muted}
                        weight="semibold"
                      />
                      <Text
                        style={[
                          typography.caption,
                          styles.sheetEmptyText,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Nessuna serie allenante registrata per questo distretto
                        nel periodo selezionato.
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            </Animated.View>
          </Animated.View>
        </View>
      ) : null}
    </RootSheetPortal>
  );
}

export function MuscleVolumeAnalysisCard({
  analysis,
  period,
  weightUnit,
  hapticsEnabled,
  onSelectPeriod,
  maxCollapsedItems = 6,
  showPeriodSelector = true,
  onSelectMuscle,
}: MuscleVolumeAnalysisCardProps) {
  const { theme } = useAppTheme();
  const [expandedActive, setExpandedActive] = useState(false);
  const [showZeroMuscles, setShowZeroMuscles] = useState(false);
  const [internalSelectedMuscleKey, setInternalSelectedMuscleKey] = useState<
    string | null
  >(null);

  const selectedMuscleItem =
    onSelectMuscle === undefined && internalSelectedMuscleKey !== null
      ? (analysis.activeMuscles.find(
          (item) => item.muscleKey === internalSelectedMuscleKey,
        ) ?? null)
      : null;

  const handleOpenMuscle = (muscleKey: string) => {
    if (onSelectMuscle) {
      onSelectMuscle(muscleKey);
    } else {
      setInternalSelectedMuscleKey(muscleKey);
    }
  };

  const hasOverflow = analysis.activeMuscles.length > maxCollapsedItems;
  const visibleMuscles =
    hasOverflow && !expandedActive
      ? analysis.activeMuscles.slice(0, maxCollapsedItems)
      : analysis.activeMuscles;

  const headerTotalBadgeText = analysis.isWeeklyAverage
    ? `${formatCompactSetsNumber(analysis.weeklyAverageTotalSets)}/sett.`
    : `${formatCompactSetsNumber(analysis.totalWorkingSets)} serie`;

  return (
    <>
      <SurfaceCard>
        {/* Header titolo + pill totale */}
        <View style={styles.headerRow}>
          <View style={styles.headerTitleBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              {getPeriodHeaderSubtitle(period)}
            </Text>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Volume per Muscolo
            </Text>
          </View>

          {analysis.totalWorkingSets > 0 ? (
            <View
              style={[
                styles.totalPill,
                { backgroundColor: theme.brand.soft },
              ]}
            >
              <MonoText
                variant="caption"
                color={theme.brand.primary}
                style={styles.totalPillText}
              >
                {headerTotalBadgeText}
              </MonoText>
            </View>
          ) : null}
        </View>

        {/* Selettore periodo compatto: Questa sett. | 7G | 30G */}
        {showPeriodSelector ? (
          <View
            accessibilityRole="radiogroup"
            style={[
              styles.periodTrack,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            {VOLUME_PERIOD_OPTIONS.map((opt) => {
              const selected = period === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    if (!selected) {
                      triggerSelectionHaptic(hapticsEnabled);
                      onSelectPeriod(opt.value);
                    }
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Periodo volume ${opt.label}`}
                  style={({ pressed }) => [
                    styles.periodButton,
                    selected && { backgroundColor: theme.brand.primary },
                    { opacity: pressed && !selected ? 0.72 : 1 },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.periodLabel,
                      {
                        color: selected
                          ? theme.brand.onPrimary
                          : theme.text.secondary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Legenda compatta zone MEV / MAV */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: theme.brand.primary },
              ]}
            />
            <Text style={[typography.microSubtle, { color: theme.text.secondary }]}>
              Sotto MEV
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: theme.accent.positive },
              ]}
            />
            <Text style={[typography.microSubtle, { color: theme.text.secondary }]}>
              MEV–MAV
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: theme.accent.warning },
              ]}
            />
            <Text style={[typography.microSubtle, { color: theme.text.secondary }]}>
              Sopra MAV
            </Text>
          </View>
          {analysis.isWeeklyAverage ? (
            <Text
              style={[
                typography.microSubtle,
                styles.legendAverageTag,
                { color: theme.text.muted },
              ]}
            >
              media/sett.
            </Text>
          ) : null}
        </View>

        {/* Lista gruppi muscolari allenati con indicatore MEV–MAV e tap drill-down */}
        {analysis.activeMuscles.length > 0 ? (
          <View style={styles.barsList}>
            {visibleMuscles.map((item) => {
              const zoneVisual = getZoneVisuals(item.zone, theme);
              const scaleMax = Math.max(
                item.target.mav * 1.25,
                item.weeklyEquivalentSets,
                1,
              );
              const fillPercent = Math.max(
                5,
                Math.min(100, (item.weeklyEquivalentSets / scaleMax) * 100),
              );
              const mevPercent = Math.min(
                96,
                (item.target.mev / scaleMax) * 100,
              );
              const mavPercent = Math.min(
                98,
                (item.target.mav / scaleMax) * 100,
              );

              const primaryMetricLabel = analysis.isWeeklyAverage
                ? `${formatCompactSetsNumber(item.weeklyEquivalentSets)}/sett.`
                : formatCompactSetsNumber(item.workingSets);

              const targetMetaLabel = analysis.isWeeklyAverage
                ? `${formatCompactSetsNumber(item.workingSets)} tot · ${item.target.mev}–${item.target.mav}`
                : `${item.target.mev}–${item.target.mav}`;

              return (
                <Pressable
                  key={item.muscleKey}
                  onPress={() => {
                    triggerLightHaptic(hapticsEnabled);
                    handleOpenMuscle(item.muscleKey);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label}: ${primaryMetricLabel}, fascia ${zoneVisual.label}, target ${item.target.mev}–${item.target.mav}. Tocca per vedere gli esercizi`}
                  style={({ pressed }) => [
                    styles.muscleRow,
                    {
                      backgroundColor: pressed
                        ? theme.surface.cardSubtle
                        : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.barLabelRow}>
                    <View style={styles.muscleNameWrap}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.muscleLabel,
                          { color: theme.text.primary },
                        ]}
                      >
                        {item.label}
                      </Text>
                      <MonoText
                        variant="microSubtle"
                        color={theme.text.muted}
                        numberOfLines={1}
                      >
                        {targetMetaLabel}
                      </MonoText>
                    </View>

                    <View style={styles.muscleValueWrap}>
                      <View
                        style={[
                          styles.zonePill,
                          { backgroundColor: zoneVisual.softBg },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={zoneVisual.color}
                          style={styles.setsValue}
                        >
                          {primaryMetricLabel}
                        </MonoText>
                      </View>
                      <AppSymbol
                        name="chevron.right"
                        size={11}
                        color={theme.text.muted}
                        weight="semibold"
                      />
                    </View>
                  </View>

                  {/* Track con banda target MEV–MAV + fill semantico */}
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: theme.surface.cardSubtle },
                    ]}
                  >
                    <View
                      pointerEvents="none"
                      style={[
                        styles.targetBand,
                        {
                          left: `${mevPercent}%`,
                          width: `${Math.max(2, mavPercent - mevPercent)}%`,
                          backgroundColor: theme.accent.positiveSoft,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${fillPercent}%`,
                          backgroundColor: zoneVisual.color,
                        },
                      ]}
                    />
                    <View
                      pointerEvents="none"
                      style={[
                        styles.targetTick,
                        {
                          left: `${mevPercent}%`,
                          backgroundColor: theme.surface.borderHighlight,
                        },
                      ]}
                    />
                    <View
                      pointerEvents="none"
                      style={[
                        styles.targetTick,
                        {
                          left: `${mavPercent}%`,
                          backgroundColor: theme.surface.borderHighlight,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              );
            })}

            {hasOverflow ? (
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic(hapticsEnabled);
                  setExpandedActive((prev) => !prev);
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  expandedActive
                    ? 'Mostra meno gruppi muscolari'
                    : `Mostra tutti i ${analysis.activeMuscles.length} gruppi muscolari allenati`
                }
                style={({ pressed }) => [
                  styles.expandToggle,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.expandLabel,
                    { color: theme.brand.primary },
                  ]}
                >
                  {expandedActive
                    ? 'Mostra meno'
                    : `Mostra tutti (${analysis.activeMuscles.length})`}
                </Text>
                <AppSymbol
                  name={expandedActive ? 'chevron.up' : 'chevron.down'}
                  size={12}
                  color={theme.brand.primary}
                  weight="bold"
                />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View
            style={[
              styles.emptyWrap,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="chart.bar.xaxis"
              size={18}
              color={theme.text.muted}
              weight="semibold"
            />
            <Text
              style={[
                typography.caption,
                styles.emptyText,
                { color: theme.text.secondary },
              ]}
            >
              Nessuna serie allenante registrata in questo periodo. Le serie di
              riscaldamento e cardio sono escluse dal conteggio.
            </Text>
          </View>
        )}

        {/* Sezione/toggle discreto per i muscoli a 0 serie nel periodo (collassato di default) */}
        {analysis.zeroMuscles.length > 0 ? (
          <View
            style={[
              styles.zeroSection,
              {
                borderTopColor: theme.surface.divider,
                borderTopWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                triggerSelectionHaptic(hapticsEnabled);
                setShowZeroMuscles((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showZeroMuscles }}
              accessibilityLabel={`Muscoli a 0 serie: ${analysis.zeroMuscles.length}`}
              style={({ pressed }) => [
                styles.zeroToggleRow,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View style={styles.zeroToggleLeft}>
                <AppSymbol
                  name="circle.dashed"
                  size={14}
                  color={theme.text.muted}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.zeroToggleLabel,
                    { color: theme.text.secondary },
                  ]}
                >
                  Muscoli a 0 serie
                </Text>
                <View
                  style={[
                    styles.zeroCountBadge,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <MonoText variant="micro" color={theme.text.secondary}>
                    {analysis.zeroMuscles.length}
                  </MonoText>
                </View>
              </View>

              <AppSymbol
                name={showZeroMuscles ? 'chevron.up' : 'chevron.down'}
                size={12}
                color={theme.text.muted}
                weight="semibold"
              />
            </Pressable>

            {showZeroMuscles ? (
              <View style={styles.zeroChipsWrap}>
                {analysis.zeroMuscles.map((muscle) => (
                  <View
                    key={muscle.muscleKey}
                    style={[
                      styles.zeroChip,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.microSubtle,
                        styles.zeroChipName,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {muscle.label}
                    </Text>
                    <MonoText variant="microSubtle" color={theme.text.muted}>
                      0 · MEV {muscle.target.mev}
                    </MonoText>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </SurfaceCard>

      {onSelectMuscle === undefined ? (
        <MuscleVolumeDrilldownSheet
          item={selectedMuscleItem}
          period={period}
          isWeeklyAverage={analysis.isWeeklyAverage}
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          onClose={() => setInternalSelectedMuscleKey(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  totalPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  totalPillText: {
    fontWeight: '700',
  },
  periodTrack: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 3,
    gap: 4,
  },
  periodButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  periodLabel: {
    fontWeight: '700',
  },
  legendRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendAverageTag: {
    marginLeft: 'auto',
  },
  barsList: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  muscleRow: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    gap: 7,
  },
  barLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  muscleNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  muscleLabel: {
    fontWeight: '600',
    flexShrink: 1,
  },
  muscleValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  zonePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  setsValue: {
    fontWeight: '700',
  },
  barTrack: {
    height: 8,
    borderRadius: radii.pill,
    overflow: 'hidden',
    position: 'relative',
  },
  targetBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  barFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  targetTick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1.5,
  },
  expandToggle: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  expandLabel: {
    fontWeight: '600',
  },
  emptyWrap: {
    marginTop: spacing.md,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    flex: 1,
    lineHeight: 19,
  },
  zeroSection: {
    marginTop: spacing.md,
    paddingTop: spacing.xs,
  },
  zeroToggleRow: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  zeroToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  zeroToggleLabel: {
    fontWeight: '600',
  },
  zeroCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  zeroChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  zeroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  zeroChipName: {
    fontWeight: '600',
  },
  // Bottom Sheet Drill-down
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheetPositioner: {
    width: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetSurface: {
    width: '100%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    ...continuousCurve,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 16,
  },
  sheetDragHeader: {
    width: '100%',
  },
  grabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  sheetToolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sheetTitleGroup: {
    flex: 1,
    gap: 2,
  },
  sheetDoneButton: {
    minHeight: touchTargets.min,
    minWidth: 68,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetDoneLabel: {
    fontWeight: '700',
  },
  sheetSummaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  sheetSummaryCell: {
    flex: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 3,
  },
  sheetListHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  sheetList: {
    maxHeight: 300,
  },
  sheetListContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sheetRowSeparator: {
    height: 0.5,
  },
  sheetExerciseRow: {
    minHeight: touchTargets.sessionControl + 6,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  sheetExerciseLeft: {
    flex: 1,
    gap: 2,
  },
  sheetExerciseName: {
    fontWeight: '600',
  },
  sheetExerciseRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  sheetExerciseSets: {
    fontWeight: '700',
  },
  sheetEmptyWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  sheetEmptyCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  sheetEmptyText: {
    flex: 1,
    lineHeight: 19,
  },
});
