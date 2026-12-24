import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  Dimensions,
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

import { MesocycleReportSheet } from '@/components/mesocycle/MesocycleReportSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import {
  buildMesocycleSchedule,
  formatIsoDateShort,
  formatLocalDateIso,
  MESOCYCLE_DEFAULT_ENDING_RIR,
  MESOCYCLE_DEFAULT_INCLUDE_DELOAD,
  MESOCYCLE_DEFAULT_PLANNED_WEEKS,
  MESOCYCLE_DEFAULT_STARTING_RIR,
  MESOCYCLE_DURATION_OPTIONS,
  MESOCYCLE_MAX_NAME_LENGTH,
  MESOCYCLE_RIR_CURVE_PRESETS,
  resolveMesocycleWeekState,
  validateMesocycleInput,
  type Mesocycle,
} from '@/domain/mesocycle';
import { useMesocycleStore } from '@/store/mesocycleStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface MesocycleSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
}

type SheetMode = 'overview' | 'create' | 'edit';

interface MesocycleSheetContentProps {
  readonly onClose: () => void;
  readonly onOpenReport: (mesocycle: Mesocycle) => void;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function triggerSelectionHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

function triggerSuccessHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
  }
}

function MesocycleSheetContent({
  onClose,
  onOpenReport,
}: MesocycleSheetContentProps) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const mesocycles = useMesocycleStore((state) => state.mesocycles);
  const activeMesocycle = useMesocycleStore((state) => state.activeMesocycle);
  const createMesocycle = useMesocycleStore((state) => state.createMesocycle);
  const updateMesocycle = useMesocycleStore((state) => state.updateMesocycle);
  const startDeloadEarly = useMesocycleStore((state) => state.startDeloadEarly);
  const completeActiveMesocycle = useMesocycleStore(
    (state) => state.completeActiveMesocycle,
  );
  const deleteMesocycle = useMesocycleStore((state) => state.deleteMesocycle);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const completedMesocycles = mesocycles.filter(
    (item) => item.status !== 'active',
  );

  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [mode, setMode] = useState<SheetMode>(() =>
    activeMesocycle ? 'overview' : 'create',
  );
  const [historyExpanded, setHistoryExpanded] = useState(false);

  // Form state
  const defaultBlockName = `Ipertrofia — Blocco ${completedMesocycles.length + 1}`;
  const [name, setName] = useState(() =>
    activeMesocycle ? activeMesocycle.name : defaultBlockName,
  );
  const [plannedWeeks, setPlannedWeeks] = useState<number>(() =>
    activeMesocycle
      ? activeMesocycle.planned_weeks
      : MESOCYCLE_DEFAULT_PLANNED_WEEKS,
  );
  const [includeDeload, setIncludeDeload] = useState<boolean>(() =>
    activeMesocycle
      ? activeMesocycle.include_deload
      : MESOCYCLE_DEFAULT_INCLUDE_DELOAD,
  );
  const [startingRir, setStartingRir] = useState<number>(() =>
    activeMesocycle
      ? activeMesocycle.starting_rir
      : MESOCYCLE_DEFAULT_STARTING_RIR,
  );
  const [endingRir, setEndingRir] = useState<number>(() =>
    activeMesocycle
      ? activeMesocycle.ending_rir
      : MESOCYCLE_DEFAULT_ENDING_RIR,
  );
  const [errorText, setErrorText] = useState<string | null>(null);

  const translateY = useSharedValue(0);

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

  const handleDismiss = () => {
    Keyboard.dismiss();
    triggerLightHaptic();
    onClose();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      onClose();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [onClose]);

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
        runOnJS(handleDismiss)();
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

  const populateFormFromMesocycle = (mesocycle: Mesocycle) => {
    setName(mesocycle.name);
    setPlannedWeeks(mesocycle.planned_weeks);
    setIncludeDeload(mesocycle.include_deload);
    setStartingRir(mesocycle.starting_rir);
    setEndingRir(mesocycle.ending_rir);
    setErrorText(null);
  };

  const resetFormForNew = (nextIndex: number) => {
    setName(`Ipertrofia — Blocco ${nextIndex}`);
    setPlannedWeeks(MESOCYCLE_DEFAULT_PLANNED_WEEKS);
    setIncludeDeload(MESOCYCLE_DEFAULT_INCLUDE_DELOAD);
    setStartingRir(MESOCYCLE_DEFAULT_STARTING_RIR);
    setEndingRir(MESOCYCLE_DEFAULT_ENDING_RIR);
    setErrorText(null);
  };

  const handleEnterEdit = () => {
    if (!activeMesocycle) {
      return;
    }
    triggerLightHaptic();
    populateFormFromMesocycle(activeMesocycle);
    setMode('edit');
  };

  const handleSubmitForm = () => {
    const startDate =
      mode === 'edit' && activeMesocycle
        ? activeMesocycle.start_date
        : formatLocalDateIso(new Date());

    const validation = validateMesocycleInput({
      name,
      start_date: startDate,
      planned_weeks: plannedWeeks,
      include_deload: includeDeload,
      starting_rir: startingRir,
      ending_rir: endingRir,
    });

    if (!validation.ok) {
      setErrorText(validation.error);
      return;
    }

    Keyboard.dismiss();

    try {
      if (mode === 'edit' && activeMesocycle) {
        const updated = updateMesocycle(activeMesocycle.id, validation.value);
        triggerSuccessHaptic();
        showToast({
          title: 'Mesociclo aggiornato',
          subtitle: updated.name,
          symbol: 'calendar.badge.clock',
          tone: 'positive',
        });
        setMode('overview');
      } else {
        const created = createMesocycle(validation.value);
        triggerSuccessHaptic();
        showToast({
          title: 'Mesociclo avviato',
          subtitle: `${created.name} · ${created.planned_weeks} sett.`,
          symbol: 'calendar.badge.clock',
          tone: 'positive',
        });
        onClose();
      }
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile salvare il mesociclo.';
      setErrorText(msg);
    }
  };

  const handleStartDeloadEarly = () => {
    if (!activeMesocycle) {
      return;
    }
    triggerLightHaptic();
    Alert.alert(
      'Anticipa Deload',
      'Vuoi passare subito alla settimana di Deload (-15% carico / -1 serie)?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Attiva Deload',
          onPress: () => {
            const updated = startDeloadEarly(new Date());
            if (updated) {
              triggerSuccessHaptic();
              showToast({
                title: 'Settimana di Deload attiva',
                subtitle: '-15% carico · -1 serie',
                symbol: 'arrow.down.circle.fill',
                tone: 'neutral',
              });
            }
          },
        },
      ],
    );
  };

  const handleCompleteActive = () => {
    if (!activeMesocycle) {
      return;
    }
    triggerLightHaptic();
    Alert.alert(
      'Concludi mesociclo',
      `Vuoi concludere "${activeMesocycle.name}" e spostarlo nello storico dei mesocicli completati?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Concludi',
          style: 'destructive',
          onPress: () => {
            const completed = completeActiveMesocycle();
            if (completed) {
              triggerSuccessHaptic();
              showToast({
                title: 'Mesociclo concluso',
                subtitle: completed.name,
                symbol: 'flag.checkered',
                tone: 'neutral',
              });
              resetFormForNew(completedMesocycles.length + 2);
              setMode('create');
              onOpenReport(completed);
            }
          },
        },
      ],
    );
  };

  const handleDeleteCompleted = (meso: Mesocycle) => {
    triggerLightHaptic();
    Alert.alert(
      'Elimina mesociclo',
      `Vuoi eliminare definitivamente "${meso.name}" dallo storico?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            deleteMesocycle(meso.id);
            showToast({
              title: 'Mesociclo eliminato',
              subtitle: meso.name,
              symbol: 'trash',
              tone: 'neutral',
            });
          },
        },
      ],
    );
  };

  const effectiveMode: SheetMode =
    mode === 'overview' && !activeMesocycle ? 'create' : mode;

  const previewSchedule = buildMesocycleSchedule({
    planned_weeks: plannedWeeks,
    include_deload: includeDeload,
    starting_rir: startingRir,
    ending_rir: endingRir,
  });

  const activeWeekState = activeMesocycle
    ? resolveMesocycleWeekState(activeMesocycle)
    : null;

  const sheetBg = theme.overlay.sheetSurface;
  const maxSheetHeight = Math.round(Dimensions.get('window').height * 0.88);
  const bottomPadding = keyboardVisible ? 12 : Math.max(insets.bottom, 14);

  const headerEyebrow =
    effectiveMode === 'create'
      ? 'NUOVO MESOCICLO'
      : effectiveMode === 'edit'
        ? 'MODIFICA MESOCICLO'
        : 'MESOCICLO ATTIVO';

  const headerTitle =
    effectiveMode === 'create'
      ? 'Pianifica mesociclo'
      : effectiveMode === 'edit'
        ? 'Modifica blocco'
        : (activeMesocycle?.name ?? 'Mesociclo');

  const renderCompletedHistorySection = () => {
    if (completedMesocycles.length === 0) {
      return null;
    }

    return (
      <View
        style={[
          styles.historySection,
          {
            borderTopColor: theme.surface.divider,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            setHistoryExpanded((prev) => !prev);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Mesocicli completati (${completedMesocycles.length})`}
          style={({ pressed }) => [
            styles.historyToggleRow,
            { opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={styles.historyToggleLeft}>
            <AppSymbol
              name="flag.checkered"
              size={14}
              color={theme.text.secondary}
              weight="semibold"
            />
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Mesocicli completati
            </Text>
            <View
              style={[
                styles.historyCountPill,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <MonoText variant="micro" color={theme.text.secondary}>
                {completedMesocycles.length}
              </MonoText>
            </View>
          </View>
          <AppSymbol
            name={historyExpanded ? 'chevron.up' : 'chevron.down'}
            size={13}
            color={theme.text.muted}
            weight="semibold"
          />
        </Pressable>

        {historyExpanded ? (
          <View style={styles.historyList}>
            {completedMesocycles.map((item) => {
              const completedDateStr = item.completed_at
                ? formatIsoDateShort(
                    formatLocalDateIso(new Date(item.completed_at)),
                  )
                : null;
              return (
                <View
                  key={item.id}
                  style={[
                    styles.historyItemCard,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      onOpenReport(item);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Apri report di ${item.name}`}
                    style={({ pressed }) => [
                      styles.historyItemOpenRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View style={styles.historyItemTextBlock}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.historyItemName,
                          { color: theme.text.primary },
                        ]}
                      >
                        {item.name}
                      </Text>
                      <MonoText variant="micro" color={theme.text.secondary}>
                        {formatIsoDateShort(item.start_date)}
                        {completedDateStr ? ` → ${completedDateStr}` : ''} ·{' '}
                        {item.planned_weeks} sett. · RIR {item.starting_rir}→
                        {item.ending_rir}
                      </MonoText>
                    </View>
                    <AppSymbol
                      name="chevron.right"
                      size={13}
                      color={theme.text.muted}
                      weight="semibold"
                    />
                  </Pressable>

                  <Pressable
                    onPress={() => handleDeleteCompleted(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Elimina mesociclo ${item.name}`}
                    style={({ pressed }) => [
                      styles.historyDeleteBtn,
                      { opacity: pressed ? 0.65 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="trash"
                      size={15}
                      color={theme.text.muted}
                      weight="semibold"
                    />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View
      accessibilityViewIsModal
      pointerEvents="box-none"
      style={styles.overlayRoot}
    >
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
        exiting={reduceMotion ? undefined : FadeOut.duration(130)}
        style={[styles.backdrop, { backgroundColor: theme.overlay.scrim }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel="Chiudi gestione mesociclo"
        />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={styles.keyboardAvoiding}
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
          <Animated.View style={sheetDragStyle}>
            <View
              style={[
                styles.sheetSurface,
                {
                  maxHeight: maxSheetHeight,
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
              {/* Single grabber + header pan area */}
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

                  <View style={styles.headerRow}>
                    <View style={styles.titleBlock}>
                      <Text
                        style={[
                          typography.micro,
                          {
                            color:
                              effectiveMode === 'overview' &&
                              activeWeekState?.isDeloadWeek
                                ? theme.accent.warning
                                : theme.brand.primary,
                          },
                        ]}
                      >
                        {headerEyebrow}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[typography.h2, { color: theme.text.primary }]}
                      >
                        {headerTitle}
                      </Text>
                    </View>

                    <LiquidGlassButton
                      variant="circle"
                      size="md"
                      tone="neutral"
                      icon="xmark"
                      iconSize={15}
                      iconWeight="bold"
                      accessibilityLabel="Chiudi"
                      onPress={handleDismiss}
                    />
                  </View>
                </View>
              </GestureDetector>

              <ScrollView
                bounces={false}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollBody}
              >
                {effectiveMode === 'overview' &&
                activeMesocycle &&
                activeWeekState ? (
                  <View style={styles.sectionStack}>
                    {/* Current Week Summary Banner */}
                    <View
                      style={[
                        styles.statusBanner,
                        {
                          backgroundColor: activeWeekState.isDeloadWeek
                            ? theme.accent.warningSoft
                            : theme.brand.soft,
                          borderColor: activeWeekState.isDeloadWeek
                            ? theme.accent.warning
                            : theme.brand.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <View style={styles.statusBannerTop}>
                        <MonoText
                          variant="h2"
                          color={
                            activeWeekState.isDeloadWeek
                              ? theme.accent.warning
                              : theme.brand.primary
                          }
                        >
                          Sett. {activeWeekState.currentWeek} /{' '}
                          {activeWeekState.plannedWeeks}
                        </MonoText>
                        <MonoText variant="micro" color={theme.text.secondary}>
                          Inizio {formatIsoDateShort(activeMesocycle.start_date)}
                        </MonoText>
                      </View>

                      <View style={styles.statusBannerBottom}>
                        <AppSymbol
                          name={
                            activeWeekState.isDeloadWeek
                              ? 'arrow.down.circle.fill'
                              : 'target'
                          }
                          size={15}
                          color={
                            activeWeekState.isDeloadWeek
                              ? theme.accent.warning
                              : theme.brand.primary
                          }
                          weight="semibold"
                        />
                        <MonoText
                          variant="body"
                          color={theme.text.primary}
                          style={styles.statusBannerTarget}
                        >
                          {activeWeekState.isDeloadWeek
                            ? 'Deload · -15% carico / -1 serie'
                            : `Target RIR ${activeWeekState.targetRir}`}
                        </MonoText>
                        <MonoText
                          variant="micro"
                          color={
                            activeWeekState.isOverdue
                              ? theme.accent.warning
                              : theme.text.secondary
                          }
                        >
                          {activeWeekState.isOverdue
                            ? 'Completato'
                            : `${activeWeekState.daysRemainingInWeek}g rimasti`}
                        </MonoText>
                      </View>
                    </View>

                    {/* Full Weekly Timeline */}
                    <View style={styles.timelineBlock}>
                      <Text
                        style={[
                          typography.micro,
                          { color: theme.text.secondary },
                        ]}
                      >
                        TIMELINE SETTIMANALE
                      </Text>

                      <View style={styles.timelineList}>
                        {activeWeekState.schedule.map((week) => {
                          const isCurrent =
                            !activeWeekState.isOverdue &&
                            week.weekNumber === activeWeekState.currentWeek;
                          const isDone =
                            activeWeekState.isOverdue ||
                            week.weekNumber < activeWeekState.currentWeek;

                          const accentColor = week.isDeload
                            ? theme.accent.warning
                            : theme.brand.primary;
                          const rowBg = isCurrent
                            ? week.isDeload
                              ? theme.accent.warningSoft
                              : theme.brand.soft
                            : theme.surface.cardSubtle;
                          const rowBorder = isCurrent
                            ? week.isDeload
                              ? theme.accent.warning
                              : theme.brand.border
                            : theme.surface.border;

                          return (
                            <View
                              key={week.weekNumber}
                              style={[
                                styles.timelineRow,
                                {
                                  backgroundColor: rowBg,
                                  borderColor: rowBorder,
                                  borderWidth: theme.surface.borderWidth,
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.timelineWeekBadge,
                                  {
                                    backgroundColor: isCurrent
                                      ? accentColor
                                      : isDone
                                        ? theme.accent.positiveSoft
                                        : theme.surface.card,
                                  },
                                ]}
                              >
                                {isDone ? (
                                  <AppSymbol
                                    name="checkmark"
                                    size={12}
                                    color={theme.accent.positive}
                                    weight="bold"
                                  />
                                ) : (
                                  <MonoText
                                    variant="micro"
                                    color={
                                      isCurrent
                                        ? theme.brand.onPrimary
                                        : theme.text.secondary
                                    }
                                    style={styles.timelineWeekBadgeText}
                                  >
                                    S{week.weekNumber}
                                  </MonoText>
                                )}
                              </View>

                              <View style={styles.timelineRowCenter}>
                                <View style={styles.timelineRowTitleLine}>
                                  <MonoText
                                    variant="body"
                                    color={theme.text.primary}
                                    style={styles.timelineRowTitle}
                                  >
                                    Settimana {week.weekNumber}
                                  </MonoText>
                                  {isCurrent ? (
                                    <View
                                      style={[
                                        styles.currentChip,
                                        { backgroundColor: accentColor },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          typography.micro,
                                          { color: theme.brand.onPrimary },
                                        ]}
                                      >
                                        ATTUALE
                                      </Text>
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={[
                                    typography.microSubtle,
                                    { color: theme.text.secondary },
                                  ]}
                                >
                                  {week.isDeload
                                    ? 'Scarico fatica (-15% carico, -1 serie)'
                                    : isDone
                                      ? 'Settimana conclusa'
                                      : 'Accumulo progressivo'}
                                </Text>
                              </View>

                              <MonoText
                                variant="caption"
                                color={accentColor}
                                style={styles.timelineRowTarget}
                              >
                                {week.isDeload
                                  ? 'Deload'
                                  : `RIR ${week.targetRir}`}
                              </MonoText>
                            </View>
                          );
                        })}
                      </View>
                    </View>

                    {/* Quick Actions */}
                    <View style={styles.quickActionsStack}>
                      <View style={styles.quickActionsRow}>
                        <Pressable
                          onPress={handleEnterEdit}
                          accessibilityRole="button"
                          accessibilityLabel="Modifica mesociclo"
                          style={({ pressed }) => [
                            styles.quickSecondaryBtn,
                            {
                              backgroundColor: theme.button.secondaryBg,
                              borderColor: theme.button.secondaryBorder,
                              borderWidth: theme.surface.borderWidth,
                              opacity: pressed ? 0.78 : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="pencil"
                            size={14}
                            color={theme.button.secondaryText}
                            weight="semibold"
                          />
                          <Text
                            style={[
                              typography.caption,
                              styles.quickBtnLabel,
                              { color: theme.button.secondaryText },
                            ]}
                          >
                            Modifica
                          </Text>
                        </Pressable>

                        {!activeWeekState.isDeloadWeek ? (
                          <Pressable
                            onPress={handleStartDeloadEarly}
                            accessibilityRole="button"
                            accessibilityLabel="Anticipa Deload"
                            style={({ pressed }) => [
                              styles.quickWarningBtn,
                              {
                                backgroundColor: theme.accent.warningSoft,
                                borderColor: theme.accent.warning,
                                borderWidth: theme.surface.borderWidth,
                                opacity: pressed ? 0.78 : 1,
                              },
                            ]}
                          >
                            <AppSymbol
                              name="arrow.down.circle.fill"
                              size={14}
                              color={theme.accent.warning}
                              weight="semibold"
                            />
                            <Text
                              style={[
                                typography.caption,
                                styles.quickBtnLabel,
                                { color: theme.accent.warning },
                              ]}
                            >
                              Anticipa Deload
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>

                      <Pressable
                        onPress={() => {
                          triggerLightHaptic();
                          onOpenReport(activeMesocycle);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Apri report parziale del mesociclo attivo"
                        style={({ pressed }) => [
                          styles.partialReportBtn,
                          {
                            backgroundColor: theme.brand.soft,
                            borderColor: theme.brand.border,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed ? 0.78 : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="chart.bar.doc.horizontal"
                          size={14}
                          color={theme.brand.primary}
                          weight="semibold"
                        />
                        <Text
                          style={[
                            typography.caption,
                            styles.quickBtnLabel,
                            { color: theme.brand.primary },
                          ]}
                        >
                          Report parziale
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={handleCompleteActive}
                        accessibilityRole="button"
                        accessibilityLabel="Concludi mesociclo"
                        style={({ pressed }) => [
                          styles.completeBtn,
                          {
                            backgroundColor: theme.accent.dangerSoft,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed ? 0.78 : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="flag.checkered"
                          size={14}
                          color={theme.accent.danger}
                          weight="semibold"
                        />
                        <Text
                          style={[
                            typography.caption,
                            styles.quickBtnLabel,
                            { color: theme.accent.danger },
                          ]}
                        >
                          Concludi mesociclo
                        </Text>
                      </Pressable>
                    </View>

                    {renderCompletedHistorySection()}
                  </View>
                ) : (
                  <View style={styles.sectionStack}>
                    {/* Name Input */}
                    <View style={styles.fieldGroup}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Nome blocco
                      </Text>
                      <TextInput
                        value={name}
                        onChangeText={(text) => {
                          setName(text);
                          if (errorText) {
                            setErrorText(null);
                          }
                        }}
                        placeholder="es. Ipertrofia — Blocco 1"
                        placeholderTextColor={theme.text.muted}
                        maxLength={MESOCYCLE_MAX_NAME_LENGTH}
                        returnKeyType="done"
                        accessibilityLabel="Nome blocco mesociclo"
                        style={[
                          typography.body,
                          styles.textInput,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: errorText
                              ? theme.accent.danger
                              : theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                            color: theme.text.primary,
                          },
                        ]}
                      />
                    </View>

                    {/* Duration Selector: 4 | 5 | 6 | 7 | 8 sett. */}
                    <View style={styles.fieldGroup}>
                      <View style={styles.fieldLabelRow}>
                        <Text
                          style={[
                            typography.caption,
                            { color: theme.text.secondary },
                          ]}
                        >
                          Durata
                        </Text>
                        <MonoText variant="caption" color={theme.brand.primary}>
                          {plannedWeeks} sett.
                        </MonoText>
                      </View>
                      <View style={styles.pillsRow}>
                        {MESOCYCLE_DURATION_OPTIONS.map((weeks) => {
                          const selected = plannedWeeks === weeks;
                          return (
                            <Pressable
                              key={weeks}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setPlannedWeeks(weeks);
                                if (errorText) {
                                  setErrorText(null);
                                }
                              }}
                              accessibilityRole="radio"
                              accessibilityState={{ selected }}
                              accessibilityLabel={`${weeks} settimane`}
                              style={({ pressed }) => [
                                styles.durationPill,
                                {
                                  backgroundColor: selected
                                    ? theme.brand.primary
                                    : theme.surface.cardSubtle,
                                  borderColor: selected
                                    ? theme.brand.primary
                                    : theme.surface.border,
                                  borderWidth: theme.surface.borderWidth,
                                  opacity: pressed && !selected ? 0.78 : 1,
                                },
                              ]}
                            >
                              <MonoText
                                variant="body"
                                color={
                                  selected
                                    ? theme.brand.onPrimary
                                    : theme.text.primary
                                }
                                style={styles.pillStrongText}
                              >
                                {weeks}
                              </MonoText>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    {/* Deload Switch */}
                    <View
                      style={[
                        styles.switchCard,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <View style={styles.switchTextBlock}>
                        <Text
                          style={[
                            typography.body,
                            { color: theme.text.primary },
                          ]}
                        >
                          Settimana di Deload finale
                        </Text>
                        <Text
                          style={[
                            typography.microSubtle,
                            { color: theme.text.secondary },
                          ]}
                        >
                          -15% carico e -1 serie nell&apos;ultima settimana
                        </Text>
                      </View>
                      <Switch
                        value={includeDeload}
                        onValueChange={(value) => {
                          triggerSelectionHaptic();
                          setIncludeDeload(value);
                        }}
                        trackColor={{
                          false: theme.surface.card,
                          true: theme.brand.primary,
                        }}
                        ios_backgroundColor={theme.surface.card}
                        thumbColor="#FFFFFF"
                        accessibilityLabel="Settimana di Deload finale"
                      />
                    </View>

                    {/* RIR Curve Selector */}
                    <View style={styles.fieldGroup}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Curva RIR (accumulo)
                      </Text>
                      <View style={styles.pillsRow}>
                        {MESOCYCLE_RIR_CURVE_PRESETS.map((preset) => {
                          const selected =
                            startingRir === preset.startingRir &&
                            endingRir === preset.endingRir;
                          return (
                            <Pressable
                              key={preset.id}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setStartingRir(preset.startingRir);
                                setEndingRir(preset.endingRir);
                                if (errorText) {
                                  setErrorText(null);
                                }
                              }}
                              accessibilityRole="radio"
                              accessibilityState={{ selected }}
                              accessibilityLabel={`Curva RIR ${preset.label}`}
                              style={({ pressed }) => [
                                styles.curvePill,
                                {
                                  backgroundColor: selected
                                    ? theme.brand.primary
                                    : theme.surface.cardSubtle,
                                  borderColor: selected
                                    ? theme.brand.primary
                                    : theme.surface.border,
                                  borderWidth: theme.surface.borderWidth,
                                  opacity: pressed && !selected ? 0.78 : 1,
                                },
                              ]}
                            >
                              <MonoText
                                variant="caption"
                                color={
                                  selected
                                    ? theme.brand.onPrimary
                                    : theme.text.primary
                                }
                                style={styles.pillStrongText}
                              >
                                {preset.label}
                              </MonoText>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    {/* Live Preview Strip */}
                    <View style={styles.fieldGroup}>
                      <Text
                        style={[
                          typography.micro,
                          { color: theme.text.secondary },
                        ]}
                      >
                        ANTEPRIMA SETTIMANE
                      </Text>
                      <View style={styles.previewStrip}>
                        {previewSchedule.map((week) => (
                          <View
                            key={week.weekNumber}
                            style={[
                              styles.previewChip,
                              {
                                backgroundColor: week.isDeload
                                  ? theme.accent.warningSoft
                                  : theme.brand.soft,
                                borderColor: week.isDeload
                                  ? theme.accent.warning
                                  : theme.brand.border,
                                borderWidth: theme.surface.borderWidth,
                              },
                            ]}
                          >
                            <MonoText
                              variant="micro"
                              color={
                                week.isDeload
                                  ? theme.accent.warning
                                  : theme.text.secondary
                              }
                            >
                              S{week.weekNumber}
                            </MonoText>
                            <MonoText
                              variant="caption"
                              color={
                                week.isDeload
                                  ? theme.accent.warning
                                  : theme.brand.primary
                              }
                              style={styles.previewChipValue}
                            >
                              {week.isDeload
                                ? 'Deload'
                                : `RIR ${week.targetRir}`}
                            </MonoText>
                          </View>
                        ))}
                      </View>
                    </View>

                    {errorText ? (
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.accent.danger },
                        ]}
                      >
                        {errorText}
                      </Text>
                    ) : null}

                    {/* Footer Submit Actions */}
                    <View style={styles.footerActionsRow}>
                      {effectiveMode === 'edit' ? (
                        <Pressable
                          onPress={() => {
                            Keyboard.dismiss();
                            setErrorText(null);
                            setMode('overview');
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Annulla modifiche"
                          style={({ pressed }) => [
                            styles.footerSecondaryBtn,
                            {
                              backgroundColor: theme.button.secondaryBg,
                              borderColor: theme.button.secondaryBorder,
                              borderWidth: theme.surface.borderWidth,
                              opacity: pressed ? 0.78 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.body,
                              styles.quickBtnLabel,
                              { color: theme.button.secondaryText },
                            ]}
                          >
                            Indietro
                          </Text>
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={handleSubmitForm}
                        accessibilityRole="button"
                        accessibilityLabel={
                          effectiveMode === 'edit'
                            ? 'Salva modifiche mesociclo'
                            : 'Avvia mesociclo'
                        }
                        style={({ pressed }) => [
                          styles.footerPrimaryBtn,
                          {
                            backgroundColor: theme.brand.primary,
                            opacity: pressed ? 0.86 : 1,
                            transform: [{ scale: pressed ? 0.985 : 1 }],
                          },
                        ]}
                      >
                        <AppSymbol
                          name={
                            effectiveMode === 'edit' ? 'checkmark' : 'play.fill'
                          }
                          size={14}
                          color={theme.brand.onPrimary}
                          weight="bold"
                        />
                        <Text
                          style={[
                            typography.body,
                            styles.footerPrimaryLabel,
                            { color: theme.brand.onPrimary },
                          ]}
                        >
                          {effectiveMode === 'edit'
                            ? 'Salva modifiche'
                            : 'Avvia mesociclo'}
                        </Text>
                      </Pressable>
                    </View>

                    {effectiveMode === 'create'
                      ? renderCompletedHistorySection()
                      : null}
                  </View>
                )}
              </ScrollView>
            </View>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

export function MesocycleSheet({ visible, onClose }: MesocycleSheetProps) {
  const [reportMesocycle, setReportMesocycle] = useState<Mesocycle | null>(
    null,
  );

  useEffect(() => {
    if (!visible) {
      setReportMesocycle(null);
    }
  }, [visible]);

  return (
    <>
      <RootSheetPortal visible={visible} onRequestClose={onClose}>
        {visible ? (
          <MesocycleSheetContent
            onClose={onClose}
            onOpenReport={(meso) => setReportMesocycle(meso)}
          />
        ) : null}
      </RootSheetPortal>

      <MesocycleReportSheet
        visible={visible && reportMesocycle !== null}
        mesocycle={reportMesocycle}
        onClose={() => setReportMesocycle(null)}
        onStartNewMesocycle={() => setReportMesocycle(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 75,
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
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetSurface: {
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
    elevation: 20,
  },
  dragHeaderArea: {
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  scrollBody: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sectionStack: {
    gap: spacing.lg,
  },
  fieldGroup: {
    gap: spacing.sm,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  durationPill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  curvePill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  pillStrongText: {
    fontWeight: '700',
  },
  switchCard: {
    minHeight: touchTargets.sessionControl + 8,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  switchTextBlock: {
    flex: 1,
    gap: 2,
  },
  previewStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewChip: {
    minWidth: 68,
    flexGrow: 1,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  previewChipValue: {
    fontWeight: '700',
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  footerSecondaryBtn: {
    flex: 0.85,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  footerPrimaryBtn: {
    flex: 1.35,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
  },
  footerPrimaryLabel: {
    fontWeight: '700',
  },
  statusBanner: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
    gap: spacing.sm,
  },
  statusBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statusBannerBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statusBannerTarget: {
    flex: 1,
    fontWeight: '600',
  },
  timelineBlock: {
    gap: spacing.sm,
  },
  timelineList: {
    gap: spacing.sm,
  },
  timelineRow: {
    borderRadius: radii.input + 2,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  timelineWeekBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineWeekBadgeText: {
    fontWeight: '700',
  },
  timelineRowCenter: {
    flex: 1,
    gap: 2,
  },
  timelineRowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timelineRowTitle: {
    fontWeight: '600',
  },
  currentChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  timelineRowTarget: {
    fontWeight: '700',
  },
  quickActionsStack: {
    gap: spacing.sm,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  quickSecondaryBtn: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  quickWarningBtn: {
    flex: 1.25,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  completeBtn: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  partialReportBtn: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  quickBtnLabel: {
    fontWeight: '700',
  },
  historySection: {
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  historyToggleRow: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  historyToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  historyCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  historyList: {
    gap: spacing.sm,
  },
  historyItemCard: {
    borderRadius: radii.input + 2,
    ...continuousCurve,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  historyItemOpenRow: {
    flex: 1,
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  historyItemTextBlock: {
    flex: 1,
    gap: 2,
  },
  historyItemName: {
    fontWeight: '600',
  },
  historyDeleteBtn: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
