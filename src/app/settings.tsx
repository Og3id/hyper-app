import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  InputAccessoryView,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import type { WheelPickerOption } from '@/components/ui/IOSWheelPicker';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
  PickerDrawer,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  getBarbellTareForUnit,
  getBarbellTarePresetsForUnit,
  getCatalogPlatesForUnit,
  getPlatesForUnit,
} from '@/domain/plates';
import {
  formatRestDurationCompact,
  formatWeightInputDisplay,
} from '@/domain/sessionTools';
import {
  formatWeight,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import {
  sanitizeDecimalInput,
  validateBodyWeightKg,
  validateMyoRepRestSec,
  validateRestSec,
} from '@/domain/validation';
import {
  exportBodyMeasurementsCsv,
  exportFullBackupJson,
  exportWorkoutsCsv,
  pickAndValidateBackupFile,
  restoreBackupPayload,
} from '@/services/backupService';
import { getCurrentEntitlement } from '@/services/entitlements';
import {
  cancelRestTimerNotification,
  requestTimerNotificationPermission,
  testTimerSound,
} from '@/services/timerFeedback';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import {
  useSettingsStore,
  type RestWarningThresholdSec,
} from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  getTrainingFocusLabel,
  TRAINING_FOCUS_OPTIONS,
} from '@/types/domain';

const WEEKLY_GOAL_DAY_OPTIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

const BODYWEIGHT_ACCESSORY_ID = 'hyper-settings-bodyweight-accessory';
const WORKING_REST_PRESETS_SEC: readonly number[] = [
  30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300,
];
const WARMUP_REST_PRESETS_SEC: readonly number[] = [
  0, 15, 30, 45, 60, 75, 90, 120, 150, 180,
];
const MYO_REP_REST_PRESETS_SEC: readonly number[] = [
  5, 10, 15, 20, 25, 30, 45, 60,
];
const WARNING_OPTIONS: readonly {
  readonly value: RestWarningThresholdSec;
  readonly label: string;
}[] = [
  { value: 0, label: 'Off' },
  { value: 3, label: '3s' },
  { value: 5, label: '5s' },
];

type ActivePickerKind = 'defaultRest' | 'warmupRest' | 'myoRest' | null;
type BusyDataAction =
  | 'exportJson'
  | 'exportWorkoutsCsv'
  | 'exportBodyCsv'
  | 'importJson'
  | null;

function buildRestOptions(
  presets: readonly number[],
  currentValue: number,
  allowOff: boolean,
): WheelPickerOption<number>[] {
  const safeCurrent = allowOff
    ? Math.max(0, Math.round(currentValue))
    : Math.max(5, Math.round(currentValue));
  const values = Array.from(new Set([...presets, safeCurrent])).sort(
    (a, b) => a - b,
  );
  return values.map((sec) => ({
    value: sec,
    label: sec === 0 ? 'Disattivato (Off)' : formatRestDurationCompact(sec),
  }));
}

