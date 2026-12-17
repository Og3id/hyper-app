import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CALENDAR_WEEKDAY_HEADERS,
  formatCompactSetsNumber,
  formatDurationCompact,
  formatFullSessionDateTime,
  formatItalianMonthYear,
  formatLocalDateKeyLabel,
} from '@/components/history/historyHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  getCompletedSessionDaysByMonth,
  getCompletedSessions,
} from '@/db/repositories/historyRepository';
import {
  buildCalendarMonthGrid,
  formatYearMonth,
  shiftYearMonth,
} from '@/domain/history';
import { formatWeight } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { CompletedSessionListItem } from '@/types/domain';

export default function HistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );

  const initialDate = new Date();
  const [viewMonth, setViewMonth] = useState<{
    year: number;
    month: number;
  }>(() => ({
    year: initialDate.getFullYear(),
    month: initialDate.getMonth() + 1,
  }));
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [monthSessions, setMonthSessions] = useState<
    CompletedSessionListItem[]
  >([]);
  const [workoutDays, setWorkoutDays] = useState<string[]>([]);
  const [totalCompletedCount, setTotalCompletedCount] = useState<number>(0);
  const pushLockRef = useRef(false);
  const isLeavingRef = useRef(false);

  const loadMonthData = useCallback((year: number, month: number) => {
    const yearMonth = formatYearMonth(year, month);
    const sessions = getCompletedSessions({ yearMonth });
    const days = getCompletedSessionDaysByMonth(year, month);
    const anyRecent = getCompletedSessions({ limit: 1 });
    setMonthSessions(sessions);
    setWorkoutDays(days);
    setTotalCompletedCount(anyRecent.length);
  }, []);

  useFocusEffect(
    useCallback(() => {
      isLeavingRef.current = false;
      pushLockRef.current = false;
      loadMonthData(viewMonth.year, viewMonth.month);
    }, [loadMonthData, viewMonth.month, viewMonth.year]),
  );

  const now = new Date();
  const isCurrentCalendarMonth =
    viewMonth.year === now.getFullYear() &&
    viewMonth.month === now.getMonth() + 1;

  const calendarCells = buildCalendarMonthGrid(
    viewMonth.year,
    viewMonth.month,
    now.getTime(),
  );
  const workoutDaySet = new Set(workoutDays);

  const calendarRows: (typeof calendarCells)[] = [];
  for (let i = 0; i < calendarCells.length; i += 7) {
    calendarRows.push(calendarCells.slice(i, i + 7));
  }

  const visibleSessions = selectedDateKey
    ? monthSessions.filter((item) => item.localDateKey === selectedDateKey)
    : monthSessions;

  const handleShiftMonth = (delta: number) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const next = shiftYearMonth(viewMonth.year, viewMonth.month, delta);
    setViewMonth(next);
    setSelectedDateKey(null);
  };

  const handleJumpToday = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const current = new Date();
    setViewMonth({
      year: current.getFullYear(),
      month: current.getMonth() + 1,
    });
    setSelectedDateKey(null);
  };

  const handleSelectDay = (dateKey: string, hasWorkout: boolean) => {
    if (!hasWorkout) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setSelectedDateKey((prev) => (prev === dateKey ? null : dateKey));
  };

  const handleGoBack = () => {
    if (isLeavingRef.current) {
      return;
    }
    isLeavingRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handleOpenSession = (sessionId: string) => {
    if (isLeavingRef.current || pushLockRef.current) {
      return;
    }
    pushLockRef.current = true;
    setTimeout(() => {
      pushLockRef.current = false;
    }, 500);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.push({
      pathname: '/session-detail',
      params: { id: sessionId },
    });
  };

  return (
    <ScreenBackground ambientState="idle" glowPlacement="hero">
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.sm,
          },
        ]}
      >
        <LiquidGlassButton
          variant="circle"
          tone="neutral"
          icon="chevron.left"
          iconSize={18}
          iconWeight="bold"
          accessibilityLabel="Torna indietro"
          onPress={handleGoBack}
        />

        <View style={styles.headerTitleBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            ALLENAMENTI COMPLETATI
          </Text>
          <Text style={[typography.h1, styles.headerTitle, { color: theme.text.primary }]}>
            Storico
          </Text>
        </View>

        <View
          style={[
            styles.monthCountBadge,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <MonoText variant="caption" color={theme.text.primary}>
            {monthSessions.length}
          </MonoText>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.xxl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Monthly Calendar Card */}
        <SurfaceCard>
          <View style={styles.calendarHeader}>
            <Pressable
              onPress={() => handleShiftMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Mese precedente"
              style={({ pressed }) => [
                styles.calendarNavBtn,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="chevron.left"
                size={15}
                color={theme.text.primary}
                weight="bold"
              />
            </Pressable>

            <View style={styles.calendarMonthCenter}>
              <Text
                style={[
                  typography.h2,
                  styles.calendarMonthTitle,
                  { color: theme.text.primary },
                ]}
              >
                {formatItalianMonthYear(viewMonth.year, viewMonth.month)}
              </Text>
              {!isCurrentCalendarMonth ? (
                <Pressable
                  onPress={handleJumpToday}
                  accessibilityRole="button"
                  accessibilityLabel="Torna al mese corrente"
                  style={({ pressed }) => [
                    styles.todayJumpButton,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      typography.micro,
                      { color: theme.accent.positive },
                    ]}
                  >
                    TORNA A OGGI
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => handleShiftMonth(1)}
              accessibilityRole="button"
              accessibilityLabel="Mese successivo"
              style={({ pressed }) => [
                styles.calendarNavBtn,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="chevron.right"
                size={15}
                color={theme.text.primary}
                weight="bold"
              />
            </Pressable>
          </View>

          {/* Weekday Headers */}
          <View style={styles.weekdayRow}>
            {CALENDAR_WEEKDAY_HEADERS.map((label, idx) => (
              <View key={`${idx}-${label}`} style={styles.weekdayCell}>
                <Text
                  style={[
                    typography.micro,
                    styles.weekdayLabel,
                    { color: theme.text.muted },
                  ]}
                >
                  {label}
                </Text>
              </View>
            ))}
          </View>

          {/* Day Grid */}
          <View style={styles.calendarGrid}>
            {calendarRows.map((row, rowIdx) => (
              <View key={`row-${rowIdx}`} style={styles.calendarWeekRow}>
                {row.map((cell) => {
                  const hasWorkout =
                    cell.inCurrentMonth && workoutDaySet.has(cell.dateKey);
                  const isSelected = selectedDateKey === cell.dateKey;

                  return (
                    <Pressable
                      key={cell.dateKey}
                      disabled={!hasWorkout}
                      onPress={() => handleSelectDay(cell.dateKey, hasWorkout)}
                      accessibilityRole={hasWorkout ? 'button' : 'text'}
                      accessibilityLabel={
                        hasWorkout
                          ? `${cell.dayOfMonth} ${formatItalianMonthYear(viewMonth.year, viewMonth.month)}, allenamento completato`
                          : `${cell.dayOfMonth}`
                      }
                      style={({ pressed }) => [
                        styles.dayCell,
                        { opacity: pressed && hasWorkout ? 0.75 : 1 },
                      ]}
                    >
                      <View
                        style={[
                          styles.dayCircle,
                          isSelected && {
                            backgroundColor: theme.button.primaryBg,
                          },
                          !isSelected &&
                            hasWorkout && {
                              backgroundColor: theme.accent.positiveSoft,
                            },
                          !isSelected &&
                            cell.isToday &&
                            cell.inCurrentMonth && {
                              borderColor: theme.surface.borderHighlight,
                              borderWidth: 1,
                            },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            isSelected
                              ? theme.button.primaryText
                              : !cell.inCurrentMonth
                                ? theme.text.muted
                                : hasWorkout
                                  ? theme.accent.positive
                                  : theme.text.primary
                          }
                          style={[
                            !cell.inCurrentMonth && styles.outsideMonthText,
                            (hasWorkout || isSelected) && styles.dayStrongText,
                          ]}
                        >
                          {cell.dayOfMonth}
                        </MonoText>
                      </View>
                      <View
                        style={[
                          styles.workoutDot,
                          {
                            backgroundColor: hasWorkout
                              ? isSelected
                                ? theme.button.primaryBg
                                : theme.accent.positive
                              : 'transparent',
                          },
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {selectedDateKey ? (
            <View
              style={[
                styles.filterBanner,
                {
                  borderTopColor: theme.surface.border,
                  borderTopWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.filterBannerText,
                  { color: theme.text.secondary },
                ]}
              >
                Filtro giorno: {formatLocalDateKeyLabel(selectedDateKey)}
              </Text>
              <Pressable
                onPress={() => setSelectedDateKey(null)}
                accessibilityRole="button"
                accessibilityLabel="Mostra tutto il mese"
                style={({ pressed }) => [
                  styles.clearFilterPill,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.clearFilterLabel,
                    { color: theme.text.primary },
                  ]}
                >
                  Mostra tutto il mese
                </Text>
              </Pressable>
            </View>
          ) : null}
        </SurfaceCard>

        {/* Session List Header */}
        <View style={styles.listHeaderRow}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            {selectedDateKey
              ? `SESSIONI DEL ${formatLocalDateKeyLabel(selectedDateKey).toUpperCase()}`
              : `SESSIONI DI ${formatItalianMonthYear(viewMonth.year, viewMonth.month).toUpperCase()}`}
          </Text>
          <MonoText variant="caption" color={theme.text.muted}>
            {visibleSessions.length}{' '}
            {visibleSessions.length === 1 ? 'allenamento' : 'allenamenti'}
          </MonoText>
        </View>

        {/* Session List or Empty State */}
        {visibleSessions.length > 0 ? (
          <View style={styles.sessionsList}>
            {visibleSessions.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => handleOpenSession(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`Apri dettaglio ${item.title}`}
                style={({ pressed }) => [
                  {
                    opacity: pressed ? 0.84 : 1,
                    transform: [{ scale: pressed ? 0.99 : 1 }],
                  },
                ]}
              >
                <SurfaceCard>
                  <View style={styles.sessionTopRow}>
                    <MonoText variant="caption" color={theme.text.secondary}>
                      {formatFullSessionDateTime(item.startedAtMs)}
                    </MonoText>

                    <View style={styles.sessionTopRight}>
                      {item.prCount > 0 ? (
                        <View
                          style={[
                            styles.prBadge,
                            { backgroundColor: theme.accent.prSoft },
                          ]}
                        >
                          <AppSymbol
                            name="trophy.fill"
                            size={11}
                            color={theme.accent.pr}
                            weight="semibold"
                          />
                          <MonoText variant="micro" color={theme.accent.pr}>
                            {item.prCount} PR
                          </MonoText>
                        </View>
                      ) : null}
                      <AppSymbol
                        name="chevron.right"
                        size={13}
                        color={theme.text.muted}
                        weight="semibold"
                      />
                    </View>
                  </View>

                  <View style={styles.sessionTitleBlock}>
                    <View style={styles.sessionTitleLine}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.h2,
                          styles.sessionTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        {item.title}
                      </Text>
                      {item.routineName &&
                      item.routineName.trim().toLowerCase() !==
                        item.title.trim().toLowerCase() ? (
                        <View
                          style={[
                            styles.routineTag,
                            { backgroundColor: theme.surface.cardSubtle },
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.text.secondary },
                            ]}
                          >
                            {item.routineName}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {item.exercisePreviewNames.length > 0 ? (
                      <Text
                        numberOfLines={2}
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {item.exercisePreviewNames.join(' · ')}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.metricsChipsRow}>
                    <View
                      style={[
                        styles.metricChip,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <AppSymbol
                        name="clock"
                        size={12}
                        color={theme.accent.rest}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.text.primary}>
                        {formatDurationCompact(item.durationSec)}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.metricChip,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <AppSymbol
                        name="scalemass"
                        size={12}
                        color={theme.text.secondary}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.text.primary}>
                        {formatWeight(item.totalVolumeKg, globalWeightUnit, 0)}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.metricChip,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <AppSymbol
                        name="flame"
                        size={12}
                        color={theme.accent.positive}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.text.primary}>
                        {formatCompactSetsNumber(item.workingSetsCount)} serie
                      </MonoText>
                    </View>
                  </View>
                </SurfaceCard>
              </Pressable>
            ))}
          </View>
        ) : (
          <SurfaceCard>
            <View style={styles.emptyCardContent}>
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <AppSymbol
                  name="calendar.badge.clock"
                  size={24}
                  color={theme.text.muted}
                  weight="semibold"
                />
              </View>
              <Text
                style={[
                  typography.h2,
                  styles.emptyTitle,
                  { color: theme.text.primary },
                ]}
              >
                {totalCompletedCount === 0
                  ? 'Nessun allenamento nello storico'
                  : 'Nessuna sessione in questo mese'}
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                {totalCompletedCount === 0
                  ? 'Completa la tua prima sessione dalla tab Allenamento per vedere il calendario, i volumi e i PR sbloccati.'
                  : 'Usa le frecce del calendario per esplorare altri mesi oppure avvia un nuovo allenamento.'}
              </Text>
            </View>
          </SurfaceCard>
        )}
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.md,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontSize: 26,
    lineHeight: 32,
  },
  monthCountBadge: {
    minWidth: 38,
    height: 34,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  calendarNavBtn: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  calendarMonthTitle: {
    textAlign: 'center',
  },
  todayJumpButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: spacing.xs,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekdayLabel: {
    fontWeight: '700',
  },
  calendarGrid: {
    gap: 2,
  },
  calendarWeekRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    minHeight: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outsideMonthText: {
    opacity: 0.32,
  },
  dayStrongText: {
    fontWeight: '700',
  },
  workoutDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  filterBanner: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  filterBannerText: {
    flex: 1,
  },
  clearFilterPill: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearFilterLabel: {
    fontWeight: '600',
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 2,
  },
  sessionsList: {
    gap: spacing.md,
  },
  sessionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sessionTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  prBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  sessionTitleBlock: {
    marginTop: spacing.sm,
    gap: 4,
  },
  sessionTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sessionTitle: {
    flexShrink: 1,
  },
  routineTag: {
    maxWidth: 130,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  metricsChipsRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metricChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  emptyCardContent: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    lineHeight: 19,
  },
});
