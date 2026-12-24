import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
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
import {
  LineChart,
  type LineChartPoint,
  type LineChartSecondaryPoint,
} from '@/components/ui/LineChart';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  MAX_MEASUREMENT_NOTE_LENGTH,
  validateBodyMeasurementInput,
  type BodyMeasurement,
  type ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';
import {
  BODY_WEIGHT_PERIOD_OPTIONS,
  computeAdaptiveBodyMetrics,
  computeBodyWeightChartSeries,
  hasValidBodyMeasurementDraft,
  isSameLocalCalendarDay,
  shiftMeasurementDateByDays,
  type BodyWeightPeriod,
} from '@/domain/bodyMetrics';
import {
  formatWeight,
  kgToLb,
  roundClean,
  type WeightUnit,
} from '@/domain/units';
import { sanitizeDecimalInput } from '@/domain/validation';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface OpenAddMeasurementOptions {
  readonly expandCircumferences?: boolean;
}

export interface BodyMeasurementsCardProps {
  readonly measurements: readonly BodyMeasurement[];
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly referenceNowMs?: number;
  readonly onPressAdd: (options?: OpenAddMeasurementOptions) => void;
  readonly onEditMeasurement: (measurement: BodyMeasurement) => void;
  readonly onDeleteMeasurement: (id: string) => void;
}