function triggerHapticIfEnabled(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme, setMode } = useAppTheme();

  const settings = useSettingsStore((state) => state.settings);
  const setWeightUnit = useSettingsStore((state) => state.setWeightUnit);
  const setDistanceUnit = useSettingsStore((state) => state.setDistanceUnit);
  const setUserBodyWeightKg = useSettingsStore(
    (state) => state.setUserBodyWeightKg,
  );
  const setWeeklyWorkoutGoal = useSettingsStore(
    (state) => state.setWeeklyWorkoutGoal,
  );
  const setTrainingFocus = useSettingsStore(
    (state) => state.setTrainingFocus,
  );
  const setBarbellTareForUnit = useSettingsStore(
    (state) => state.setBarbellTareForUnit,
  );
  const toggleAvailablePlateForUnit = useSettingsStore(
    (state) => state.toggleAvailablePlateForUnit,
  );
  const setDefaultRestSec = useSettingsStore(
    (state) => state.setDefaultRestSec,
  );
  const setDefaultWarmupRestSec = useSettingsStore(
    (state) => state.setDefaultWarmupRestSec,
  );
  const setMyoRepRestSeconds = useSettingsStore(
    (state) => state.setMyoRepRestSeconds,
  );
  const setRestWarningSec = useSettingsStore(
    (state) => state.setRestWarningSec,
  );
  const setAutoStartRest = useSettingsStore((state) => state.setAutoStartRest);
  const setHapticsEnabled = useSettingsStore(
    (state) => state.setHapticsEnabled,
  );
  const setSoundEnabled = useSettingsStore((state) => state.setSoundEnabled);
  const setNotificationsEnabled = useSettingsStore(
    (state) => state.setNotificationsEnabled,
  );
  const setKeepAwakeEnabled = useSettingsStore(
    (state) => state.setKeepAwakeEnabled,
  );

  const showToast = useUiPreviewStore((state) => state.showToast);

  const [activePicker, setActivePicker] = useState<ActivePickerKind>(null);
  const [csvExportSheetOpen, setCsvExportSheetOpen] = useState(false);
  const [bodyWeightEditorOpen, setBodyWeightEditorOpen] = useState(false);
  const [bodyWeightInput, setBodyWeightInput] = useState('');
  const [bodyWeightError, setBodyWeightError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<BusyDataAction>(null);
  const [testingSound, setTestingSound] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const dataActionLockRef = useRef(false);
  const soundTestLockRef = useRef(false);
  const entitlement = getCurrentEntitlement();

  const closeLockRef = useRef(false);

  const handleClose = () => {
    Keyboard.dismiss();
    if (closeLockRef.current) {
      return;
    }
    closeLockRef.current = true;
    setTimeout(() => {
      closeLockRef.current = false;
    }, 600);
    triggerHapticIfEnabled(settings.haptics_enabled);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  };

  const handleSetDefaultRestSec = (value: number) => {
    const check = validateRestSec(value);
    if (check.ok) {
      setDefaultRestSec(check.value);
    }
  };

  const handleSetWarmupRestSec = (value: number) => {
    const check = validateRestSec(value);
    if (check.ok) {
      setDefaultWarmupRestSec(check.value);
    }
  };

  const handleSetMyoRepRestSeconds = (value: number) => {
    const check = validateMyoRepRestSec(value);
    if (check.ok) {
      setMyoRepRestSeconds(check.value);
    }
  };

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const motionSub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setReduceMotion(enabled),
    );

    return () => {
      mounted = false;
      motionSub.remove();
    };
  }, []);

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

  const bottomPadding = Math.max(insets.bottom, 12);

  const weightUnit: WeightUnit = settings.weight_unit;
  const distanceUnit: DistanceUnit = settings.distance_unit;
  const formattedBodyWeight =
    settings.user_bodyweight_kg !== null
      ? formatWeight(settings.user_bodyweight_kg, weightUnit, 1)
      : 'Non impostato';

  const activeBarbellTare = getBarbellTareForUnit(
    { kg: settings.barbell_tare_kg, lb: settings.barbell_tare_lb },
    weightUnit,
  );

  const activePlates = getPlatesForUnit(
    {
      kg: settings.available_plates_kg,
      lb: settings.available_plates_lb,
    },
    weightUnit,
  );

  const tarePresets = getBarbellTarePresetsForUnit(weightUnit).map((value) => ({
    value,
    label: `${value} ${weightUnit}`,
    a11yLabel:
      weightUnit === 'lb'
        ? `Tara bilanciere ${value} libbre`
        : `Tara bilanciere ${value} chilogrammi`,
  }));

  const formattedBarbellTare = `${String(activeBarbellTare).replace('.', ',')} ${weightUnit}`;

  const plateChips = Array.from(
    new Set([...getCatalogPlatesForUnit(weightUnit), ...activePlates]),
  )
    .sort((a, b) => b - a)
    .map((value) => ({
      displayLabel: String(value).replace('.', ','),
      value,
      a11yLabel: `Disco da ${String(value).replace('.', ',')} ${weightUnit}`,
    }));

  const activePlatesCount = plateChips.filter((chip) =>
    activePlates.some((p) => Math.abs(p - chip.value) < 0.015),
  ).length;

  const pageBg = theme.bg.canvas;
  const cardOverrideStyle = undefined;
  const secondaryTextColor = theme.text.secondary;
  const mutedTextColor = theme.text.muted;
  const dividerColor = theme.surface.divider;
  const subtleSurfaceBg = theme.surface.cardSubtle;
  const subtleSurfaceBorder = theme.surface.border;

  const openBodyWeightEditor = () => {
    triggerHapticIfEnabled(settings.haptics_enabled);
    const displayStr =
      settings.user_bodyweight_kg !== null
        ? formatWeightInputDisplay(settings.user_bodyweight_kg, weightUnit).replace(
            '.',
            ',',
          )
        : '';
    setBodyWeightInput(displayStr);
    setBodyWeightError(null);
    setBodyWeightEditorOpen(true);
  };

  const closeBodyWeightEditor = () => {
    Keyboard.dismiss();
    setBodyWeightEditorOpen(false);
    setBodyWeightError(null);
  };

  const handleSaveBodyWeight = () => {
    Keyboard.dismiss();
    const trimmed = bodyWeightInput.trim();
    if (trimmed.length === 0) {
      setUserBodyWeightKg(null);
      triggerHapticIfEnabled(settings.haptics_enabled);
      closeBodyWeightEditor();
      return;
    }

    const parsed = validateBodyWeightKg(trimmed, weightUnit);
    if (!parsed.ok) {
      setBodyWeightError(parsed.error);
      return;
    }

    setUserBodyWeightKg(parsed.value);
    triggerHapticIfEnabled(settings.haptics_enabled);
    closeBodyWeightEditor();
  };

  const handleClearBodyWeight = () => {
    Keyboard.dismiss();
    setUserBodyWeightKg(null);
    triggerHapticIfEnabled(settings.haptics_enabled);
    closeBodyWeightEditor();
  };

  const handleToggleNotifications = async (nextValue: boolean) => {
    if (!nextValue) {
      setNotificationsEnabled(false);
      void cancelRestTimerNotification();
      return;
    }

    const granted = await requestTimerNotificationPermission(true);
    if (!granted) {
      if (Platform.OS !== 'web') {
        Alert.alert(
          'Notifiche disattivate',
          'Per ricevere l’avviso di fine recupero a schermo bloccato, abilita le notifiche per HYPER nelle Impostazioni di sistema.',
        );
      }
      return;
    }

    setNotificationsEnabled(true);
  };

  const handleTestSound = async () => {
    if (soundTestLockRef.current) {
      return;
    }
    soundTestLockRef.current = true;
    setTestingSound(true);
    try {
      const played = await testTimerSound({
        audioDuckingEnabled: settings.audio_ducking_enabled,
        hapticsEnabled: settings.haptics_enabled,
      });
      if (!played && Platform.OS !== 'web') {
        showToast({
          title: 'Audio non disponibile',
          subtitle: 'Verifica il volume del dispositivo.',
          symbol: 'speaker.slash.fill',
          tone: 'neutral',
        });
      }
    } finally {
      soundTestLockRef.current = false;
      setTestingSound(false);
    }
  };

  const handleExportJson = async () => {
    if (dataActionLockRef.current) {
      return;
    }
    dataActionLockRef.current = true;
    setBusyAction('exportJson');
    triggerHapticIfEnabled(settings.haptics_enabled);

    try {
      const result = await exportFullBackupJson();
      showToast({
        title: 'Backup pronto',
        subtitle: `${result.fileName} · ${result.rowCount} sessioni`,
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile esportare il backup JSON.';
      Alert.alert('Errore esportazione', message);
    } finally {
      dataActionLockRef.current = false;
      setBusyAction(null);
    }
  };

  const handleOpenCsvExportSheet = () => {
    if (busyAction !== null) {
      return;
    }
    triggerHapticIfEnabled(settings.haptics_enabled);
    setCsvExportSheetOpen(true);
  };

  const handleCloseCsvExportSheet = () => {
    if (busyAction === 'exportWorkoutsCsv' || busyAction === 'exportBodyCsv') {
      return;
    }
    setCsvExportSheetOpen(false);
  };

  const handleExportWorkoutsCsv = async () => {
    if (dataActionLockRef.current) {
      return;
    }
    dataActionLockRef.current = true;
    setBusyAction('exportWorkoutsCsv');
    triggerHapticIfEnabled(settings.haptics_enabled);

    try {
      const result = await exportWorkoutsCsv(weightUnit);
      setCsvExportSheetOpen(false);
      showToast({
        title: 'Allenamenti CSV pronti',
        subtitle: `${result.fileName} · ${result.rowCount} serie`,
        symbol: 'tablecells',
        tone: 'positive',
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile esportare gli allenamenti in CSV.';
      Alert.alert('Errore esportazione CSV', message);
    } finally {
      dataActionLockRef.current = false;
      setBusyAction(null);
    }
  };

  const handleExportBodyMeasurementsCsv = async () => {
    if (dataActionLockRef.current) {
      return;
    }
    dataActionLockRef.current = true;
    setBusyAction('exportBodyCsv');
    triggerHapticIfEnabled(settings.haptics_enabled);

    try {
      const result = await exportBodyMeasurementsCsv(weightUnit);
      setCsvExportSheetOpen(false);
      showToast({
        title: 'Misurazioni CSV pronte',
        subtitle: `${result.fileName} · ${result.rowCount} rilevazioni`,
        symbol: 'scalemass',
        tone: 'positive',
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile esportare le misurazioni corporee in CSV.';
      Alert.alert('Errore esportazione CSV', message);
    } finally {
      dataActionLockRef.current = false;
      setBusyAction(null);
    }
  };

  const handleImportJson = async () => {
    if (dataActionLockRef.current) {
      return;
    }

    if (useActiveSessionStore.getState().session !== null) {
      Alert.alert(
        'Sessione attiva in corso',
        'Termina o scarta la sessione di allenamento in corso prima di ripristinare un backup.',
      );
      return;
    }

    dataActionLockRef.current = true;
    setBusyAction('importJson');
    triggerHapticIfEnabled(settings.haptics_enabled);

    try {
      const picked = await pickAndValidateBackupFile();
      if (picked.status === 'cancelled') {
        return;
      }
      if (picked.status === 'invalid') {
        Alert.alert('Backup non valido', picked.error);
        return;
      }

      const { payload, summary, fileName } = picked;
      Alert.alert(
        'Ripristinare questo backup?',
        `File: ${fileName}\n\nContenuto: ${summary.sessionsCount} sessioni, ${summary.routinesCount} sedute, ${summary.customExercisesCount} esercizi personalizzati.\n\nI dati correnti sul dispositivo verranno sovrascritti.`,
        [
          {
            text: 'Annulla',
            style: 'cancel',
          },
          {
            text: 'Ripristina',
            style: 'destructive',
            onPress: () => {
              try {
                restoreBackupPayload(payload);
                showToast({
                  title: 'Backup ripristinato',
                  subtitle: `${summary.sessionsCount} sessioni · ${summary.routinesCount} sedute`,
                  symbol: 'checkmark.circle.fill',
                  tone: 'positive',
                });
              } catch (restoreError) {
                const restoreMsg =
                  restoreError instanceof Error
                    ? restoreError.message
                    : 'Errore durante il ripristino del backup.';
                Alert.alert('Ripristino non riuscito', restoreMsg);
              }
            },
          },
        ],
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile aprire il selettore file.';
      Alert.alert('Errore importazione', message);
    } finally {
      dataActionLockRef.current = false;
      setBusyAction(null);
    }
  };

  const switchTrackColor = {
    false: theme.surface.cardSubtle,
    true: theme.brand.primary,
  };

  return (
    <ScreenBackground glowPlacement="none">
      <View style={[styles.screenRoot, { backgroundColor: pageBg }]}>
        {/* Sticky Header with Safe Area */}
        <View
          style={[
            styles.stickyHeader,
            {
              paddingTop: insets.top + spacing.sm,
              backgroundColor: pageBg,
              borderBottomColor: dividerColor,
              borderBottomWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerTextBlock}>
              <Text style={[typography.micro, { color: secondaryTextColor }]}>
                PREFERENZE
              </Text>
              <Text style={[typography.h1, { color: theme.text.primary }]}>
                Impostazioni
              </Text>
            </View>

            <IconButton
              icon="xmark"
              accessibilityLabel="Chiudi impostazioni"
              onPress={handleClose}
              variant="glass"
              size="md"
            />
          </View>
        </View>

        <ScrollView
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: spacing.md,
              paddingBottom: bottomPadding,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 2. Allenamento & Calcoli */}
          <SurfaceCard style={cardOverrideStyle}>
            <Text style={[typography.micro, { color: secondaryTextColor }]}>
              ALLENAMENTO & CALCOLI
            </Text>

            <View style={styles.sectionBody}>
              {/* Obiettivo settimanale (1-7 giorni) */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Obiettivo settimanale
                  </Text>
                  <MonoText variant="caption" color={secondaryTextColor}>
                    {`${settings.weekly_workout_goal} gg/sett`}
                  </MonoText>
                </View>
                <View style={styles.goalDaysRow}>
                  {WEEKLY_GOAL_DAY_OPTIONS.map((days) => {
                    const selected = settings.weekly_workout_goal === days;
                    return (
                      <Pressable
                        key={`goal-${days}`}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setWeeklyWorkoutGoal(days);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${days} giorni a settimana`}
                        style={({ pressed }) => [
                          styles.goalDayChip,
                          {
                            backgroundColor: selected
                              ? theme.brand.primary
                              : subtleSurfaceBg,
                            borderColor: selected
                              ? theme.brand.primary
                              : subtleSurfaceBorder,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed && !selected ? 0.72 : 1,
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            selected
                              ? theme.brand.onPrimary
                              : secondaryTextColor
                          }
                          style={styles.segmentLabelWeight}
                        >
                          {days}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Focus allenamento */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Focus allenamento
                  </Text>
                  <Text style={[typography.caption, { color: secondaryTextColor }]}>
                    {getTrainingFocusLabel(settings.training_focus)}
                  </Text>
                </View>
                <View style={styles.focusOptionsGrid}>
                  {TRAINING_FOCUS_OPTIONS.map((opt) => {
                    const selected = settings.training_focus === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setTrainingFocus(opt.key);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Focus ${opt.label}`}
                        style={({ pressed }) => [
                          styles.focusOptionPill,
                          {
                            backgroundColor: selected
                              ? theme.brand.primary
                              : subtleSurfaceBg,
                            borderColor: selected
                              ? theme.brand.primary
                              : subtleSurfaceBorder,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed && !selected ? 0.72 : 1,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.caption,
                            styles.segmentLabelWeight,
                            {
                              color: selected
                                ? theme.brand.onPrimary
                                : secondaryTextColor,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Peso corporeo */}
              <Pressable
                onPress={openBodyWeightEditor}
                accessibilityRole="button"
                accessibilityLabel="Modifica peso corporeo utente"
                style={({ pressed }) => [
                  styles.settingRow,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View style={styles.rowIconWrap}>
                  <View
                    style={[
                      styles.itemIcon,
                      { backgroundColor: subtleSurfaceBg },
                    ]}
                  >
                    <AppSymbol
                      name="figure.stand"
                      size={16}
                      color={theme.text.primary}
                      weight="semibold"
                    />
                  </View>
                </View>
                <View style={styles.rowTextBlock}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Peso corporeo
                  </Text>
                  <Text
                    style={[typography.caption, { color: secondaryTextColor }]}
                  >
                    Usato negli esercizi a corpo libero e assistiti
                  </Text>
                </View>
                <View style={styles.rowRightValue}>
                  <MonoText
                    variant="body"
                    color={
                      settings.user_bodyweight_kg !== null
                        ? theme.text.primary
                        : mutedTextColor
                    }
                  >
                    {formattedBodyWeight}
                  </MonoText>
                  <AppSymbol
                    name="chevron.right"
                    size={12}
                    color={mutedTextColor}
                    weight="semibold"
                  />
                </View>
              </Pressable>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Unità di misura */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Unità di misura carichi
                  </Text>
                  <MonoText variant="caption" color={secondaryTextColor}>
                    {weightUnit.toUpperCase()}
                  </MonoText>
                </View>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: subtleSurfaceBg,
                      borderColor: subtleSurfaceBorder,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  {(['kg', 'lb'] as const).map((unitOption) => {
                    const selected = weightUnit === unitOption;
                    return (
                      <Pressable
                        key={unitOption}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setWeightUnit(unitOption);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={
                          unitOption === 'kg'
                            ? 'Chilogrammi (kg)'
                            : 'Libbre (lb)'
                        }
                        style={[
                          styles.segmentedButton,
                          selected && {
                            backgroundColor: theme.button.primaryBg,
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            selected
                              ? theme.button.primaryText
                              : secondaryTextColor
                          }
                          style={styles.segmentLabelWeight}
                        >
                          {unitOption === 'kg' ? 'Chilogrammi (kg)' : 'Libbre (lb)'}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Unità distanza cardio (km / mi) */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Unità distanza
                  </Text>
                  <MonoText variant="caption" color={secondaryTextColor}>
                    {distanceUnit.toUpperCase()}
                  </MonoText>
                </View>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: subtleSurfaceBg,
                      borderColor: subtleSurfaceBorder,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  {(['km', 'mi'] as const).map((unitOption) => {
                    const selected = distanceUnit === unitOption;
                    return (
                      <Pressable
                        key={unitOption}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setDistanceUnit(unitOption);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={
                          unitOption === 'km'
                            ? 'Chilometri (km)'
                            : 'Miglia (mi)'
                        }
                        style={[
                          styles.segmentedButton,
                          selected && {
                            backgroundColor: theme.button.primaryBg,
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            selected
                              ? theme.button.primaryText
                              : secondaryTextColor
                          }
                          style={styles.segmentLabelWeight}
                        >
                          {unitOption === 'km'
                            ? 'Chilometri (km)'
                            : 'Miglia (mi)'}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Tara bilanciere predefinita */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Tara bilanciere predefinita
                  </Text>
                  <MonoText variant="caption" color={secondaryTextColor}>
                    {formattedBarbellTare}
                  </MonoText>
                </View>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: subtleSurfaceBg,
                      borderColor: subtleSurfaceBorder,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  {tarePresets.map((preset) => {
                    const selected =
                      Math.abs(activeBarbellTare - preset.value) < 0.05;
                    return (
                      <Pressable
                        key={preset.label}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setBarbellTareForUnit(weightUnit, preset.value);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={preset.a11yLabel}
                        style={[
                          styles.segmentedButton,
                          selected && {
                            backgroundColor: theme.button.primaryBg,
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            selected
                              ? theme.button.primaryText
                              : secondaryTextColor
                          }
                          style={styles.segmentLabelWeight}
                        >
                          {preset.label}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Dischi disponibili */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    {`Dischi disponibili (${weightUnit})`}
                  </Text>
                  <MonoText variant="caption" color={secondaryTextColor}>
                    {`${activePlatesCount} attivi`}
                  </MonoText>
                </View>
                <View style={styles.plateChipsWrap}>
                  {plateChips.map((chip) => {
                    const active = activePlates.some(
                      (p) => Math.abs(p - chip.value) < 0.015,
                    );
                    return (
                      <Pressable
                        key={`${weightUnit}-${chip.displayLabel}`}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          toggleAvailablePlateForUnit(weightUnit, chip.value);
                        }}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: active }}
                        accessibilityLabel={chip.a11yLabel}
                        style={({ pressed }) => [
                          styles.plateChip,
                          {
                            backgroundColor: active
                              ? theme.accent.positiveSoft
                              : subtleSurfaceBg,
                            borderColor: active
                              ? theme.accent.positive
                              : subtleSurfaceBorder,
                            borderWidth: active ? 1 : theme.surface.borderWidth,
                            opacity: pressed ? 0.72 : 1,
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            active ? theme.accent.positive : secondaryTextColor
                          }
                          style={styles.segmentLabelWeight}
                        >
                          {chip.displayLabel}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Recupero default serie allenanti */}
              <Pressable
                onPress={() => {
                  triggerHapticIfEnabled(settings.haptics_enabled);
                  setActivePicker('defaultRest');
                }}
                accessibilityRole="button"
                accessibilityLabel="Modifica recupero predefinito serie allenanti"
                style={({ pressed }) => [
                  styles.settingRow,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View style={styles.rowTextBlock}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Recupero default serie
                  </Text>
                  <Text
                    style={[typography.caption, { color: secondaryTextColor }]}
                  >
                    Durata predefinita del timer tra le serie allenanti
                  </Text>
                </View>
                <View style={styles.rowRightValue}>
                  <MonoText variant="body" color={theme.text.primary}>
                    {formatRestDurationCompact(settings.default_rest_sec)}
                  </MonoText>
                  <AppSymbol
                    name="chevron.up.chevron.down"
                    size={12}
                    color={mutedTextColor}
                    weight="semibold"
                  />
                </View>
              </Pressable>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Recupero default riscaldamento */}
              <Pressable
                onPress={() => {
                  triggerHapticIfEnabled(settings.haptics_enabled);
                  setActivePicker('warmupRest');
                }}
                accessibilityRole="button"
                accessibilityLabel="Modifica recupero predefinito riscaldamento"
                style={({ pressed }) => [
                  styles.settingRow,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View style={styles.rowTextBlock}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Recupero default warm-up
                  </Text>
                  <Text
                    style={[typography.caption, { color: secondaryTextColor }]}
                  >
                    Timer dedicato alle serie di riscaldamento (W)
                  </Text>
                </View>
                <View style={styles.rowRightValue}>
                  <MonoText variant="body" color={theme.text.primary}>
                    {settings.default_warmup_rest_sec === 0
                      ? 'Off'
                      : formatRestDurationCompact(
                          settings.default_warmup_rest_sec,
                        )}
                  </MonoText>
                  <AppSymbol
                    name="chevron.up.chevron.down"
                    size={12}
                    color={mutedTextColor}
                    weight="semibold"
                  />
                </View>
              </Pressable>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Micro-recupero Myo-reps */}
              <Pressable
                onPress={() => {
                  triggerHapticIfEnabled(settings.haptics_enabled);
                  setActivePicker('myoRest');
                }}
                accessibilityRole="button"
                accessibilityLabel="Modifica micro-recupero Myo-reps"
                style={({ pressed }) => [
                  styles.settingRow,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View style={styles.rowTextBlock}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Micro-recupero Myo-reps
                  </Text>
                  <Text
                    style={[typography.caption, { color: secondaryTextColor }]}
                  >
                    Timer automatico tra i mini-set Myo-reps (M)
                  </Text>
                </View>
                <View style={styles.rowRightValue}>
                  <MonoText variant="body" color={theme.text.primary}>
                    {formatRestDurationCompact(settings.myo_rep_rest_sec)}
                  </MonoText>
                  <AppSymbol
                    name="chevron.up.chevron.down"
                    size={12}
                    color={mutedTextColor}
                    weight="semibold"
                  />
                </View>
              </Pressable>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Soglia warning timer */}
              <View style={styles.stackedBlock}>
                <View style={styles.stackedHeader}>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Pre-avviso fine recupero
                  </Text>
                  <MonoText variant="caption" color={secondaryTextColor}>
                    {settings.rest_countdown_warning_sec === 0
                      ? 'Disattivato'
                      : `Ultimi ${settings.rest_countdown_warning_sec}s`}
                  </MonoText>
                </View>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: subtleSurfaceBg,
                      borderColor: subtleSurfaceBorder,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  {WARNING_OPTIONS.map((option) => {
                    const selected =
                      settings.rest_countdown_warning_sec === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setRestWarningSec(option.value);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Pre-avviso fine timer ${option.label}`}
                        style={[
                          styles.segmentedButton,
                          selected && {
                            backgroundColor: theme.button.primaryBg,
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            selected
                              ? theme.button.primaryText
                              : secondaryTextColor
                          }
                          style={styles.segmentLabelWeight}
                        >
                          {option.label}
                        </MonoText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </SurfaceCard>

          {/* 3. Esperienza in Palestra */}
          <SurfaceCard style={cardOverrideStyle}>
            <Text style={[typography.micro, { color: secondaryTextColor }]}>
              ESPERIENZA IN PALESTRA
            </Text>

            <View style={styles.sectionBody}>
              <SettingSwitchRow
                icon="timer"
                title="Auto-start recupero"
                subtitle="Avvia il timer automaticamente alla spunta della serie"
                value={settings.auto_start_rest}
                onValueChange={setAutoStartRest}
                trackColor={switchTrackColor}
                secondaryTextColor={secondaryTextColor}
                subtleBg={subtleSurfaceBg}
              />

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              <View style={styles.soundRowWrapper}>
                <SettingSwitchRow
                  icon="speaker.wave.2.fill"
                  title="Suono fine recupero"
                  subtitle="Audio ducking non distruttivo: non mette in pausa la musica"
                  value={settings.sound_enabled}
                  onValueChange={setSoundEnabled}
                  trackColor={switchTrackColor}
                  secondaryTextColor={secondaryTextColor}
                  subtleBg={subtleSurfaceBg}
                />
                <View style={styles.soundTestRow}>
                  <Pressable
                    onPress={handleTestSound}
                    disabled={testingSound}
                    accessibilityRole="button"
                    accessibilityLabel="Prova il suono di fine recupero con audio ducking"
                    style={({ pressed }) => [
                      styles.testSoundPill,
                      {
                        backgroundColor: subtleSurfaceBg,
                        borderColor: subtleSurfaceBorder,
                        borderWidth: theme.surface.borderWidth,
                        opacity: pressed || testingSound ? 0.65 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="play.fill"
                      size={12}
                      color={theme.accent.positive}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.testSoundLabel,
                        { color: theme.text.primary },
                      ]}
                    >
                      {testingSound ? 'Riproduzione…' : 'Test suono'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              <SettingSwitchRow
                icon="bell.badge"
                title="Notifiche a schermo bloccato"
                subtitle="Avviso puntuale anche con schermo spento o altra app aperta"
                value={settings.notifications_enabled}
                onValueChange={handleToggleNotifications}
                trackColor={switchTrackColor}
                secondaryTextColor={secondaryTextColor}
                subtleBg={subtleSurfaceBg}
              />

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              <SettingSwitchRow
                icon="hand.tap"
                title="Feedback aptico"
                subtitle="Vibrazione leggera per serie, PR e conto alla rovescia"
                value={settings.haptics_enabled}
                onValueChange={setHapticsEnabled}
                trackColor={switchTrackColor}
                secondaryTextColor={secondaryTextColor}
                subtleBg={subtleSurfaceBg}
              />

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              <SettingSwitchRow
                icon="sun.max.fill"
                title="Mantieni schermo attivo"
                subtitle="Impedisce il blocco schermo solo durante la sessione attiva"
                value={settings.keep_awake_enabled}
                onValueChange={setKeepAwakeEnabled}
                trackColor={switchTrackColor}
                secondaryTextColor={secondaryTextColor}
                subtleBg={subtleSurfaceBg}
              />

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              {/* Tema */}
              <View style={styles.stackedBlock}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Tema interfaccia
                </Text>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: subtleSurfaceBg,
                      borderColor: subtleSurfaceBorder,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  {(
                    [
                      { value: 'obsidian', label: 'Obsidian Glass' },
                      { value: 'highContrast', label: 'High Contrast' },
                    ] as const
                  ).map((themeOpt) => {
                    const selected = mode === themeOpt.value;
                    return (
                      <Pressable
                        key={themeOpt.value}
                        onPress={() => {
                          triggerHapticIfEnabled(settings.haptics_enabled);
                          setMode(themeOpt.value);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Tema ${themeOpt.label}`}
                        style={[
                          styles.segmentedButton,
                          selected && {
                            backgroundColor: theme.button.primaryBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            styles.segmentLabelWeight,
                            {
                              color: selected
                                ? theme.button.primaryText
                                : secondaryTextColor,
                            },
                          ]}
                        >
                          {themeOpt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </SurfaceCard>

          {/* 4. Dati & Backup */}
          <SurfaceCard style={cardOverrideStyle}>
            <Text style={[typography.micro, { color: secondaryTextColor }]}>
              DATI & BACKUP
            </Text>

            <View style={styles.sectionBody}>
              <DataActionRow
                icon="square.and.arrow.up"
                title="Esporta Backup Completo (JSON)"
                subtitle="Impostazioni, esercizi custom, sedute e storico completo"
                busy={busyAction === 'exportJson'}
                disabled={busyAction !== null}
                onPress={handleExportJson}
                secondaryTextColor={secondaryTextColor}
                mutedTextColor={mutedTextColor}
                subtleBg={subtleSurfaceBg}
              />

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              <DataActionRow
                icon="tablecells"
                title="Esporta CSV"
                subtitle="Allenamenti o misurazioni corporee per Excel / Numbers"
                busy={
                  busyAction === 'exportWorkoutsCsv' ||
                  busyAction === 'exportBodyCsv'
                }
                disabled={busyAction !== null}
                onPress={handleOpenCsvExportSheet}
                secondaryTextColor={secondaryTextColor}
                mutedTextColor={mutedTextColor}
                subtleBg={subtleSurfaceBg}
              />

              <View
                style={[styles.divider, { backgroundColor: dividerColor }]}
              />

              <DataActionRow
                icon="arrow.counterclockwise.circle"
                title="Ripristina da Backup (JSON)"
                subtitle="Sovrascrive i dati locali con un file backup HYPER valido"
                busy={busyAction === 'importJson'}
                disabled={busyAction !== null}
                destructiveAccent
                onPress={handleImportJson}
                secondaryTextColor={secondaryTextColor}
                mutedTextColor={mutedTextColor}
                subtleBg={subtleSurfaceBg}
              />
            </View>
          </SurfaceCard>

          {/* 5. Piano HYPER */}
          <SurfaceCard style={cardOverrideStyle}>
            <View style={styles.planHeaderRow}>
              <View style={styles.planTitleCluster}>
                <View
                  style={[
                    styles.itemIcon,
                    { backgroundColor: theme.accent.positiveSoft },
                  ]}
                >
                  <AppSymbol
                    name="checkmark.shield.fill"
                    size={17}
                    color={theme.accent.positive}
                    weight="semibold"
                  />
                </View>
                <View style={styles.planTitleText}>
                  <Text style={[typography.micro, { color: secondaryTextColor }]}>
                    PIANO HYPER
                  </Text>
                  <Text style={[typography.h2, { color: theme.text.primary }]}>
                    {entitlement.planLabel}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.planBadge,
                  {
                    backgroundColor: theme.accent.positiveSoft,
                    borderColor: theme.accent.positive,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.accent.positive }]}
                >
                  ATTIVO
                </Text>
              </View>
            </View>

            <Text
              style={[
                typography.caption,
                styles.planSummary,
                { color: secondaryTextColor },
              ]}
            >
              {entitlement.planSummary}
            </Text>

            <Text
              style={[
                typography.micro,
                styles.planFootnote,
                { color: mutedTextColor },
              ]}
            >
              {entitlement.upcomingUpgradeLabel}
            </Text>
          </SurfaceCard>
        </ScrollView>
      </View>

      {/* Wheel Picker: Default Rest */}
      <PickerDrawer
        visible={activePicker === 'defaultRest'}
        title="Recupero default serie"
        mode="wheel"
        options={buildRestOptions(
          WORKING_REST_PRESETS_SEC,
          settings.default_rest_sec,
          false,
        )}
        selectedValue={settings.default_rest_sec}
        onValueChange={handleSetDefaultRestSec}
        onClose={() => setActivePicker(null)}
        mono
      />

      {/* Wheel Picker: Default Warm-up Rest */}
      <PickerDrawer
        visible={activePicker === 'warmupRest'}
        title="Recupero default warm-up"
        mode="wheel"
        options={buildRestOptions(
          WARMUP_REST_PRESETS_SEC,
          settings.default_warmup_rest_sec,
          true,
        )}
        selectedValue={settings.default_warmup_rest_sec}
        onValueChange={handleSetWarmupRestSec}
        onClose={() => setActivePicker(null)}
        mono
      />

      {/* Wheel Picker: Myo-reps Micro-rest */}
      <PickerDrawer
        visible={activePicker === 'myoRest'}
        title="Micro-recupero Myo-reps"
        mode="wheel"
        options={buildRestOptions(
          MYO_REP_REST_PRESETS_SEC,
          settings.myo_rep_rest_sec,
          false,
        )}
        selectedValue={settings.myo_rep_rest_sec}
        onValueChange={handleSetMyoRepRestSeconds}
        onClose={() => setActivePicker(null)}
        mono
      />

      {/* Compact Bottom Sheet: Export CSV (Workouts or Body Measurements) */}
      <RootSheetPortal
        visible={csvExportSheetOpen}
        onRequestClose={handleCloseCsvExportSheet}
      >
        {csvExportSheetOpen ? (
          <View
            style={styles.overlayRoot}
            pointerEvents="box-none"
            accessibilityViewIsModal
          >
            <Animated.View
              entering={reduceMotion ? undefined : FadeIn.duration(160)}
              exiting={reduceMotion ? undefined : FadeOut.duration(140)}
              style={[
                styles.overlayBackdrop,
                { backgroundColor: theme.overlay.scrim },
              ]}
            >
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={handleCloseCsvExportSheet}
                accessibilityRole="button"
                accessibilityLabel="Chiudi menu esportazione CSV"
              />
            </Animated.View>

            <Animated.View
              entering={
                reduceMotion
                  ? undefined
                  : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
              }
              exiting={reduceMotion ? undefined : SlideOutDown.duration(160)}
              style={styles.overlaySheetWrap}
            >
              <CsvExportSheetContent
                busyAction={busyAction}
                bottomPadding={bottomPadding}
                onExportWorkouts={() => {
                  void handleExportWorkoutsCsv();
                }}
                onExportBody={() => {
                  void handleExportBodyMeasurementsCsv();
                }}
                onClose={handleCloseCsvExportSheet}
              />
            </Animated.View>
          </View>
        ) : null}
      </RootSheetPortal>

      {/* Non-Modal Inline Drawer: Body Weight Input (supports Italian decimal comma) */}
      <RootSheetPortal
        visible={bodyWeightEditorOpen}
        onRequestClose={closeBodyWeightEditor}
      >
        {bodyWeightEditorOpen ? (
          <View
            style={styles.overlayRoot}
            pointerEvents="box-none"
            accessibilityViewIsModal
          >
            <Animated.View
              entering={reduceMotion ? undefined : FadeIn.duration(160)}
              exiting={reduceMotion ? undefined : FadeOut.duration(140)}
              style={[
                styles.overlayBackdrop,
                { backgroundColor: theme.overlay.scrim },
              ]}
            >
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={closeBodyWeightEditor}
                accessibilityRole="button"
                accessibilityLabel="Chiudi inserimento peso corporeo"
              />
            </Animated.View>

            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.overlayKeyboardWrap}
              pointerEvents="box-none"
            >
              <Animated.View
                entering={
                  reduceMotion
                    ? undefined
                    : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
                }
                exiting={reduceMotion ? undefined : SlideOutDown.duration(160)}
                style={styles.overlaySheetWrap}
              >
                <BodyWeightSheetContent
                  unit={weightUnit}
                  value={bodyWeightInput}
                  error={bodyWeightError}
                  hasExistingValue={settings.user_bodyweight_kg !== null}
                  bottomPadding={
                    keyboardVisible ? 12 : Math.max(insets.bottom, 12)
                  }
                  onChangeText={(text) => {
                    setBodyWeightInput(
                      sanitizeDecimalInput(text, { maxDecimals: 2 }),
                    );
                    if (bodyWeightError) {
                      setBodyWeightError(null);
                    }
                  }}
                  onSave={handleSaveBodyWeight}
                  onClear={handleClearBodyWeight}
                  onClose={closeBodyWeightEditor}
                />
              </Animated.View>
            </KeyboardAvoidingView>
          </View>
        ) : null}
      </RootSheetPortal>
    </ScreenBackground>
  );
}

interface SettingSwitchRowProps {
  readonly icon: SFSymbol;
  readonly title: string;
  readonly subtitle: string;
  readonly value: boolean;
  readonly onValueChange: (value: boolean) => void;
  readonly trackColor: { readonly false: string; readonly true: string };
  readonly secondaryTextColor: string;
  readonly subtleBg: string;
}

function SettingSwitchRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
  trackColor,
  secondaryTextColor,
  subtleBg,
}: SettingSwitchRowProps) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.settingRow}>
      <View style={styles.rowIconWrap}>
        <View
          style={[
            styles.itemIcon,
            { backgroundColor: subtleBg },
          ]}
        >
          <AppSymbol
            name={icon}
            size={16}
            color={theme.text.primary}
            weight="semibold"
          />
        </View>
      </View>
      <View style={styles.rowTextBlock}>
        <Text style={[typography.body, { color: theme.text.primary }]}>
          {title}
        </Text>
        <Text style={[typography.caption, { color: secondaryTextColor }]}>
          {subtitle}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={trackColor}
        thumbColor="#FFFFFF"
        ios_backgroundColor={trackColor.false}
        accessibilityLabel={title}
      />
    </View>
  );
}

interface DataActionRowProps {
  readonly icon: SFSymbol;
  readonly title: string;
  readonly subtitle: string;
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly destructiveAccent?: boolean;
  readonly onPress: () => void;
  readonly secondaryTextColor: string;
  readonly mutedTextColor: string;
  readonly subtleBg: string;
}

function DataActionRow({
  icon,
  title,
  subtitle,
  busy,
  disabled,
  destructiveAccent = false,
  onPress,
  secondaryTextColor,
  mutedTextColor,
  subtleBg,
}: DataActionRowProps) {
  const { theme } = useAppTheme();
  const iconColor = destructiveAccent
    ? theme.accent.warning
    : theme.text.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.settingRow,
        { opacity: disabled ? 0.55 : pressed ? 0.72 : 1 },
      ]}
    >
      <View style={styles.rowIconWrap}>
        <View
          style={[
            styles.itemIcon,
            {
              backgroundColor: destructiveAccent
                ? theme.accent.warningSoft
                : subtleBg,
            },
          ]}
        >
          <AppSymbol name={icon} size={16} color={iconColor} weight="semibold" />
        </View>
      </View>
      <View style={styles.rowTextBlock}>
        <Text style={[typography.body, { color: theme.text.primary }]}>
          {title}
        </Text>
        <Text style={[typography.caption, { color: secondaryTextColor }]}>
          {subtitle}
        </Text>
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={theme.text.primary} />
      ) : (
        <AppSymbol
          name="chevron.right"
          size={13}
          color={mutedTextColor}
          weight="semibold"
        />
      )}
    </Pressable>
  );
}

interface CsvExportSheetContentProps {
  readonly busyAction: BusyDataAction;
  readonly bottomPadding: number;
  readonly onExportWorkouts: () => void;
  readonly onExportBody: () => void;
  readonly onClose: () => void;
}

function CsvExportSheetContent({
  busyAction,
  bottomPadding,
  onExportWorkouts,
  onExportBody,
  onClose,
}: CsvExportSheetContentProps) {
  const { theme, isHighContrast } = useAppTheme();
  const translateY = useSharedValue(0);
  const isBusy = busyAction !== null;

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
        runOnJS(onClose)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={dragStyle}>
      <View
        style={[
          styles.drawerSurface,
          {
            backgroundColor: theme.overlay.sheetSurface,
            borderColor: theme.overlay.sheetBorder,
            borderTopWidth: theme.surface.borderWidth,
            borderLeftWidth: theme.surface.borderWidth,
            borderRightWidth: theme.surface.borderWidth,
            borderBottomWidth: 0,
          },
        ]}
      >
        <View style={[styles.bwSheetInner, { paddingBottom: bottomPadding }]}>
          <GestureDetector gesture={topPanGesture}>
            <View
              collapsable={false}
              style={[
                styles.bwDragHeader,
                { backgroundColor: theme.overlay.sheetSurface },
              ]}
            >
              <View style={styles.bwGrabberWrap}>
                <View
                  style={[
                    styles.bwGrabber,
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
                  styles.bwToolbar,
                  {
                    borderBottomWidth: theme.surface.borderWidth,
                    borderBottomColor: theme.surface.border,
                  },
                ]}
              >
                <View style={styles.csvTitleStack}>
                  <Text style={[typography.h2, { color: theme.text.primary }]}>
                    Esporta CSV
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Formato UTF-8 compatibile Excel e Numbers
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Chiudi esportazione CSV"
                  style={({ pressed }) => [
                    styles.bwCloseButton,
                    { opacity: isBusy ? 0.4 : pressed ? 0.68 : 1 },
                  ]}
                >
                  <AppSymbol
                    name="xmark"
                    size={15}
                    color={theme.text.secondary}
                    weight="bold"
                  />
                </Pressable>
              </View>
            </View>
          </GestureDetector>

          <View style={styles.csvOptionsBody}>
            <Pressable
              onPress={onExportWorkouts}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Esporta allenamenti in formato CSV"
              style={({ pressed }) => [
                styles.csvOptionRow,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: isBusy ? 0.6 : pressed ? 0.76 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.itemIcon,
                  { backgroundColor: theme.brand.soft },
                ]}
              >
                <AppSymbol
                  name="dumbbell.fill"
                  size={16}
                  color={theme.brand.primary}
                  weight="semibold"
                />
              </View>
              <View style={styles.rowTextBlock}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Allenamenti (.csv)
                </Text>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Tutte le serie completate con carico, RIR, volume e note
                </Text>
              </View>
              {busyAction === 'exportWorkoutsCsv' ? (
                <ActivityIndicator size="small" color={theme.brand.primary} />
              ) : (
                <AppSymbol
                  name="square.and.arrow.up"
                  size={15}
                  color={theme.brand.primary}
                  weight="semibold"
                />
              )}
            </Pressable>

            <Pressable
              onPress={onExportBody}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Esporta misurazioni corporee in formato CSV"
              style={({ pressed }) => [
                styles.csvOptionRow,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: isBusy ? 0.6 : pressed ? 0.76 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.itemIcon,
                  { backgroundColor: theme.brand.soft },
                ]}
              >
                <AppSymbol
                  name="scalemass"
                  size={16}
                  color={theme.brand.primary}
                  weight="semibold"
                />
              </View>
              <View style={styles.rowTextBlock}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Misurazioni Corporee (.csv)
                </Text>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Peso, % massa grassa, circonferenze e note giornaliere
                </Text>
              </View>
              {busyAction === 'exportBodyCsv' ? (
                <ActivityIndicator size="small" color={theme.brand.primary} />
              ) : (
                <AppSymbol
                  name="square.and.arrow.up"
                  size={15}
                  color={theme.brand.primary}
                  weight="semibold"
                />
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

interface BodyWeightSheetContentProps {
  readonly unit: WeightUnit;
  readonly value: string;
  readonly error: string | null;
  readonly hasExistingValue: boolean;
  readonly bottomPadding: number;
  readonly onChangeText: (text: string) => void;
  readonly onSave: () => void;
  readonly onClear: () => void;
  readonly onClose: () => void;
}

function BodyWeightSheetContent({
  unit,
  value,
  error,
  hasExistingValue,
  bottomPadding,
  onChangeText,
  onSave,
  onClear,
  onClose,
}: BodyWeightSheetContentProps) {
  const { theme, isHighContrast } = useAppTheme();
  const translateY = useSharedValue(0);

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
        runOnJS(onClose)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={dragStyle}>
      <View
        style={[
          styles.drawerSurface,
          {
            backgroundColor: theme.overlay.sheetSurface,
            borderColor: theme.overlay.sheetBorder,
            borderTopWidth: theme.surface.borderWidth,
            borderLeftWidth: theme.surface.borderWidth,
            borderRightWidth: theme.surface.borderWidth,
            borderBottomWidth: 0,
          },
        ]}
      >
        <View style={[styles.bwSheetInner, { paddingBottom: bottomPadding }]}>
          <GestureDetector gesture={topPanGesture}>
            <View
              collapsable={false}
              style={[
                styles.bwDragHeader,
                { backgroundColor: theme.overlay.sheetSurface },
              ]}
            >
              <View style={styles.bwGrabberWrap}>
                <View
                  style={[
                    styles.bwGrabber,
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
                  styles.bwToolbar,
                  {
                    borderBottomWidth: theme.surface.borderWidth,
                    borderBottomColor: theme.surface.border,
                  },
                ]}
              >
                <Text style={[typography.h2, { color: theme.text.primary }]}>
                  Peso corporeo
                </Text>
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Chiudi"
                  style={({ pressed }) => [
                    styles.bwCloseButton,
                    { opacity: pressed ? 0.68 : 1 },
                  ]}
                >
                  <AppSymbol
                    name="xmark"
                    size={15}
                    color={theme.text.secondary}
                    weight="bold"
                  />
                </Pressable>
              </View>
            </View>
          </GestureDetector>

      <View style={styles.bwBody}>
        <Text style={[typography.caption, { color: theme.text.secondary }]}>
          Inserito nel calcolo automatico di volume e 1RM per trazioni, dip ed
          esercizi a corpo libero (anche assistiti).
        </Text>

        <View
          style={[
            styles.bwInputRow,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: error ? theme.accent.danger : theme.surface.border,
              borderWidth: error ? 1 : theme.surface.borderWidth,
            },
          ]}
        >
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={unit === 'lb' ? 'Es. 170,5' : 'Es. 77,5'}
            placeholderTextColor={theme.text.muted}
            keyboardType="decimal-pad"
            inputAccessoryViewID={
              Platform.OS === 'ios' ? BODYWEIGHT_ACCESSORY_ID : undefined
            }
            autoFocus
            onSubmitEditing={onSave}
            style={[
              styles.bwTextInput,
              {
                color: theme.text.primary,
                fontVariant: ['tabular-nums'],
              },
            ]}
            accessibilityLabel={`Peso corporeo in ${unit}`}
          />
          <MonoText variant="body" color={theme.text.secondary}>
            {unit}
          </MonoText>
        </View>

        {Platform.OS === 'ios' ? (
          <InputAccessoryView nativeID={BODYWEIGHT_ACCESSORY_ID}>
            <View
              style={[
                styles.keyboardAccessoryBar,
                {
                  backgroundColor: theme.overlay.sheetSurface,
                  borderTopColor: theme.surface.border,
                },
              ]}
            >
              <Pressable
                onPress={() => Keyboard.dismiss()}
                accessibilityRole="button"
                accessibilityLabel="Chiudi tastiera"
                style={({ pressed }) => [
                  styles.keyboardAccessoryDoneBtn,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    styles.keyboardAccessoryDoneLabel,
                    { color: theme.text.primary },
                  ]}
                >
                  Fatto
                </Text>
              </Pressable>
            </View>
          </InputAccessoryView>
        ) : null}

        {error ? (
          <Text style={[typography.caption, { color: theme.accent.danger }]}>
            {error}
          </Text>
        ) : null}

        <View style={styles.bwActionsRow}>
          {hasExistingValue ? (
            <Pressable
              onPress={onClear}
              accessibilityRole="button"
              accessibilityLabel="Rimuovi peso corporeo salvato"
              style={({ pressed }) => [
                styles.bwSecondaryButton,
                {
                  backgroundColor: theme.button.secondaryBg,
                  borderColor: theme.button.secondaryBorder,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Text style={[typography.body, { color: theme.accent.danger }]}>
                Rimuovi
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onSave}
            accessibilityRole="button"
            accessibilityLabel="Salva peso corporeo"
            style={({ pressed }) => [
              styles.bwPrimaryButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text
              style={[
                typography.body,
                styles.bwPrimaryLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Salva
            </Text>
          </Pressable>
          </View>
        </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  screenRoot: {
    flex: 1,
  },
  stickyHeader: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.md,
    zIndex: 10,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextBlock: {
    gap: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  historyPillLink: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lifetimeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  lifetimeCell: {
    width: '48.5%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 6,
  },
  sectionBody: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  settingRow: {
    minHeight: touchTargets.sessionControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rowIconWrap: {
    justifyContent: 'center',
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextBlock: {
    flex: 1,
    gap: 2,
  },
  rowRightValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  divider: {
    height: 0.5,
  },
  stackedBlock: {
    gap: spacing.sm,
  },
  stackedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    gap: 4,
  },
  segmentedButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  segmentLabelWeight: {
    fontWeight: '600',
  },
  plateChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  plateChip: {
    minHeight: touchTargets.min,
    minWidth: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundRowWrapper: {
    gap: spacing.sm,
  },
  soundTestRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  testSoundPill: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  testSoundLabel: {
    fontWeight: '600',
  },
  planHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  planTitleCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  planTitleText: {
    flex: 1,
    gap: 2,
  },
  planBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  planSummary: {
    marginTop: spacing.md,
  },
  planFootnote: {
    marginTop: spacing.sm,
  },
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 70,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  overlayKeyboardWrap: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },
  overlaySheetWrap: {
    width: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  drawerSurface: {
    width: '100%',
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
  bwSheetInner: {
    width: '100%',
  },
  bwDragHeader: {
    minHeight: 76,
    width: '100%',
  },
  bwGrabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  bwGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  bwToolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  bwCloseButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bwBody: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  csvTitleStack: {
    flex: 1,
    gap: 1,
  },
  csvOptionsBody: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  csvOptionRow: {
    minHeight: touchTargets.sessionControl + 14,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  bwInputRow: {
    minHeight: 54,
    borderRadius: radii.input,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  bwTextInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    paddingVertical: spacing.sm,
  },
  bwActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  bwSecondaryButton: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bwPrimaryButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bwPrimaryLabel: {
    fontWeight: '700',
  },
  keyboardAccessoryBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderTopWidth: 0.5,
  },
  keyboardAccessoryDoneBtn: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardAccessoryDoneLabel: {
    fontWeight: '700',
  },
  goalDaysRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goalDayChip: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusOptionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  focusOptionPill: {
    width: '48.5%',
    flexGrow: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
