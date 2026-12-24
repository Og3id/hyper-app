import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { getMesocycleReportData } from '@/db/repositories/historyRepository';
import type { Mesocycle } from '@/domain/mesocycle';
import {
  buildMesocycleReport,
  type MesocycleReport,
} from '@/domain/mesocycleProgression';
import { formatVolumeCompact } from '@/domain/profileStats';
import { useMesocycleStore } from '@/store/mesocycleStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface MesocycleReportSheetProps {
  readonly visible: boolean;
  readonly mesocycle: Mesocycle | null;
  readonly onClose: () => void;
  readonly onStartNewMesocycle?: () => void;
}

interface MesocycleReportSheetContentProps {
  readonly mesocycle: Mesocycle;
  readonly onClose: () => void;
  readonly onStartNewMesocycle?: () => void;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function formatItalianDecimal(value: number): string {
  return String(value).replace('.', ',');
}

function MesocycleReportSheetContent({
  mesocycle,
  onClose,
  onStartNewMesocycle,
}: MesocycleReportSheetContentProps) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const weightUnit = useSettingsStore((state) => state.settings.weight_unit);
  const weeklyWorkoutGoal = useSettingsStore(
    (state) => state.settings.weekly_workout_goal,
  );
  const activeMesocycle = useMesocycleStore((state) => state.activeMesocycle);

  const [reduceMotion, setReduceMotion] = useState(false);
  const [report, setReport] = useState<MesocycleReport | null>(null);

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

  // Load SQLite report data strictly inside effect (zero synchronous reads in render)
  useEffect(() => {
    const queryResult = getMesocycleReportData(mesocycle);
    const computed = buildMesocycleReport(
      mesocycle,
      queryResult.sessions,
      queryResult.prEvents,
      weightUnit,
      {
        weeklyWorkoutGoal,
        userBodyWeightKg: queryResult.userBodyWeightKg,
      },
    );
    setReport(computed);
  }, [mesocycle, weightUnit, weeklyWorkoutGoal]);

