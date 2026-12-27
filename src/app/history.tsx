import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  getCompletedSessionDaysByMonth,
  getCompletedSessions,
} from '@/db/repositories/historyRepository';
import {
  buildCalendarMonthGrid,
  buildCalendarWeekStrip,
  buildLocalDateKeysInRange,
  computeMonthlyHistorySummary,
  filterHistorySessions,
  formatItalianWeekRange,
  formatYearMonth,
  getLocalWeekBounds,
  isAnomalousSessionDuration,
  shiftLocalWeekStart,
  shiftYearMonth,
} from '@/domain/history';
import { formatVolumeCompact } from '@/domain/profileStats';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { CompletedSessionListItem } from '@/types/domain';

type HistoryCalendarMode = 'month' | 'week';

const HISTORY_CALENDAR_MODE_OPTIONS: readonly SlidingSegmentedOption<HistoryCalendarMode>[] =
  [
    {
      value: 'month',
      label: 'Mese',
      accessibilityLabel: 'Vista mensile',
    },
    {
      value: 'week',
      label: 'Settimana',
      accessibilityLabel: 'Vista settimanale',
    },
  ] as const;

export default function HistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const params = useLocalSearchParams<{ scope?: string }>();
  const initialWeekScope = params.scope === 'week';

  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );

  const initialDate = new Date();
  const [calendarMode, setCalendarMode] = useState<HistoryCalendarMode>(() =>
    initialWeekScope ? 'week' : 'month',
  );
  const [viewMonth, setViewMonth] = useState<{
    year: number;
    month: number;
  }>(() => ({
    year: initialDate.getFullYear(),
    month: initialDate.getMonth() + 1,
  }));
  const [viewWeekStartMs, setViewWeekStartMs] = useState<number>(
    () => getLocalWeekBounds(initialDate.getTime()).startMs,
  );
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [monthSessions, setMonthSessions] = useState<
    CompletedSessionListItem[]
  >([]);
  const [weekSessions, setWeekSessions] = useState<CompletedSessionListItem[]>(
    [],
  );
  const [allCompletedSessions, setAllCompletedSessions] = useState<
    CompletedSessionListItem[]
  >([]);
  const [workoutDays, setWorkoutDays] = useState<string[]>([]);
  const [referenceNowMs, setReferenceNowMs] = useState<number>(() =>
    Date.now(),
  );

  const pushLockRef = useRef(false);
  const isLeavingRef = useRef(false);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (params.scope === 'week') {
      const current = new Date();
      setCalendarMode('week');
      setViewMonth({
        year: current.getFullYear(),
        month: current.getMonth() + 1,
      });
      setViewWeekStartMs(getLocalWeekBounds(current.getTime()).startMs);
      setSelectedDateKey(null);
    }
  }, [params.scope]);

  const loadHistoryData = useCallback(
    (year: number, month: number, weekStartMs: number) => {
      const nowMs = Date.now();
      const yearMonth = formatYearMonth(year, month);
      const weekBounds = getLocalWeekBounds(weekStartMs);
      const sessions = getCompletedSessions({ yearMonth });
      const days = getCompletedSessionDaysByMonth(year, month);
      const viewedWeekSessions = getCompletedSessions({
        startMs: weekBounds.startMs,
        endExclusiveMs: weekBounds.endExclusiveMs,
      });
      const allSessions = getCompletedSessions({ limit: 200 });

      setReferenceNowMs(nowMs);
      setMonthSessions(sessions);
      setWorkoutDays(days);
      setWeekSessions(viewedWeekSessions);
      setAllCompletedSessions(allSessions);
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      isLeavingRef.current = false;
      pushLockRef.current = false;
      loadHistoryData(viewMonth.year, viewMonth.month, viewWeekStartMs);
    }, [loadHistoryData, viewMonth.month, viewMonth.year, viewWeekStartMs]),
  );

  const now = new Date(referenceNowMs);
  const isCurrentCalendarMonth =
    viewMonth.year === now.getFullYear() &&
    viewMonth.month === now.getMonth() + 1;

  const currentWeekBounds = getLocalWeekBounds(referenceNowMs);
  const isCurrentCalendarWeek = viewWeekStartMs === currentWeekBounds.startMs;
  const isCurrentOrFutureWeek = viewWeekStartMs >= currentWeekBounds.startMs;

  const viewedWeekBounds = getLocalWeekBounds(viewWeekStartMs);
  const viewedWeekRangeLabel = formatItalianWeekRange(
    viewedWeekBounds.startMs,
    viewedWeekBounds.endExclusiveMs,
  );
  const weekStripCells = buildCalendarWeekStrip(
    viewedWeekBounds.startMs,
    referenceNowMs,
  );
  const weekWorkoutDaySet = new Set(weekSessions.map((s) => s.localDateKey));
  const weekDateKeys = buildLocalDateKeysInRange(
    viewedWeekBounds.startMs,
    viewedWeekBounds.endExclusiveMs,
  );

  const calendarCells = buildCalendarMonthGrid(
    viewMonth.year,
    viewMonth.month,
    referenceNowMs,
  );
  const workoutDaySet = new Set(workoutDays);

  const calendarRows: (typeof calendarCells)[] = [];
  for (let i = 0; i < calendarCells.length; i += 7) {
    calendarRows.push(calendarCells.slice(i, i + 7));
  }

  const isWeekMode = calendarMode === 'week';
  const periodSummary = computeMonthlyHistorySummary(
    isWeekMode ? weekSessions : monthSessions,
  );
  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;
  const totalCompletedCount = allCompletedSessions.length;

  const selectedDates: readonly string[] = selectedDateKey
    ? [selectedDateKey]
    : isWeekMode
      ? weekDateKeys
      : [];
  const hasDateSelection = selectedDates.length > 0;

  const baseSessions = selectedDateKey
    ? isWeekMode
      ? weekSessions
      : monthSessions
    : isWeekMode
      ? weekSessions
      : isSearching
        ? allCompletedSessions
        : monthSessions;

  const visibleSessions = filterHistorySessions({
    sessions: baseSessions,
    selectedDates: hasDateSelection ? selectedDates : null,
    query: trimmedQuery,
  });

  const handleToggleSearch = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    if (searchOpen) {
      Keyboard.dismiss();
      setSearchQuery('');
      setSearchOpen(false);
    } else {
      setSearchOpen(true);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
    }
  };

  const handleClearSearch = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setSearchQuery('');
    searchInputRef.current?.focus();
  };

  const handleClearDateSelection = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    if (selectedDateKey) {
      setSelectedDateKey(null);
      return;
    }
    if (isWeekMode) {
      setCalendarMode('month');
    }
  };

  const handleChangeCalendarMode = (nextMode: HistoryCalendarMode) => {
    setCalendarMode(nextMode);
    setSelectedDateKey(null);
  };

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

  const handleShiftWeek = (deltaWeeks: number) => {
    if (deltaWeeks > 0 && isCurrentOrFutureWeek) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const shifted = shiftLocalWeekStart(viewWeekStartMs, deltaWeeks);
    const clamped =
      shifted > currentWeekBounds.startMs
        ? currentWeekBounds.startMs
        : shifted;
    setViewWeekStartMs(clamped);
    setSelectedDateKey(null);
  };

  const handleJumpCurrentWeek = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setViewWeekStartMs(getLocalWeekBounds(Date.now()).startMs);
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
    Keyboard.dismiss();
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
    Keyboard.dismiss();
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

  const periodSummarySessionsLabel =
    periodSummary.sessionsCount === 1
      ? '1 seduta'
      : `${periodSummary.sessionsCount} sedute`;
  const periodSummaryVolumeLabel = formatVolumeCompact(
    periodSummary.totalVolumeKg,
    globalWeightUnit,
  );
  const periodSummaryAvgLabel =
    periodSummary.averageDurationSec !== null &&
    periodSummary.averageDurationSec > 0
      ? `Media ${formatDurationCompact(periodSummary.averageDurationSec)}`
      : null;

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
          <Text
            style={[
              typography.h1,
              styles.headerTitle,
              { color: theme.text.primary },
            ]}
          >
            Storico
          </Text>
        </View>

        <LiquidGlassButton
          variant="circle"
          tone={searchOpen || isSearching ? 'primary' : 'neutral'}
          icon={searchOpen ? 'xmark' : 'magnifyingglass'}
          iconSize={17}
          iconWeight="semibold"
          accessibilityLabel={
            searchOpen ? 'Chiudi ricerca storico' : 'Cerca nello storico'
          }
          onPress={handleToggleSearch}
        />
      </View>

      {searchOpen ? (
        <View style={styles.searchBarContainer}>
          <View
            style={[
              styles.searchBarSurface,
              {
                backgroundColor: theme.surface.card,
                borderColor: isSearching
                  ? theme.brand.border
                  : theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="magnifyingglass"
              size={15}
              color={isSearching ? theme.brand.primary : theme.text.muted}
              weight="semibold"
            />
            <TextInput
              ref={searchInputRef}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Cerca scheda, sessione o esercizio..."
              placeholderTextColor={theme.text.muted}
              returnKeyType="search"
              autoCorrect={false}
              clearButtonMode="never"
              accessibilityLabel="Cerca allenamenti per scheda o esercizio"
              style={[
                typography.body,
                styles.searchInput,
                { color: theme.text.primary },
              ]}
            />
            {isSearching ? (
              <Pressable
                onPress={handleClearSearch}
                accessibilityRole="button"
                accessibilityLabel="Pulisci ricerca"
                style={({ pressed }) => [
                  styles.searchClearBtn,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <AppSymbol
                  name="xmark.circle.fill"
                  size={17}
                  color={theme.text.muted}
                  weight="semibold"
                />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <ScrollView
        scrollEnabled={!isSegmentedInteracting}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.xxl,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Calendar Card: Mese | Settimana */}
        <SurfaceCard>
          <SlidingSegmentedControl
            options={HISTORY_CALENDAR_MODE_OPTIONS}
            value={calendarMode}
            onChange={handleChangeCalendarMode}
            size="sm"
            surface="subtle"
            accessibilityRole="tablist"
            itemAccessibilityRole="tab"
            style={styles.modeSegmentControl}
          />

          {isWeekMode ? (
            <>
              <View style={styles.calendarHeader}>
                <Pressable
                  onPress={() => handleShiftWeek(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Settimana precedente"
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
                  <MonoText
                    variant="h2"
                    color={theme.text.primary}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={styles.calendarWeekTitle}
                  >
                    {viewedWeekRangeLabel}
                  </MonoText>
                  {!isCurrentCalendarWeek ? (
                    <Pressable
                      onPress={handleJumpCurrentWeek}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Torna a questa settimana"
                      style={({ pressed }) => [
                        styles.currentWeekChip,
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
                          typography.micro,
                          styles.currentWeekChipLabel,
                          { color: theme.brand.accentText },
                        ]}
                      >
                        Questa sett.
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  onPress={() => handleShiftWeek(1)}
                  disabled={isCurrentOrFutureWeek}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isCurrentOrFutureWeek }}
                  accessibilityLabel="Settimana successiva"
                  style={({ pressed }) => [
                    styles.calendarNavBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      opacity: isCurrentOrFutureWeek
                        ? 0.32
                        : pressed
                          ? 0.72
                          : 1,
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

              {/* Compact 7-day strip (Lun..Dom) */}
              <View style={styles.weekStripRow}>
                {weekStripCells.map((cell) => {
                  const hasWorkout = weekWorkoutDaySet.has(cell.dateKey);
                  const isSelected = selectedDateKey === cell.dateKey;

                  return (
                    <Pressable
                      key={cell.dateKey}
                      disabled={!hasWorkout}
                      onPress={() => handleSelectDay(cell.dateKey, hasWorkout)}
                      accessibilityRole={hasWorkout ? 'button' : 'text'}
                      accessibilityLabel={
                        hasWorkout
                          ? `${cell.weekdayShort} ${cell.dayOfMonth}, allenamento completato`
                          : `${cell.weekdayShort} ${cell.dayOfMonth}`
                      }
                      style={({ pressed }) => [
                        styles.weekStripCell,
                        { opacity: pressed && hasWorkout ? 0.75 : 1 },
                      ]}
                    >
                      <Text
                        style={[
                          typography.micro,
                          styles.weekStripWeekdayLabel,
                          {
                            color: cell.isToday
                              ? theme.brand.accentText
                              : theme.text.muted,
                          },
                        ]}
                      >
                        {cell.weekdayShort}
                      </Text>

                      <View
                        style={[
                          styles.dayCircle,
                          isSelected && {
                            backgroundColor: theme.brand.primary,
                          },
                          !isSelected &&
                            hasWorkout && {
                              backgroundColor: theme.accent.positiveSoft,
                            },
                          !isSelected &&
                            cell.isToday && {
                              borderColor: theme.brand.primary,
                              borderWidth: 1,
                            },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={
                            isSelected
                              ? theme.brand.onPrimary
                              : hasWorkout
                                ? theme.accent.positive
                                : theme.text.primary
                          }
                          style={(hasWorkout || isSelected) && styles.dayStrongText}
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
                                ? theme.brand.primary
                                : theme.accent.positive
                              : 'transparent',
                          },
                        ]}
                      />
                    </Pressable>
                  );
                })}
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
                    {`Filtro giorno: ${formatLocalDateKeyLabel(selectedDateKey)}`}
                  </Text>
                  <Pressable
                    onPress={handleClearDateSelection}
                    accessibilityRole="button"
                    accessibilityLabel="Mostra tutta la settimana"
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
                      Tutta la settimana
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          ) : (
            <>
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
                          { color: theme.brand.accentText },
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
                          onPress={() =>
                            handleSelectDay(cell.dateKey, hasWorkout)
                          }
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
                                backgroundColor: theme.brand.primary,
                              },
                              !isSelected &&
                                hasWorkout && {
                                  backgroundColor: theme.accent.positiveSoft,
                                },
                              !isSelected &&
                                cell.isToday &&
                                cell.inCurrentMonth && {
                                  borderColor: theme.brand.primary,
                                  borderWidth: 1,
                                },
                            ]}
                          >
                            <MonoText
                              variant="caption"
                              color={
                                isSelected
                                  ? theme.brand.onPrimary
                                  : !cell.inCurrentMonth
                                    ? theme.text.muted
                                    : hasWorkout
                                      ? theme.accent.positive
                                      : theme.text.primary
                              }
                              style={[
                                !cell.inCurrentMonth && styles.outsideMonthText,
                                (hasWorkout || isSelected) &&
                                  styles.dayStrongText,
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
                                    ? theme.brand.primary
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
                    {`Filtro giorno: ${formatLocalDateKeyLabel(selectedDateKey)}`}
                  </Text>
                  <Pressable
                    onPress={handleClearDateSelection}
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
            </>
          )}
        </SurfaceCard>

        {/* Striscia riepilogo del periodo visualizzato (mese o settimana) */}
        <View
          style={[
            styles.monthSummaryStrip,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <MonoText variant="caption" color={theme.text.primary}>
            {periodSummarySessionsLabel}
          </MonoText>
          <Text style={[typography.caption, { color: theme.text.muted }]}>
            ·
          </Text>
          <MonoText variant="caption" color={theme.text.primary}>
            {periodSummaryVolumeLabel}
          </MonoText>
          <Text style={[typography.caption, { color: theme.text.muted }]}>
            ·
          </Text>
          <MonoText
            variant="caption"
            color={
              periodSummary.totalPrCount > 0
                ? theme.accent.pr
                : theme.text.secondary
            }
          >
            {`${periodSummary.totalPrCount} PR`}
          </MonoText>
          {periodSummaryAvgLabel ? (
            <>
              <Text style={[typography.caption, { color: theme.text.muted }]}>
                ·
              </Text>
              <MonoText variant="caption" color={theme.text.secondary}>
                {periodSummaryAvgLabel}
              </MonoText>
            </>
          ) : null}
        </View>

        {/* Session List Header */}
        <View style={styles.listHeaderRow}>
          <Text
            numberOfLines={1}
            style={[
              typography.micro,
              styles.listHeaderTitle,
              { color: theme.text.secondary },
            ]}
          >
            {isSearching
              ? selectedDateKey
                ? `RISULTATI DEL ${formatLocalDateKeyLabel(selectedDateKey).toUpperCase()}`
                : isWeekMode
                  ? 'RISULTATI DELLA SETTIMANA'
                  : `RISULTATI PER "${trimmedQuery.toUpperCase()}"`
              : selectedDateKey
                ? `SESSIONI DEL ${formatLocalDateKeyLabel(selectedDateKey).toUpperCase()}`
                : isWeekMode
                  ? 'SESSIONI DELLA SETTIMANA'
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
            {visibleSessions.map((item) => {
              const durationAnomalous = isAnomalousSessionDuration(
                item.durationSec,
              );
              return (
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
                          {
                            backgroundColor: durationAnomalous
                              ? theme.accent.warningSoft
                              : theme.surface.cardSubtle,
                          },
                        ]}
                      >
                        <AppSymbol
                          name={
                            durationAnomalous
                              ? 'exclamationmark.triangle.fill'
                              : 'clock'
                          }
                          size={12}
                          color={
                            durationAnomalous
                              ? theme.accent.warning
                              : theme.accent.rest
                          }
                          weight="semibold"
                        />
                        <MonoText
                          variant="caption"
                          color={
                            durationAnomalous
                              ? theme.accent.warning
                              : theme.text.primary
                          }
                        >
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
                          {formatVolumeCompact(
                            item.totalVolumeKg,
                            globalWeightUnit,
                          )}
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
              );
            })}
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
                  name={isSearching ? 'magnifyingglass' : 'calendar.badge.clock'}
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
                {isSearching
                  ? hasDateSelection
                    ? 'Nessun allenamento trovato nei giorni selezionati'
                    : 'Nessun allenamento trovato'
                  : totalCompletedCount === 0
                    ? 'Nessun allenamento nello storico'
                    : isWeekMode
                      ? isCurrentCalendarWeek
                        ? 'Nessuna sessione questa settimana'
                        : 'Nessuna sessione in questa settimana'
                      : 'Nessuna sessione in questo mese'}
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                {isSearching
                  ? selectedDateKey
                    ? `Nessuna seduta del ${formatLocalDateKeyLabel(selectedDateKey)} corrisponde a "${trimmedQuery}".`
                    : isWeekMode
                      ? `Nessuna seduta della settimana (${viewedWeekRangeLabel}) corrisponde a "${trimmedQuery}".`
                      : `Nessuna seduta o esercizio corrisponde a "${trimmedQuery}".`
                  : totalCompletedCount === 0
                    ? 'Completa la tua prima sessione dalla tab Allenamento per vedere il calendario, i volumi e i PR sbloccati.'
                    : isWeekMode
                      ? isCurrentCalendarWeek
                        ? 'Avvia un allenamento per iniziare la settimana oppure scorri le settimane precedenti.'
                        : 'Usa le frecce per esplorare altre settimane oppure torna a questa settimana.'
                      : 'Usa le frecce del calendario per esplorare altri mesi oppure avvia un nuovo allenamento.'}
              </Text>
              {isSearching ? (
                <View style={styles.emptyActionsRow}>
                  <Pressable
                    onPress={handleClearSearch}
                    accessibilityRole="button"
                    accessibilityLabel="Pulisci ricerca"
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
                      Pulisci ricerca
                    </Text>
                  </Pressable>

                  {hasDateSelection ? (
                    <Pressable
                      onPress={handleClearDateSelection}
                      accessibilityRole="button"
                      accessibilityLabel="Rimuovi selezione giorni e cerca in tutto lo storico"
                      style={({ pressed }) => [
                        styles.clearFilterPill,
                        {
                          backgroundColor: theme.brand.soft,
                          borderColor: theme.brand.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.clearFilterLabel,
                          { color: theme.brand.accentText },
                        ]}
                      >
                        Rimuovi filtro giorni
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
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
  searchBarContainer: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.md,
  },
  searchBarSurface: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    paddingLeft: spacing.md + 2,
    paddingRight: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.sm,
  },
  searchClearBtn: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  modeSegmentControl: {
    marginBottom: spacing.md,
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
    gap: 4,
  },
  calendarMonthTitle: {
    textAlign: 'center',
  },
  calendarWeekTitle: {
    textAlign: 'center',
    fontSize: 16,
    lineHeight: 22,
  },
  currentWeekChip: {
    minHeight: 28,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentWeekChipLabel: {
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
  },
  weekStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  weekStripCell: {
    flex: 1,
    minHeight: touchTargets.sessionControl + 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  weekStripWeekdayLabel: {
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearFilterLabel: {
    fontWeight: '600',
  },
  monthSummaryStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 2,
  },
  listHeaderTitle: {
    flex: 1,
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
  emptyActionsRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
