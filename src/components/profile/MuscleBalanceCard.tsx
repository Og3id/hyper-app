import { StyleSheet, Text, View } from 'react-native';

import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type {
  MuscleBalanceRatioItem,
  MuscleBalanceStatus,
} from '@/domain/muscleBalance';
import type { MuscleVolumePeriod } from '@/domain/profileStats';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  typography,
  type ThemeTokens,
} from '@/theme/tokens';

export interface MuscleBalanceCardProps {
  readonly ratios: readonly MuscleBalanceRatioItem[];
  readonly period: MuscleVolumePeriod;
}

function getBalancePeriodSubtitle(period: MuscleVolumePeriod): string {
  switch (period) {
    case 'week':
      return 'EQUILIBRIO STRUTTURALE · LUN–DOM';
    case '7d':
      return 'EQUILIBRIO STRUTTURALE · 7 GIORNI';
    case '30d':
      return 'EQUILIBRIO STRUTTURALE · 30 GIORNI';
  }
}

function getStatusVisuals(
  status: MuscleBalanceStatus,
  theme: ThemeTokens,
): {
  readonly color: string;
  readonly softBg: string;
  readonly leftBarColor: string;
  readonly leftBarOpacity: number;
  readonly rightBarColor: string;
  readonly rightBarOpacity: number;
} {
  switch (status) {
    case 'balanced':
      return {
        color: theme.accent.positive,
        softBg: theme.accent.positiveSoft,
        leftBarColor: theme.accent.positive,
        leftBarOpacity: 0.95,
        rightBarColor: theme.accent.positive,
        rightBarOpacity: 0.55,
      };
    case 'skew_left':
      return {
        color: theme.accent.warning,
        softBg: theme.accent.warningSoft,
        leftBarColor: theme.accent.warning,
        leftBarOpacity: 0.95,
        rightBarColor: theme.brand.primary,
        rightBarOpacity: 0.52,
      };
    case 'skew_right':
      return {
        color: theme.accent.warning,
        softBg: theme.accent.warningSoft,
        leftBarColor: theme.brand.primary,
        leftBarOpacity: 0.52,
        rightBarColor: theme.accent.warning,
        rightBarOpacity: 0.95,
      };
    case 'no_data':
      return {
        color: theme.text.muted,
        softBg: theme.surface.cardSubtle,
        leftBarColor: theme.surface.cardSubtle,
        leftBarOpacity: 1,
        rightBarColor: theme.surface.cardSubtle,
        rightBarOpacity: 1,
      };
  }
}

function formatPctLabel(pct: number): string {
  return `${Math.round(pct)}%`;
}

function formatItalianSetsCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0';
  }
  const rounded = Math.round(value * 10) / 10;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return rounded.toFixed(1).replace('.', ',');
}

export function MuscleBalanceCard({
  ratios,
  period,
}: MuscleBalanceCardProps) {
  const { theme } = useAppTheme();

  return (
    <SurfaceCard>
      <View style={styles.headerBlock}>
        <Text style={[typography.micro, { color: theme.text.secondary }]}>
          {getBalancePeriodSubtitle(period)}
        </Text>
        <Text style={[typography.h2, { color: theme.text.primary }]}>
          Indici di Bilanciamento
        </Text>
      </View>

      <View style={styles.ratiosList}>
        {ratios.map((item, index) => {
          const visual = getStatusVisuals(item.status, theme);
          const hasData = item.status !== 'no_data';
          const hasBothSides = item.leftSets > 0 && item.rightSets > 0;

          return (
            <View
              key={item.id}
              style={[
                styles.ratioBlock,
                index > 0 && {
                  borderTopColor: theme.surface.divider,
                  borderTopWidth: theme.surface.borderWidth,
                  paddingTop: spacing.md,
                },
              ]}
            >
              {/* Title + Semantic Status Badge */}
              <View style={styles.ratioHeaderRow}>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.body,
                    styles.ratioTitle,
                    { color: theme.text.primary },
                  ]}
                >
                  {item.title}
                </Text>

                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: visual.softBg },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.micro,
                      styles.statusBadgeLabel,
                      { color: visual.color },
                    ]}
                  >
                    {item.statusLabel}
                  </Text>
                </View>
              </View>

              {/* Bilateral Split Horizontal Bar with 50% center marker */}
              <View
                style={[
                  styles.barTrack,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                {hasData ? (
                  <View style={styles.barSegmentsRow}>
                    {item.leftPct > 0 ? (
                      <View
                        style={[
                          styles.barSegment,
                          {
                            width: `${item.leftPct}%`,
                            backgroundColor: visual.leftBarColor,
                            opacity: visual.leftBarOpacity,
                            borderRightWidth: hasBothSides ? 2 : 0,
                            borderRightColor: theme.surface.card,
                          },
                        ]}
                      />
                    ) : null}

                    {item.rightPct > 0 ? (
                      <View
                        style={[
                          styles.barSegment,
                          {
                            width: `${item.rightPct}%`,
                            backgroundColor: visual.rightBarColor,
                            opacity: visual.rightBarOpacity,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                ) : null}

                <View
                  pointerEvents="none"
                  style={[
                    styles.centerTick,
                    { backgroundColor: theme.surface.card },
                  ]}
                />
              </View>

              {/* Left & Right Labels + Percentages */}
              <View style={styles.sidesRow}>
                <View style={styles.sideGroup}>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {item.leftLabel}
                  </Text>
                  {hasData ? (
                    <MonoText variant="micro" color={theme.text.primary}>
                      {formatPctLabel(item.leftPct)}
                    </MonoText>
                  ) : null}
                </View>

                <View style={[styles.sideGroup, styles.sideGroupRight]}>
                  {hasData ? (
                    <MonoText variant="micro" color={theme.text.primary}>
                      {formatPctLabel(item.rightPct)}
                    </MonoText>
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {item.rightLabel}
                  </Text>
                </View>
              </View>

              {/* Tabular-nums Sets Count & Ratio */}
              <View style={styles.metricsRow}>
                <MonoText variant="caption" color={theme.text.secondary}>
                  {formatItalianSetsCount(item.leftSets)} vs{' '}
                  {formatItalianSetsCount(item.rightSets)} serie
                </MonoText>

                <MonoText
                  variant="caption"
                  color={hasData ? visual.color : theme.text.muted}
                  style={styles.ratioValue}
                >
                  {item.ratioText}
                </MonoText>
              </View>
            </View>
          );
        })}
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: 2,
  },
  ratiosList: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  ratioBlock: {
    gap: spacing.xs,
  },
  ratioHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  ratioTitle: {
    flex: 1,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexShrink: 1,
  },
  statusBadgeLabel: {
    letterSpacing: 0.15,
  },
  barTrack: {
    marginTop: 2,
    height: 10,
    borderRadius: radii.pill,
    overflow: 'hidden',
    position: 'relative',
  },
  barSegmentsRow: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    height: '100%',
  },
  barSegment: {
    height: '100%',
  },
  centerTick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 2,
    marginLeft: -1,
  },
  sidesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sideGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  sideGroupRight: {
    justifyContent: 'flex-end',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  ratioValue: {
    fontWeight: '700',
  },
});
