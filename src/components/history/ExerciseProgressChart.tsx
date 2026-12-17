import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  formatDistance,
  formatShortDateNumeric,
  formatTimedSec,
} from '@/components/history/historyHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { ExerciseTrendPoint } from '@/domain/history';
import {
  formatWeight,
  kgToLb,
  roundClean,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import { radii, spacing, touchTargets, typography } from '@/theme/tokens';
import type { TrackingMode } from '@/types/domain';

type TrendMetricKey = 'e1rm' | 'load' | 'volume' | 'duration' | 'distance';

interface MetricOption {
  readonly key: TrendMetricKey;
  readonly label: string;
}

const RESISTANCE_METRICS: readonly MetricOption[] = [
  { key: 'e1rm', label: '1RM' },
  { key: 'load', label: 'Carico' },
  { key: 'volume', label: 'Volume' },
];

const CARDIO_METRICS: readonly MetricOption[] = [
  { key: 'duration', label: 'Durata' },
  { key: 'distance', label: 'Distanza' },
];

export interface ExerciseProgressChartProps {
  readonly trackingMode: TrackingMode;
  readonly trendPoints: readonly ExerciseTrendPoint[];
  readonly weightUnit: WeightUnit;
  readonly distanceUnit: DistanceUnit;
}

function getDefaultMetric(trackingMode: TrackingMode): TrendMetricKey {
  if (trackingMode === 'timed' || trackingMode === 'cardio') {
    return 'duration';
  }
  return 'e1rm';
}

function extractPointValue(
  point: ExerciseTrendPoint,
  metric: TrendMetricKey,
): number | null {
  switch (metric) {
    case 'e1rm':
      return point.bestE1rmKg !== null && point.bestE1rmKg > 0
        ? point.bestE1rmKg
        : null;
    case 'load':
      return point.bestEffectiveLoadKg !== null && point.bestEffectiveLoadKg > 0
        ? point.bestEffectiveLoadKg
        : null;
    case 'volume':
      return point.totalVolumeKg > 0 ? point.totalVolumeKg : null;
    case 'duration':
      return point.totalDurationSec > 0 ? point.totalDurationSec : null;
    case 'distance':
      return point.totalDistanceM > 0 ? point.totalDistanceM : null;
  }
}

function formatMetricValue(
  rawValue: number,
  metric: TrendMetricKey,
  weightUnit: WeightUnit,
  distanceUnit: DistanceUnit,
  compact = false,
): string {
  switch (metric) {
    case 'e1rm':
    case 'load':
      if (compact) {
        const num =
          weightUnit === 'lb'
            ? kgToLb(rawValue, 0)
            : roundClean(rawValue, 1);
        return String(num);
      }
      return formatWeight(rawValue, weightUnit, 1);
    case 'volume':
      if (compact) {
        const num =
          weightUnit === 'lb'
            ? kgToLb(rawValue, 0)
            : Math.round(rawValue);
        if (num >= 1000) {
          return `${roundClean(num / 1000, 1)}k`;
        }
        return String(num);
      }
      return formatWeight(rawValue, weightUnit, 0);
    case 'duration':
      return formatTimedSec(rawValue);
    case 'distance':
      return formatDistance(rawValue, distanceUnit, compact ? 1 : 2);
  }
}

const CHART_MAX_BAR_HEIGHT = 112;
const CHART_MIN_BAR_HEIGHT = 14;
const MAX_VISIBLE_BARS = 8;

export function ExerciseProgressChart({
  trackingMode,
  trendPoints,
  weightUnit,
  distanceUnit,
}: ExerciseProgressChartProps) {
  const { theme } = useAppTheme();
  const [selectedMetric, setSelectedMetric] = useState<TrendMetricKey>(() =>
    getDefaultMetric(trackingMode),
  );

  const metricOptions: readonly MetricOption[] =
    trackingMode === 'cardio'
      ? CARDIO_METRICS
      : trackingMode === 'timed'
        ? []
        : RESISTANCE_METRICS;

  const activeMetric: TrendMetricKey =
    metricOptions.length === 0
      ? 'duration'
      : metricOptions.some((m) => m.key === selectedMetric)
        ? selectedMetric
        : metricOptions[0].key;

  const validPoints = trendPoints
    .map((point) => {
      const value = extractPointValue(point, activeMetric);
      if (value === null) {
        return null;
      }
      return { point, value };
    })
    .filter(
      (entry): entry is { point: ExerciseTrendPoint; value: number } =>
        entry !== null,
    );

  const visiblePoints =
    validPoints.length > MAX_VISIBLE_BARS
      ? validPoints.slice(-MAX_VISIBLE_BARS)
      : validPoints;

  const handleSelectMetric = (metric: TrendMetricKey) => {
    if (metric === activeMetric) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setSelectedMetric(metric);
  };

  if (visiblePoints.length < 2) {
    return (
      <SurfaceCard>
        <View style={styles.headerRow}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            TREND PROGRESSIONE
          </Text>
          {metricOptions.length > 0 ? (
            <View
              style={[
                styles.metricSelector,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              {metricOptions.map((opt) => {
                const isActive = opt.key === activeMetric;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => handleSelectMetric(opt.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`Mostra trend ${opt.label}`}
                    style={[
                      styles.metricPill,
                      isActive && {
                        backgroundColor: theme.button.primaryBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.micro,
                        styles.metricPillLabel,
                        {
                          color: isActive
                            ? theme.button.primaryText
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
        </View>

        <View style={styles.emptyChartBox}>
          <AppSymbol
            name="chart.xyaxis.line"
            size={22}
            color={theme.text.muted}
            weight="semibold"
          />
          <Text
            style={[
              typography.caption,
              styles.emptyChartText,
              { color: theme.text.secondary },
            ]}
          >
            {activeMetric === 'e1rm'
              ? 'Servono almeno 2 sessioni completate con serie valide (≤ 15 rip) per tracciare il trend 1RM.'
              : 'Completa almeno 2 sessioni con questo esercizio per visualizzare la progressione nel tempo.'}
          </Text>
        </View>
      </SurfaceCard>
    );
  }

  let minVal = visiblePoints[0].value;
  let maxVal = visiblePoints[0].value;
  let maxIdx = 0;

  visiblePoints.forEach((entry, index) => {
    if (entry.value < minVal) {
      minVal = entry.value;
    }
    if (entry.value >= maxVal) {
      maxVal = entry.value;
      maxIdx = index;
    }
  });

  const valueRange = maxVal - minVal;

  return (
    <SurfaceCard>
      <View style={styles.headerRow}>
        <Text style={[typography.micro, { color: theme.text.secondary }]}>
          TREND PROGRESSIONE
        </Text>

        {metricOptions.length > 0 ? (
          <View
            style={[
              styles.metricSelector,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            {metricOptions.map((opt) => {
              const isActive = opt.key === activeMetric;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => handleSelectMetric(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`Mostra trend ${opt.label}`}
                  style={[
                    styles.metricPill,
                    isActive && {
                      backgroundColor: theme.button.primaryBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.micro,
                      styles.metricPillLabel,
                      {
                        color: isActive
                          ? theme.button.primaryText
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
      </View>

      {/* Min / Max summary */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryItem}>
          <Text style={[typography.micro, { color: theme.text.muted }]}>
            MIN
          </Text>
          <MonoText variant="caption" color={theme.text.secondary}>
            {formatMetricValue(minVal, activeMetric, weightUnit, distanceUnit)}
          </MonoText>
        </View>

        <View style={styles.summaryItem}>
          <Text style={[typography.micro, { color: theme.text.muted }]}>
            PICCO
          </Text>
          <MonoText variant="caption" color={theme.accent.pr}>
            {formatMetricValue(maxVal, activeMetric, weightUnit, distanceUnit)}
          </MonoText>
        </View>

        <View style={styles.summaryItem}>
          <Text style={[typography.micro, { color: theme.text.muted }]}>
            ULTIMA
          </Text>
          <MonoText variant="caption" color={theme.accent.positive}>
            {formatMetricValue(
              visiblePoints[visiblePoints.length - 1].value,
              activeMetric,
              weightUnit,
              distanceUnit,
            )}
          </MonoText>
        </View>
      </View>

      {/* Pure RN Vertical Bar Chart */}
      <View
        style={[
          styles.chartPlotArea,
          {
            borderBottomColor: theme.surface.border,
            borderBottomWidth: theme.surface.borderWidth,
          },
        ]}
      >
        {visiblePoints.map((entry, idx) => {
          const isPeak = idx === maxIdx;
          const isLatest = idx === visiblePoints.length - 1;
          const normalized =
            valueRange > 0
              ? (entry.value - minVal) / valueRange
              : 0.72;
          const barHeight = Math.round(
            CHART_MIN_BAR_HEIGHT +
              normalized * (CHART_MAX_BAR_HEIGHT - CHART_MIN_BAR_HEIGHT),
          );
          const barColor = isPeak
            ? theme.accent.pr
            : isLatest
              ? theme.accent.positive
              : theme.accent.rest;

          const showValueAbove =
            visiblePoints.length <= 5 || isPeak || isLatest;

          return (
            <View key={entry.point.sessionId} style={styles.barColumn}>
              <View style={styles.barTopLabelSlot}>
                {showValueAbove ? (
                  <MonoText
                    variant="micro"
                    color={
                      isPeak
                        ? theme.accent.pr
                        : isLatest
                          ? theme.accent.positive
                          : theme.text.secondary
                    }
                    numberOfLines={1}
                  >
                    {formatMetricValue(
                      entry.value,
                      activeMetric,
                      weightUnit,
                      distanceUnit,
                      true,
                    )}
                  </MonoText>
                ) : null}
              </View>

              <View style={styles.barSlot}>
                <View
                  style={[
                    styles.barRect,
                    {
                      height: barHeight,
                      backgroundColor: barColor,
                      opacity: isPeak || isLatest ? 1 : 0.72,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>

      {/* Date X-Axis */}
      <View style={styles.datesRow}>
        {visiblePoints.map((entry) => (
          <View key={`date-${entry.point.sessionId}`} style={styles.dateSlot}>
            <MonoText
              variant="micro"
              color={theme.text.muted}
              numberOfLines={1}
              style={styles.dateLabel}
            >
              {formatShortDateNumeric(entry.point.dateMs)}
            </MonoText>
          </View>
        ))}
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metricSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    padding: 3,
    gap: 2,
  },
  metricPill: {
    minHeight: touchTargets.min,
    minWidth: 52,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricPillLabel: {
    fontWeight: '700',
  },
  summaryRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryItem: {
    gap: 2,
  },
  chartPlotArea: {
    marginTop: spacing.md,
    height: CHART_MAX_BAR_HEIGHT + 28,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingBottom: 6,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
    gap: 4,
  },
  barTopLabelSlot: {
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barSlot: {
    width: '100%',
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barRect: {
    width: '72%',
    maxWidth: 28,
    minWidth: 10,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  datesRow: {
    marginTop: 6,
    flexDirection: 'row',
    gap: 6,
  },
  dateSlot: {
    flex: 1,
    alignItems: 'center',
  },
  dateLabel: {
    fontSize: 10,
  },
  emptyChartBox: {
    marginTop: spacing.lg,
    minHeight: touchTargets.sessionControl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyChartText: {
    flex: 1,
    lineHeight: 19,
  },
});
