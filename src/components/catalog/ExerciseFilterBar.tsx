import * as Haptics from 'expo-haptics';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import type {
  ActiveFilterCounts,
  ExerciseFilterCategory,
} from '@/domain/exerciseFilters';
import { useAppTheme } from '@/store/themeStore';
import { radii, spacing, touchTargets, typography } from '@/theme/tokens';

interface FilterButtonDescriptor {
  readonly category: ExerciseFilterCategory;
  readonly label: string;
  readonly sfSymbol: SFSymbol;
  readonly accessibilityHint: string;
}

const FILTER_BUTTONS: readonly FilterButtonDescriptor[] = [
  {
    category: 'type',
    label: 'Tipo',
    sfSymbol: 'line.3.horizontal.decrease',
    accessibilityHint: 'Filtra per tipo di esercizio',
  },
  {
    category: 'muscle',
    label: 'Muscolo',
    sfSymbol: 'figure.arms.open',
    accessibilityHint: 'Filtra per gruppo muscolare',
  },
  {
    category: 'equipment',
    label: 'Attrezzatura',
    sfSymbol: 'dumbbell.fill',
    accessibilityHint: 'Filtra per attrezzatura',
  },
];

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export interface ExerciseFilterBarProps {
  readonly counts: ActiveFilterCounts;
  readonly activeCategory: ExerciseFilterCategory | null;
  readonly onOpenCategory: (category: ExerciseFilterCategory) => void;
  readonly onResetFilters: () => void;
}

export function ExerciseFilterBar({
  counts,
  activeCategory,
  onOpenCategory,
  onResetFilters,
}: ExerciseFilterBarProps) {
  const { theme } = useAppTheme();
  const hasAnyActive = counts.totalSelected > 0;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
    >
      {FILTER_BUTTONS.map((button) => {
        const count = counts[button.category];
        const isActive = count > 0;
        const isOpen = activeCategory === button.category;

        const bgColor = isActive
          ? theme.accent.positiveSoft
          : isOpen
            ? theme.surface.cardSubtle
            : theme.surface.card;

        const borderColor = isActive
          ? theme.accent.positive
          : isOpen
            ? theme.surface.borderHighlight
            : theme.surface.border;

        const fgColor = isActive
          ? theme.accent.positive
          : theme.text.primary;

        return (
          <Pressable
            key={button.category}
            onPress={() => {
              triggerLightHaptic();
              onOpenCategory(button.category);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive, expanded: isOpen }}
            accessibilityLabel={
              isActive
                ? `${button.label}, ${count} selezionati`
                : button.accessibilityHint
            }
            style={({ pressed }) => [
              styles.filterButton,
              {
                backgroundColor: bgColor,
                borderColor,
                borderWidth: isActive ? 1 : theme.surface.borderWidth,
                opacity: pressed ? 0.78 : 1,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <AppSymbol
              name={button.sfSymbol}
              size={13}
              color={isActive ? theme.accent.positive : theme.text.secondary}
              weight="semibold"
            />
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.buttonLabel,
                { color: fgColor },
              ]}
            >
              {button.label}
            </Text>
            {isActive ? (
              <MonoText
                variant="caption"
                color={theme.accent.positive}
                style={styles.countText}
              >
                ({count})
              </MonoText>
            ) : null}
            <AppSymbol
              name={isOpen ? 'chevron.up' : 'chevron.down'}
              size={10}
              color={isActive ? theme.accent.positive : theme.text.muted}
              weight="bold"
            />
          </Pressable>
        );
      })}

      {hasAnyActive ? (
        <View style={styles.resetWrap}>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              onResetFilters();
            }}
            accessibilityRole="button"
            accessibilityLabel="Azzera filtri attivi"
            style={({ pressed }) => [
              styles.resetButton,
              {
                backgroundColor: theme.accent.dangerSoft,
                borderColor: theme.accent.danger,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed ? 0.76 : 1,
              },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={11}
              color={theme.accent.danger}
              weight="bold"
            />
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.resetLabel,
                { color: theme.accent.danger },
              ]}
            >
              Azzera
            </Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 2,
  },
  filterButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  buttonLabel: {
    fontWeight: '600',
  },
  countText: {
    fontWeight: '700',
  },
  resetWrap: {
    justifyContent: 'center',
  },
  resetButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  resetLabel: {
    fontWeight: '600',
  },
});
