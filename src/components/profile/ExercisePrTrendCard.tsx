import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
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

export interface ExercisePrTrendCardProps {
  readonly exercises: readonly PerformedExerciseSummary[];
  readonly selectedExercise: PerformedExerciseSummary | null;
  readonly series: ExercisePrTrendSeries;
  readonly globalWeightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onOpenExercisePicker: () => void;
}

const CHART_BAR_AREA_HEIGHT = 112;
const MIN_BAR_HEIGHT = 18;

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function formatShortDayMonth(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

function formatSignedWeightDelta(deltaKg: number, unit: WeightUnit): string {
  const decimals = unit === 'lb' ? 1 : 1;
  const converted =
    unit === 'lb' ? kgToLb(deltaKg, decimals) : roundClean(deltaKg, decimals);
  if (converted === 0) {
    return `0 ${unit}`;
  }
  const sign = converted > 0 ? '+' : '';
  return `${sign}${String(converted)} ${unit}`;
}

function formatCompactValue(weightKg: number, unit: WeightUnit): string {
  const converted =
    unit === 'lb' ? kgToLb(weightKg, 1) : roundClean(weightKg, 1);
  return String(converted);
}

interface ChartPointItem {
  readonly point: ExercisePrTrendPoint;
  readonly valueKg: number;
}

export function ExercisePrTrendCard({
  exercises,
  selectedExercise,
  series,
  globalWeightUnit,
  hapticsEnabled,
  onOpenExercisePicker,
}: ExercisePrTrendCardProps) {
  const { theme, isHighContrast } = useAppTheme();
  const [metric, setMetric] = useState<PrTrendMetric>('e1rm');
  const [inspectedSessionId, setInspectedSessionId] = useState<string | null>(
    null,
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

  const chartItems: ChartPointItem[] = [];
  for (const point of series.points) {
    const val =
      metric === 'e1rm' ? point.estimated1rmKg : point.maxWeightKg;
    if (val !== null && Number.isFinite(val) && val > 0) {
      chartItems.push({ point, valueKg: val });
    }
  }

  const latestKg =
    metric === 'e1rm' ? series.latestEstimated1rmKg : series.latestMaxWeightKg;
  const bestKg =
    metric === 'e1rm' ? series.bestEstimated1rmKg : series.bestMaxWeightKg;
  const deltaKg =
    metric === 'e1rm' ? series.estimated1rmDeltaKg : series.maxWeightDeltaKg;

  const minVal =
    chartItems.length > 0
      ? Math.min(...chartItems.map((item) => item.valueKg))
      : 0;
  const maxVal =
    chartItems.length > 0
      ? Math.max(...chartItems.map((item) => item.valueKg))
      : 0;
  const valueSpan = maxVal - minVal;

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

  const neutralBarColor = isHighContrast
    ? 'rgba(9, 9, 11, 0.22)'
    : 'rgba(255, 255, 255, 0.16)';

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
            Trend PR per Esercizio
          </Text>
        </View>
        <View
          style={[
            styles.headerBadge,
            { backgroundColor: theme.surface.cardSubtle },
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
          {/* Selettore esercizio apribile tramite PickerDrawer opaco */}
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
              <Text
                numberOfLines={1}
                style={[
                  typography.body,
                  styles.selectorName,
                  { color: theme.text.primary },
                ]}
              >
                {selectedExercise.exerciseName}
              </Text>
              <MonoText variant="micro" color={theme.text.secondary}>
                {selectedExercise.sessionsCount}{' '}
                {selectedExercise.sessionsCount === 1
                  ? 'sessione'
                  : 'sessioni'}
              </MonoText>
            </View>
            <AppSymbol
              name="chevron.up.chevron.down"
              size={14}
              color={theme.text.secondary}
              weight="semibold"
            />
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
                  backgroundColor: theme.button.primaryBg,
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
                        ? theme.button.primaryText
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
                  backgroundColor: theme.button.primaryBg,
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
                        ? theme.button.primaryText
                        : theme.text.secondary,
                  },
                ]}
              >
                Carico Max
              </Text>
            </Pressable>
          </View>

          {/* Riepilogo KPI: Ultimo, Picco, Delta */}
          <View style={styles.kpiRow}>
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
                DELTA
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

          {/* Grafico nativo RN a barre/punti con valori e date */}
          {chartItems.length === 0 ? (
            <View style={[styles.emptyMetricBox, subtleCardStyle]}>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                {metric === 'e1rm'
                  ? 'Nessun 1RM stimato disponibile (calcolato solo su serie allenanti tra 1 e 15 ripetizioni). Prova Carico Max.'
                  : 'Nessun dato di carico disponibile per questo esercizio.'}
              </Text>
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

              <View style={styles.chartPlotArea}>
                {/* Guide lines */}
                <View
                  pointerEvents="none"
                  style={[
                    styles.guideLine,
                    styles.guideLineTop,
                    { borderBottomColor: theme.surface.border },
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.guideLine,
                    styles.guideLineMid,
                    { borderBottomColor: theme.surface.border },
                  ]}
                />

                <View style={styles.barsRow}>
                  {chartItems.map((item, idx) => {
                    const normalized =
                      valueSpan > 0
                        ? (item.valueKg - minVal) / valueSpan
                        : 0.72;
                    const barHeight = Math.round(
                      MIN_BAR_HEIGHT +
                        normalized * (CHART_BAR_AREA_HEIGHT - MIN_BAR_HEIGHT),
                    );
                    const isPeak =
                      bestKg !== null && Math.abs(item.valueKg - bestKg) < 1e-4;
                    const isLatest = idx === chartItems.length - 1;
                    const isSelected =
                      activePoint?.point.sessionId === item.point.sessionId;

                    const barColor = isSelected
                      ? theme.accent.positive
                      : isPeak
                        ? theme.accent.pr
                        : isLatest
                          ? theme.text.primary
                          : neutralBarColor;

                    const dotColor = isPeak
                      ? theme.accent.pr
                      : isSelected || isLatest
                        ? theme.accent.positive
                        : theme.text.secondary;

                    return (
                      <Pressable
                        key={item.point.sessionId}
                        onPress={() => {
                          triggerSelectionHaptic(hapticsEnabled);
                          setInspectedSessionId(item.point.sessionId);
                        }}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel={`${formatShortDayMonth(item.point.dateMs)}: ${formatWeight(item.valueKg, effectiveUnit, 1)}`}
                        style={styles.barColumn}
                      >
                        <MonoText
                          variant="micro"
                          color={
                            isSelected || isPeak
                              ? theme.text.primary
                              : theme.text.secondary
                          }
                          numberOfLines={1}
                        >
                          {formatCompactValue(item.valueKg, effectiveUnit)}
                        </MonoText>

                        <View style={styles.barTrack}>
                          <View
                            style={[
                              styles.pointDot,
                              { backgroundColor: dotColor },
                            ]}
                          />
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: barHeight,
                                backgroundColor: barColor,
                              },
                            ]}
                          />
                        </View>

                        <MonoText
                          variant="micro"
                          color={
                            isSelected
                              ? theme.text.primary
                              : theme.text.muted
                          }
                          numberOfLines={1}
                        >
                          {formatShortDayMonth(item.point.dateMs)}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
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
  emptyMetricBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  emptyTitle: {
    fontWeight: '600',
    marginTop: 2,
  },
  emptySubtitle: {
    textAlign: 'center',
  },
  selectorButton: {
    minHeight: touchTargets.sessionControl,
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
    gap: 2,
  },
  selectorName: {
    fontWeight: '600',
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
  chartPlotArea: {
    position: 'relative',
    paddingTop: spacing.xs,
  },
  guideLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  guideLineTop: {
    top: 26,
  },
  guideLineMid: {
    top: 26 + CHART_BAR_AREA_HEIGHT / 2,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  barColumn: {
    flex: 1,
    minWidth: 30,
    minHeight: touchTargets.min,
    alignItems: 'center',
    gap: 6,
  },
  barTrack: {
    height: CHART_BAR_AREA_HEIGHT + 12,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  pointDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  barFill: {
    width: '62%',
    maxWidth: 26,
    minWidth: 10,
    borderRadius: 8,
    ...continuousCurve,
  },
});
