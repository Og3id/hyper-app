import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ProgressPhotoDetailSheet } from '@/components/profile/ProgressPhotoDetailSheet';
import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  LineChart,
  type LineChartPoint,
  type LineChartSecondaryPoint,
} from '@/components/ui/LineChart';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  BODY_CHECKIN_FILTER_OPTIONS,
  buildUnifiedBodyTimeline,
  type BodyCheckInEntry,
  type BodyCheckInFilter,
} from '@/domain/bodyCheckIn';
import type { BodyMeasurement } from '@/domain/bodyMeasurements';
import {
  BODY_WEIGHT_PERIOD_OPTIONS,
  computeAdaptiveBodyMetrics,
  computeBodyWeightChartSeries,
  formatCircumference,
  type BodyWeightPeriod,
  type LengthUnit,
} from '@/domain/bodyMetrics';
import {
  formatTakenDateShort,
  getProgressPhotoPoseLabel,
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import { kgToLb, roundClean, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface OpenAddCheckInOptions {
  readonly expandCircumferences?: boolean;
}

export interface BodyMeasurementsCardProps {
  readonly measurements: readonly BodyMeasurement[];
  readonly photos: readonly ProgressPhoto[];
  readonly weightUnit: WeightUnit;
  readonly lengthUnit?: LengthUnit;
  readonly hapticsEnabled: boolean;
  readonly referenceNowMs?: number;
  readonly onPressAddCheckIn: (options?: OpenAddCheckInOptions) => void;
  readonly onEditCheckIn: (entry: BodyCheckInEntry) => void;
  readonly onPressCompare: (defaultPose?: ProgressPhotoPose) => void;
  readonly onDeletePhoto: (id: string) => void;
}

const ITALIAN_MONTHS_SHORT = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
] as const;

const INITIAL_VISIBLE_CHECKINS = 15;

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function formatItalianNumber(value: number, decimals = 1): string {
  const rounded = roundClean(value, decimals);
  return String(rounded).replace('.', ',');
}

function formatItalianWeight(weightKg: number, unit: WeightUnit): string {
  const converted =
    unit === 'lb' ? kgToLb(weightKg, 1) : roundClean(weightKg, 1);
  return `${String(converted).replace('.', ',')} ${unit}`;
}

function formatSignedWeightDelta(deltaKg: number, unit: WeightUnit): string {
  const converted =
    unit === 'lb' ? kgToLb(deltaKg, 1) : roundClean(deltaKg, 1);
  if (converted === 0) {
    return `0 ${unit}`;
  }
  const sign = converted > 0 ? '+' : '';
  return `${sign}${String(converted).replace('.', ',')} ${unit}`;
}

function formatSignedMetricDelta(
  delta: number,
  unit: LengthUnit | '%',
): string {
  const rounded = roundClean(delta, 1);
  if (rounded === 0) {
    return unit === '%' ? '0%' : `0 ${unit}`;
  }
  const sign = rounded > 0 ? '+' : '';
  const formatted = `${sign}${String(rounded).replace('.', ',')}`;
  return unit === '%' ? `${formatted}%` : `${formatted} ${unit}`;
}

function formatItalianShortDate(
  timestampMs: number,
  referenceNowMs: number,
): string {
  const date = new Date(timestampMs);
  const day = date.getDate();
  const month = ITALIAN_MONTHS_SHORT[date.getMonth()] ?? '';
  const refYear = new Date(referenceNowMs).getFullYear();
  if (date.getFullYear() !== refYear) {
    return `${day} ${month} ${date.getFullYear()}`;
  }
  return `${day} ${month}`;
}

function formatNumericDayMonth(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

interface MetricChipItem {
  readonly key: string;
  readonly label: string;
}

function buildCheckInMetricChips(
  measurement: BodyMeasurement | null,
  lengthUnit: LengthUnit,
): MetricChipItem[] {
  if (!measurement) {
    return [];
  }
  const chips: MetricChipItem[] = [];
  if (measurement.bodyFatPct !== null && measurement.bodyFatPct !== undefined) {
    chips.push({
      key: 'bf',
      label: `MG ${formatItalianNumber(measurement.bodyFatPct, 1)}%`,
    });
  }
  if (measurement.waistCm !== null) {
    chips.push({
      key: 'waist',
      label: `Vita ${formatCircumference(measurement.waistCm, lengthUnit)}`,
    });
  }
  if (measurement.chestCm !== null) {
    chips.push({
      key: 'chest',
      label: `Petto ${formatCircumference(measurement.chestCm, lengthUnit)}`,
    });
  }
  if (
    measurement.shouldersCm !== null &&
    measurement.shouldersCm !== undefined
  ) {
    chips.push({
      key: 'shoulders',
      label: `Spalle ${formatCircumference(measurement.shouldersCm, lengthUnit)}`,
    });
  }
  if (measurement.hipsCm !== null && measurement.hipsCm !== undefined) {
    chips.push({
      key: 'hips',
      label: `Fianchi ${formatCircumference(measurement.hipsCm, lengthUnit)}`,
    });
  }
  if (measurement.armCm !== null) {
    chips.push({
      key: 'arm',
      label: `Braccio ${formatCircumference(measurement.armCm, lengthUnit)}`,
    });
  }
  if (measurement.thighCm !== null) {
    chips.push({
      key: 'thigh',
      label: `Coscia ${formatCircumference(measurement.thighCm, lengthUnit)}`,
    });
  }
  return chips;
}

export function BodyMeasurementsCard({
  measurements,
  photos,
  weightUnit,
  lengthUnit = 'cm',
  hapticsEnabled,
  referenceNowMs,
  onPressAddCheckIn,
  onEditCheckIn,
  onPressCompare,
  onDeletePhoto,
}: BodyMeasurementsCardProps) {
  const { theme } = useAppTheme();
  const [period, setPeriod] = useState<BodyWeightPeriod>('3m');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [checkInFilter, setCheckInFilter] = useState<BodyCheckInFilter>('all');
  const [showAllCheckIns, setShowAllCheckIns] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [fallbackNowMs] = useState<number>(() => Date.now());

  const effectiveNowMs = referenceNowMs ?? fallbackNowMs;
  const weightSeries = computeBodyWeightChartSeries({
    measurements,
    period,
    weightUnit,
    nowMs: effectiveNowMs,
  });

  const adaptiveMetrics = computeAdaptiveBodyMetrics(measurements, lengthUnit);
  const allTimelineEntries = buildUnifiedBodyTimeline(
    measurements,
    photos,
    'all',
  );
  const filteredTimelineEntries =
    checkInFilter === 'all'
      ? allTimelineEntries
      : buildUnifiedBodyTimeline(measurements, photos, checkInFilter);

  const visibleTimelineEntries = showAllCheckIns
    ? filteredTimelineEntries
    : filteredTimelineEntries.slice(0, INITIAL_VISIBLE_CHECKINS);
  const hasMoreTimelineEntries =
    filteredTimelineEntries.length > INITIAL_VISIBLE_CHECKINS;

  const canComparePhotos = photos.length >= 2;
  const selectedPhoto =
    selectedPhotoId !== null
      ? (photos.find((item) => item.id === selectedPhotoId) ?? null)
      : null;
  const selectedPhotoEntry =
    selectedPhoto !== null
      ? (allTimelineEntries.find(
          (entry) => entry.date === selectedPhoto.taken_date,
        ) ?? null)
      : null;

  // Primary series: 7-day calendar rolling average (Cobalt Blue curve)
  const rollingLinePoints: LineChartPoint[] = weightSeries.points.map((pt) => {
    const rollingLabel = `${formatItalianNumber(pt.rolling7dDisplay, 1)} ${weightUnit}`;
    const rawLabel = `${formatItalianNumber(pt.rawDisplay, 1)} ${weightUnit}`;
    return {
      id: pt.id,
      value: pt.rolling7dDisplay,
      xLabel: formatNumericDayMonth(pt.recordedAtMs),
      valueLabel: rawLabel,
      accessibilityLabel: `${formatItalianShortDate(pt.recordedAtMs, effectiveNowMs)}: peso ${rawLabel}, media 7 giorni ${rollingLabel}`,
    };
  });

  // Secondary series: discrete raw daily weigh-ins
  const rawSecondaryPoints: LineChartSecondaryPoint[] = weightSeries.points.map(
    (pt) => ({
      id: pt.id,
      value: pt.rawDisplay,
      xLabel: formatNumericDayMonth(pt.recordedAtMs),
    }),
  );

  const activePoint =
    (selectedPointId
      ? weightSeries.points.find((pt) => pt.id === selectedPointId)
      : undefined) ??
    weightSeries.points[weightSeries.points.length - 1] ??
    null;

  const subtleBoxStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
  };

  const periodDeltaColor =
    weightSeries.periodDeltaKg === null || weightSeries.periodDeltaKg === 0
      ? theme.text.secondary
      : weightSeries.periodDeltaKg < 0
        ? theme.accent.positive
        : theme.accent.warning;

  return (
    <>
      <View style={styles.cardsColumn}>
        {/* 1. Card Andamento Peso & Media Mobile 7 Giorni */}
        <SurfaceCard>
          <View style={styles.headerRow}>
            <View style={styles.headerTextBlock}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                COMPOSIZIONE CORPOREA
              </Text>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Peso Corporeo
              </Text>
            </View>

            <Pressable
              onPress={() => {
                triggerLightHaptic(hapticsEnabled);
                onPressAddCheckIn({ expandCircumferences: false });
              }}
              accessibilityRole="button"
              accessibilityLabel="Registra nuovo check-in corporeo"
              style={({ pressed }) => [
                styles.addButton,
                {
                  backgroundColor: theme.brand.primary,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <AppSymbol
                name="plus"
                size={14}
                color={theme.brand.onPrimary}
                weight="bold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.addButtonLabel,
                  { color: theme.brand.onPrimary },
                ]}
              >
                Check-in
              </Text>
            </Pressable>
          </View>

          {/* Selettore periodo 1M | 3M | 6M | 1A | Tutto */}
          <View
            accessibilityRole="tablist"
            style={[styles.periodTrack, subtleBoxStyle]}
          >
            {BODY_WEIGHT_PERIOD_OPTIONS.map((option) => {
              const selected = period === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    if (option.value === period) {
                      return;
                    }
                    triggerSelectionHaptic(hapticsEnabled);
                    setPeriod(option.value);
                    setSelectedPointId(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Periodo ${option.label}`}
                  style={({ pressed }) => [
                    styles.periodPill,
                    selected && { backgroundColor: theme.brand.primary },
                    { opacity: pressed && !selected ? 0.72 : 1 },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.micro,
                      styles.periodLabel,
                      {
                        color: selected
                          ? theme.brand.onPrimary
                          : theme.text.secondary,
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {weightSeries.totalWeightDaysCount === 0 ? (
            <View style={[styles.emptyBox, subtleBoxStyle]}>
              <AppSymbol
                name="scalemass"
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
                Nessuna pesata registrata
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                Registra il peso corporeo per visualizzare le pesate giornaliere
                e la curva media mobile a 7 giorni.
              </Text>
            </View>
          ) : weightSeries.points.length === 0 ? (
            <View style={[styles.emptyBox, subtleBoxStyle]}>
              <AppSymbol
                name="calendar"
                size={22}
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
                Nessuna pesata in questo periodo
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                Sono presenti rilevazioni in periodi precedenti.
              </Text>
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic(hapticsEnabled);
                  setPeriod('all');
                  setSelectedPointId(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Mostra tutto lo storico peso"
                style={({ pressed }) => [
                  styles.inlineSecondaryPill,
                  {
                    backgroundColor: theme.brand.soft,
                    borderColor: theme.brand.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.inlinePillLabel,
                    { color: theme.brand.primary },
                  ]}
                >
                  Mostra tutto
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.contentStack}>
              {/* KPI compatti: Ultimo Peso | Media 7g | Variazione periodo */}
              <View style={styles.kpiRow}>
                <View style={[styles.kpiCell, subtleBoxStyle]}>
                  <Text
                    numberOfLines={1}
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    ULTIMO PESO
                  </Text>
                  <MonoText
                    variant="h2"
                    color={theme.text.primary}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {weightSeries.latestWeightKg !== null
                      ? formatItalianWeight(
                          weightSeries.latestWeightKg,
                          weightUnit,
                        )
                      : '—'}
                  </MonoText>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      { color: theme.text.muted },
                    ]}
                  >
                    {weightSeries.latestRecordedAtMs !== null
                      ? formatItalianShortDate(
                          weightSeries.latestRecordedAtMs,
                          effectiveNowMs,
                        )
                      : '—'}
                  </Text>
                </View>

                <View style={[styles.kpiCell, subtleBoxStyle]}>
                  <Text
                    numberOfLines={1}
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    MEDIA 7G
                  </Text>
                  <MonoText
                    variant="h2"
                    color={theme.brand.primary}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {weightSeries.currentRolling7dKg !== null
                      ? formatItalianWeight(
                          weightSeries.currentRolling7dKg,
                          weightUnit,
                        )
                      : '—'}
                  </MonoText>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      { color: theme.text.muted },
                    ]}
                  >
                    finestra reale
                  </Text>
                </View>

                <View style={[styles.kpiCell, subtleBoxStyle]}>
                  <Text
                    numberOfLines={1}
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    VARIAZIONE
                  </Text>
                  <MonoText
                    variant="h2"
                    color={periodDeltaColor}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {weightSeries.periodDeltaKg !== null
                      ? formatSignedWeightDelta(
                          weightSeries.periodDeltaKg,
                          weightUnit,
                        )
                      : '—'}
                  </MonoText>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      { color: theme.text.muted },
                    ]}
                  >
                    {BODY_WEIGHT_PERIOD_OPTIONS.find((o) => o.value === period)
                      ?.label ?? period}
                  </Text>
                </View>
              </View>

              {/* Grafico Punti Reali + Curva Media Mobile 7 Giorni */}
              <View style={[styles.chartContainer, subtleBoxStyle]}>
                {activePoint ? (
                  <View style={styles.chartCaptionRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {formatItalianShortDate(
                        activePoint.recordedAtMs,
                        effectiveNowMs,
                      )}
                    </Text>
                    <View style={styles.chartCaptionValues}>
                      <MonoText variant="caption" color={theme.text.primary}>
                        {`${formatItalianNumber(activePoint.rawDisplay, 1)} ${weightUnit}`}
                      </MonoText>
                      <MonoText variant="micro" color={theme.brand.primary}>
                        {`7g ${formatItalianNumber(activePoint.rolling7dDisplay, 1)}`}
                      </MonoText>
                    </View>
                  </View>
                ) : null}

                <LineChart
                  points={rollingLinePoints}
                  secondaryPoints={
                    weightSeries.points.length >= 2
                      ? rawSecondaryPoints
                      : undefined
                  }
                  secondaryLineColor={theme.text.muted}
                  secondaryDotColor={theme.text.secondary}
                  height={136}
                  lineColor={theme.brand.primary}
                  formatYLabel={(val) =>
                    `${String(roundClean(val, 1)).replace('.', ',')}`
                  }
                  selectedPointId={activePoint?.id ?? null}
                  onSelectPoint={(pt) => {
                    triggerLightHaptic(hapticsEnabled);
                    setSelectedPointId(pt.id);
                  }}
                />

                {/* Legenda minimale */}
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendLineSwatch,
                        { backgroundColor: theme.brand.primary },
                      ]}
                    />
                    <Text
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Media mobile 7g
                    </Text>
                  </View>

                  <View style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDotSwatch,
                        { backgroundColor: theme.text.secondary },
                      ]}
                    />
                    <Text
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Pesate reali
                    </Text>
                  </View>
                </View>

                {weightSeries.points.length === 1 ? (
                  <Text
                    style={[
                      typography.microSubtle,
                      styles.singlePointHint,
                      { color: theme.text.muted },
                    ]}
                  >
                    Aggiungi una seconda pesata in un altro giorno per tracciare
                    la curva media mobile a 7 giorni.
                  </Text>
                ) : null}
              </View>
            </View>
          )}
        </SurfaceCard>

        {/* 2. Card Circonferenze Adattive */}
        <SurfaceCard>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.headerTextBlock}>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Circonferenze & Massa Grassa
              </Text>
            </View>

            <Pressable
              onPress={() => {
                triggerLightHaptic(hapticsEnabled);
                onPressAddCheckIn({ expandCircumferences: true });
              }}
              accessibilityRole="button"
              accessibilityLabel="Aggiungi circonferenze corporee"
              style={({ pressed }) => [
                styles.compactActionButton,
                {
                  backgroundColor: theme.brand.soft,
                  borderColor: theme.brand.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="plus"
                size={13}
                color={theme.brand.primary}
                weight="bold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.inlinePillLabel,
                  { color: theme.brand.primary },
                ]}
              >
                Aggiungi
              </Text>
            </Pressable>
          </View>

          {adaptiveMetrics.length === 0 ? (
            <View style={[styles.emptyBoxCompact, subtleBoxStyle]}>
              <View style={styles.emptyCompactText}>
                <Text
                  style={[
                    typography.body,
                    styles.emptyTitleLeft,
                    { color: theme.text.primary },
                  ]}
                >
                  Nessuna circonferenza registrata
                </Text>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Traccia vita, petto, braccia, cosce o % massa grassa per
                  confrontare le variazioni nel tempo.
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  triggerLightHaptic(hapticsEnabled);
                  onPressAddCheckIn({ expandCircumferences: true });
                }}
                accessibilityRole="button"
                accessibilityLabel="Aggiungi prima circonferenza"
                style={({ pressed }) => [
                  styles.inlinePrimaryPill,
                  {
                    backgroundColor: theme.brand.primary,
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="ruler"
                  size={14}
                  color={theme.brand.onPrimary}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.addButtonLabel,
                    { color: theme.brand.onPrimary },
                  ]}
                >
                  Aggiungi circonferenze
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.circumferenceGrid}>
              {adaptiveMetrics.map((metric) => {
                const deltaColor =
                  metric.delta === null || metric.delta === 0
                    ? theme.text.muted
                    : metric.delta > 0
                      ? theme.accent.positive
                      : theme.accent.warning;

                return (
                  <View
                    key={metric.key}
                    style={[styles.circumferenceChip, subtleBoxStyle]}
                  >
                    <View style={styles.circumferenceChipTop}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.micro,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {metric.label.toUpperCase()}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.microSubtle,
                          { color: theme.text.muted },
                        ]}
                      >
                        {formatItalianShortDate(
                          metric.latestRecordedAtMs,
                          effectiveNowMs,
                        )}
                      </Text>
                    </View>

                    <View style={styles.circumferenceChipBottom}>
                      <MonoText variant="h2" color={theme.text.primary}>
                        {metric.unit === '%'
                          ? `${formatItalianNumber(metric.latestValue, 1)}%`
                          : `${formatItalianNumber(metric.latestValue, 1)} ${metric.unit}`}
                      </MonoText>

                      {metric.delta !== null ? (
                        <MonoText variant="micro" color={deltaColor}>
                          {formatSignedMetricDelta(metric.delta, metric.unit)}
                        </MonoText>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </SurfaceCard>

        {/* 3. Sezione Unificata: Registro Corporeo (Misure + Foto Progressi) */}
        <SurfaceCard>
          <View style={styles.registryHeaderBlock}>
            <View style={styles.registryTitleRow}>
              <View style={styles.headerTextBlock}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  MISURE E FOTO LOCALI
                </Text>
                <View style={styles.titleWithCount}>
                  <Text style={[typography.h2, { color: theme.text.primary }]}>
                    Registro Corporeo
                  </Text>
                  <View style={[styles.countPill, subtleBoxStyle]}>
                    <MonoText variant="micro" color={theme.text.secondary}>
                      {String(allTimelineEntries.length)}
                    </MonoText>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.registryActionsRow}>
              <Pressable
                onPress={() => {
                  if (!canComparePhotos) {
                    return;
                  }
                  triggerLightHaptic(hapticsEnabled);
                  onPressCompare();
                }}
                disabled={!canComparePhotos}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canComparePhotos }}
                accessibilityLabel="Confronta foto Prima e Dopo"
                style={({ pressed }) => [
                  styles.registryActionButton,
                  {
                    backgroundColor: canComparePhotos
                      ? theme.brand.soft
                      : theme.surface.cardSubtle,
                    borderColor: canComparePhotos
                      ? theme.brand.border
                      : theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: !canComparePhotos ? 0.42 : pressed ? 0.72 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="rectangle.split.2x1"
                  size={14}
                  color={
                    canComparePhotos ? theme.brand.primary : theme.text.muted
                  }
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.addButtonLabel,
                    {
                      color: canComparePhotos
                        ? theme.brand.primary
                        : theme.text.muted,
                    },
                  ]}
                >
                  Confronta
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerLightHaptic(hapticsEnabled);
                  onPressAddCheckIn({ expandCircumferences: false });
                }}
                accessibilityRole="button"
                accessibilityLabel="Aggiungi nuovo check-in corporeo"
                style={({ pressed }) => [
                  styles.registryActionButton,
                  {
                    backgroundColor: theme.brand.primary,
                    borderColor: theme.brand.primary,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="plus"
                  size={14}
                  color={theme.brand.onPrimary}
                  weight="bold"
                />
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.addButtonLabel,
                    { color: theme.brand.onPrimary },
                  ]}
                >
                  Check-in
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Pillole filtro compatte: Tutti | Con foto | Misure */}
          <View
            accessibilityRole="tablist"
            style={[styles.filterTrack, subtleBoxStyle]}
          >
            {BODY_CHECKIN_FILTER_OPTIONS.map((option) => {
              const selected = checkInFilter === option.key;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => {
                    if (option.key === checkInFilter) {
                      return;
                    }
                    triggerSelectionHaptic(hapticsEnabled);
                    setCheckInFilter(option.key);
                    setShowAllCheckIns(false);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Filtra registro: ${option.label}`}
                  style={({ pressed }) => [
                    styles.filterPill,
                    selected && { backgroundColor: theme.brand.primary },
                    { opacity: pressed && !selected ? 0.72 : 1 },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.micro,
                      styles.periodLabel,
                      {
                        color: selected
                          ? theme.brand.onPrimary
                          : theme.text.secondary,
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {allTimelineEntries.length === 0 ? (
            <View style={[styles.emptyBox, subtleBoxStyle]}>
              <AppSymbol
                name="calendar"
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
                Nessun check-in registrato
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                Registra peso, circonferenze e foto progressi nella stessa data
                per seguire tutta l’evoluzione fisica in un’unica timeline.
              </Text>
            </View>
          ) : filteredTimelineEntries.length === 0 ? (
            <View style={[styles.emptyBox, subtleBoxStyle]}>
              <AppSymbol
                name={checkInFilter === 'with_photos' ? 'camera' : 'ruler'}
                size={22}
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
                {checkInFilter === 'with_photos'
                  ? 'Nessun check-in con foto'
                  : 'Nessun check-in con misure'}
              </Text>
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic(hapticsEnabled);
                  setCheckInFilter('all');
                }}
                accessibilityRole="button"
                accessibilityLabel="Mostra tutti i check-in"
                style={({ pressed }) => [
                  styles.inlineSecondaryPill,
                  {
                    backgroundColor: theme.brand.soft,
                    borderColor: theme.brand.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.inlinePillLabel,
                    { color: theme.brand.primary },
                  ]}
                >
                  Mostra tutti
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.timelineList}>
              {visibleTimelineEntries.map((entry) => {
                const metricChips = buildCheckInMetricChips(
                  entry.measurement,
                  lengthUnit,
                );
                const shortDate = formatTakenDateShort(entry.date);
                const entryNote =
                  entry.measurement?.note ??
                  entry.photos.find((p) => p.notes)?.notes ??
                  null;

                return (
                  <View
                    key={entry.date}
                    style={[styles.timelineItemCard, subtleBoxStyle]}
                  >
                    {/* Riga superiore cliccabile: apre foglio Check-in in modifica */}
                    <Pressable
                      onPress={() => {
                        triggerLightHaptic(hapticsEnabled);
                        onEditCheckIn(entry);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Modifica check-in del ${shortDate}`}
                      style={({ pressed }) => [
                        styles.timelineItemHeader,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <View style={styles.timelineItemMain}>
                        <View style={styles.timelineTopRow}>
                          <View
                            style={[
                              styles.dateBadgePill,
                              {
                                backgroundColor: theme.brand.soft,
                                borderColor: theme.brand.border,
                                borderWidth: theme.surface.borderWidth,
                              },
                            ]}
                          >
                            <MonoText
                              variant="micro"
                              color={theme.brand.primary}
                            >
                              {shortDate}
                            </MonoText>
                          </View>

                          {entry.displayWeightKg !== null ? (
                            <MonoText
                              variant="body"
                              color={theme.text.primary}
                              style={styles.timelineWeightText}
                            >
                              {formatItalianWeight(
                                entry.displayWeightKg,
                                weightUnit,
                              )}
                            </MonoText>
                          ) : (
                            <Text
                              style={[
                                typography.caption,
                                styles.timelineFallbackTitle,
                                { color: theme.text.secondary },
                              ]}
                            >
                              {entry.hasMeasurement
                                ? 'Misure'
                                : 'Foto progressi'}
                            </Text>
                          )}
                        </View>

                        {metricChips.length > 0 ? (
                          <View style={styles.metricChipsRow}>
                            {metricChips.map((chip) => (
                              <View
                                key={chip.key}
                                style={[
                                  styles.metricChipPill,
                                  {
                                    backgroundColor: theme.surface.card,
                                    borderColor: theme.surface.border,
                                    borderWidth: theme.surface.borderWidth,
                                  },
                                ]}
                              >
                                <MonoText
                                  variant="micro"
                                  color={theme.text.secondary}
                                >
                                  {chip.label}
                                </MonoText>
                              </View>
                            ))}
                          </View>
                        ) : null}

                        {entryNote ? (
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.caption,
                              { color: theme.text.muted },
                            ]}
                          >
                            {entryNote}
                          </Text>
                        ) : null}
                      </View>

                      <View style={styles.timelineEditIconWrap}>
                        <AppSymbol
                          name="pencil"
                          size={14}
                          color={theme.brand.primary}
                          weight="semibold"
                        />
                      </View>
                    </Pressable>

                    {/* Striscia orizzontale miniature 3:4 se presenti foto in quella data */}
                    {entry.hasPhotos ? (
                      <ScrollView
                        horizontal
                        bounces={false}
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.photoStripContent}
                      >
                        {entry.photos.map((photo) => {
                          const poseLabel = getProgressPhotoPoseLabel(
                            photo.pose,
                          );
                          return (
                            <Pressable
                              key={photo.id}
                              onPress={() => {
                                triggerLightHaptic(hapticsEnabled);
                                setSelectedPhotoId(photo.id);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Apri foto ${poseLabel} del ${shortDate}`}
                              style={({ pressed }) => [
                                styles.photoThumbFrame,
                                {
                                  backgroundColor: theme.surface.card,
                                  borderColor: theme.surface.border,
                                  borderWidth: theme.surface.borderWidth,
                                  opacity: pressed ? 0.78 : 1,
                                },
                              ]}
                            >
                              <ProgressPhotoImage
                                uri={photo.file_uri}
                                style={styles.photoThumbImage}
                                fallbackCompact
                              />
                              <View style={styles.thumbPoseBadge}>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    typography.microSubtle,
                                    styles.thumbPoseBadgeText,
                                  ]}
                                >
                                  {poseLabel}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    ) : null}
                  </View>
                );
              })}

              {hasMoreTimelineEntries ? (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic(hapticsEnabled);
                    setShowAllCheckIns((prev) => !prev);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showAllCheckIns
                      ? 'Mostra meno check-in'
                      : `Mostra tutti i ${filteredTimelineEntries.length} check-in`
                  }
                  style={({ pressed }) => [
                    styles.expandTimelineButton,
                    {
                      backgroundColor: theme.brand.soft,
                      borderColor: theme.brand.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.inlinePillLabel,
                      { color: theme.brand.primary },
                    ]}
                  >
                    {showAllCheckIns
                      ? 'Mostra meno'
                      : `Mostra tutti (${filteredTimelineEntries.length})`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </SurfaceCard>
      </View>

      <ProgressPhotoDetailSheet
        photo={selectedPhoto}
        displayWeightKg={selectedPhotoEntry?.displayWeightKg ?? null}
        checkInNote={selectedPhotoEntry?.measurement?.note ?? null}
        canCompare={canComparePhotos}
        weightUnit={weightUnit}
        hapticsEnabled={hapticsEnabled}
        onClose={() => setSelectedPhotoId(null)}
        onPressCompare={(pose) => onPressCompare(pose)}
        onDelete={onDeletePhoto}
      />
    </>
  );
}

const styles = StyleSheet.create({
  cardsColumn: {
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  addButton: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addButtonLabel: {
    fontWeight: '700',
  },
  compactActionButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  inlineSecondaryPill: {
    marginTop: spacing.xs,
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlinePrimaryPill: {
    alignSelf: 'flex-start',
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  inlinePillLabel: {
    fontWeight: '700',
  },
  periodTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    gap: 3,
    marginBottom: spacing.md,
  },
  periodPill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  periodLabel: {
    fontWeight: '700',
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
  emptyBoxCompact: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  emptyCompactText: {
    gap: 4,
  },
  emptyTitle: {
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  emptyTitleLeft: {
    fontWeight: '600',
  },
  emptySubtitle: {
    textAlign: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  kpiCell: {
    flex: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm + 2,
    gap: 3,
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
  chartCaptionValues: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: spacing.lg,
    paddingTop: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendLineSwatch: {
    width: 14,
    height: 2.5,
    borderRadius: 2,
  },
  legendDotSwatch: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  singlePointHint: {
    textAlign: 'left',
  },
  circumferenceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  circumferenceChip: {
    width: '48.4%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 4,
  },
  circumferenceChipTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  circumferenceChipBottom: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  // Unified Registro Corporeo section
  registryHeaderBlock: {
    gap: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  registryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleWithCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  countPill: {
    minWidth: 26,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  registryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  registryActionButton: {
    flex: 1,
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  filterTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    gap: 3,
    marginBottom: spacing.md,
  },
  filterPill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  timelineList: {
    gap: spacing.sm,
  },
  timelineItemCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  timelineItemHeader: {
    minHeight: touchTargets.sessionControl + 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  timelineItemMain: {
    flex: 1,
    gap: 6,
  },
  timelineTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  dateBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineWeightText: {
    fontWeight: '700',
  },
  timelineFallbackTitle: {
    fontWeight: '600',
  },
  metricChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metricChipPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  timelineEditIconWrap: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoStripContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.xs + 2,
  },
  photoThumbFrame: {
    width: 72,
    aspectRatio: 3 / 4,
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  photoThumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbPoseBadge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  thumbPoseBadgeText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 10,
    lineHeight: 12,
  },
  expandTimelineButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
});
