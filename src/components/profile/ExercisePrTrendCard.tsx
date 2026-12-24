import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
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

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LineChart, type LineChartPoint } from '@/components/ui/LineChart';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  filterPrTrendSeriesByRange,
  resolveDefaultPrTrendRange,
  searchAndSortPrExercises,
  type PrTrendRange,
} from '@/domain/profileStats';
import type {
  ExercisePrTrendPoint,
  ExercisePrTrendSeries,
  PerformedExerciseSummary,
  PrTrendMetric,
} from '@/domain/prTrends';
import {
  formatWeight,
  kgToLb,
  resolveExerciseWeightUnit,
  roundClean,
  type WeightUnit,
} from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import { getMuscleLabel } from '@/types/domain';

const PR_RANGE_OPTIONS: readonly {
  readonly value: PrTrendRange;
  readonly label: string;
}[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1A' },
  { value: 'all', label: 'Tutto' },
] as const;

export interface ExercisePrTrendCardProps {
  readonly exercises: readonly PerformedExerciseSummary[];
  readonly selectedExercise: PerformedExerciseSummary | null;
  readonly series: ExercisePrTrendSeries;
  readonly referenceNowMs: number;
  readonly globalWeightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onOpenExercisePicker: () => void;
}

export interface ExercisePrPickerSheetProps {
  readonly visible: boolean;
  readonly exercises: readonly PerformedExerciseSummary[];
  readonly selectedExerciseId: string | null;
  readonly hapticsEnabled: boolean;
  readonly onSelectExercise: (exerciseId: string) => void;
  readonly onClose: () => void;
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

function formatShortDayMonth(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

function formatSignedWeightDelta(deltaKg: number, unit: WeightUnit): string {
  const converted =
    unit === 'lb' ? kgToLb(deltaKg, 1) : roundClean(deltaKg, 1);
  if (converted === 0) {
    return `0 ${unit}`;
  }
  const sign = converted > 0 ? '+' : '';
  return `${sign}${String(converted)} ${unit}`;
}

function countValidMetricPoints(
  points: readonly ExercisePrTrendPoint[],
  metric: PrTrendMetric,
): number {
  let count = 0;
  for (const point of points) {
    const val = metric === 'e1rm' ? point.estimated1rmKg : point.maxWeightKg;
    if (val !== null && Number.isFinite(val) && val > 0) {
      count += 1;
    }
  }
  return count;
}

interface ChartPointItem {
  readonly point: ExercisePrTrendPoint;
  readonly valueKg: number;
}

export function ExercisePrPickerSheet({
  visible,
  exercises,
  selectedExerciseId,
  hapticsEnabled,
  onSelectExercise,
  onClose,
}: ExercisePrPickerSheetProps) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [reduceMotion, setReduceMotion] = useState(false);
  const translateY = useSharedValue(0);

  useEffect(() => {
    translateY.value = 0;
    if (!visible) {
      setSearchQuery('');
    }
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
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handlePick = (exerciseId: string) => {
    Keyboard.dismiss();
    triggerSelectionHaptic(hapticsEnabled);
    onSelectExercise(exerciseId);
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

  const filteredExercises = searchAndSortPrExercises(
    exercises,
    searchQuery,
    getMuscleLabel,
  );

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding = Math.max(insets.bottom, spacing.md);

  return (
    <RootSheetPortal visible={visible} onRequestClose={onClose}>
      {visible ? (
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
              accessibilityLabel="Chiudi selettore esercizi"
            />
          </Animated.View>

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.sheetPositioner}
            pointerEvents="box-none"
          >
            <Animated.View
              entering={
                reduceMotion
                  ? undefined
                  : SlideInDown.springify()
                      .damping(22)
                      .stiffness(260)
                      .mass(0.85)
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
                  {/* 1 solo grabber + header area swipe-down */}
                  <GestureDetector gesture={topPanGesture}>
                    <View
                      collapsable={false}
                      style={[
                        styles.sheetDragHeader,
                        { backgroundColor: sheetBg },
                      ]}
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
                        <View style={styles.sheetTitleStack}>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.h2,
                              { color: theme.text.primary },
                            ]}
                          >
                            Scegli esercizio
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Preferiti e più allenati in cima
                          </Text>
                        </View>

                        <Pressable
                          onPress={handleClose}
                          accessibilityRole="button"
                          accessibilityLabel="Chiudi selettore esercizi"
                          style={({ pressed }) => [
                            styles.sheetDoneButton,
                            {
                              backgroundColor: theme.surface.cardSubtle,
                              borderColor: theme.surface.border,
                              borderWidth: theme.surface.borderWidth,
                              opacity: pressed ? 0.78 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.caption,
                              styles.sheetDoneLabel,
                              { color: theme.text.primary },
                            ]}
                          >
                            Chiudi
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </GestureDetector>

                  {/* Barra di ricerca live */}
                  <View style={styles.searchWrap}>
                    <View
                      style={[
                        styles.searchField,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="magnifyingglass"
                        size={15}
                        color={theme.text.muted}
                        weight="semibold"
                      />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Cerca esercizio o muscolo..."
                        placeholderTextColor={theme.text.muted}
                        returnKeyType="search"
                        autoCorrect={false}
                        autoCapitalize="none"
                        clearButtonMode="never"
                        accessibilityLabel="Cerca esercizio per nome o gruppo muscolare"
                        style={[
                          typography.body,
                          styles.searchInput,
                          { color: theme.text.primary },
                        ]}
                      />
                      {searchQuery.length > 0 ? (
                        <Pressable
                          onPress={() => setSearchQuery('')}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Pulisci ricerca"
                          style={styles.clearSearchButton}
                        >
                          <AppSymbol
                            name="xmark.circle.fill"
                            size={16}
                            color={theme.text.muted}
                            weight="semibold"
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>

                  {/* Lista esercizi filtrata (bounces={false}) */}
                  <FlatList<PerformedExerciseSummary>
                    data={filteredExercises}
                    keyExtractor={(item) => item.exerciseId}
                    bounces={false}
                    alwaysBounceVertical={false}
                    overScrollMode="never"
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    style={styles.pickerList}
                    contentContainerStyle={styles.pickerListContent}
                    ItemSeparatorComponent={() => (
                      <View
                        style={[
                          styles.sheetRowSeparator,
                          { backgroundColor: theme.surface.divider },
                        ]}
                      />
                    )}
                    ListEmptyComponent={() => (
                      <View style={styles.pickerEmptyWrap}>
                        <AppSymbol
                          name="magnifyingglass"
                          size={20}
                          color={theme.text.muted}
                          weight="semibold"
                        />
                        <Text
                          style={[
                            typography.caption,
                            styles.pickerEmptyText,
                            { color: theme.text.secondary },
                          ]}
                        >
                          Nessun esercizio corrisponde a &ldquo;
                          {searchQuery.trim()}&rdquo;.
                        </Text>
                      </View>
                    )}
                    renderItem={({ item }) => {
                      const isSelected = item.exerciseId === selectedExerciseId;
                      const muscleLabel = getMuscleLabel(item.primaryMuscle);
                      return (
                        <Pressable
                          onPress={() => handlePick(item.exerciseId)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          accessibilityLabel={`${item.exerciseName}, ${muscleLabel}, ${item.sessionsCount} ${item.sessionsCount === 1 ? 'seduta' : 'sedute'}`}
                          style={({ pressed }) => [
                            styles.pickerRow,
                            {
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <View style={styles.pickerRowLeft}>
                            <View style={styles.pickerNameRow}>
                              {item.isFavorite ? (
                                <AppSymbol
                                  name="star.fill"
                                  size={12}
                                  color={theme.accent.pr}
                                  weight="semibold"
                                />
                              ) : null}
                              <Text
                                numberOfLines={1}
                                ellipsizeMode="tail"
                                style={[
                                  typography.body,
                                  isSelected && styles.pickerNameSelected,
                                  {
                                    color: isSelected
                                      ? theme.brand.primary
                                      : theme.text.primary,
                                  },
                                ]}
                              >
                                {item.exerciseName}
                              </Text>
                            </View>
                            <MonoText
                              variant="micro"
                              color={theme.text.secondary}
                              numberOfLines={1}
                            >
                              {muscleLabel} · {item.sessionsCount}{' '}
                              {item.sessionsCount === 1
                                ? 'sessione'
                                : 'sessioni'}
                              {item.prCount && item.prCount > 0
                                ? ` · ${item.prCount} PR`
                                : ''}
                            </MonoText>
                          </View>

                          <AppSymbol
                            name={
                              isSelected
                                ? 'checkmark.circle.fill'
                                : 'chevron.right'
                            }
                            size={isSelected ? 20 : 12}
                            color={
                              isSelected
                                ? theme.brand.primary
                                : theme.text.muted
                            }
                            weight="semibold"
                          />
                        </Pressable>
                      );
                    }}
                  />
                </View>
              </Animated.View>
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      ) : null}
    </RootSheetPortal>
  );
}

export function ExercisePrTrendCard({
  exercises,
  selectedExercise,
  series,
  referenceNowMs,
  globalWeightUnit,
  hapticsEnabled,
  onOpenExercisePicker,
}: ExercisePrTrendCardProps) {
  const { theme } = useAppTheme();
  const [metric, setMetric] = useState<PrTrendMetric>('e1rm');
  const [inspectedSessionId, setInspectedSessionId] = useState<string | null>(
    null,
  );
  const [rangeOverride, setRangeOverride] = useState<{
    readonly exerciseId: string | null;
    readonly range: PrTrendRange;
  } | null>(null);

  const selectedExerciseId = selectedExercise?.exerciseId ?? null;
  const defaultRange = resolveDefaultPrTrendRange(series, referenceNowMs);
  const activeRange: PrTrendRange =
    rangeOverride !== null && rangeOverride.exerciseId === selectedExerciseId
      ? rangeOverride.range
      : defaultRange;

  const filteredSeries = filterPrTrendSeriesByRange(
    series,
    activeRange,
    referenceNowMs,
  );

  const effectiveUnit = resolveExerciseWeightUnit(
    selectedExercise?.weightUnitOverride,
    globalWeightUnit,
  );

  const handleToggleMetric = (nextMetric: PrTrendMetric) => {
    if (nextMetric === metric) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setMetric(nextMetric);
  };

  const handleSelectRange = (nextRange: PrTrendRange) => {
    if (nextRange === activeRange) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setRangeOverride({ exerciseId: selectedExerciseId, range: nextRange });
    setInspectedSessionId(null);
  };

  const chartItems: ChartPointItem[] = [];
  for (const point of filteredSeries.points) {
    const val =
      metric === 'e1rm' ? point.estimated1rmKg : point.maxWeightKg;
    if (val !== null && Number.isFinite(val) && val > 0) {
      chartItems.push({ point, valueKg: val });
    }
  }

  const totalMetricPointsAllTime = countValidMetricPoints(
    series.points,
    metric,
  );

  const latestKg =
    metric === 'e1rm'
      ? filteredSeries.latestEstimated1rmKg
      : filteredSeries.latestMaxWeightKg;
  const bestKg =
    metric === 'e1rm'
      ? filteredSeries.bestEstimated1rmKg
      : filteredSeries.bestMaxWeightKg;
  const deltaKg =
    metric === 'e1rm'
      ? filteredSeries.estimated1rmDeltaKg
      : filteredSeries.maxWeightDeltaKg;

  const activePoint =
    (inspectedSessionId
      ? chartItems.find((item) => item.point.sessionId === inspectedSessionId)
      : undefined) ??
    (chartItems.length > 0 ? chartItems[chartItems.length - 1] : null);

  const deltaColor =
    deltaKg === null || deltaKg === 0
      ? theme.text.secondary
      : deltaKg > 0
        ? theme.accent.positive
        : theme.accent.danger;

  const linePoints: LineChartPoint[] = chartItems.map((item) => {
    const isPeak =
      bestKg !== null && Math.abs(item.valueKg - bestKg) < 1e-4;
    const displayNumeric =
      effectiveUnit === 'lb'
        ? kgToLb(item.valueKg, 1)
        : roundClean(item.valueKg, 1);
    const formattedWeight = formatWeight(item.valueKg, effectiveUnit, 1);
    const shortDate = formatShortDayMonth(item.point.dateMs);
    return {
      id: item.point.sessionId,
      value: displayNumeric,
      xLabel: shortDate,
      valueLabel: formattedWeight,
      accessibilityLabel: `${shortDate}: ${formattedWeight}`,
      isPeak,
    };
  });

  const subtleCardStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
  };

  return (
    <SurfaceCard>
      <View style={styles.headerRow}>
        <View style={styles.headerTextBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            PROGRESSIONE FORZA
          </Text>
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Trend PR Esercizio
          </Text>
        </View>
        <View
          style={[
            styles.headerBadge,
            { backgroundColor: theme.accent.prSoft },
          ]}
        >
          <AppSymbol
            name="chart.line.uptrend.xyaxis"
            size={18}
            color={theme.accent.pr}
            weight="semibold"
          />
        </View>
      </View>

      {exercises.length === 0 || !selectedExercise ? (
        <View style={[styles.emptyBox, subtleCardStyle]}>
          <AppSymbol
            name="figure.strengthtraining.traditional"
            size={24}
            color={theme.text.muted}
            weight="medium"
          />
          <Text
            style={[
              typography.body,
              styles.emptyTitle,
              { color: theme.text.primary },
            ]}
          >
            Nessun trend disponibile
          </Text>
          <Text
            style={[
              typography.caption,
              styles.emptySubtitle,
              { color: theme.text.secondary },
            ]}
          >
            Completa almeno un allenamento con serie allenanti per visualizzare
            la progressione di 1RM stimato e carico massimo.
          </Text>
        </View>
      ) : (
        <View style={styles.contentStack}>
          {/* Pulsante selettore esercizio (apre Bottom Sheet ricercabile) */}
          <Pressable
            onPress={() => {
              triggerSelectionHaptic(hapticsEnabled);
              onOpenExercisePicker();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Seleziona esercizio: ${selectedExercise.exerciseName}`}
            style={({ pressed }) => [
              styles.selectorButton,
              subtleCardStyle,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={styles.selectorTextWrap}>
              <View style={styles.selectorTitleRow}>
                {selectedExercise.isFavorite ? (
                  <View
                    style={[
                      styles.favoriteBadge,
                      { backgroundColor: theme.accent.prSoft },
                    ]}
                  >
                    <AppSymbol
                      name="star.fill"
                      size={11}
                      color={theme.accent.pr}
                      weight="semibold"
                    />
                  </View>
                ) : null}
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[
                    typography.body,
                    styles.selectorName,
                    { color: theme.text.primary },
                  ]}
                >
                  {selectedExercise.exerciseName}
                </Text>
              </View>
              <MonoText
                variant="micro"
                color={theme.text.secondary}
                numberOfLines={1}
              >
                {getMuscleLabel(selectedExercise.primaryMuscle)} ·{' '}
                {selectedExercise.sessionsCount}{' '}
                {selectedExercise.sessionsCount === 1
                  ? 'sessione'
                  : 'sessioni'}
              </MonoText>
            </View>

            <View
              style={[
                styles.selectorTrailingIcon,
                { backgroundColor: theme.surface.card },
              ]}
            >
              <AppSymbol
                name="magnifyingglass"
                size={13}
                color={theme.brand.primary}
                weight="semibold"
              />
            </View>
          </Pressable>

          {/* Toggle rapido 1RM stimato | Carico Max */}
          <View
            style={[
              styles.segmentedTrack,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <Pressable
              onPress={() => handleToggleMetric('e1rm')}
              accessibilityRole="button"
              accessibilityState={{ selected: metric === 'e1rm' }}
              accessibilityLabel="Mostra 1RM stimato"
              style={({ pressed }) => [
                styles.segmentPill,
                metric === 'e1rm' && {
                  backgroundColor: theme.brand.primary,
                },
                { opacity: pressed ? 0.84 : 1 },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.segmentLabel,
                  {
                    color:
                      metric === 'e1rm'
                        ? theme.brand.onPrimary
                        : theme.text.secondary,
                  },
                ]}
              >
                1RM stimato
              </Text>
            </Pressable>

            <Pressable
              onPress={() => handleToggleMetric('maxWeight')}
              accessibilityRole="button"
              accessibilityState={{ selected: metric === 'maxWeight' }}
              accessibilityLabel="Mostra carico massimo"
              style={({ pressed }) => [
                styles.segmentPill,
                metric === 'maxWeight' && {
                  backgroundColor: theme.brand.primary,
                },
                { opacity: pressed ? 0.84 : 1 },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.segmentLabel,
                  {
                    color:
                      metric === 'maxWeight'
                        ? theme.brand.onPrimary
                        : theme.text.secondary,
                  },
                ]}
              >
                Carico Max
              </Text>
            </Pressable>
          </View>

          {/* Pilloli finestra temporale: 1M | 3M | 6M | 1A | Tutto */}
          <View
            accessibilityRole="radiogroup"
            style={[
              styles.rangeTrack,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            {PR_RANGE_OPTIONS.map((opt) => {
              const selected = activeRange === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => handleSelectRange(opt.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Finestra temporale ${opt.label}`}
                  style={({ pressed }) => [
                    styles.rangePill,
                    selected && { backgroundColor: theme.brand.primary },
                    { opacity: pressed && !selected ? 0.72 : 1 },
                  ]}
                >
                  <MonoText
                    variant="micro"
                    color={
                      selected ? theme.brand.onPrimary : theme.text.secondary
                    }
                    style={styles.rangeLabel}
                  >
                    {opt.label}
                  </MonoText>
                </Pressable>
              );
            })}
          </View>

          {/* Riepilogo KPI nel periodo selezionato: Migliore, Ultimo, Delta */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCell, subtleCardStyle]}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                MIGLIORE
              </Text>
              <MonoText
                variant="h2"
                color={bestKg !== null ? theme.accent.pr : theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {bestKg !== null
                  ? formatWeight(bestKg, effectiveUnit, 1)
                  : '—'}
              </MonoText>
            </View>

            <View style={[styles.kpiCell, subtleCardStyle]}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ULTIMO
              </Text>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {latestKg !== null
                  ? formatWeight(latestKg, effectiveUnit, 1)
                  : '—'}
              </MonoText>
            </View>

            <View style={[styles.kpiCell, subtleCardStyle]}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                VARIAZIONE
              </Text>
              <MonoText
                variant="h2"
                color={deltaColor}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {deltaKg !== null
                  ? formatSignedWeightDelta(deltaKg, effectiveUnit)
                  : '—'}
              </MonoText>
            </View>
          </View>

          {/* Grafico o stato vuoto pulito quando < 2 punti nella finestra */}
          {chartItems.length === 0 ? (
            <View style={[styles.sparseStateBox, subtleCardStyle]}>
              <AppSymbol
                name="chart.line.uptrend.xyaxis"
                size={20}
                color={theme.text.muted}
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.sparseStateText,
                  { color: theme.text.secondary },
                ]}
              >
                {totalMetricPointsAllTime === 0 && metric === 'e1rm'
                  ? 'Nessun 1RM stimato disponibile (calcolato solo tra 1 e 15 ripetizioni). Prova Carico Max.'
                  : 'Nessuna sessione registrata in questa finestra temporale.'}
              </Text>
              {activeRange !== 'all' && totalMetricPointsAllTime > 0 ? (
                <Pressable
                  onPress={() => handleSelectRange('all')}
                  accessibilityRole="button"
                  accessibilityLabel="Mostra tutto lo storico"
                  style={({ pressed }) => [
                    styles.showAllButton,
                    {
                      backgroundColor: theme.brand.soft,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.showAllLabel,
                      { color: theme.brand.primary },
                    ]}
                  >
                    Mostra Tutto
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : chartItems.length === 1 ? (
            <View style={[styles.sparseStateBox, subtleCardStyle]}>
              <View style={styles.singlePointHeaderRow}>
                <View style={styles.singlePointMeta}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    UNICA SEDUTA NEL PERIODO
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.body,
                      styles.singlePointTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    {formatShortDayMonth(chartItems[0].point.dateMs)} ·{' '}
                    {chartItems[0].point.sessionTitle}
                  </Text>
                </View>
                <MonoText variant="h2" color={theme.accent.pr}>
                  {formatWeight(chartItems[0].valueKg, effectiveUnit, 1)}
                </MonoText>
              </View>

              <Text
                style={[
                  typography.caption,
                  styles.sparseStateText,
                  { color: theme.text.secondary },
                ]}
              >
                Servono almeno 2 sedute nella finestra selezionata per tracciare
                la curva di progressione.
              </Text>

              {activeRange !== 'all' && totalMetricPointsAllTime >= 2 ? (
                <Pressable
                  onPress={() => handleSelectRange('all')}
                  accessibilityRole="button"
                  accessibilityLabel="Espandi a tutto lo storico"
                  style={({ pressed }) => [
                    styles.showAllButton,
                    {
                      backgroundColor: theme.brand.soft,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.showAllLabel,
                      { color: theme.brand.primary },
                    ]}
                  >
                    Mostra Tutto ({totalMetricPointsAllTime} sedute)
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={[styles.chartContainer, subtleCardStyle]}>
              {activePoint ? (
                <View style={styles.chartCaptionRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.chartSessionTitle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {formatShortDayMonth(activePoint.point.dateMs)} ·{' '}
                    {activePoint.point.sessionTitle}
                  </Text>
                  <MonoText variant="caption" color={theme.text.primary}>
                    {formatWeight(activePoint.valueKg, effectiveUnit, 1)}
                  </MonoText>
                </View>
              ) : null}

              <LineChart
                points={linePoints}
                height={132}
                lineColor={theme.brand.primary}
                formatYLabel={(val) =>
                  `${String(roundClean(val, 1))} ${effectiveUnit}`
                }
                selectedPointId={activePoint?.point.sessionId ?? null}
                onSelectPoint={(pt) => {
                  triggerSelectionHaptic(hapticsEnabled);
                  setInspectedSessionId(pt.id);
                }}
              />
            </View>
          )}
        </View>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  headerBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentStack: {
    gap: spacing.md,
  },
  emptyBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyTitle: {
    fontWeight: '600',
    marginTop: 2,
  },
  emptySubtitle: {
    textAlign: 'center',
  },
  selectorButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  selectorTextWrap: {
    flex: 1,
    gap: 3,
  },
  selectorTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  favoriteBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorName: {
    flex: 1,
    fontWeight: '600',
  },
  selectorTrailingIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 3,
    gap: 4,
  },
  segmentPill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  segmentLabel: {
    fontWeight: '700',
  },
  rangeTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 3,
    gap: 3,
  },
  rangePill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  rangeLabel: {
    fontWeight: '700',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  kpiCell: {
    flex: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  sparseStateBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  singlePointHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  singlePointMeta: {
    flex: 1,
    gap: 2,
  },
  singlePointTitle: {
    fontWeight: '600',
  },
  sparseStateText: {
    lineHeight: 19,
  },
  showAllButton: {
    alignSelf: 'flex-start',
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showAllLabel: {
    fontWeight: '700',
  },
  chartContainer: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  chartCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  chartSessionTitle: {
    flex: 1,
  },
  // Searchable Bottom Sheet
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
  sheetTitleStack: {
    flex: 1,
    gap: 2,
  },
  sheetDoneButton: {
    minHeight: touchTargets.min,
    minWidth: 68,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetDoneLabel: {
    fontWeight: '600',
  },
  searchWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  searchField: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.sm,
  },
  clearSearchButton: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerList: {
    maxHeight: 340,
  },
  pickerListContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sheetRowSeparator: {
    height: 0.5,
  },
  pickerRow: {
    minHeight: touchTargets.sessionControl + 6,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  pickerRowLeft: {
    flex: 1,
    gap: 2,
  },
  pickerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pickerNameSelected: {
    fontWeight: '700',
  },
  pickerEmptyWrap: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  pickerEmptyText: {
    textAlign: 'center',
  },
});
