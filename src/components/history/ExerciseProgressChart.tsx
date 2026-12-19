import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  formatDistance,
  formatShortDateNumeric,
  formatTimedSec,
} from '@/components/history/historyHelpers';
import { LineChart, type LineChartPoint } from '@/components/ui/LineChart';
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
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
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

const MAX_VISIBLE_POINTS = 10;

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
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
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
    validPoints.length > MAX_VISIBLE_POINTS
      ? validPoints.slice(-MAX_VISIBLE_POINTS)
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

  if (visiblePoints.length === 0) {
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

        <View style={styles.emptyChartWrap}>
          <LineChart
            points={[]}
            emptyMessage={
              activeMetric === 'e1rm'
                ? 'Completa almeno una sessione con serie valide (≤ 15 rip) per tracciare il trend 1RM.'
                : 'Completa almeno una sessione con questo esercizio per visualizzare la progressione nel tempo.'
            }
          />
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

  const activeEntry =
    (selectedSessionId
      ? visiblePoints.find(
          (entry) => entry.point.sessionId === selectedSessionId,
        )
      : undefined) ?? visiblePoints[visiblePoints.length - 1];

  const linePoints: LineChartPoint[] = visiblePoints.map((entry, idx) => {
    const formatted = formatMetricValue(
      entry.value,
      activeMetric,
      weightUnit,
      distanceUnit,
    );
    const shortDate = formatShortDateNumeric(entry.point.dateMs);
    return {
      id: entry.point.sessionId,
      value: entry.value,
      xLabel: shortDate,
      valueLabel: formatted,
      accessibilityLabel: `${shortDate}: ${formatted}`,
      isPeak: idx === maxIdx,
    };
  });

  const lineColor =
    activeMetric === 'e1rm'
      ? theme.accent.positive
      : activeMetric === 'volume'
        ? theme.accent.pr
        : theme.accent.rest;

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

      {/* Min / Max / Ultima summary */}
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

      {/* Pure RN Line Chart */}
      <View
        style={[
          styles.chartBox,
          {
            backgroundColor: theme.surface.cardSubtle,
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <View style={styles.chartCaptionRow}>
          <MonoText variant="micro" color={theme.text.secondary}>
            {formatShortDateNumeric(activeEntry.point.dateMs)}
          </MonoText>
          <MonoText variant="caption" color={theme.text.primary}>
            {formatMetricValue(
              activeEntry.value,
              activeMetric,
              weightUnit,
              distanceUnit,
            )}
          </MonoText>
        </View>

        <LineChart
          points={linePoints}
          height={128}
          lineColor={lineColor}
          formatYLabel={(rawValue) =>
            formatMetricValue(
              rawValue,
              activeMetric,
              weightUnit,
              distanceUnit,
              true,
            )
          }
          selectedPointId={activeEntry.point.sessionId}
          onSelectPoint={(pt) => {
            if (Platform.OS !== 'web') {
              Haptics.selectionAsync().catch(() => {});
            }
            setSelectedSessionId(pt.id);
          }}
        />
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
    ...continuousCurve,
    padding: 3,
    gap: 2,
  },
  metricPill: {
    minHeight: touchTargets.min,
    minWidth: 52,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    ...continuousCurve,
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
  chartBox: {
    marginTop: spacing.md,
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
  emptyChartWrap: {
    marginTop: spacing.md,
  },
});
