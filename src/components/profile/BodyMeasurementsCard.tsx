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
import {
  ShareCardPreviewSheet,
  type ShareCardPayload,
} from '@/components/share/ShareCardPreviewSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  InfoHintButton,
  type InfoHintPoint,
} from '@/components/ui/InfoHintButton';
import {
  LineChart,
  type LineChartPoint,
  type LineChartSecondaryPoint,
} from '@/components/ui/LineChart';
import { MonoText } from '@/components/ui/MonoText';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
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
import { findPreviousCheckInWeightKg } from '@/domain/shareCardFormat';
import { kgToLb, roundClean, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface BodyMeasurementsCardProps {
  readonly measurements: readonly BodyMeasurement[];
  readonly photos: readonly ProgressPhoto[];
  readonly weightUnit: WeightUnit;
  readonly lengthUnit?: LengthUnit;
  readonly hapticsEnabled: boolean;
  readonly referenceNowMs?: number;
  readonly onPressAddCheckIn: () => void;
  readonly onEditCheckIn: (entry: BodyCheckInEntry) => void;
  readonly onPressCompare: (
    defaultPose?: ProgressPhotoPose,
    focusPhotoId?: string,
  ) => void;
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

const ROLLING_7D_INFO_HINT_POINTS: readonly InfoHintPoint[] = [
  {
    icon: 'waveform.path',
    tone: 'brand',
    text: 'La Media 7g calcola la media mobile del tuo peso corporeo sugli ultimi 7 giorni di calendario.',
  },
  {
    icon: 'scalemass.fill',
    tone: 'positive',
    text: 'Filtra le normali oscillazioni giornaliere dovute ad acqua, sodio, glicogeno e pasti per mostrare il trend reale.',
  },
  {
    icon: 'calendar',
    tone: 'neutral',
    text: 'Confronta la linea tratteggiata Media 7g di settimana in settimana invece delle singole pesate quotidiane.',
  },
] as const;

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
  weightUnit: WeightUnit,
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
  if (measurement.leanMassKg !== null && measurement.leanMassKg !== undefined) {
    chips.push({
      key: 'leanMass',
      label: `MM ${formatItalianWeight(measurement.leanMassKg, weightUnit)}`,
    });
  }
  if (measurement.neckCm !== null && measurement.neckCm !== undefined) {
    chips.push({
      key: 'neck',
      label: `Collo ${formatCircumference(measurement.neckCm, lengthUnit)}`,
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
  if (measurement.chestCm !== null) {
    chips.push({
      key: 'chest',
      label: `Petto ${formatCircumference(measurement.chestCm, lengthUnit)}`,
    });
  }
  if (measurement.armCm !== null) {
    chips.push({
      key: 'arm',
      label: `Braccio ${formatCircumference(measurement.armCm, lengthUnit)}`,
    });
  }
  if (measurement.forearmCm !== null && measurement.forearmCm !== undefined) {
    chips.push({
      key: 'forearm',
      label: `Avambraccio ${formatCircumference(measurement.forearmCm, lengthUnit)}`,
    });
  }
  if (measurement.waistCm !== null) {
    chips.push({
      key: 'waist',
      label: `Vita ${formatCircumference(measurement.waistCm, lengthUnit)}`,
    });
  }
  if (measurement.hipsCm !== null && measurement.hipsCm !== undefined) {
    chips.push({
      key: 'hips',
      label: `Fianchi ${formatCircumference(measurement.hipsCm, lengthUnit)}`,
    });
  }
  if (measurement.glutesCm !== null && measurement.glutesCm !== undefined) {
    chips.push({
      key: 'glutes',
      label: `Glutei ${formatCircumference(measurement.glutesCm, lengthUnit)}`,
    });
  }
  if (measurement.thighCm !== null) {
    chips.push({
      key: 'thigh',
      label: `Coscia ${formatCircumference(measurement.thighCm, lengthUnit)}`,
    });
  }
  if (measurement.calfCm !== null && measurement.calfCm !== undefined) {
    chips.push({
      key: 'calf',
      label: `Polpaccio ${formatCircumference(measurement.calfCm, lengthUnit)}`,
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
  const [shareCheckInPayload, setShareCheckInPayload] =
    useState<ShareCardPayload | null>(null);
  const [fallbackNowMs] = useState<number>(() => Date.now());

  const effectiveNowMs = referenceNowMs ?? fallbackNowMs;
  const weightSeries = computeBodyWeightChartSeries({
    measurements,
    period,
    weightUnit,
    nowMs: effectiveNowMs,
  });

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

  const openCheckInShare = (
    entry: BodyCheckInEntry,
    preferredPhoto?: ProgressPhoto | null,
  ) => {
    const previousWeightKg = findPreviousCheckInWeightKg(
      allTimelineEntries,
      entry.date,
    );
    const chosenPhoto = preferredPhoto ?? entry.photos[0] ?? null;
    const entryNote =
      entry.measurement?.note ??
      chosenPhoto?.notes ??
      entry.photos.find((p) => p.notes)?.notes ??
      null;

    setShareCheckInPayload({
      kind: 'checkin',
      data: {
        date: entry.date,
        weightKg: entry.displayWeightKg,
        previousWeightKg,
        bodyFatPct: entry.measurement?.bodyFatPct ?? null,
        leanMassKg: entry.measurement?.leanMassKg ?? null,
        neckCm: entry.measurement?.neckCm ?? null,
        shouldersCm: entry.measurement?.shouldersCm ?? null,
        chestCm: entry.measurement?.chestCm ?? null,
        armCm: entry.measurement?.armCm ?? null,
        forearmCm: entry.measurement?.forearmCm ?? null,
        waistCm: entry.measurement?.waistCm ?? null,
        hipsCm: entry.measurement?.hipsCm ?? null,
        glutesCm: entry.measurement?.glutesCm ?? null,
        thighCm: entry.measurement?.thighCm ?? null,
        calfCm: entry.measurement?.calfCm ?? null,
        photoUri: chosenPhoto?.file_uri ?? null,
        photoPoseLabel: chosenPhoto
          ? getProgressPhotoPoseLabel(chosenPhoto.pose)
          : null,
        note: entryNote,
        weightUnit,
        lengthUnit,
      },
    });
  };

  // Primary series: actual daily weigh-ins (foreground Cyan smooth curve + markers)
  const actualWeightLinePoints: LineChartPoint[] = weightSeries.points.map(
    (pt) => {
      const rollingLabel = `${formatItalianNumber(pt.rolling7dDisplay, 1)} ${weightUnit}`;
      const rawLabel = `${formatItalianNumber(pt.rawDisplay, 1)} ${weightUnit}`;
      return {
        id: pt.id,
        value: pt.rawDisplay,
        xLabel: formatNumericDayMonth(pt.recordedAtMs),
        valueLabel: rawLabel,
        accessibilityLabel: `${formatItalianShortDate(pt.recordedAtMs, effectiveNowMs)}: peso attuale ${rawLabel}, media 7 giorni ${rollingLabel}`,
      };
    },
  );

  // Secondary series: 7-day calendar rolling average (subtle neutral gray dashed curve)
  const rolling7dSecondaryPoints: LineChartSecondaryPoint[] =
    weightSeries.points.map((pt) => ({
      id: pt.id,
      value: pt.rolling7dDisplay,
      xLabel: formatNumericDayMonth(pt.recordedAtMs),
    }));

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
              <View style={styles.titleWithHintRow}>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.h2,
                    styles.titleText,
                    { color: theme.text.primary },
                  ]}
                >
                  Peso Corporeo
                </Text>
                <InfoHintButton
                  title="Cos'è la Media 7g"
                  headerIcon="waveform.path"
                  points={ROLLING_7D_INFO_HINT_POINTS}
                  hapticsEnabled={hapticsEnabled}
                  size={14}
                  accessibilityLabel="Spiegazione Media 7g del peso corporeo"
                />
              </View>
            </View>
          </View>

          {/* Selettore periodo 1M | 3M | 6M | 1A | Tutto */}
          <SlidingSegmentedControl
            options={BODY_WEIGHT_PERIOD_OPTIONS.map(
              (option): SlidingSegmentedOption<BodyWeightPeriod> => ({
                value: option.value,
                label: option.label,
                accessibilityLabel: `Periodo ${option.label}`,
              }),
            )}
            value={period}
            onChange={(nextPeriod) => {
              setPeriod(nextPeriod);
              setSelectedPointId(null);
            }}
            size="sm"
            surface="subtle"
            hapticsEnabled={hapticsEnabled}
            accessibilityRole="tablist"
            itemAccessibilityRole="tab"
            style={styles.periodTrack}
          />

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
                    { color: theme.brand.accentText },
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
                    color={theme.chart.primary}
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
                    color={theme.text.secondary}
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

              {/* Grafico Peso Attuale (Ciano dati) + Media 7g (Grigio Neutro) */}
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
                      <View style={styles.captionMetricGroup}>
                        <View
                          style={[
                            styles.captionColorDot,
                            { backgroundColor: theme.chart.primary },
                          ]}
                        />
                        <MonoText variant="caption" color={theme.chart.primary}>
                          {`${formatItalianNumber(activePoint.rawDisplay, 1)} ${weightUnit}`}
                        </MonoText>
                      </View>
                      <MonoText variant="micro" color={theme.text.secondary}>
                        {`Media 7g ${formatItalianNumber(activePoint.rolling7dDisplay, 1)}`}
                      </MonoText>
                    </View>
                  </View>
                ) : null}

                <LineChart
                  points={actualWeightLinePoints}
                  secondaryPoints={
                    weightSeries.points.length >= 2
                      ? rolling7dSecondaryPoints
                      : undefined
                  }
                  secondaryLineColor={theme.text.secondary}
                  secondaryStrokeWidth={1.75}
                  secondaryStrokeOpacity={0.82}
                  secondaryDashed
                  secondaryShowDots={false}
                  height={136}
                  lineColor={theme.chart.primary}
                  areaStartColor={theme.chart.areaStart}
                  areaEndColor={theme.chart.areaEnd}
                  formatYLabel={(val) =>
                    `${String(roundClean(val, 1)).replace('.', ',')}`
                  }
                  selectedPointId={activePoint?.id ?? null}
                  onSelectPoint={(pt) => {
                    triggerLightHaptic(hapticsEnabled);
                    setSelectedPointId(pt.id);
                  }}
                />

                {/* Legenda minimale: Ciano = Peso attuale, Grigio = Media 7g */}
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={styles.legendPrimarySwatchWrap}>
                      <View
                        style={[
                          styles.legendLineSwatch,
                          { backgroundColor: theme.chart.primary },
                        ]}
                      />
                      <View
                        style={[
                          styles.legendDotOnLine,
                          { backgroundColor: theme.chart.primary },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        typography.microSubtle,
                        { color: theme.text.primary },
                      ]}
                    >
                      Peso attuale
                    </Text>
                  </View>

                  <View style={styles.legendItem}>
                    <View style={styles.legendDashedWrap}>
                      <View
                        style={[
                          styles.legendDashPiece,
                          { backgroundColor: theme.text.secondary },
                        ]}
                      />
                      <View
                        style={[
                          styles.legendDashPiece,
                          { backgroundColor: theme.text.secondary },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Media 7g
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

        {/* 2. Sezione Unificata: Registro Corporeo (Misure + Foto Progressi) */}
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
                    canComparePhotos ? theme.brand.accentText : theme.text.muted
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
                        ? theme.brand.accentText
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
                  onPressAddCheckIn();
                }}
                accessibilityRole="button"
                accessibilityLabel="Aggiungi nuovo check-in corporeo"
                style={({ pressed }) => [
                  styles.registryActionButton,
                  {
                    backgroundColor: pressed
                      ? theme.brand.pressed
                      : theme.brand.primary,
                    borderColor: pressed
                      ? theme.brand.pressed
                      : theme.brand.primary,
                    borderWidth: theme.surface.borderWidth,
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
          <SlidingSegmentedControl
            options={BODY_CHECKIN_FILTER_OPTIONS.map(
              (option): SlidingSegmentedOption<BodyCheckInFilter> => ({
                value: option.key,
                label: option.label,
                accessibilityLabel: `Filtra registro: ${option.label}`,
              }),
            )}
            value={checkInFilter}
            onChange={(nextFilter) => {
              setCheckInFilter(nextFilter);
              setShowAllCheckIns(false);
            }}
            size="sm"
            surface="subtle"
            hapticsEnabled={hapticsEnabled}
            accessibilityRole="tablist"
            itemAccessibilityRole="tab"
            style={styles.filterTrack}
          />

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
                    { color: theme.brand.accentText },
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
                  weightUnit,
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
                    {/* Riga superiore: area sinistra modifica check-in + pulsanti compatti Condividi / Modifica */}
                    <View style={styles.timelineItemHeader}>
                      <Pressable
                        onPress={() => {
                          triggerLightHaptic(hapticsEnabled);
                          onEditCheckIn(entry);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Modifica check-in del ${shortDate}`}
                        style={({ pressed }) => [
                          styles.timelineItemMain,
                          { opacity: pressed ? 0.72 : 1 },
                        ]}
                      >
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
                              color={theme.brand.accentText}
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
                      </Pressable>

                      <View style={styles.timelineActionsGroup}>
                        <Pressable
                          onPress={() => {
                            triggerLightHaptic(hapticsEnabled);
                            openCheckInShare(entry);
                          }}
                          hitSlop={4}
                          accessibilityRole="button"
                          accessibilityLabel={`Condividi check-in del ${shortDate}`}
                          style={({ pressed }) => [
                            styles.timelineActionIconButton,
                            {
                              backgroundColor: theme.surface.card,
                              borderColor: theme.surface.border,
                              borderWidth: theme.surface.borderWidth,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="square.and.arrow.up"
                            size={14}
                            color={theme.brand.accentText}
                            weight="semibold"
                          />
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            triggerLightHaptic(hapticsEnabled);
                            onEditCheckIn(entry);
                          }}
                          hitSlop={4}
                          accessibilityRole="button"
                          accessibilityLabel={`Modifica check-in del ${shortDate}`}
                          style={({ pressed }) => [
                            styles.timelineActionIconButton,
                            {
                              backgroundColor: theme.surface.card,
                              borderColor: theme.surface.border,
                              borderWidth: theme.surface.borderWidth,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="pencil"
                            size={14}
                            color={theme.text.secondary}
                            weight="semibold"
                          />
                        </Pressable>
                      </View>
                    </View>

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
                      { color: theme.brand.accentText },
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
        onPressCompare={(pose, photoId) => onPressCompare(pose, photoId)}
        onPressShare={
          selectedPhoto && selectedPhotoEntry
            ? () => {
                openCheckInShare(selectedPhotoEntry, selectedPhoto);
              }
            : undefined
        }
        onDelete={onDeletePhoto}
      />

      <ShareCardPreviewSheet
        visible={shareCheckInPayload !== null}
        payload={shareCheckInPayload}
        hapticsEnabled={hapticsEnabled}
        onClose={() => setShareCheckInPayload(null)}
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
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  titleWithHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  titleText: {
    flexShrink: 1,
  },
  addButtonLabel: {
    fontWeight: '700',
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
  inlinePillLabel: {
    fontWeight: '700',
  },
  periodTrack: {
    marginBottom: spacing.md,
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
    textAlign: 'center',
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
  captionMetricGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  captionColorDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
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
  legendPrimarySwatchWrap: {
    width: 16,
    height: 8,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  legendLineSwatch: {
    width: 16,
    height: 2.5,
    borderRadius: 2,
  },
  legendDotOnLine: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendDashedWrap: {
    width: 16,
    height: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  legendDashPiece: {
    width: 6,
    height: 2,
    borderRadius: 1,
    opacity: 0.85,
  },
  singlePointHint: {
    textAlign: 'left',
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
    marginBottom: spacing.md,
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
  timelineActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timelineActionIconButton: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    ...continuousCurve,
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
