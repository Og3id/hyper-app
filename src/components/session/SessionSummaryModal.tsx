import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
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
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import type {
  RoutineDiffResult,
  RoutineUpdateMode,
} from '@/domain/routineDiff';
import { formatWeight, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { CompletedSessionSummary } from '@/types/domain';

export interface SessionSummaryModalProps {
  summary: CompletedSessionSummary | null;
  weightUnit: WeightUnit;
  routineDiff?: RoutineDiffResult | null;
  routineName?: string | null;
  onUpdateRoutine?: (
    summary: CompletedSessionSummary,
    mode: 'targets_only' | 'full',
  ) => boolean;
  onSaveAsRoutine?: (summary: CompletedSessionSummary) => boolean;
  onClose: (notes?: string | null) => void;
}

function formatDurationHuman(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildShareSummaryText(
  summary: CompletedSessionSummary,
  weightUnit: WeightUnit,
): string {
  const lines: string[] = [
    `HYPER — ${summary.title}`,
    `Durata: ${formatDurationHuman(summary.durationSec)}`,
    `Volume totale: ${formatWeight(summary.totalVolumeKg, weightUnit, 0)}`,
    `Serie allenanti: ${summary.workingSetsCount}`,
  ];

  const prDetails = summary.prDetails ?? [];
  if (prDetails.length > 0) {
    lines.push('');
    lines.push(
      summary.prCount === 1
        ? 'Nuovo Record Personale:'
        : `Nuovi Record Personali (${summary.prCount}):`,
    );
    for (const detail of prDetails) {
      const perf =
        detail.weightKg !== null && detail.reps !== null
          ? ` — ${formatWeight(detail.weightKg, weightUnit, 1)} x ${detail.reps}`
          : '';
      const labels =
        detail.labels.length > 0 ? ` (${detail.labels.join(', ')})` : '';
      lines.push(`• ${detail.exerciseName}${perf}${labels}`);
    }
  } else if (summary.prCount > 0) {
    lines.push(`Nuovi PR: ${summary.prCount}`);
  }

  return lines.join('\n');
}

export function SessionSummaryModal({
  summary,
  weightUnit,
  routineDiff,
  routineName,
  onUpdateRoutine,
  onSaveAsRoutine,
  onClose,
}: SessionSummaryModalProps) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const translateY = useSharedValue(0);
  const [savedRoutineForSessionId, setSavedRoutineForSessionId] = useState<
    string | null
  >(null);
  const [routineChoiceState, setRoutineChoiceState] = useState<{
    sessionId: string | null;
    selectedMode: RoutineUpdateMode;
    appliedMode: 'targets_only' | 'full' | null;
  }>({ sessionId: null, selectedMode: 'keep', appliedMode: null });
  const [isSharing, setIsSharing] = useState(false);
  const [notesState, setNotesState] = useState<{
    sessionId: string | null;
    text: string;
  }>({ sessionId: null, text: '' });

  const notesDraft =
    summary && notesState.sessionId === summary.id
      ? notesState.text
      : (summary?.notes ?? '');

  const selectedRoutineMode: RoutineUpdateMode =
    summary && routineChoiceState.sessionId === summary.id
      ? routineChoiceState.selectedMode
      : 'keep';

  const appliedRoutineMode: 'targets_only' | 'full' | null =
    summary && routineChoiceState.sessionId === summary.id
      ? routineChoiceState.appliedMode
      : null;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const canUpdateRoutine =
    Boolean(summary) &&
    Boolean(onUpdateRoutine) &&
    Boolean(summary?.templateDayId) &&
    Boolean(routineDiff?.hasRoutine) &&
    Boolean(routineDiff?.hasAnyChanges);

  const handleConfirmClose = () => {
    if (!summary) {
      return;
    }
    Keyboard.dismiss();
    if (
      canUpdateRoutine &&
      onUpdateRoutine &&
      appliedRoutineMode === null &&
      selectedRoutineMode !== 'keep'
    ) {
      onUpdateRoutine(summary, selectedRoutineMode);
    }
    onClose(notesDraft);
  };

  const headerPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(handleConfirmClose)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  useEffect(() => {
    translateY.value = 0;
    if (!summary) {
      return;
    }

    Keyboard.dismiss();
  }, [summary, translateY]);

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
    if (!summary) {
      return;
    }

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleConfirmClose();
      return true;
    });

    return () => {
      backSub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, notesDraft, selectedRoutineMode, appliedRoutineMode, canUpdateRoutine]);

  const sheetDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!summary) {
    return (
      <RootSheetPortal visible={false}>{null}</RootSheetPortal>
    );
  }

  const prDetails = summary.prDetails ?? [];
  const canSaveAsRoutine =
    Boolean(onSaveAsRoutine) &&
    !summary.templateDayId &&
    summary.exerciseCount > 0;
  const isRoutineSaved = savedRoutineForSessionId === summary.id;

  const routineUpdateOptions: readonly {
    readonly mode: RoutineUpdateMode;
    readonly title: string;
    readonly subtitle: string;
  }[] = canUpdateRoutine && routineDiff
    ? [
        {
          mode: 'keep',
          title: 'Mantieni originale',
          subtitle: 'Salva solo nello storico allenamenti',
        },
        ...(routineDiff.hasTargetChanges
          ? [
              {
                mode: 'targets_only' as const,
                title: 'Aggiorna solo carichi e ripetizioni',
                subtitle:
                  'Aggiorna pesi, ripetizioni, durata, distanza e serie sugli esercizi esistenti',
              },
            ]
          : []),
        ...(routineDiff.hasStructureChanges
          ? [
              {
                mode: 'full' as const,
                title: 'Aggiorna esercizi, ordine e target',
                subtitle:
                  'Salva la nuova struttura della seduta, l’ordine e tutti i target',
              },
            ]
          : []),
      ]
    : [];

  const handleSelectRoutineMode = (nextMode: RoutineUpdateMode) => {
    if (appliedRoutineMode !== null) {
      return;
    }
    setRoutineChoiceState({
      sessionId: summary.id,
      selectedMode: nextMode,
      appliedMode: null,
    });
  };

  const handleApplyRoutineUpdate = () => {
    if (
      !onUpdateRoutine ||
      appliedRoutineMode !== null ||
      selectedRoutineMode === 'keep'
    ) {
      return;
    }
    Keyboard.dismiss();
    const ok = onUpdateRoutine(summary, selectedRoutineMode);
    if (ok) {
      setRoutineChoiceState({
        sessionId: summary.id,
        selectedMode: selectedRoutineMode,
        appliedMode: selectedRoutineMode,
      });
    }
  };

  const handleSaveAsRoutinePress = () => {
    if (!onSaveAsRoutine || isRoutineSaved) {
      return;
    }
    Keyboard.dismiss();
    const ok = onSaveAsRoutine(summary);
    if (ok) {
      setSavedRoutineForSessionId(summary.id);
    }
  };

  const handleSharePress = async () => {
    if (isSharing) {
      return;
    }
    Keyboard.dismiss();
    setIsSharing(true);
    try {
      await Share.share({
        title: `HYPER — ${summary.title}`,
        message: buildShareSummaryText(summary, weightUnit),
      });
    } catch {
      // Ignore user cancellation or transient native share dismissal
    } finally {
      setIsSharing(false);
    }
  };

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding = keyboardVisible ? 12 : Math.max(insets.bottom, 12);

  return (
    <RootSheetPortal visible={true} onRequestClose={handleConfirmClose}>
      <View
        accessibilityViewIsModal
        pointerEvents="box-none"
        style={styles.overlayRoot}
      >
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(180)}
          exiting={reduceMotion ? undefined : FadeOut.duration(140)}
          style={[
            styles.backdrop,
            { backgroundColor: theme.overlay.scrimStrong },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleConfirmClose}
            accessibilityRole="button"
            accessibilityLabel="Chiudi riepilogo e torna ad Allenamento"
          />
        </Animated.View>

        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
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
                <GestureDetector gesture={headerPanGesture}>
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

                    <View style={styles.headerBlock}>
                      <View
                        style={[
                          styles.heroBadge,
                          {
                            backgroundColor:
                              summary.prCount > 0
                                ? theme.accent.prSoft
                                : theme.accent.positiveSoft,
                          },
                        ]}
                      >
                        <AppSymbol
                          name={
                            summary.prCount > 0
                              ? 'trophy.fill'
                              : 'checkmark.circle.fill'
                          }
                          size={26}
                          color={
                            summary.prCount > 0
                              ? theme.accent.pr
                              : theme.accent.positive
                          }
                          weight="semibold"
                        />
                      </View>

                      <Text
                        style={[
                          typography.micro,
                          { color: theme.accent.positive },
                        ]}
                      >
                        SESSIONE SALVATA
                      </Text>
                      <Text
                        style={[
                          typography.h1,
                          styles.titleText,
                          { color: theme.text.primary },
                        ]}
                      >
                        {summary.title}
                      </Text>
                    </View>
                  </View>
                </GestureDetector>

                <ScrollView
                  bounces={false}
                  alwaysBounceVertical={false}
                  overScrollMode="never"
                  style={styles.summaryScroll}
                  contentContainerStyle={[
                    styles.summaryScrollContent,
                    { paddingBottom: bottomPadding },
                  ]}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >

              <View style={styles.metricsGrid}>
                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="clock.fill"
                    size={15}
                    color={theme.accent.rest}
                    weight="semibold"
                  />
                  <MonoText variant="h2" color={theme.text.primary}>
                    {formatDurationHuman(summary.durationSec)}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Durata
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="scalemass.fill"
                    size={15}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                  <MonoText variant="h2" color={theme.text.primary}>
                    {formatWeight(summary.totalVolumeKg, weightUnit, 0)}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Volume Totale
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="flame.fill"
                    size={15}
                    color={theme.accent.positive}
                    weight="semibold"
                  />
                  <MonoText variant="h2" color={theme.accent.positive}>
                    {summary.workingSetsCount}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Serie Allenanti
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="trophy.fill"
                    size={15}
                    color={
                      summary.prCount > 0 ? theme.accent.pr : theme.text.muted
                    }
                    weight="semibold"
                  />
                  <MonoText
                    variant="h2"
                    color={
                      summary.prCount > 0 ? theme.accent.pr : theme.text.primary
                    }
                  >
                    {summary.prCount}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    PR Sbloccati
                  </Text>
                </View>
              </View>

              {/* Detailed PR Breakdown */}
              {prDetails.length > 0 ? (
                <View style={styles.prSection}>
                  <View style={styles.sectionHeaderRow}>
                    <AppSymbol
                      name="trophy.fill"
                      size={12}
                      color={theme.accent.pr}
                      weight="semibold"
                    />
                    <Text
                      style={[typography.micro, { color: theme.accent.pr }]}
                    >
                      RECORD PERSONALI SBLOCCATI
                    </Text>
                  </View>

                  <View style={styles.prList}>
                    {prDetails.map((detail) => (
                      <View
                        key={detail.setId}
                        style={[
                          styles.prItemCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.accent.prSoft,
                          },
                        ]}
                      >
                        <View style={styles.prItemTop}>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.body,
                              styles.prExerciseName,
                              { color: theme.text.primary },
                            ]}
                          >
                            {detail.exerciseName}
                          </Text>

                          {detail.weightKg !== null && detail.reps !== null ? (
                            <MonoText
                              variant="caption"
                              color={theme.text.secondary}
                            >
                              {formatWeight(detail.weightKg, weightUnit, 1)} ×{' '}
                              {detail.reps}
                            </MonoText>
                          ) : null}
                        </View>

                        <View style={styles.prChipsRow}>
                          {detail.labels.map((label) => (
                            <View
                              key={label}
                              style={[
                                styles.prTypeChip,
                                { backgroundColor: theme.accent.prSoft },
                              ]}
                            >
                              <Text
                                style={[
                                  typography.micro,
                                  { color: theme.accent.pr },
                                ]}
                              >
                                {label}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {/* Granular Routine Update Card */}
              {canUpdateRoutine ? (
                <View
                  style={[
                    styles.routineUpdateCard,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor:
                        appliedRoutineMode !== null
                          ? theme.accent.positive
                          : theme.surface.border,
                    },
                  ]}
                >
                  <View style={styles.sectionHeaderRow}>
                    <AppSymbol
                      name={
                        appliedRoutineMode !== null
                          ? 'checkmark.circle.fill'
                          : 'arrow.triangle.2.circlepath'
                      }
                      size={13}
                      color={
                        appliedRoutineMode !== null
                          ? theme.accent.positive
                          : theme.text.primary
                      }
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.micro,
                        {
                          color:
                            appliedRoutineMode !== null
                              ? theme.accent.positive
                              : theme.text.primary,
                        },
                      ]}
                    >
                      AGGIORNA LA SEDUTA ORIGINALE
                    </Text>
                  </View>

                  {routineName ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {routineName}
                    </Text>
                  ) : null}

                  {appliedRoutineMode !== null ? (
                    <View
                      style={[
                        styles.routineConfirmedBanner,
                        {
                          backgroundColor: theme.accent.positiveSoft,
                          borderColor: theme.accent.positive,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="checkmark.circle.fill"
                        size={16}
                        color={theme.accent.positive}
                        weight="semibold"
                      />
                      <Text
                        style={[
                          typography.caption,
                          styles.routineConfirmedText,
                          { color: theme.accent.positive },
                        ]}
                      >
                        {appliedRoutineMode === 'targets_only'
                          ? 'Seduta aggiornata · Carichi e ripetizioni salvati'
                          : 'Seduta aggiornata · Esercizi, ordine e target salvati'}
                      </Text>
                    </View>
                  ) : (
                    <>
                      <View style={styles.routineOptionsList}>
                        {routineUpdateOptions.map((option) => {
                          const selected = selectedRoutineMode === option.mode;
                          return (
                            <Pressable
                              key={option.mode}
                              onPress={() =>
                                handleSelectRoutineMode(option.mode)
                              }
                              accessibilityRole="radio"
                              accessibilityState={{ selected }}
                              accessibilityLabel={option.title}
                              style={({ pressed }) => [
                                styles.routineOptionRow,
                                {
                                  backgroundColor: selected
                                    ? theme.overlay.sheetSurface
                                    : 'transparent',
                                  borderColor: selected
                                    ? theme.text.primary
                                    : theme.surface.border,
                                  borderWidth: selected
                                    ? 1
                                    : theme.surface.borderWidth,
                                  opacity: pressed ? 0.78 : 1,
                                },
                              ]}
                            >
                              <AppSymbol
                                name={
                                  selected ? 'checkmark.circle.fill' : 'circle'
                                }
                                size={18}
                                color={
                                  selected
                                    ? theme.accent.positive
                                    : theme.text.muted
                                }
                                weight="semibold"
                              />
                              <View style={styles.routineOptionTextWrap}>
                                <Text
                                  style={[
                                    typography.caption,
                                    styles.routineOptionTitle,
                                    { color: theme.text.primary },
                                  ]}
                                >
                                  {option.title}
                                </Text>
                                <Text
                                  style={[
                                    typography.micro,
                                    styles.routineOptionSubtitle,
                                    { color: theme.text.secondary },
                                  ]}
                                >
                                  {option.subtitle}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>

                      {selectedRoutineMode !== 'keep' ? (
                        <Pressable
                          onPress={handleApplyRoutineUpdate}
                          accessibilityRole="button"
                          accessibilityLabel="Applica aggiornamento alla seduta originale"
                          style={({ pressed }) => [
                            styles.applyRoutineButton,
                            {
                              backgroundColor: theme.accent.positiveSoft,
                              borderColor: theme.accent.positive,
                              opacity: pressed ? 0.78 : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="checkmark"
                            size={14}
                            color={theme.accent.positive}
                            weight="bold"
                          />
                          <Text
                            style={[
                              typography.caption,
                              styles.applyRoutineLabel,
                              { color: theme.accent.positive },
                            ]}
                          >
                            Applica alla seduta
                          </Text>
                        </Pressable>
                      ) : null}
                    </>
                  )}
                </View>
              ) : null}

              {/* Optional Workout Notes */}
              <View style={styles.notesSection}>
                <View style={styles.sectionHeaderRow}>
                  <AppSymbol
                    name="note.text"
                    size={12}
                    color={theme.text.secondary}
                    weight="semibold"
                  />
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    NOTE ALLENAMENTO (OPZIONALE)
                  </Text>
                </View>

                <TextInput
                  value={notesDraft}
                  onChangeText={(text) =>
                    setNotesState({ sessionId: summary.id, text })
                  }
                  placeholder="Sensazioni, energia, tecnica o appunti per la prossima seduta..."
                  placeholderTextColor={theme.text.muted}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  accessibilityLabel="Note allenamento"
                  style={[
                    typography.caption,
                    styles.notesInput,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      color: theme.text.primary,
                    },
                  ]}
                />
              </View>

              {canSaveAsRoutine ? (
                <Pressable
                  onPress={handleSaveAsRoutinePress}
                  disabled={isRoutineSaved}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isRoutineSaved
                      ? 'Seduta già salvata'
                      : 'Salva questo allenamento libero come seduta'
                  }
                  accessibilityState={{ disabled: isRoutineSaved }}
                  style={({ pressed }) => [
                    styles.saveAsRoutineButton,
                    {
                      backgroundColor: isRoutineSaved
                        ? theme.accent.positiveSoft
                        : theme.button.secondaryBg,
                      borderColor: isRoutineSaved
                        ? theme.accent.positive
                        : theme.button.secondaryBorder,
                      opacity: pressed && !isRoutineSaved ? 0.78 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name={
                      isRoutineSaved
                        ? 'checkmark.circle.fill'
                        : 'square.grid.2x2.fill'
                    }
                    size={15}
                    color={
                      isRoutineSaved
                        ? theme.accent.positive
                        : theme.button.secondaryText
                    }
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.body,
                      styles.saveAsRoutineLabel,
                      {
                        color: isRoutineSaved
                          ? theme.accent.positive
                          : theme.button.secondaryText,
                      },
                    ]}
                  >
                    {isRoutineSaved
                      ? 'Salvata nelle tue Sedute'
                      : 'Salva come seduta'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={handleSharePress}
                disabled={isSharing}
                accessibilityRole="button"
                accessibilityLabel="Condividi riepilogo allenamento"
                accessibilityState={{ disabled: isSharing }}
                style={({ pressed }) => [
                  styles.shareSummaryButton,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    opacity: pressed || isSharing ? 0.76 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="square.and.arrow.up"
                  size={15}
                  color={theme.button.secondaryText}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.body,
                    styles.shareSummaryLabel,
                    { color: theme.button.secondaryText },
                  ]}
                >
                  Condividi riepilogo
                </Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmClose}
                accessibilityRole="button"
                accessibilityLabel="Salva note e torna alla tab Allenamento"
                style={({ pressed }) => [
                  styles.doneButton,
                  {
                    backgroundColor: theme.button.primaryBg,
                    opacity: pressed ? 0.86 : 1,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                  <Text
                    style={[
                      typography.body,
                      styles.doneButtonLabel,
                      { color: theme.button.primaryText },
                    ]}
                  >
                    Torna ad Allenamento
                  </Text>
                </Pressable>
                </ScrollView>
              </View>
            </Animated.View>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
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
    maxHeight: '90%',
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
    shadowOpacity: 0.4,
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
  summaryScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  summaryScrollContent: {
    paddingHorizontal: spacing.lg,
  },
  headerBlock: {
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingTop: spacing.xs,
  },
  heroBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  titleText: {
    textAlign: 'center',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  metricBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prSection: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  prList: {
    gap: spacing.xs + 2,
  },
  prItemCard: {
    borderRadius: radii.input,
    borderWidth: 0.75,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 6,
  },
  prItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  prExerciseName: {
    flex: 1,
    fontWeight: '600',
  },
  prChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  prTypeChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  notesSection: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  routineUpdateCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    borderWidth: 0.75,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  routineOptionsList: {
    gap: spacing.xs + 2,
  },
  routineOptionRow: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  routineOptionTextWrap: {
    flex: 1,
    gap: 2,
  },
  routineOptionTitle: {
    fontWeight: '600',
  },
  routineOptionSubtitle: {
    textTransform: 'none',
    letterSpacing: 0,
  },
  applyRoutineButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    marginTop: 2,
  },
  applyRoutineLabel: {
    fontWeight: '700',
  },
  routineConfirmedBanner: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  routineConfirmedText: {
    flex: 1,
    fontWeight: '600',
  },
  notesInput: {
    minHeight: 82,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  saveAsRoutineButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  saveAsRoutineLabel: {
    fontWeight: '600',
  },
  shareSummaryButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  shareSummaryLabel: {
    fontWeight: '600',
  },
  doneButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  doneButtonLabel: {
    fontWeight: '700',
  },
});
