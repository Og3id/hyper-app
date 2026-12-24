import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  formatCompactSetsNumber,
  formatDurationCompact,
  formatShortDateNumeric,
} from '@/components/history/historyHelpers';
import { MesocycleSummaryCard } from '@/components/mesocycle/MesocycleSummaryCard';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { Mesocycle } from '@/domain/mesocycle';
import {
  formatPrValueLabel,
  formatVolumeCompact,
  selectRecentPersonalRecordsPreview,
  type CurrentWeekOverview,
  type ProfilePeriodStats,
  type ProfileSummaryPeriod,
  type RecentPrItem,
} from '@/domain/profileStats';
import { resolveExerciseWeightUnit, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

const PERIOD_OPTIONS: readonly {
  readonly value: ProfileSummaryPeriod;
  readonly label: string;
}[] = [
  { value: '30d', label: '30G' },
  { value: '1y', label: '1A' },
  { value: 'all', label: 'Tutto' },
] as const;

export interface ProfileOverviewSectionProps {
  readonly weekOverview: CurrentWeekOverview;
  readonly period: ProfileSummaryPeriod;
  readonly periodStats: ProfilePeriodStats;
  readonly recentPrs: readonly RecentPrItem[];
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly activeMesocycle?: Mesocycle | null;
  readonly onOpenMesocycle?: () => void;
  readonly onSelectPeriod: (period: ProfileSummaryPeriod) => void;
  readonly onOpenCurrentWeekHistory: () => void;
  readonly onOpenHistory: () => void;
  readonly onOpenAnalysis: () => void;
  readonly onOpenSessionDetail: (sessionId: string) => void;
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

export function ProfileOverviewSection({
  weekOverview,
  period,
  periodStats,
  recentPrs,
  weightUnit,
  hapticsEnabled,
  activeMesocycle = null,
  onOpenMesocycle,
  onSelectPeriod,
  onOpenCurrentWeekHistory,
  onOpenHistory,
  onOpenAnalysis,
  onOpenSessionDetail,
}: ProfileOverviewSectionProps) {
  const { theme } = useAppTheme();

  const recentPrPreview = selectRecentPersonalRecordsPreview(recentPrs, 3);
  const streakLabel = `${weekOverview.streakWeeks} sett.`;
  const hasStreak = weekOverview.streakWeeks > 0;
  const averageDurationLabel =
    periodStats.averageDurationSec !== null &&
    periodStats.averageDurationSec > 0
      ? formatDurationCompact(periodStats.averageDurationSec)
      : '—';

  const kpiCellBaseStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
  };

  return (
    <View style={styles.container}>
      {/* 1. Card Obiettivo Settimanale & Streak */}
      <Pressable
        onPress={onOpenCurrentWeekHistory}
        accessibilityRole="button"
        accessibilityLabel={`Questa settimana: ${weekOverview.completedSessionsCount} di ${weekOverview.weeklyGoal} allenamenti. Apri storico settimana corrente`}
        style={({ pressed }) => [
          {
            opacity: pressed ? 0.86 : 1,
            transform: [{ scale: pressed ? 0.992 : 1 }],
          },
        ]}
      >
        <SurfaceCard>
          <View style={styles.weekHeaderRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              QUESTA SETTIMANA · LUN-DOM
            </Text>

            <View
              style={[
                styles.streakBadge,
                {
                  backgroundColor: hasStreak
                    ? theme.accent.positiveSoft
                    : theme.surface.cardSubtle,
                },
              ]}
            >
              <AppSymbol
                name="flame.fill"
                size={12}
                color={hasStreak ? theme.accent.positive : theme.text.muted}
                weight="semibold"
              />
              <MonoText
                variant="micro"
                color={hasStreak ? theme.accent.positive : theme.text.secondary}
              >
                {streakLabel}
              </MonoText>
            </View>
          </View>

          <View style={styles.weekCounterRow}>
            <MonoText
              variant="h1"
              color={
                weekOverview.goalReached
                  ? theme.accent.positive
                  : theme.text.primary
              }
            >
              {weekOverview.completedSessionsCount}
            </MonoText>
            <MonoText variant="h1" color={theme.text.muted}>
              / {weekOverview.weeklyGoal}
            </MonoText>
            <Text
              style={[
                typography.body,
                styles.weekCounterUnit,
                { color: theme.text.secondary },
              ]}
            >
              allenamenti
            </Text>
          </View>

          {/* 7-day strip Mon-Sun */}
          <View style={styles.weekDaysRow}>
            {weekOverview.days.map((day) => {
              const circleBg = day.hasWorkout
                ? theme.accent.positiveSoft
                : theme.surface.cardSubtle;
              const circleBorder = day.hasWorkout
                ? theme.accent.positive
                : day.isToday
                  ? theme.brand.primary
                  : 'transparent';
              const labelColor = day.isToday
                ? theme.brand.primary
                : day.hasWorkout
                  ? theme.text.primary
                  : theme.text.muted;

              return (
                <View key={day.dateKey} style={styles.weekDayColumn}>
                  <View
                    style={[
                      styles.weekDayCircle,
                      {
                        backgroundColor: circleBg,
                        borderColor: circleBorder,
                      },
                    ]}
                  >
                    {day.hasWorkout ? (
                      <AppSymbol
                        name="checkmark"
                        size={13}
                        color={theme.accent.positive}
                        weight="bold"
                      />
                    ) : (
                      <View
                        style={[
                          styles.weekDayIdleDot,
                          {
                            backgroundColor: day.isToday
                              ? theme.brand.primary
                              : theme.surface.borderHighlight,
                          },
                        ]}
                      />
                    )}
                  </View>
                  <Text
                    style={[
                      typography.micro,
                      styles.weekDayLabel,
                      { color: labelColor },
                    ]}
                  >
                    {day.label}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Weekly synthesis footer */}
          <View
            style={[
              styles.weekFooterRow,
              {
                borderTopColor: theme.surface.divider,
                borderTopWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <MonoText
              variant="caption"
              color={theme.text.secondary}
              numberOfLines={1}
              style={styles.flexOne}
            >
              {formatCompactSetsNumber(weekOverview.workingSetsCount)} serie
              allenanti ·{' '}
              {formatVolumeCompact(weekOverview.totalVolumeKg, weightUnit)}
            </MonoText>
            <AppSymbol
              name="chevron.right"
              size={12}
              color={theme.text.muted}
              weight="semibold"
            />
          </View>
        </SurfaceCard>
      </Pressable>

      {/* 2. Griglia KPI 2x2 Cliccabile con Filtro Periodo (30G | 1A | Tutto) */}
      <SurfaceCard>
        <View style={styles.summaryHeaderRow}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            RIEPILOGO
          </Text>

          <View
            style={[
              styles.periodTrack,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            {PERIOD_OPTIONS.map((opt) => {
              const selected = period === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    if (!selected) {
                      triggerSelectionHaptic(hapticsEnabled);
                      onSelectPeriod(opt.value);
                    }
                  }}
                  hitSlop={6}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Periodo ${opt.label}`}
                  style={[
                    styles.periodPill,
                    selected && { backgroundColor: theme.brand.primary },
                  ]}
                >
                  <MonoText
                    variant="micro"
                    color={
                      selected ? theme.brand.onPrimary : theme.text.secondary
                    }
                    style={styles.periodPillLabel}
                  >
                    {opt.label}
                  </MonoText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.kpiGrid}>
          {/* 1. ALLENAMENTI -> /history */}
          <Pressable
            onPress={onOpenHistory}
            accessibilityRole="button"
            accessibilityLabel={`Allenamenti: ${periodStats.completedSessionsCount}. Apri storico`}
            style={({ pressed }) => [
              styles.kpiCell,
              kpiCellBaseStyle,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={styles.kpiCellTopRow}>
              <Text
                numberOfLines={1}
                style={[
                  typography.micro,
                  styles.kpiCellLabel,
                  { color: theme.text.secondary },
                ]}
              >
                ALLENAMENTI
              </Text>
              <AppSymbol
                name="chevron.right"
                size={11}
                color={theme.text.muted}
                weight="semibold"
              />
            </View>
            <MonoText
              variant="h1"
              color={theme.text.primary}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {periodStats.completedSessionsCount}
            </MonoText>
          </Pressable>

          {/* 2. VOLUME TOTALE -> Analisi */}
          <Pressable
            onPress={onOpenAnalysis}
            accessibilityRole="button"
            accessibilityLabel={`Volume totale: ${formatVolumeCompact(periodStats.totalVolumeKg, weightUnit)}. Apri analisi`}
            style={({ pressed }) => [
              styles.kpiCell,
              kpiCellBaseStyle,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={styles.kpiCellTopRow}>
              <Text
                numberOfLines={1}
                style={[
                  typography.micro,
                  styles.kpiCellLabel,
                  { color: theme.text.secondary },
                ]}
              >
                VOLUME TOTALE
              </Text>
              <AppSymbol
                name="chevron.right"
                size={11}
                color={theme.text.muted}
                weight="semibold"
              />
            </View>
            <MonoText
              variant="h2"
              color={theme.text.primary}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={styles.kpiValueLarge}
            >
              {formatVolumeCompact(periodStats.totalVolumeKg, weightUnit)}
            </MonoText>
          </Pressable>

          {/* 3. RECORD PERSONALI -> Analisi */}
          <Pressable
            onPress={onOpenAnalysis}
            accessibilityRole="button"
            accessibilityLabel={`Record personali: ${periodStats.totalPrCount}. Apri analisi`}
            style={({ pressed }) => [
              styles.kpiCell,
              kpiCellBaseStyle,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={styles.kpiCellTopRow}>
              <Text
                numberOfLines={1}
                style={[
                  typography.micro,
                  styles.kpiCellLabel,
                  { color: theme.text.secondary },
                ]}
              >
                RECORD PERSONALI
              </Text>
              <AppSymbol
                name="chevron.right"
                size={11}
                color={theme.text.muted}
                weight="semibold"
              />
            </View>
            <MonoText
              variant="h1"
              color={
                periodStats.totalPrCount > 0
                  ? theme.accent.pr
                  : theme.text.primary
              }
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {periodStats.totalPrCount}
            </MonoText>
          </Pressable>

          {/* 4. MEDIA SEDUTA */}
          <View style={[styles.kpiCell, kpiCellBaseStyle]}>
            <View style={styles.kpiCellTopRow}>
              <Text
                numberOfLines={1}
                style={[
                  typography.micro,
                  styles.kpiCellLabel,
                  { color: theme.text.secondary },
                ]}
              >
                MEDIA SEDUTA
              </Text>
            </View>
            <MonoText
              variant="h2"
              color={theme.text.primary}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={styles.kpiValueLarge}
            >
              {averageDurationLabel}
            </MonoText>
          </View>
        </View>
      </SurfaceCard>

      {/* 3. Banner Storico completo e Calendario */}
      <Pressable
        onPress={onOpenHistory}
        accessibilityRole="button"
        accessibilityLabel="Apri storico completo e calendario"
        style={({ pressed }) => [
          styles.historyLink,
          {
            backgroundColor: theme.surface.card,
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
            opacity: pressed ? 0.76 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.historyIcon,
            { backgroundColor: theme.surface.cardSubtle },
          ]}
        >
          <AppSymbol
            name="calendar"
            size={18}
            color={theme.brand.primary}
            weight="semibold"
          />
        </View>
        <View style={styles.historyTextBlock}>
          <Text style={[typography.body, { color: theme.text.primary }]}>
            Storico completo e Calendario
          </Text>
          <Text style={[typography.caption, { color: theme.text.secondary }]}>
            Tutti gli allenamenti, giorno per giorno
          </Text>
        </View>
        <AppSymbol
          name="chevron.right"
          size={13}
          color={theme.text.muted}
          weight="semibold"
        />
      </Pressable>

      {/* 3b. Pill sintetica Mesociclo */}
      {onOpenMesocycle ? (
        <MesocycleSummaryCard
          variant="compactRow"
          activeMesocycle={activeMesocycle}
          onPress={onOpenMesocycle}
        />
      ) : null}

      {/* 4. Card Record Recenti (preview 3 righe) */}
      <SurfaceCard>
        <View style={styles.recentPrHeaderRow}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            RECORD RECENTI
          </Text>

          <Pressable
            onPress={onOpenAnalysis}
            accessibilityRole="button"
            accessibilityLabel="Vedi tutti i record personali in Analisi"
            style={({ pressed }) => [
              styles.viewAllButton,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.viewAllLabel,
                { color: theme.brand.primary },
              ]}
            >
              Vedi tutti
            </Text>
            <AppSymbol
              name="chevron.right"
              size={11}
              color={theme.brand.primary}
              weight="bold"
            />
          </Pressable>
        </View>

        {recentPrPreview.length === 0 ? (
          <View style={styles.emptyPrBox}>
            <View
              style={[
                styles.emptyPrIconCircle,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <AppSymbol
                name="trophy"
                size={18}
                color={theme.text.muted}
                weight="semibold"
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={[typography.body, { color: theme.text.primary }]}>
                Nessun record personale ancora
              </Text>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Completa le serie allenanti per registrare i tuoi primi PR.
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.recentPrList}>
            {recentPrPreview.map((pr, index) => {
              const displayUnit = resolveExerciseWeightUnit(
                pr.weightUnitOverride,
                weightUnit,
              );
              return (
                <Pressable
                  key={pr.setId}
                  onPress={() => onOpenSessionDetail(pr.sessionId)}
                  accessibilityRole="button"
                  accessibilityLabel={`${pr.exerciseName}, ${formatPrValueLabel(pr.valueKg, pr.prKind, displayUnit)}`}
                  style={({ pressed }) => [
                    styles.recentPrRow,
                    index > 0 && {
                      borderTopColor: theme.surface.divider,
                      borderTopWidth: theme.surface.borderWidth,
                    },
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.prRowIcon,
                      { backgroundColor: theme.accent.prSoft },
                    ]}
                  >
                    <AppSymbol
                      name="trophy.fill"
                      size={13}
                      color={theme.accent.pr}
                      weight="semibold"
                    />
                  </View>

                  <View style={styles.prRowTextBlock}>
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        typography.body,
                        styles.prExerciseName,
                        { color: theme.text.primary },
                      ]}
                    >
                      {pr.exerciseName}
                    </Text>
                    <MonoText variant="caption" color={theme.text.secondary}>
                      {formatPrValueLabel(pr.valueKg, pr.prKind, displayUnit)}
                    </MonoText>
                  </View>

                  <MonoText variant="caption" color={theme.text.muted}>
                    {formatShortDateNumeric(pr.achievedAtMs)}
                  </MonoText>
                </Pressable>
              );
            })}
          </View>
        )}
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  flexOne: {
    flex: 1,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  weekCounterRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  weekCounterUnit: {
    marginLeft: 2,
  },
  weekDaysRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  weekDayColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  weekDayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekDayIdleDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  weekDayLabel: {
    fontWeight: '700',
  },
  weekFooterRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  periodTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    padding: 3,
    gap: 2,
  },
  periodPill: {
    minWidth: 44,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodPillLabel: {
    fontWeight: '700',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kpiCell: {
    width: '48.5%',
    flexGrow: 1,
    minHeight: 88,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    justifyContent: 'space-between',
    gap: 8,
  },
  kpiCellTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  kpiCellLabel: {
    flex: 1,
  },
  kpiValueLarge: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
  },
  historyLink: {
    minHeight: touchTargets.min + 20,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  historyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTextBlock: {
    flex: 1,
    gap: 2,
  },
  recentPrHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  viewAllButton: {
    minHeight: touchTargets.min,
    paddingLeft: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewAllLabel: {
    fontWeight: '600',
  },
  emptyPrBox: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  emptyPrIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentPrList: {
    marginTop: spacing.xs,
  },
  recentPrRow: {
    minHeight: touchTargets.min + 12,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  prRowIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prRowTextBlock: {
    flex: 1,
    gap: 2,
  },
  prExerciseName: {
    fontWeight: '600',
  },
});
