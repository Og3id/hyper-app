import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatCompactSetsNumber } from '@/components/history/historyHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { WeeklyMuscleVolumeItem } from '@/domain/history';
import { roundClean } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import { radii, spacing, touchTargets, typography } from '@/theme/tokens';

export interface WeeklyMuscleVolumeCardProps {
  readonly items: readonly WeeklyMuscleVolumeItem[];
  readonly maxCollapsedItems?: number;
}

export function WeeklyMuscleVolumeCard({
  items,
  maxCollapsedItems = 6,
}: WeeklyMuscleVolumeCardProps) {
  const { theme } = useAppTheme();
  const [expanded, setExpanded] = useState(false);

  const totalSets = roundClean(
    items.reduce((acc, item) => acc + item.workingSets, 0),
    1,
  );
  const maxSets = items.length > 0 ? Math.max(items[0].workingSets, 1) : 1;
  const hasOverflow = items.length > maxCollapsedItems;
  const visibleItems =
    hasOverflow && !expanded ? items.slice(0, maxCollapsedItems) : items;

  return (
    <SurfaceCard>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            SERIE ALLENANTI · LUN–DOM
          </Text>
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Volume per Muscolo
          </Text>
        </View>

        {totalSets > 0 ? (
          <View
            style={[
              styles.totalPill,
              { backgroundColor: theme.accent.positiveSoft },
            ]}
          >
            <MonoText variant="caption" color={theme.accent.positive}>
              {formatCompactSetsNumber(totalSets)} serie
            </MonoText>
          </View>
        ) : null}
      </View>

      {items.length > 0 ? (
        <View style={styles.barsList}>
          {visibleItems.map((item) => {
            const widthPercent = Math.max(
              6,
              Math.min(100, (item.workingSets / maxSets) * 100),
            );

            return (
              <View key={item.muscleKey} style={styles.barItem}>
                <View style={styles.barLabelRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.muscleLabel,
                      { color: theme.text.primary },
                    ]}
                  >
                    {item.label}
                  </Text>
                  <MonoText
                    variant="caption"
                    color={theme.text.primary}
                    style={styles.setsValue}
                  >
                    {formatCompactSetsNumber(item.workingSets)}
                  </MonoText>
                </View>

                <View
                  style={[
                    styles.barTrack,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${widthPercent}%`,
                        backgroundColor: theme.accent.positive,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}

          {hasOverflow ? (
            <Pressable
              onPress={() => setExpanded((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={
                expanded
                  ? 'Mostra meno gruppi muscolari'
                  : `Mostra tutti i ${items.length} gruppi muscolari`
              }
              style={({ pressed }) => [
                styles.expandToggle,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.expandLabel,
                  { color: theme.accent.positive },
                ]}
              >
                {expanded
                  ? 'Mostra meno'
                  : `Mostra tutti (${items.length})`}
              </Text>
              <AppSymbol
                name={expanded ? 'chevron.up' : 'chevron.down'}
                size={12}
                color={theme.accent.positive}
                weight="bold"
              />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.emptyWrap}>
          <AppSymbol
            name="chart.bar.xaxis"
            size={18}
            color={theme.text.muted}
            weight="semibold"
          />
          <Text
            style={[
              typography.caption,
              styles.emptyText,
              { color: theme.text.secondary },
            ]}
          >
            Nessuna serie allenante registrata questa settimana. Le serie di
            riscaldamento e drop sono escluse dal conteggio.
          </Text>
        </View>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  totalPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  barsList: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  barItem: {
    gap: 6,
  },
  barLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  muscleLabel: {
    flex: 1,
    fontWeight: '600',
  },
  setsValue: {
    fontWeight: '700',
  },
  barTrack: {
    height: 8,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  expandToggle: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: -spacing.xs,
  },
  expandLabel: {
    fontWeight: '600',
  },
  emptyWrap: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    flex: 1,
    lineHeight: 19,
  },
});
