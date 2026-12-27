import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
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

  const [report, setReport] = useState<MesocycleReport | null>(null);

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

  const isCompleted = mesocycle.status !== 'active';
  const showNewMesocycleCta =
    isCompleted && !activeMesocycle && onStartNewMesocycle !== undefined;

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding = Math.max(insets.bottom, 14);

  return (
    <View style={[styles.sheetInner, { paddingBottom: bottomPadding }]}>
      {/* Single grabber + header pan area */}
      <RootSheetDragHeader
        onDismiss={handleDismiss}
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
                          { color: theme.brand.accentText },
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
                                : theme.brand.accentText,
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
      </RootSheetDragHeader>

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
                        <MonoText variant="micro" color={theme.brand.accentText}>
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
      variant="sheet"
      onRequestClose={onClose}
      backdropAccessibilityLabel="Chiudi report mesociclo"
      zIndex={85}
      maxHeight="88%"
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
  sheetInner: {
    width: '100%',
    maxHeight: '100%',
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
