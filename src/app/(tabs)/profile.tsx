import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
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
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import type { WheelPickerOption } from '@/components/ui/IOSWheelPicker';
import { MonoText } from '@/components/ui/MonoText';
import { PickerDrawer } from '@/components/ui/PickerDrawer';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { getLifetimeProfileStats } from '@/db/repositories/historyRepository';
import {
  EMPTY_LIFETIME_PROFILE_STATS,
  type LifetimeProfileStats,
} from '@/domain/profileStats';
import {
  formatRestDurationCompact,
  formatWeightInputDisplay,
  parseWeightInputToKg,
} from '@/domain/sessionTools';
import { formatWeight, type WeightUnit } from '@/domain/units';
import {
  exportFullBackupJson,
  exportHistoryCsv,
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
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

const BARBELL_TARE_PRESETS_KG: readonly number[] = [20, 15, 10, 0];
const CATALOG_PLATES_KG: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];
const WORKING_REST_PRESETS_SEC: readonly number[] = [
  30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300,
];
const WARMUP_REST_PRESETS_SEC: readonly number[] = [
  0, 15, 30, 45, 60, 75, 90, 120, 150, 180,
];
const WARNING_OPTIONS: readonly {
  readonly value: RestWarningThresholdSec;
  readonly label: string;
}[] = [
  { value: 0, label: 'Off' },
  { value: 3, label: '3s' },
  { value: 5, label: '5s' },
];

