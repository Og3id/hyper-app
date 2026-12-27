import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  resolveMesocycleWeekState,
  type Mesocycle,
} from '@/domain/mesocycle';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface MesocycleSummaryCardProps {
  readonly activeMesocycle: Mesocycle | null;
  readonly onPress: () => void;
  readonly referenceDate?: Date;
  readonly variant?: 'card' | 'compactRow';
}

export function MesocycleSummaryCard({
  activeMesocycle,
  onPress,
  referenceDate,
  variant = 'card',
}: MesocycleSummaryCardProps) {
  const { theme } = useAppTheme();

  const weekState = activeMesocycle
    ? resolveMesocycleWeekState(activeMesocycle, referenceDate)
    : null;

  if (variant === 'compactRow') {
    if (!activeMesocycle || !weekState) {
      return (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel="Mesociclo. Pianifica 4-8 settimane con curva RIR e deload"
          style={({ pressed }) => [
            styles.compactRow,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.compactIconBox,
              { backgroundColor: theme.brand.soft },
            ]}
          >
            <AppSymbol
              name="calendar.badge.clock"
              size={18}
              color={theme.brand.primary}
              weight="semibold"
            />
          </View>
          <View style={styles.compactTextBlock}>
            <Text style={[typography.body, { color: theme.text.primary }]}>
              Mesociclo
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              Pianifica 4–8 settimane con curva RIR e deload
            </Text>
          </View>
          <AppSymbol
            name="chevron.right"
            size={13}
            color={theme.text.muted}
            weight="semibold"
          />
        </Pressable>
      );
    }

    const compactTargetLabel = weekState.isDeloadWeek
      ? 'Deload · -15% / -1 serie'
      : `Target RIR ${weekState.targetRir}`;
    const compactToneColor = weekState.isDeloadWeek
      ? theme.accent.warning
      : theme.brand.accentText;
    const compactToneBg = weekState.isDeloadWeek
      ? theme.accent.warningSoft
      : theme.brand.soft;

    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Mesociclo attivo ${activeMesocycle.name}, Settimana ${weekState.currentWeek} di ${weekState.plannedWeeks}, ${compactTargetLabel}`}
        style={({ pressed }) => [
          styles.compactRow,
          {
            backgroundColor: theme.surface.card,
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <View
          style={[styles.compactIconBox, { backgroundColor: compactToneBg }]}
        >
          <AppSymbol
            name={
              weekState.isDeloadWeek
                ? 'arrow.down.circle.fill'
                : 'calendar.badge.clock'
            }
            size={18}
            color={compactToneColor}
            weight="semibold"
          />
        </View>
        <View style={styles.compactTextBlock}>
          <View style={styles.compactTitleLine}>
            <Text
              numberOfLines={1}
              style={[
                typography.body,
                styles.compactTitleText,
                { color: theme.text.primary },
              ]}
            >
              {activeMesocycle.name}
            </Text>
            <MonoText variant="micro" color={theme.text.secondary}>
              Sett. {weekState.currentWeek}/{weekState.plannedWeeks}
            </MonoText>
          </View>
          <MonoText
            variant="caption"
            color={compactToneColor}
            numberOfLines={1}
          >
            {compactTargetLabel}
          </MonoText>
        </View>
        <AppSymbol
          name="chevron.right"
          size={13}
          color={theme.text.muted}
          weight="semibold"
        />
      </Pressable>
    );
  }

  // Empty state card
  if (!activeMesocycle || !weekState) {
    return (
      <SurfaceCard style={styles.card} contentStyle={styles.cardContent}>
        <View style={styles.emptyHeaderRow}>
          <View
            style={[
              styles.emptyIconCircle,
              { backgroundColor: theme.brand.soft },
            ]}
          >
            <AppSymbol
              name="calendar.badge.clock"
              size={18}
              color={theme.brand.primary}
              weight="semibold"
            />
          </View>
          <View style={styles.emptyTextBlock}>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Mesociclo
            </Text>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Pianifica 4–8 settimane con curva RIR e deload
            </Text>
          </View>
        </View>

        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel="Crea nuovo mesociclo"
          style={({ pressed }) => [
            styles.emptyCtaButton,
            {
              backgroundColor: pressed
                ? theme.brand.pressed
                : theme.brand.primary,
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
              typography.caption,
              styles.emptyCtaLabel,
              { color: theme.brand.onPrimary },
            ]}
          >
            Nuovo mesociclo
          </Text>
        </Pressable>
      </SurfaceCard>
    );
  }

  const isDeload = weekState.isDeloadWeek;
  const targetColor = isDeload ? theme.accent.warning : theme.brand.accentText;
  const targetSoftBg = isDeload ? theme.accent.warningSoft : theme.brand.soft;
  const targetText = isDeload
    ? 'Deload · -15% / -1 serie'
    : `Target RIR ${weekState.targetRir}`;

  const trailingMeta = weekState.isOverdue
    ? 'Blocco concluso'
    : `${weekState.daysRemainingInWeek}g nella sett.`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Gestisci mesociclo ${activeMesocycle.name}, Settimana ${weekState.currentWeek} di ${weekState.plannedWeeks}, ${targetText}`}
      style={({ pressed }) => [
        {
          opacity: pressed ? 0.88 : 1,
          transform: [{ scale: pressed ? 0.992 : 1 }],
        },
      ]}
    >
      <SurfaceCard style={styles.card} contentStyle={styles.cardContent}>
        <View style={styles.activeTopRow}>
          <View style={styles.activeTitleGroup}>
            <Text style={[typography.micro, { color: targetColor }]}>
              MESOCICLO ATTIVO
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.cardTitle, { color: theme.text.primary }]}
            >
              {activeMesocycle.name}
            </Text>
          </View>

          <View
            style={[
              styles.weekBadge,
              {
                backgroundColor: weekState.isOverdue
                  ? theme.accent.warningSoft
                  : theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <MonoText
              variant="micro"
              color={
                weekState.isOverdue
                  ? theme.accent.warning
                  : theme.text.primary
              }
              style={styles.weekBadgeText}
            >
              Sett. {weekState.currentWeek} / {weekState.plannedWeeks}
            </MonoText>
          </View>
        </View>

        <View style={styles.activeMetaRow}>
          <View
            style={[styles.targetPill, { backgroundColor: targetSoftBg }]}
          >
            <AppSymbol
              name={isDeload ? 'arrow.down.circle.fill' : 'target'}
              size={13}
              color={targetColor}
              weight="semibold"
            />
            <MonoText
              variant="caption"
              color={targetColor}
              style={styles.targetPillText}
            >
              {targetText}
            </MonoText>
          </View>

          <View style={styles.trailingMetaGroup}>
            <MonoText
              variant="micro"
              color={
                weekState.isOverdue ? theme.accent.warning : theme.text.muted
              }
            >
              {trailingMeta}
            </MonoText>
            <AppSymbol
              name="chevron.right"
              size={11}
              color={theme.text.muted}
              weight="semibold"
            />
          </View>
        </View>

        {/* Discreet weekly segmented progress bar */}
        <View style={styles.segmentsTrack}>
          {weekState.schedule.map((week) => {
            const isPast =
              weekState.isOverdue || week.weekNumber < weekState.currentWeek;
            const isCurrent =
              !weekState.isOverdue &&
              week.weekNumber === weekState.currentWeek;

            let segmentBg: string;
            let segmentOpacity = 1;

            if (isCurrent) {
              segmentBg = week.isDeload
                ? theme.accent.warning
                : theme.brand.primary;
            } else if (isPast) {
              segmentBg = week.isDeload
                ? theme.accent.warning
                : theme.brand.primary;
              segmentOpacity = 0.45;
            } else if (week.isDeload) {
              segmentBg = theme.accent.warningSoft;
            } else {
              segmentBg = theme.surface.cardSubtle;
            }

            return (
              <View
                key={week.weekNumber}
                style={[
                  styles.segmentBar,
                  {
                    backgroundColor: segmentBg,
                    opacity: segmentOpacity,
                  },
                ]}
              />
            );
          })}
        </View>
      </SurfaceCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
  },
  cardContent: {
    gap: spacing.md,
  },
  emptyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTextBlock: {
    flex: 1,
    gap: 2,
  },
  emptyCtaButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
  },
  emptyCtaLabel: {
    fontWeight: '700',
  },
  activeTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activeTitleGroup: {
    flex: 1,
    gap: 2,
  },
  weekBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  weekBadgeText: {
    fontWeight: '700',
  },
  activeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  targetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  targetPillText: {
    fontWeight: '700',
  },
  trailingMetaGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  segmentsTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  segmentBar: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    ...continuousCurve,
  },
  compactRow: {
    minHeight: touchTargets.min + 20,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  compactIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTextBlock: {
    flex: 1,
    gap: 2,
  },
  compactTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  compactTitleText: {
    flex: 1,
  },
});
