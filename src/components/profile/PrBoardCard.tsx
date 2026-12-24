import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatShortDateNumeric } from '@/components/history/historyHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  formatPrValueLabel,
  type PrBoardSelection,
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

export interface PrBoardCardProps {
  readonly selection: PrBoardSelection;
  readonly selectedExerciseId: string | null;
  readonly globalWeightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onSelectExercise: (exerciseId: string) => void;
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

export function PrBoardCard({
  selection,
  selectedExerciseId,
  globalWeightUnit,
  hapticsEnabled,
  onSelectExercise,
}: PrBoardCardProps) {
  const { theme } = useAppTheme();

  const subtitle =
    selection.mode === 'favorites'
      ? 'Esercizi preferiti · tocca per aprire il trend'
      : selection.mode === 'mixed'
        ? 'Preferiti in cima e altri top PR · tocca per il trend'
        : 'Top esercizi · imposta i preferiti per fissarli in cima';

  return (
    <SurfaceCard>
      <View style={styles.headerRow}>
        <View style={styles.headerTextBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            RECORD PERSONALI
          </Text>
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Bacheca PR
          </Text>
          {selection.entries.length > 0 ? (
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.headerBadge,
            { backgroundColor: theme.accent.prSoft },
          ]}
        >
          <AppSymbol
            name={selection.mode === 'favorites' ? 'star.fill' : 'trophy.fill'}
            size={17}
            color={theme.accent.pr}
            weight="semibold"
          />
        </View>
      </View>

      {selection.entries.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <AppSymbol
            name="trophy"
            size={20}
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
            Completa le prime serie allenanti per popolare la Bacheca PR. Gli
            esercizi contrassegnati come preferiti appariranno qui in cima.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {selection.entries.map((entry, index) => {
            const displayUnit = resolveExerciseWeightUnit(
              entry.weightUnitOverride,
              globalWeightUnit,
            );
            const valueLabel = formatPrValueLabel(
              entry.primaryValueKg,
              entry.primaryKind,
              displayUnit,
            );
            const dateLabel = formatShortDateNumeric(entry.achievedAtMs);
            const isActive = entry.exerciseId === selectedExerciseId;

            return (
              <Pressable
                key={entry.exerciseId}
                onPress={() => {
                  triggerSelectionHaptic(hapticsEnabled);
                  onSelectExercise(entry.exerciseId);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`${entry.isFavorite ? 'Preferito, ' : ''}${entry.exerciseName}, ${valueLabel}, ${dateLabel}. Tocca per visualizzare il trend`}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && {
                    borderTopColor: theme.surface.divider,
                    borderTopWidth: theme.surface.borderWidth,
                  },
                  isActive && {
                    backgroundColor: theme.brand.soft,
                  },
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View
                  style={[
                    styles.prIconBadge,
                    { backgroundColor: theme.accent.prSoft },
                    entry.isFavorite && {
                      borderColor: theme.accent.pr,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <AppSymbol
                    name="trophy.fill"
                    size={13}
                    color={theme.accent.pr}
                    weight="semibold"
                  />
                </View>

                <View style={styles.rowCenter}>
                  <View style={styles.rowTitleLine}>
                    {entry.isFavorite ? (
                      <AppSymbol
                        name="star.fill"
                        size={12}
                        color={theme.accent.pr}
                        weight="semibold"
                      />
                    ) : null}
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        typography.body,
                        styles.exerciseName,
                        {
                          color: isActive
                            ? theme.brand.primary
                            : theme.text.primary,
                        },
                      ]}
                    >
                      {entry.exerciseName}
                    </Text>
                  </View>

                  <MonoText
                    variant="caption"
                    color={theme.text.secondary}
                    numberOfLines={1}
                  >
                    {valueLabel}
                  </MonoText>
                </View>

                <View style={styles.rowTrailing}>
                  <MonoText variant="caption" color={theme.text.muted}>
                    {dateLabel}
                  </MonoText>
                  <AppSymbol
                    name="chevron.right"
                    size={11}
                    color={isActive ? theme.brand.primary : theme.text.muted}
                    weight="semibold"
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  headerBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    marginTop: spacing.xs,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    flex: 1,
    lineHeight: 19,
  },
  list: {
    marginTop: spacing.xs,
  },
  row: {
    minHeight: touchTargets.sessionControl + 8,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.input,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  prIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCenter: {
    flex: 1,
    gap: 2,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  exerciseName: {
    flex: 1,
    fontWeight: '600',
  },
  rowTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