type ActivePickerKind = 'defaultRest' | 'warmupRest' | null;
type BusyDataAction = 'exportJson' | 'exportCsv' | 'importJson' | null;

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

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme, isHighContrast, setMode, toggleMode } = useAppTheme();

  const settings = useSettingsStore((state) => state.settings);
  const setWeightUnit = useSettingsStore((state) => state.setWeightUnit);
  const setUserBodyWeightKg = useSettingsStore(
    (state) => state.setUserBodyWeightKg,
  );
  const setBarbellTareKg = useSettingsStore((state) => state.setBarbellTareKg);
  const toggleAvailablePlateKg = useSettingsStore(
    (state) => state.toggleAvailablePlateKg,
  );
  const setDefaultRestSec = useSettingsStore(
    (state) => state.setDefaultRestSec,
  );
  const setDefaultWarmupRestSec = useSettingsStore(
    (state) => state.setDefaultWarmupRestSec,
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

  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const [lifetimeStats, setLifetimeStats] = useState<LifetimeProfileStats>(
    EMPTY_LIFETIME_PROFILE_STATS,
  );
  const [activePicker, setActivePicker] = useState<ActivePickerKind>(null);
  const [bodyWeightEditorOpen, setBodyWeightEditorOpen] = useState(false);
  const [bodyWeightInput, setBodyWeightInput] = useState('');
  const [bodyWeightError, setBodyWeightError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<BusyDataAction>(null);
  const [testingSound, setTestingSound] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);

  const dataActionLockRef = useRef(false);
  const soundTestLockRef = useRef(false);
  const entitlement = getCurrentEntitlement();

  const refreshLifetimeStats = useCallback(() => {
    try {
      setLifetimeStats(getLifetimeProfileStats());
    } catch {
      setLifetimeStats(EMPTY_LIFETIME_PROFILE_STATS);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshLifetimeStats();
    }, [refreshLifetimeStats]),
  );

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (mounted) {
          setReduceTransparency(enabled);
        }
      })
      .catch(() => {});

    const motionSub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setReduceMotion(enabled),
    );
    const transSub = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      (enabled) => setReduceTransparency(enabled),
    );

    return () => {
      mounted = false;
      motionSub.remove();
      transSub.remove();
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

  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.lg);

  const drawerBottomOffset =
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : 0);

  const weightUnit: WeightUnit = settings.weight_unit;
  const formattedBodyWeight =
    settings.user_bodyweight_kg !== null
      ? formatWeight(settings.user_bodyweight_kg, weightUnit, 1)
      : 'Non impostato';

  const formattedLifetimeVolume = formatWeight(
    lifetimeStats.totalVolumeKg,
    weightUnit,
    0,
  );

  const streakLabel =
    lifetimeStats.weeklyStreakWeeks === 1
      ? '1 sett.'
      : `${lifetimeStats.weeklyStreakWeeks} sett.`;

  const allPlateChips = Array.from(
    new Set([...CATALOG_PLATES_KG, ...settings.available_plates_kg]),
  ).sort((a, b) => b - a);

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
    const trimmed = bodyWeightInput.trim();
    if (trimmed.length === 0) {
      setUserBodyWeightKg(null);
      triggerHapticIfEnabled(settings.haptics_enabled);
      closeBodyWeightEditor();
      return;
    }

    const parsed = parseWeightInputToKg(trimmed, weightUnit, false);
    if (!parsed.valid || parsed.value === null || parsed.value < 20 || parsed.value > 350) {
      setBodyWeightError(
        weightUnit === 'lb'
          ? 'Inserisci un peso valido (es. 165,5 lb).'
          : 'Inserisci un peso valido tra 20 e 350 kg (es. 76,5).',
      );
      return;
    }

    setUserBodyWeightKg(parsed.value);
    triggerHapticIfEnabled(settings.haptics_enabled);
    closeBodyWeightEditor();
  };

  const handleClearBodyWeight = () => {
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

  const handleExportCsv = async () => {
    if (dataActionLockRef.current) {
      return;
    }
    dataActionLockRef.current = true;
    setBusyAction('exportCsv');
    triggerHapticIfEnabled(settings.haptics_enabled);

    try {
      const result = await exportHistoryCsv(weightUnit);
      showToast({
        title: 'Storico CSV pronto',
        subtitle: `${result.rowCount} serie esportate`,
        symbol: 'tablecells',
        tone: 'positive',
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile esportare lo storico in CSV.';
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
        `File: ${fileName}\n\nContenuto: ${summary.sessionsCount} sessioni, ${summary.routinesCount} schede, ${summary.customExercisesCount} esercizi personalizzati.\n\nI dati correnti sul dispositivo verranno sovrascritti.`,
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
                refreshLifetimeStats();
                showToast({
                  title: 'Backup ripristinato',
                  subtitle: `${summary.sessionsCount} sessioni · ${summary.routinesCount} schede`,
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

  const useNativeGlassOverlay =
    Platform.OS === 'ios' &&
    isLiquidGlassAvailable() &&
    !isHighContrast &&
    !reduceTransparency;

  const overlayFallbackBg = theme.isDark ? '#161618' : '#FFFFFF';
  const switchTrackColor = {
    false: theme.isDark ? 'rgba(255, 255, 255, 0.16)' : '#CBD5E1',
    true: theme.accent.positive,
  };

  return (
    <ScreenBackground glowPlacement="none">
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              STATISTICHE & PREFERENZE
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Profilo
            </Text>
          </View>

          <IconButton
            icon={mode === 'obsidian' ? 'sun.max' : 'moon.fill'}
            accessibilityLabel="Alterna tema Obsidian e High Contrast"
            onPress={() => {
              triggerHapticIfEnabled(settings.haptics_enabled);
              toggleMode();
            }}
            variant="glass"
            size="md"
          />
        </View>

        {/* 1. Riepilogo Lifetime */}
        <SurfaceCard>
          <View style={styles.cardHeaderRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              RIEPILOGO LIFETIME
            </Text>
            <Pressable
              onPress={() => {
                triggerHapticIfEnabled(settings.haptics_enabled);
                router.push('/history');
              }}
              accessibilityRole="button"
              accessibilityLabel="Apri storico e calendario"
              style={({ pressed }) => [
                styles.historyPillLink,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="calendar"
                size={13}
                color={theme.text.primary}
                weight="semibold"
              />
              <Text style={[typography.micro, { color: theme.text.primary }]}>
                Storico
              </Text>
              <AppSymbol
                name="chevron.right"
                size={11}
                color={theme.text.secondary}
                weight="semibold"
              />
            </Pressable>
          </View>

          <View style={styles.lifetimeGrid}>
            <View
              style={[
                styles.lifetimeCell,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ALLENAMENTI
              </Text>
              <MonoText variant="h1" color={theme.text.primary}>
                {lifetimeStats.completedSessionsCount}
              </MonoText>
            </View>

            <View
              style={[
                styles.lifetimeCell,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                STREAK
              </Text>
              <MonoText
                variant="h1"
                color={
                  lifetimeStats.weeklyStreakWeeks > 0
                    ? theme.accent.positive
                    : theme.text.primary
                }
              >
                {streakLabel}
              </MonoText>
            </View>

            <View
              style={[
                styles.lifetimeCell,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                VOLUME TOTALE
              </Text>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formattedLifetimeVolume}
              </MonoText>
            </View>

            <View
              style={[
                styles.lifetimeCell,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                RECORD PERSONALI
              </Text>
              <MonoText
                variant="h2"
                color={
                  lifetimeStats.totalPrCount > 0
                    ? theme.accent.pr
                    : theme.text.primary
                }
              >
                {lifetimeStats.totalPrCount}
              </MonoText>
            </View>
          </View>
        </SurfaceCard>

        {/* 2. Allenamento & Calcoli */}
        <SurfaceCard>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            ALLENAMENTO & CALCOLI
          </Text>

          <View style={styles.sectionBody}>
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
                    { backgroundColor: theme.surface.cardSubtle },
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
                  style={[typography.caption, { color: theme.text.secondary }]}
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
                      : theme.text.muted
                  }
                >
                  {formattedBodyWeight}
                </MonoText>
                <AppSymbol
                  name="chevron.right"
                  size={12}
                  color={theme.text.muted}
                  weight="semibold"
                />
              </View>
            </Pressable>

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            {/* Unità di misura */}
            <View style={styles.stackedBlock}>
              <View style={styles.stackedHeader}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Unità di misura carichi
                </Text>
                <MonoText variant="caption" color={theme.text.secondary}>
                  {weightUnit.toUpperCase()}
                </MonoText>
              </View>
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
                            : theme.text.secondary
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
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            {/* Tara bilanciere predefinita */}
            <View style={styles.stackedBlock}>
              <View style={styles.stackedHeader}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Tara bilanciere predefinita
                </Text>
                <MonoText variant="caption" color={theme.text.secondary}>
                  {`${settings.barbell_tare_kg} kg`}
                </MonoText>
              </View>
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
                {BARBELL_TARE_PRESETS_KG.map((tareKg) => {
                  const selected = Math.abs(settings.barbell_tare_kg - tareKg) < 0.01;
                  return (
                    <Pressable
                      key={tareKg}
                      onPress={() => {
                        triggerHapticIfEnabled(settings.haptics_enabled);
                        setBarbellTareKg(tareKg);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Tara bilanciere ${tareKg} chilogrammi`}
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
                            : theme.text.secondary
                        }
                        style={styles.segmentLabelWeight}
                      >
                        {`${tareKg} kg`}
                      </MonoText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            {/* Dischi disponibili */}
            <View style={styles.stackedBlock}>
              <View style={styles.stackedHeader}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Dischi disponibili (kg)
                </Text>
                <MonoText variant="caption" color={theme.text.secondary}>
                  {`${settings.available_plates_kg.length} attivi`}
                </MonoText>
              </View>
              <View style={styles.plateChipsWrap}>
                {allPlateChips.map((plateKg) => {
                  const active = settings.available_plates_kg.some(
                    (p) => Math.abs(p - plateKg) < 1e-4,
                  );
                  return (
                    <Pressable
                      key={plateKg}
                      onPress={() => {
                        triggerHapticIfEnabled(settings.haptics_enabled);
                        toggleAvailablePlateKg(plateKg);
                      }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={`Disco da ${plateKg} kg`}
                      style={({ pressed }) => [
                        styles.plateChip,
                        {
                          backgroundColor: active
                            ? theme.accent.positiveSoft
                            : theme.surface.cardSubtle,
                          borderColor: active
                            ? theme.accent.positive
                            : theme.surface.border,
                          borderWidth: active ? 1 : theme.surface.borderWidth,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText
                        variant="caption"
                        color={
                          active ? theme.accent.positive : theme.text.secondary
                        }
                        style={styles.segmentLabelWeight}
                      >
                        {String(plateKg).replace('.', ',')}
                      </MonoText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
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
                  style={[typography.caption, { color: theme.text.secondary }]}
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
                  color={theme.text.muted}
                  weight="semibold"
                />
              </View>
            </Pressable>

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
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
                  style={[typography.caption, { color: theme.text.secondary }]}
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
                  color={theme.text.muted}
                  weight="semibold"
                />
              </View>
            </Pressable>

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            {/* Soglia warning timer */}
            <View style={styles.stackedBlock}>
              <View style={styles.stackedHeader}>
                <Text style={[typography.body, { color: theme.text.primary }]}>
                  Pre-avviso fine recupero
                </Text>
                <MonoText variant="caption" color={theme.text.secondary}>
                  {settings.rest_countdown_warning_sec === 0
                    ? 'Disattivato'
                    : `Ultimi ${settings.rest_countdown_warning_sec}s`}
                </MonoText>
              </View>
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
                            : theme.text.secondary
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
        <SurfaceCard>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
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
            />

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            <View style={styles.soundRowWrapper}>
              <SettingSwitchRow
                icon="speaker.wave.2.fill"
                title="Suono fine recupero"
                subtitle="Audio ducking non distruttivo: non mette in pausa la musica"
                value={settings.sound_enabled}
                onValueChange={setSoundEnabled}
                trackColor={switchTrackColor}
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
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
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
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            <SettingSwitchRow
              icon="bell.badge"
              title="Notifiche a schermo bloccato"
              subtitle="Avviso puntuale anche con schermo spento o altra app aperta"
              value={settings.notifications_enabled}
              onValueChange={handleToggleNotifications}
              trackColor={switchTrackColor}
            />

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            <SettingSwitchRow
              icon="hand.tap"
              title="Feedback aptico"
              subtitle="Vibrazione leggera per serie, PR e conto alla rovescia"
              value={settings.haptics_enabled}
              onValueChange={setHapticsEnabled}
              trackColor={switchTrackColor}
            />

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            <SettingSwitchRow
              icon="sun.max.fill"
              title="Mantieni schermo attivo"
              subtitle="Impedisce il blocco schermo solo durante la sessione attiva"
              value={settings.keep_awake_enabled}
              onValueChange={setKeepAwakeEnabled}
              trackColor={switchTrackColor}
            />

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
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
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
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
                              : theme.text.secondary,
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
        <SurfaceCard>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            DATI & BACKUP
          </Text>

          <View style={styles.sectionBody}>
            <DataActionRow
              icon="square.and.arrow.up"
              title="Esporta Backup Completo (JSON)"
              subtitle="Impostazioni, esercizi custom, schede e storico completo"
              busy={busyAction === 'exportJson'}
              disabled={busyAction !== null}
              onPress={handleExportJson}
            />

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            <DataActionRow
              icon="tablecells"
              title="Esporta Storico (CSV)"
              subtitle="Foglio compatibile Excel / Numbers con tutte le serie completate"
              busy={busyAction === 'exportCsv'}
              disabled={busyAction !== null}
              onPress={handleExportCsv}
            />

            <View
              style={[styles.divider, { backgroundColor: theme.surface.border }]}
            />

            <DataActionRow
              icon="arrow.counterclockwise.circle"
              title="Ripristina da Backup (JSON)"
              subtitle="Sovrascrive i dati locali con un file backup HYPER valido"
              busy={busyAction === 'importJson'}
              disabled={busyAction !== null}
              destructiveAccent
              onPress={handleImportJson}
            />
          </View>
        </SurfaceCard>

        {/* 5. Piano HYPER (Predisposizione Milestone 6B) */}
        <SurfaceCard>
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
                <Text style={[typography.micro, { color: theme.text.secondary }]}>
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
              { color: theme.text.secondary },
            ]}
          >
            {entitlement.planSummary}
          </Text>

          <Text
            style={[
              typography.micro,
              styles.planFootnote,
              { color: theme.text.muted },
            ]}
          >
            {entitlement.upcomingUpgradeLabel}
          </Text>
        </SurfaceCard>
      </ScrollView>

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
        onValueChange={(value) => setDefaultRestSec(value)}
        onClose={() => setActivePicker(null)}
        mono
        extraBottomPadding={drawerBottomOffset}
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
        onValueChange={(value) => setDefaultWarmupRestSec(value)}
        onClose={() => setActivePicker(null)}
        mono
        extraBottomPadding={drawerBottomOffset}
      />

      {/* Non-Modal Inline Drawer: Body Weight Input (supports Italian decimal comma) */}
      {bodyWeightEditorOpen ? (
        <View style={styles.overlayRoot} pointerEvents="box-none">
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(160)}
            exiting={reduceMotion ? undefined : FadeOut.duration(140)}
            style={styles.overlayBackdrop}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={closeBodyWeightEditor}
              accessibilityRole="button"
              accessibilityLabel="Chiudi inserimento peso corporeo"
            />
          </Animated.View>

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
              {useNativeGlassOverlay ? (
                <GlassView
                  glassEffectStyle="regular"
                  colorScheme="dark"
                  tintColor="rgba(18, 18, 22, 0.84)"
                  style={styles.drawerSurface}
                >
                  <BodyWeightSheetContent
                    unit={weightUnit}
                    value={bodyWeightInput}
                    error={bodyWeightError}
                    hasExistingValue={settings.user_bodyweight_kg !== null}
                    bottomPadding={
                      keyboardVisible
                        ? spacing.lg
                        : Math.max(insets.bottom, spacing.lg) +
                          drawerBottomOffset
                    }
                    onChangeText={(text) => {
                      setBodyWeightInput(text);
                      if (bodyWeightError) {
                        setBodyWeightError(null);
                      }
                    }}
                    onSave={handleSaveBodyWeight}
                    onClear={handleClearBodyWeight}
                    onClose={closeBodyWeightEditor}
                  />
                </GlassView>
              ) : (
                <View
                  style={[
                    styles.drawerSurface,
                    {
                      backgroundColor: overlayFallbackBg,
                      borderTopColor: theme.glass.border,
                      borderTopWidth: isHighContrast ? 1 : 0.5,
                    },
                  ]}
                >
                  <BodyWeightSheetContent
                    unit={weightUnit}
                    value={bodyWeightInput}
                    error={bodyWeightError}
                    hasExistingValue={settings.user_bodyweight_kg !== null}
                    bottomPadding={
                      keyboardVisible
                        ? spacing.lg
                        : Math.max(insets.bottom, spacing.lg) +
                          drawerBottomOffset
                    }
                    onChangeText={(text) => {
                      setBodyWeightInput(text);
                      if (bodyWeightError) {
                        setBodyWeightError(null);
                      }
                    }}
                    onSave={handleSaveBodyWeight}
                    onClear={handleClearBodyWeight}
                    onClose={closeBodyWeightEditor}
                  />
                </View>
              )}
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      ) : null}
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
}

function SettingSwitchRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
  trackColor,
}: SettingSwitchRowProps) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.settingRow}>
      <View style={styles.rowIconWrap}>
        <View
          style={[
            styles.itemIcon,
            { backgroundColor: theme.surface.cardSubtle },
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
        <Text style={[typography.caption, { color: theme.text.secondary }]}>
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
}

function DataActionRow({
  icon,
  title,
  subtitle,
  busy,
  disabled,
  destructiveAccent = false,
  onPress,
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
                : theme.surface.cardSubtle,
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
        <Text style={[typography.caption, { color: theme.text.secondary }]}>
          {subtitle}
        </Text>
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={theme.text.primary} />
      ) : (
        <AppSymbol
          name="chevron.right"
          size={13}
          color={theme.text.muted}
          weight="semibold"
        />
      )}
    </Pressable>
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
  const { theme } = useAppTheme();

  return (
    <View style={[styles.bwSheetInner, { paddingBottom: bottomPadding }]}>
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
            returnKeyType="done"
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
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.xs,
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
    gap: 4,
  },
  segmentedButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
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
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
  },
  overlayKeyboardWrap: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  overlaySheetWrap: {
    width: '100%',
  },
  drawerSurface: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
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
});
