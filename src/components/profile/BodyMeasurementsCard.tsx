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
import { LineChart, type LineChartPoint } from '@/components/ui/LineChart';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  computeBodyWeightSevenDayTrend,
  MAX_MEASUREMENT_NOTE_LENGTH,
  validateBodyMeasurementInput,
  type BodyMeasurement,
  type ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';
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

export interface BodyMeasurementsCardProps {
  readonly measurements: readonly BodyMeasurement[];
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onPressAdd: () => void;
  readonly onDeleteMeasurement: (id: string) => void;
}

export interface BodyMeasurementSheetProps {
  readonly visible: boolean;
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly extraBottomPadding?: number;
  readonly onClose: () => void;
  readonly onSave: (value: ValidatedBodyMeasurementInput) => void;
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

function triggerNotificationHaptic(
  enabled: boolean,
  type: Haptics.NotificationFeedbackType,
): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.notificationAsync(type).catch(() => {});
}

function formatItalianShortDate(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = date.getDate();
  const month = ITALIAN_MONTHS_SHORT[date.getMonth()] ?? '';
  return `${day} ${month}`;
}

function formatNumericDayMonth(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

function formatSignedWeightDelta(deltaKg: number, unit: WeightUnit): string {
  const converted = unit === 'lb' ? kgToLb(deltaKg, 1) : roundClean(deltaKg, 1);
  if (converted === 0) {
    return 'Stabile';
  }
  const sign = converted > 0 ? '+' : '';
  return `${sign}${String(converted)} ${unit}`;
}

function formatCircumferenceSummary(item: BodyMeasurement): string | null {
  const parts: string[] = [];
  if (item.waistCm !== null) {
    parts.push(`Vita ${roundClean(item.waistCm, 1)} cm`);
  }
  if (item.chestCm !== null) {
    parts.push(`Petto ${roundClean(item.chestCm, 1)} cm`);
  }
  if (item.armCm !== null) {
    parts.push(`Braccio ${roundClean(item.armCm, 1)} cm`);
  }
  if (item.thighCm !== null) {
    parts.push(`Coscia ${roundClean(item.thighCm, 1)} cm`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function BodyMeasurementsCard({
  measurements,
  weightUnit,
  hapticsEnabled,
  onPressAdd,
  onDeleteMeasurement,
}: BodyMeasurementsCardProps) {
  const { theme } = useAppTheme();
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<
    string | null
  >(null);
  const trend = computeBodyWeightSevenDayTrend(measurements);

  const chronologicalMeasurements = [...measurements]
    .sort((a, b) => a.recordedAtMs - b.recordedAtMs)
    .slice(-12);

  const weightLinePoints: LineChartPoint[] = chronologicalMeasurements.map(
    (item) => {
      const displayValue =
        weightUnit === 'lb'
          ? kgToLb(item.weightKg, 1)
          : roundClean(item.weightKg, 1);
      const weightLabel = formatWeight(item.weightKg, weightUnit, 1);
      const shortDate = formatNumericDayMonth(item.recordedAtMs);
      return {
        id: item.id,
        value: displayValue,
        xLabel: shortDate,
        valueLabel: weightLabel,
        accessibilityLabel: `${formatItalianShortDate(item.recordedAtMs)}: ${weightLabel}`,
      };
    },
  );

  const activeWeightMeasurement =
    (selectedMeasurementId
      ? chronologicalMeasurements.find((m) => m.id === selectedMeasurementId)
      : undefined) ??
    chronologicalMeasurements[chronologicalMeasurements.length - 1] ??
    null;

  const circumferenceEntries: { label: string; valueCm: number }[] = [];
  if (trend.latestCircumferences.waistCm !== null) {
    circumferenceEntries.push({
      label: 'VITA',
      valueCm: trend.latestCircumferences.waistCm,
    });
  }
  if (trend.latestCircumferences.chestCm !== null) {
    circumferenceEntries.push({
      label: 'PETTO',
      valueCm: trend.latestCircumferences.chestCm,
    });
  }
  if (trend.latestCircumferences.armCm !== null) {
    circumferenceEntries.push({
      label: 'BRACCIO',
      valueCm: trend.latestCircumferences.armCm,
    });
  }
  if (trend.latestCircumferences.thighCm !== null) {
    circumferenceEntries.push({
      label: 'COSCIA',
      valueCm: trend.latestCircumferences.thighCm,
    });
  }

  const recentEntries = measurements.slice(0, 5);

  const confirmDelete = (item: BodyMeasurement) => {
    triggerLightHaptic(hapticsEnabled);
    Alert.alert(
      'Elimina misurazione',
      `Vuoi eliminare la registrazione del ${formatItalianShortDate(item.recordedAtMs)} (${formatWeight(item.weightKg, weightUnit, 1)})?`,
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

  const deltaColor =
    trend.deltaKg === null || trend.deltaKg === 0
      ? theme.text.secondary
      : trend.deltaKg > 0
        ? theme.accent.pr
        : theme.accent.positive;

  return (
    <SurfaceCard>
      <View style={styles.headerRow}>
        <View style={styles.headerTextBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            COMPOSIZIONE CORPOREA
          </Text>
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Misurazioni Corporee
          </Text>
        </View>

        <Pressable
          onPress={() => {
            triggerLightHaptic(hapticsEnabled);
            onPressAdd();
          }}
          accessibilityRole="button"
          accessibilityLabel="Registra nuova misurazione corporea"
          style={({ pressed }) => [
            styles.addButton,
            {
              backgroundColor: theme.button.primaryBg,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <AppSymbol
            name="plus"
            size={14}
            color={theme.button.primaryText}
            weight="bold"
          />
          <Text
            style={[
              typography.caption,
              styles.addButtonLabel,
              { color: theme.button.primaryText },
            ]}
          >
            Registra
          </Text>
        </Pressable>
      </View>

      {measurements.length === 0 ? (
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
            Nessuna misurazione registrata
          </Text>
          <Text
            style={[
              typography.caption,
              styles.emptySubtitle,
              { color: theme.text.secondary },
            ]}
          >
            Registra peso corporeo e circonferenze per monitorare la media
            mobile a 7 giorni.
          </Text>
        </View>
      ) : (
        <View style={styles.contentStack}>
          {/* KPI Peso attuale + Media mobile 7 giorni */}
          <View style={styles.kpiGrid}>
            <View style={[styles.kpiCell, subtleBoxStyle]}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ULTIMO PESO
              </Text>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {trend.latestWeightKg !== null
                  ? formatWeight(trend.latestWeightKg, weightUnit, 1)
                  : '—'}
              </MonoText>
              <Text style={[typography.caption, { color: theme.text.muted }]}>
                {trend.latestRecordedAtMs !== null
                  ? formatItalianShortDate(trend.latestRecordedAtMs)
                  : '—'}
              </Text>
            </View>

            <View style={[styles.kpiCell, subtleBoxStyle]}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                MEDIA 7 GIORNI
              </Text>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {trend.rolling7dAvgKg !== null
                  ? formatWeight(trend.rolling7dAvgKg, weightUnit, 1)
                  : '—'}
              </MonoText>
              <MonoText variant="micro" color={deltaColor} numberOfLines={1}>
                {trend.deltaKg !== null
                  ? `${formatSignedWeightDelta(trend.deltaKg, weightUnit)} vs 7g prec.`
                  : `${trend.currentWindowCount} ${trend.currentWindowCount === 1 ? 'pesata' : 'pesate'} (7g)`}
              </MonoText>
            </View>
          </View>

          {/* Grafico a linee andamento peso corporeo */}
          <View style={styles.chartSection}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              ANDAMENTO PESO CORPOREO
            </Text>
            <View style={[styles.chartContainer, subtleBoxStyle]}>
              {activeWeightMeasurement ? (
                <View style={styles.chartCaptionRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {formatItalianShortDate(
                      activeWeightMeasurement.recordedAtMs,
                    )}
                  </Text>
                  <MonoText variant="caption" color={theme.text.primary}>
                    {formatWeight(
                      activeWeightMeasurement.weightKg,
                      weightUnit,
                      1,
                    )}
                  </MonoText>
                </View>
              ) : null}

              <LineChart
                points={weightLinePoints}
                height={128}
                lineColor={theme.brand.primary}
                formatYLabel={(val) =>
                  `${String(roundClean(val, 1))} ${weightUnit}`
                }
                selectedPointId={activeWeightMeasurement?.id ?? null}
                onSelectPoint={(pt) => {
                  triggerLightHaptic(hapticsEnabled);
                  setSelectedMeasurementId(pt.id);
                }}
              />
            </View>
          </View>

          {/* Ultime circonferenze registrate (se presenti) */}
          {circumferenceEntries.length > 0 ? (
            <View style={styles.circumferencesSection}>
              <Text
                style={[typography.micro, { color: theme.text.secondary }]}
              >
                ULTIME CIRCONFERENZE
              </Text>
              <View style={styles.circumferenceGrid}>
                {circumferenceEntries.map((item) => (
                  <View
                    key={item.label}
                    style={[styles.circumferenceChip, subtleBoxStyle]}
                  >
                    <Text
                      style={[
                        typography.micro,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {item.label}
                    </Text>
                    <MonoText variant="body" color={theme.text.primary}>
                      {`${roundClean(item.valueCm, 1)} cm`}
                    </MonoText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Elenco compatto delle ultime voci */}
          <View style={styles.recentSection}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              ULTIME REGISTRAZIONI
            </Text>
            <View style={[styles.recentList, subtleBoxStyle]}>
              {recentEntries.map((item, idx) => {
                const circSummary = formatCircumferenceSummary(item);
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
                        <MonoText variant="body" color={theme.text.primary}>
                          {formatWeight(item.weightKg, weightUnit, 1)}
                        </MonoText>
                        <Text
                          style={[
                            typography.caption,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {formatItalianShortDate(item.recordedAtMs)}
                        </Text>
                      </View>
                      {circSummary ? (
                        <Text
                          numberOfLines={1}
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

                    <Pressable
                      onPress={() => confirmDelete(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Elimina misurazione del ${formatItalianShortDate(item.recordedAtMs)}`}
                      style={({ pressed }) => [
                        styles.deleteButton,
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <AppSymbol
                        name="trash"
                        size={16}
                        color={theme.accent.danger}
                        weight="medium"
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </SurfaceCard>
  );
}

/**
 * In-tree opaque bottom sheet (#121214 in obsidian, #FFFFFF in highContrast)
 * with grabber + header-only swipe-down, sanitized decimal-pad fields,
 * blocking validation, and Italian "Fatto" confirmation action.
 */
function BodyMeasurementSheetContent({
  weightUnit,
  hapticsEnabled,
  extraBottomPadding = 0,
  onClose,
  onSave,
}: Omit<BodyMeasurementSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [weightText, setWeightText] = useState('');
  const [waistText, setWaistText] = useState('');
  const [chestText, setChestText] = useState('');
  const [armText, setArmText] = useState('');
  const [thighText, setThighText] = useState('');
  const [noteText, setNoteText] = useState('');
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

  const handleClose = () => {
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleConfirm = () => {
    const validation = validateBodyMeasurementInput({
      weightInput: weightText,
      weightUnit,
      waistCmInput: waistText,
      chestCmInput: chestText,
      armCmInput: armText,
      thighCmInput: thighText,
      note: noteText,
    });

    if (!validation.ok) {
      setErrorMessage(validation.error);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Error,
      );
      return;
    }

    setErrorMessage(null);
    triggerNotificationHaptic(
      hapticsEnabled,
      Haptics.NotificationFeedbackType.Success,
    );
    onSave(validation.value);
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
          accessibilityLabel="Chiudi scheda nuova misurazione"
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
              {/* Fascia superiore (grabber + header): area di swipe-down dedicata */}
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
                        Nuova misurazione
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Peso in {weightUnit} · circonferenze opzionali in cm
                      </Text>
                    </View>

                    <Pressable
                      onPress={handleConfirm}
                      accessibilityRole="button"
                      accessibilityLabel="Salva misurazione corporea"
                      style={({ pressed }) => [
                        styles.doneButton,
                        {
                          backgroundColor: theme.button.primaryBg,
                          opacity: pressed ? 0.82 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.doneLabel,
                          { color: theme.button.primaryText },
                        ]}
                      >
                        Fatto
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

                {/* Peso corporeo obbligatorio */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    PESO CORPOREO ({weightUnit.toUpperCase()}) *
                  </Text>
                  <TextInput
                    value={weightText}
                    onChangeText={(text) => {
                      setWeightText(
                        sanitizeDecimalInput(text, { maxDecimals: 1 }),
                      );
                      if (errorMessage) {
                        setErrorMessage(null);
                      }
                    }}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    placeholder={weightUnit === 'lb' ? 'Es. 165,0' : 'Es. 75,0'}
                    placeholderTextColor={theme.text.muted}
                    accessibilityLabel={`Peso corporeo in ${weightUnit}`}
                    style={[styles.numericInput, inputSurfaceStyle]}
                  />
                </View>

                {/* Circonferenze opzionali in cm */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    CIRCONFERENZE OPZIONALI (CM)
                  </Text>
                  <View style={styles.twoColGrid}>
                    <View style={styles.halfField}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Vita
                      </Text>
                      <TextInput
                        value={waistText}
                        onChangeText={(text) => {
                          setWaistText(
                            sanitizeDecimalInput(text, { maxDecimals: 1 }),
                          );
                          if (errorMessage) {
                            setErrorMessage(null);
                          }
                        }}
                        keyboardType="decimal-pad"
                        returnKeyType="done"
                        placeholder="80,0"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Circonferenza vita in centimetri"
                        style={[styles.numericInput, inputSurfaceStyle]}
                      />
                    </View>

                    <View style={styles.halfField}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Petto
                      </Text>
                      <TextInput
                        value={chestText}
                        onChangeText={(text) => {
                          setChestText(
                            sanitizeDecimalInput(text, { maxDecimals: 1 }),
                          );
                          if (errorMessage) {
                            setErrorMessage(null);
                          }
                        }}
                        keyboardType="decimal-pad"
                        returnKeyType="done"
                        placeholder="100,0"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Circonferenza petto in centimetri"
                        style={[styles.numericInput, inputSurfaceStyle]}
                      />
                    </View>

                    <View style={styles.halfField}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Braccio
                      </Text>
                      <TextInput
                        value={armText}
                        onChangeText={(text) => {
                          setArmText(
                            sanitizeDecimalInput(text, { maxDecimals: 1 }),
                          );
                          if (errorMessage) {
                            setErrorMessage(null);
                          }
                        }}
                        keyboardType="decimal-pad"
                        returnKeyType="done"
                        placeholder="36,5"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Circonferenza braccio in centimetri"
                        style={[styles.numericInput, inputSurfaceStyle]}
                      />
                    </View>

                    <View style={styles.halfField}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Coscia
                      </Text>
                      <TextInput
                        value={thighText}
                        onChangeText={(text) => {
                          setThighText(
                            sanitizeDecimalInput(text, { maxDecimals: 1 }),
                          );
                          if (errorMessage) {
                            setErrorMessage(null);
                          }
                        }}
                        keyboardType="decimal-pad"
                        returnKeyType="done"
                        placeholder="58,0"
                        placeholderTextColor={theme.text.muted}
                        accessibilityLabel="Circonferenza coscia in centimetri"
                        style={[styles.numericInput, inputSurfaceStyle]}
                      />
                    </View>
                  </View>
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
  extraBottomPadding = 0,
  onClose,
  onSave,
}: BodyMeasurementSheetProps) {
  return (
    <RootSheetPortal visible={visible} onRequestClose={onClose}>
      {visible ? (
        <BodyMeasurementSheetContent
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          extraBottomPadding={extraBottomPadding}
          onClose={onClose}
          onSave={onSave}
        />
      ) : null}
    </RootSheetPortal>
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
  kpiGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  kpiCell: {
    flex: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 4,
  },
  chartSection: {
    gap: spacing.xs,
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
  circumferencesSection: {
    gap: spacing.xs,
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
    paddingVertical: spacing.sm,
    gap: 2,
  },
  recentSection: {
    gap: spacing.xs,
  },
  recentList: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  recentRow: {
    minHeight: touchTargets.sessionControl + 6,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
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
  deleteButton: {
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
    minWidth: 68,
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
    maxHeight: 420,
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