  const handleDismiss = () => {
    triggerLightHaptic();
    onClose();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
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

  const isCompleted = mesocycle.status !== 'active';
  const showNewMesocycleCta =
    isCompleted && !activeMesocycle && onStartNewMesocycle !== undefined;

  const sheetBg = theme.overlay.sheetSurface;
  const maxSheetHeight = Math.round(Dimensions.get('window').height * 0.88);
  const bottomPadding = Math.max(insets.bottom, 14);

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
          accessibilityLabel="Chiudi report mesociclo"
        />
      </Animated.View>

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
                    <View style={styles.eyebrowRow}>
                      <Text
                        style={[
                          typography.micro,
                          { color: theme.brand.primary },
                        ]}
                      >
                        REPORT MESOCICLO
                      </Text>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: isCompleted
                              ? theme.accent.positiveSoft
                              : theme.brand.soft,
                            borderColor: isCompleted
                              ? theme.accent.positive
                              : theme.brand.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.micro,
                            styles.statusBadgeText,
                            {
                              color: isCompleted
                                ? theme.accent.positive
                                : theme.brand.primary,
                            },
                          ]}
                        >
                          {isCompleted ? 'Completato' : 'In corso'}
                        </Text>
                      </View>
                    </View>

                    <Text
                      numberOfLines={1}
                      style={[typography.h2, { color: theme.text.primary }]}
                    >
                      {mesocycle.name}
                    </Text>

                    {report ? (
                      <MonoText variant="micro" color={theme.text.secondary}>
                        {report.dateRangeLabel} · {mesocycle.planned_weeks} sett.
                      </MonoText>
                    ) : null}
                  </View>

                  <LiquidGlassButton
                    variant="circle"
                    size="md"
                    tone="neutral"
                    icon="xmark"
                    iconSize={15}
                    iconWeight="bold"
                    accessibilityLabel="Chiudi report"
                    onPress={handleDismiss}
                  />
                </View>
              </View>
            </GestureDetector>

            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollBody}
            >
              {report ? (
                <View style={styles.sectionStack}>
                  {/* 2x2 KPI Grid */}
                  <View style={styles.kpiGrid}>
                    {/* Row 1 */}
                    <View style={styles.kpiRow}>
                      <View
                        style={[
                          styles.kpiCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <View style={styles.kpiHeaderRow}>
                          <AppSymbol
                            name="calendar"
                            size={13}
                            color={theme.brand.primary}
                            weight="semibold"
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.text.secondary },
                            ]}
                          >
                            SEDUTE
                          </Text>
                        </View>
                        <MonoText
                          variant="h1"
                          color={theme.text.primary}
                          style={styles.kpiPrimaryValue}
                        >
                          {report.sessionsCompleted}
                        </MonoText>
                        <MonoText variant="micro" color={theme.brand.primary}>
                          {report.adherencePct}% aderenza ({report.sessionsCompleted}/
                          {report.expectedSessions})
                        </MonoText>
                      </View>

                      <View
                        style={[
                          styles.kpiCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <View style={styles.kpiHeaderRow}>
                          <AppSymbol
                            name="scalemass.fill"
                            size={13}
                            color={theme.text.secondary}
                            weight="semibold"
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.text.secondary },
                            ]}
                          >
                            VOLUME
                          </Text>
                        </View>
                        <MonoText
                          variant="h2"
                          color={theme.text.primary}
                          numberOfLines={1}
                          style={styles.kpiPrimaryValue}
                        >
                          {formatVolumeCompact(report.totalVolumeKg, report.unit)}
                        </MonoText>
                        <MonoText variant="micro" color={theme.text.secondary}>
                          {formatItalianDecimal(report.workingSetsTotal)} serie allenanti
                        </MonoText>
                      </View>
                    </View>

                    {/* Row 2 */}
                    <View style={styles.kpiRow}>
                      <View
                        style={[
                          styles.kpiCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <View style={styles.kpiHeaderRow}>
                          <AppSymbol
                            name="trophy.fill"
                            size={13}
                            color={theme.accent.pr}
                            weight="semibold"
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.text.secondary },
                            ]}
                          >
                            RECORD NEL BLOCCO
                          </Text>
                        </View>
                        <MonoText
                          variant="h1"
                          color={theme.accent.pr}
                          style={styles.kpiPrimaryValue}
                        >
                          {report.prCount}
                        </MonoText>
                        <Text
                          style={[
                            typography.micro,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {report.prCount === 1
                            ? 'Record registrato'
                            : 'Record registrati'}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.kpiCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <View style={styles.kpiHeaderRow}>
                          <AppSymbol
                            name="clock.fill"
                            size={13}
                            color={theme.text.secondary}
                            weight="semibold"
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.text.secondary },
                            ]}
                          >
                            MEDIA SEDUTA
                          </Text>
                        </View>
                        <MonoText
                          variant="h1"
                          color={theme.text.primary}
                          style={styles.kpiPrimaryValue}
                        >
                          {report.sessionsCompleted > 0
                            ? `${report.avgDurationMin} min`
                            : '—'}
                        </MonoText>
                        <Text
                          style={[
                            typography.micro,
                            { color: theme.text.secondary },
                          ]}
                        >
                          Durata media
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Top Progressions Section */}
                  <View style={styles.progressionsBlock}>
                    <Text
                      style={[
                        typography.micro,
                        { color: theme.text.secondary },
                      ]}
                    >
                      TOP PROGRESSIONI
                    </Text>

                    {report.topProgressions.length > 0 ? (
                      <View style={styles.progressionsList}>
                        {report.topProgressions.map((item) => (
                          <View
                            key={item.exerciseId}
                            style={[
                              styles.progressionRow,
                              {
                                backgroundColor: theme.surface.cardSubtle,
                                borderColor: theme.surface.border,
                                borderWidth: theme.surface.borderWidth,
                              },
                            ]}
                          >
                            <View style={styles.progressionTextCol}>
                              <View style={styles.progressionNameRow}>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    typography.body,
                                    styles.progressionName,
                                    { color: theme.text.primary },
                                  ]}
                                >
                                  {item.exerciseName}
                                </Text>
                                <View
                                  style={[
                                    styles.metricBadge,
                                    { backgroundColor: theme.surface.card },
                                  ]}
                                >
                                  <MonoText
                                    variant="micro"
                                    color={theme.text.muted}
                                  >
                                    {item.metric === 'e1rm' ? '1RM' : 'Max'}
                                  </MonoText>
                                </View>
                              </View>

                              <MonoText
                                variant="micro"
                                color={theme.text.secondary}
                              >
                                {formatItalianDecimal(item.startValue)}{' '}
                                {item.unit} →{' '}
                                {formatItalianDecimal(item.endValue)}{' '}
                                {item.unit}
                              </MonoText>
                            </View>

                            <View
                              style={[
                                styles.deltaPill,
                                {
                                  backgroundColor: theme.accent.positiveSoft,
                                  borderColor: theme.accent.positive,
                                  borderWidth: theme.surface.borderWidth,
                                },
                              ]}
                            >
                              <MonoText
                                variant="micro"
                                color={theme.accent.positive}
                                style={styles.deltaPillText}
                              >
                                +{formatItalianDecimal(item.deltaValue)}{' '}
                                {item.unit}
                              </MonoText>
                              <MonoText
                                variant="micro"
                                color={theme.accent.positive}
                              >
                                (+{formatItalianDecimal(item.deltaPct)}%)
                              </MonoText>
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.emptyProgressionsCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="chart.line.uptrend.xyaxis"
                          size={20}
                          color={theme.text.muted}
                          weight="semibold"
                        />
                        <Text
                          style={[
                            typography.caption,
                            styles.emptyProgressionsText,
                            { color: theme.text.secondary },
                          ]}
                        >
                          Servono almeno 2 sedute sullo stesso esercizio nel
                          blocco per calcolare le progressioni di carico o 1RM.
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Footer CTA */}
                  <View style={styles.footerActionsRow}>
                    <Pressable
                      onPress={handleDismiss}
                      accessibilityRole="button"
                      accessibilityLabel="Chiudi report mesociclo"
                      style={({ pressed }) => [
                        styles.footerSecondaryBtn,
                        !showNewMesocycleCta && styles.footerBtnFull,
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
                          styles.footerBtnLabel,
                          { color: theme.button.secondaryText },
                        ]}
                      >
                        Chiudi
                      </Text>
                    </Pressable>

                    {showNewMesocycleCta ? (
                      <Pressable
                        onPress={() => {
                          triggerLightHaptic();
                          onStartNewMesocycle?.();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Avvia un nuovo mesociclo"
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
                          name="plus"
                          size={14}
                          color={theme.brand.onPrimary}
                          weight="bold"
                        />
                        <Text
                          style={[
                            typography.body,
                            styles.footerBtnLabel,
                            { color: theme.brand.onPrimary },
                          ]}
                        >
                          Nuovo mesociclo
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

export function MesocycleReportSheet({
  visible,
  mesocycle,
  onClose,
  onStartNewMesocycle,
}: MesocycleReportSheetProps) {
  return (
    <RootSheetPortal
      visible={visible && mesocycle !== null}
      onRequestClose={onClose}
    >
      {visible && mesocycle ? (
        <MesocycleReportSheetContent
          mesocycle={mesocycle}
          onClose={onClose}
          onStartNewMesocycle={onStartNewMesocycle}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 85,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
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
    elevation: 22,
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
    gap: 3,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  statusBadgeText: {
    fontWeight: '700',
  },
  scrollBody: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sectionStack: {
    gap: spacing.lg,
  },
  kpiGrid: {
    gap: spacing.sm,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  kpiCard: {
    flex: 1,
    minHeight: 96,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  kpiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kpiPrimaryValue: {
    fontWeight: '700',
  },
  progressionsBlock: {
    gap: spacing.sm,
  },
  progressionsList: {
    gap: spacing.sm,
  },
  progressionRow: {
    borderRadius: radii.input + 2,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  progressionTextCol: {
    flex: 1,
    gap: 3,
  },
  progressionNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  progressionName: {
    flexShrink: 1,
    fontWeight: '600',
  },
  metricBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radii.badge,
    ...continuousCurve,
    flexShrink: 0,
  },
  deltaPill: {
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  deltaPillText: {
    fontWeight: '700',
  },
  emptyProgressionsCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyProgressionsText: {
    textAlign: 'center',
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
  footerBtnFull: {
    flex: 1,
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
  footerBtnLabel: {
    fontWeight: '700',
  },
});