export interface BodyMeasurementSheetProps {
  readonly visible: boolean;
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly initialMeasurement?: BodyMeasurement | null;
  readonly initialCircumferencesExpanded?: boolean;
  readonly extraBottomPadding?: number;
  readonly onClose: () => void;
  readonly onSave: (
    value: ValidatedBodyMeasurementInput,
    existingId?: string,
  ) => void;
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

function triggerNotificationHaptic(
  enabled: boolean,
  type: Haptics.NotificationFeedbackType,
): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.notificationAsync(type).catch(() => {});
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

function formatSignedMetricDelta(delta: number, unit: 'cm' | '%'): string {
  const rounded = roundClean(delta, 1);
  if (rounded === 0) {
    return unit === '%' ? '0%' : '0 cm';
  }
  const sign = rounded > 0 ? '+' : '';
  const formatted = `${sign}${String(rounded).replace('.', ',')}`;
  return unit === '%' ? `${formatted}%` : `${formatted} cm`;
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

function formatDatePickerLabel(timestampMs: number, nowMs: number): string {
  const date = new Date(timestampMs);
  const day = date.getDate();
  const month = ITALIAN_MONTHS_SHORT[date.getMonth()] ?? '';
  const year = date.getFullYear();
  const formatted = `${day} ${month} ${year}`;

  if (isSameLocalCalendarDay(timestampMs, nowMs)) {
    return `Oggi · ${day} ${month}`;
  }
  const yesterdayMs = shiftMeasurementDateByDays(nowMs, -1, nowMs);
  if (isSameLocalCalendarDay(timestampMs, yesterdayMs)) {
    return `Ieri · ${day} ${month}`;
  }
  return formatted;
}

function formatNumericDayMonth(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

function formatCircumferenceSummary(item: BodyMeasurement): string | null {
  const parts: string[] = [];
  if (item.bodyFatPct !== null && item.bodyFatPct !== undefined) {
    parts.push(`MG ${formatItalianNumber(item.bodyFatPct, 1)}%`);
  }
  if (item.waistCm !== null) {
    parts.push(`Vita ${formatItalianNumber(item.waistCm, 1)} cm`);
  }
  if (item.chestCm !== null) {
    parts.push(`Petto ${formatItalianNumber(item.chestCm, 1)} cm`);
  }
  if (item.shouldersCm !== null && item.shouldersCm !== undefined) {
    parts.push(`Spalle ${formatItalianNumber(item.shouldersCm, 1)} cm`);
  }
  if (item.hipsCm !== null && item.hipsCm !== undefined) {
    parts.push(`Fianchi ${formatItalianNumber(item.hipsCm, 1)} cm`);
  }
  if (item.armCm !== null) {
    parts.push(`Braccio ${formatItalianNumber(item.armCm, 1)} cm`);
  }
  if (item.thighCm !== null) {
    parts.push(`Coscia ${formatItalianNumber(item.thighCm, 1)} cm`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function toEditableDecimalString(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return String(roundClean(value, 1)).replace('.', ',');
}

function hasAnyOptionalMetrics(item: BodyMeasurement | null | undefined): boolean {
  if (!item) {
    return false;
  }
  return (
    (item.bodyFatPct !== null && item.bodyFatPct !== undefined) ||
    item.waistCm !== null ||
    item.chestCm !== null ||
    (item.shouldersCm !== null && item.shouldersCm !== undefined) ||
    (item.hipsCm !== null && item.hipsCm !== undefined) ||
    item.armCm !== null ||
    item.thighCm !== null
  );
}

export function BodyMeasurementsCard({
  measurements,
  weightUnit,
  hapticsEnabled,
  referenceNowMs,
  onPressAdd,
  onEditMeasurement,
  onDeleteMeasurement,
}: BodyMeasurementsCardProps) {
  const { theme } = useAppTheme();
  const [period, setPeriod] = useState<BodyWeightPeriod>('3m');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [fallbackNowMs] = useState<number>(() => Date.now());

  const effectiveNowMs = referenceNowMs ?? fallbackNowMs;
  const weightSeries = computeBodyWeightChartSeries({
    measurements,
    period,
    weightUnit,
    nowMs: effectiveNowMs,
  });

  const adaptiveMetrics = computeAdaptiveBodyMetrics(measurements);
  const recentEntries = measurements.slice(0, 6);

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

  const confirmDelete = (item: BodyMeasurement) => {
    triggerLightHaptic(hapticsEnabled);
    const valueDesc =
      item.weightKg !== null
        ? formatWeight(item.weightKg, weightUnit, 1)
        : formatCircumferenceSummary(item) ?? 'misurazione';
    Alert.alert(
      'Elimina misurazione',
      `Vuoi eliminare la registrazione del ${formatItalianShortDate(item.recordedAtMs, effectiveNowMs)} (${valueDesc})?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => onDeleteMeasurement(item.id),
        },
      ],
    );
  };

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
              onPressAdd({ expandCircumferences: false });
            }}
            accessibilityRole="button"
            accessibilityLabel="Registra nuova misurazione corporea"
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
              Registra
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
              Registra il peso corporeo per visualizzare le pesate giornaliere e
              la curva media mobile a 7 giorni.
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
                  style={[typography.microSubtle, { color: theme.text.muted }]}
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
                  style={[typography.microSubtle, { color: theme.text.muted }]}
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
                  style={[typography.microSubtle, { color: theme.text.muted }]}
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
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              DISTRETTI TRACCIATI
            </Text>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Circonferenze & Massa Grassa
            </Text>
          </View>

          <Pressable
            onPress={() => {
              triggerLightHaptic(hapticsEnabled);
              onPressAdd({ expandCircumferences: true });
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
                onPressAdd({ expandCircumferences: true });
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
                      style={[typography.micro, { color: theme.text.secondary }]}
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
                        : `${formatItalianNumber(metric.latestValue, 1)} cm`}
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

      {/* 3. Storico Recente con Modifica & Eliminazione */}
      {recentEntries.length > 0 ? (
        <SurfaceCard>
          <View style={styles.recentHeader}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              STORICO RECENTE
            </Text>
            <MonoText variant="micro" color={theme.text.muted}>
              {`${measurements.length} ${measurements.length === 1 ? 'voce' : 'voci'}`}
            </MonoText>
          </View>

          <View style={[styles.recentList, subtleBoxStyle]}>
            {recentEntries.map((item, idx) => {
              const circSummary = formatCircumferenceSummary(item);
              const dateLabel = formatItalianShortDate(
                item.recordedAtMs,
                effectiveNowMs,
              );
              return (
                <View
                  key={item.id}
                  style={[
                    styles.recentRow,
                    idx < recentEntries.length - 1 && {
                      borderBottomWidth: theme.surface.borderWidth,
                      borderBottomColor: theme.surface.border,
                    },
                  ]}
                >
                  <View style={styles.recentRowText}>
                    <View style={styles.recentRowTop}>
                      {item.weightKg !== null ? (
                        <MonoText variant="body" color={theme.text.primary}>
                          {formatItalianWeight(item.weightKg, weightUnit)}
                        </MonoText>
                      ) : (
                        <Text
                          style={[
                            typography.body,
                            styles.weightlessTitle,
                            { color: theme.text.primary },
                          ]}
                        >
                          Circonferenze
                        </Text>
                      )}
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {dateLabel}
                      </Text>
                    </View>
                    {circSummary ? (
                      <Text
                        numberOfLines={2}
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {circSummary}
                      </Text>
                    ) : null}
                    {item.note ? (
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          { color: theme.text.muted },
                        ]}
                      >
                        {item.note}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.recentActions}>
                    <Pressable
                      onPress={() => {
                        triggerLightHaptic(hapticsEnabled);
                        onEditMeasurement(item);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Modifica misurazione del ${dateLabel}`}
                      style={({ pressed }) => [
                        styles.rowIconAction,
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <AppSymbol
                        name="pencil"
                        size={15}
                        color={theme.brand.primary}
                        weight="semibold"
                      />
                    </Pressable>

                    <Pressable
                      onPress={() => confirmDelete(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Elimina misurazione del ${dateLabel}`}
                      style={({ pressed }) => [
                        styles.rowIconAction,
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <AppSymbol
                        name="trash"
                        size={15}
                        color={theme.accent.danger}
                        weight="medium"
                      />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </SurfaceCard>
      ) : null}
    </View>
  );
}

/**
 * Opaque bottom sheet anchored flush to bottom via RootSheetPortal:
 * - Single grabber + header-only swipe-down
 * - Retroactive Date selector (default today, clamped to today)
 * - Optional Weight input (can save circumference-only or body-fat-only)
 * - Collapsible Circumferences & Body Fat accordion (collapsed by default)
 * - Cobalt Blue "Salva" button enabled as soon as at least 1 valid numeric field is entered
 */
function BodyMeasurementSheetContent({
  weightUnit,
  hapticsEnabled,
  initialMeasurement = null,
  initialCircumferencesExpanded = false,
  extraBottomPadding = 0,
  onClose,
  onSave,
}: Omit<BodyMeasurementSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const [nowAnchorMs] = useState<number>(() => Date.now());
  const isEditing = initialMeasurement !== null;

  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [recordedAtMs, setRecordedAtMs] = useState<number>(
    () => initialMeasurement?.recordedAtMs ?? nowAnchorMs,
  );
  const [weightText, setWeightText] = useState<string>(() => {
    if (initialMeasurement?.weightKg == null) {
      return '';
    }
    const converted =
      weightUnit === 'lb'
        ? kgToLb(initialMeasurement.weightKg, 1)
        : roundClean(initialMeasurement.weightKg, 1);
    return String(converted).replace('.', ',');
  });
  const [bodyFatText, setBodyFatText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.bodyFatPct),
  );
  const [waistText, setWaistText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.waistCm),
  );
  const [chestText, setChestText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.chestCm),
  );
  const [shouldersText, setShouldersText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.shouldersCm),
  );
  const [hipsText, setHipsText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.hipsCm),
  );
  const [armText, setArmText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.armCm),
  );
  const [thighText, setThighText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.thighCm),
  );
  const [noteText, setNoteText] = useState<string>(
    () => initialMeasurement?.note ?? '',
  );
  const [circumferencesExpanded, setCircumferencesExpanded] = useState<boolean>(
    () =>
      initialCircumferencesExpanded || hasAnyOptionalMetrics(initialMeasurement),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const translateY = useSharedValue(0);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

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

  const draftInput = {
    weightInput: weightText,
    weightUnit,
    bodyFatPctInput: bodyFatText,
    waistCmInput: waistText,
    chestCmInput: chestText,
    shouldersCmInput: shouldersText,
    hipsCmInput: hipsText,
    armCmInput: armText,
    thighCmInput: thighText,
    note: noteText,
    recordedAtMs,
  };

  const canSave = hasValidBodyMeasurementDraft(draftInput);
  const isTodaySelected = isSameLocalCalendarDay(recordedAtMs, nowAnchorMs);
  const yesterdayMs = shiftMeasurementDateByDays(nowAnchorMs, -1, nowAnchorMs);
  const isYesterdaySelected = isSameLocalCalendarDay(recordedAtMs, yesterdayMs);
  const sevenDaysAgoMs = shiftMeasurementDateByDays(
    nowAnchorMs,
    -7,
    nowAnchorMs,
  );
  const isSevenDaysAgoSelected = isSameLocalCalendarDay(
    recordedAtMs,
    sevenDaysAgoMs,
  );

  const filledOptionalCount = [
    bodyFatText,
    waistText,
    chestText,
    shouldersText,
    hipsText,
    armText,
    thighText,
  ].filter((val) => val.trim().length > 0).length;

  const handleClose = () => {
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleShiftDate = (deltaDays: number) => {
    triggerSelectionHaptic(hapticsEnabled);
    setRecordedAtMs((prev) =>
      shiftMeasurementDateByDays(prev, deltaDays, nowAnchorMs),
    );
  };

  const handleConfirm = () => {
    const validation = validateBodyMeasurementInput(draftInput);

    if (!validation.ok) {
      setErrorMessage(validation.error);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Error,
      );
      return;
    }

    setErrorMessage(null);
    Keyboard.dismiss();
    triggerNotificationHaptic(
      hapticsEnabled,
      Haptics.NotificationFeedbackType.Success,
    );
    onSave(validation.value, initialMeasurement?.id);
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

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding =
    (keyboardVisible ? 12 : Math.max(insets.bottom, 12)) + extraBottomPadding;
  const inputSurfaceStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
    color: theme.text.primary,
  };

  const makeDecimalHandler =
    (setter: (value: string) => void) => (text: string) => {
      setter(sanitizeDecimalInput(text, { maxDecimals: 1 }));
      if (errorMessage) {
        setErrorMessage(null);
      }
    };

  return (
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
          accessibilityLabel="Chiudi scheda misurazione"
        />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}
        pointerEvents="box-none"
      >
        <Animated.View
          entering={
            reduceMotion
              ? undefined
              : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
          }
          exiting={reduceMotion ? undefined : SlideOutDown.duration(180)}
          style={styles.sheetPositioner}
        >
          <Animated.View style={[styles.sheetAnimatedWrap, sheetDragStyle]}>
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
                },
              ]}
            >
              {/* Fascia superiore (1 solo grabber + header): area di swipe-down dedicata */}
              <GestureDetector gesture={topPanGesture}>
                <View
                  collapsable={false}
                  style={[styles.dragHeaderArea, { backgroundColor: sheetBg }]}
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
                      styles.toolbar,
                      {
                        borderBottomWidth: theme.surface.borderWidth,
                        borderBottomColor: theme.surface.border,
                      },
                    ]}
                  >
                    <View style={styles.toolbarTitleStack}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.h2,
                          styles.toolbarTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        {isEditing
                          ? 'Modifica misurazione'
                          : 'Nuova misurazione'}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Inserisci peso, massa grassa o circonferenze
                      </Text>
                    </View>

                    <Pressable
                      onPress={handleConfirm}
                      disabled={!canSave}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !canSave }}
                      accessibilityLabel="Salva misurazione corporea"
                      style={({ pressed }) => [
                        styles.doneButton,
                        {
                          backgroundColor: theme.brand.primary,
                          opacity: !canSave ? 0.38 : pressed ? 0.82 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.doneLabel,
                          { color: theme.brand.onPrimary },
                        ]}
                      >
                        Salva
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </GestureDetector>

              <ScrollView
                bounces={false}
                alwaysBounceVertical={false}
                overScrollMode="never"
                style={styles.formScroll}
                contentContainerStyle={[
                  styles.formContent,
                  {
                    paddingBottom: bottomPadding,
                  },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {errorMessage ? (
                  <View
                    style={[
                      styles.errorBanner,
                      {
                        borderColor: theme.accent.danger,
                        backgroundColor: theme.surface.cardSubtle,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="exclamationmark.triangle.fill"
                      size={16}
                      color={theme.accent.danger}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.errorText,
                        { color: theme.accent.danger },
                      ]}
                    >
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                {/* Selettore Data (compatto con stepper giorno e preset rapidi) */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    DATA RILEVAZIONE
                  </Text>

                  <View
                    style={[
                      styles.dateStepperRow,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => handleShiftDate(-1)}
                      accessibilityRole="button"
                      accessibilityLabel="Giorno precedente"
                      style={({ pressed }) => [
                        styles.dateStepButton,
                        { opacity: pressed ? 0.65 : 1 },
                      ]}
                    >
                      <AppSymbol
                        name="chevron.left"
                        size={15}
                        color={theme.text.primary}
                        weight="semibold"
                      />
                    </Pressable>

                    <View style={styles.dateReadout}>
                      <AppSymbol
                        name="calendar"
                        size={14}
                        color={theme.brand.primary}
                        weight="semibold"
                      />
                      <MonoText variant="body" color={theme.text.primary}>
                        {formatDatePickerLabel(recordedAtMs, nowAnchorMs)}
                      </MonoText>
                    </View>

                    <Pressable
                      onPress={() => handleShiftDate(1)}
                      disabled={isTodaySelected}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: isTodaySelected }}
                      accessibilityLabel="Giorno successivo"
                      style={({ pressed }) => [
                        styles.dateStepButton,
                        {
                          opacity: isTodaySelected
                            ? 0.28
                            : pressed
                              ? 0.65
                              : 1,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="chevron.right"
                        size={15}
                        color={theme.text.primary}
                        weight="semibold"
                      />
                    </Pressable>
                  </View>

                  <View style={styles.datePresetRow}>
                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setRecordedAtMs(nowAnchorMs);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isTodaySelected }}
                      style={({ pressed }) => [
                        styles.datePresetChip,
                        {
                          backgroundColor: isTodaySelected
                            ? theme.brand.soft
                            : theme.surface.cardSubtle,
                          borderColor: isTodaySelected
                            ? theme.brand.border
                            : theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.micro,
                          {
                            color: isTodaySelected
                              ? theme.brand.primary
                              : theme.text.secondary,
                          },
                        ]}
                      >
                        Oggi
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setRecordedAtMs(yesterdayMs);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isYesterdaySelected }}
                      style={({ pressed }) => [
                        styles.datePresetChip,
                        {
                          backgroundColor: isYesterdaySelected
                            ? theme.brand.soft
                            : theme.surface.cardSubtle,
                          borderColor: isYesterdaySelected
                            ? theme.brand.border
                            : theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.micro,
                          {
                            color: isYesterdaySelected
                              ? theme.brand.primary
                              : theme.text.secondary,
                          },
                        ]}
                      >
                        Ieri
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setRecordedAtMs(sevenDaysAgoMs);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSevenDaysAgoSelected }}
                      style={({ pressed }) => [
                        styles.datePresetChip,
                        {
                          backgroundColor: isSevenDaysAgoSelected
                            ? theme.brand.soft
                            : theme.surface.cardSubtle,
                          borderColor: isSevenDaysAgoSelected
                            ? theme.brand.border
                            : theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText
                        variant="micro"
                        color={
                          isSevenDaysAgoSelected
                            ? theme.brand.primary
                            : theme.text.secondary
                        }
                      >
                        -7g
                      </MonoText>
                    </Pressable>
                  </View>
                </View>

                {/* Peso corporeo opzionale */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    PESO CORPOREO ({weightUnit.toUpperCase()}) · OPZIONALE
                  </Text>
                  <TextInput
                    value={weightText}
                    onChangeText={makeDecimalHandler(setWeightText)}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    placeholder={weightUnit === 'lb' ? 'Es. 165,0' : 'Es. 75,0'}
                    placeholderTextColor={theme.text.muted}
                    accessibilityLabel={`Peso corporeo in ${weightUnit} opzionale`}
                    style={[styles.numericInput, inputSurfaceStyle]}
                  />
                </View>

                {/* Accordion Circonferenze & Massa Grassa (collassato di default) */}
                <View
                  style={[
                    styles.accordionBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic(hapticsEnabled);
                      setCircumferencesExpanded((prev) => !prev);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: circumferencesExpanded }}
                    accessibilityLabel="Mostra o nascondi circonferenze opzionali"
                    style={({ pressed }) => [
                      styles.accordionHeader,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <View style={styles.accordionHeaderLeft}>
                      <AppSymbol
                        name="ruler"
                        size={15}
                        color={theme.brand.primary}
                        weight="semibold"
                      />
                      <Text
                        style={[
                          typography.body,
                          styles.accordionTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        Circonferenze (opzionali)
                      </Text>
                    </View>

                    <View style={styles.accordionHeaderRight}>
                      {filledOptionalCount > 0 ? (
                        <View
                          style={[
                            styles.filledBadge,
                            { backgroundColor: theme.brand.soft },
                          ]}
                        >
                          <MonoText variant="micro" color={theme.brand.primary}>
                            {filledOptionalCount}
                          </MonoText>
                        </View>
                      ) : null}
                      <AppSymbol
                        name={
                          circumferencesExpanded ? 'chevron.up' : 'chevron.down'
                        }
                        size={13}
                        color={theme.text.secondary}
                        weight="semibold"
                      />
                    </View>
                  </Pressable>

                  {circumferencesExpanded ? (
                    <View
                      style={[
                        styles.accordionBody,
                        {
                          borderTopWidth: theme.surface.borderWidth,
                          borderTopColor: theme.surface.border,
                        },
                      ]}
                    >
                      <View style={styles.twoColGrid}>
                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Massa grassa (%)
                          </Text>
                          <TextInput
                            value={bodyFatText}
                            onChangeText={makeDecimalHandler(setBodyFatText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="14,5"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Percentuale massa grassa"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Vita (cm)
                          </Text>
                          <TextInput
                            value={waistText}
                            onChangeText={makeDecimalHandler(setWaistText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="80,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza vita in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Petto (cm)
                          </Text>
                          <TextInput
                            value={chestText}
                            onChangeText={makeDecimalHandler(setChestText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="100,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza petto in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Spalle (cm)
                          </Text>
                          <TextInput
                            value={shouldersText}
                            onChangeText={makeDecimalHandler(setShouldersText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="118,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza spalle in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Fianchi (cm)
                          </Text>
                          <TextInput
                            value={hipsText}
                            onChangeText={makeDecimalHandler(setHipsText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="95,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza fianchi in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Braccio (cm)
                          </Text>
                          <TextInput
                            value={armText}
                            onChangeText={makeDecimalHandler(setArmText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="36,5"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza braccio in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Coscia (cm)
                          </Text>
                          <TextInput
                            value={thighText}
                            onChangeText={makeDecimalHandler(setThighText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="58,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza coscia in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>
                      </View>
                    </View>
                  ) : null}
                </View>

                {/* Nota breve */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    NOTA BREVE (OPZIONALE)
                  </Text>
                  <TextInput
                    value={noteText}
                    onChangeText={(text) => {
                      setNoteText(text);
                      if (errorMessage) {
                        setErrorMessage(null);
                      }
                    }}
                    maxLength={MAX_MEASUREMENT_NOTE_LENGTH}
                    returnKeyType="done"
                    placeholder="Es. peso mattutino a digiuno"
                    placeholderTextColor={theme.text.muted}
                    accessibilityLabel="Nota breve opzionale"
                    style={[styles.textInput, inputSurfaceStyle]}
                  />
                </View>
              </ScrollView>
            </View>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

export function BodyMeasurementSheet({
  visible,
  weightUnit,
  hapticsEnabled,
  initialMeasurement = null,
  initialCircumferencesExpanded = false,
  extraBottomPadding = 0,
  onClose,
  onSave,
}: BodyMeasurementSheetProps) {
  return (
    <RootSheetPortal visible={visible} onRequestClose={onClose}>
      {visible ? (
        <BodyMeasurementSheetContent
          key={initialMeasurement?.id ?? (initialCircumferencesExpanded ? 'new-circ' : 'new')}
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          initialMeasurement={initialMeasurement}
          initialCircumferencesExpanded={initialCircumferencesExpanded}
          extraBottomPadding={extraBottomPadding}
          onClose={onClose}
          onSave={onSave}
        />
      ) : null}
    </RootSheetPortal>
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
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  recentList: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  recentRow: {
    minHeight: touchTargets.sessionControl + 8,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  recentRowText: {
    flex: 1,
    gap: 2,
  },
  recentRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  weightlessTitle: {
    fontWeight: '600',
  },
  recentActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowIconAction: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // In-tree opaque sheet styles
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 65,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  keyboardAvoiding: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPositioner: {
    width: '100%',
    maxHeight: '88%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetAnimatedWrap: {
    width: '100%',
    maxHeight: '100%',
  },
  sheetSurface: {
    width: '100%',
    maxHeight: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
    ...continuousCurve,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 16,
  },
  dragHeaderArea: {
    minHeight: 76,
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
  toolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  toolbarTitleStack: {
    flex: 1,
    gap: 1,
  },
  toolbarTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  doneButton: {
    minHeight: touchTargets.min,
    minWidth: 74,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: {
    fontWeight: '700',
  },
  formScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 460,
  },
  formContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  dateStepperRow: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
  },
  dateStepButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateReadout: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  datePresetRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: 2,
  },
  datePresetChip: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  accordionHeader: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  accordionHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  accordionTitle: {
    fontWeight: '600',
  },
  accordionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  filledBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionBody: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  halfField: {
    width: '48.4%',
    flexGrow: 1,
    gap: 4,
  },
  numericInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  textInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
});
