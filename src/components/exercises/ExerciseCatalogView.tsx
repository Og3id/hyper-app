import * as Haptics from 'expo-haptics';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ExerciseFilterBar } from '@/components/catalog/ExerciseFilterBar';
import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  isSecondaryOnlyMuscleMatch,
  type ExerciseFilterCategory,
} from '@/domain/exerciseFilters';
import type { ExerciseFiltersController } from '@/hooks/useExerciseFilters';
import { useExerciseStore } from '@/store/exerciseStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  getEquipmentMeta,
  getMuscleLabel,
  type Exercise,
} from '@/types/domain';

export interface ExerciseCatalogViewProps {
  mode?: 'browse' | 'picker';
  filterController: ExerciseFiltersController;
  activeFilterCategory: ExerciseFilterCategory | null;
  onOpenFilterCategory: (category: ExerciseFilterCategory) => void;
  selectedIds?: readonly string[];
  alreadyInSessionIds?: readonly string[];
  onToggleSelect?: (id: string) => void;
  onSelectExercise: (id: string) => void;
  onCreateCustom: () => void;
  bottomPadding: number;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function triggerSelectionHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

function getTrackingBadge(exercise: Exercise): string | null {
  if (exercise.trackingMode === 'dumbbell') {
    return exercise.dumbbellWeightMode === 'total_pair'
      ? 'Manubri Coppia'
      : 'Manubri ×2';
  }
  if (exercise.trackingMode === 'bodyweight') {
    return 'Corpo Libero';
  }
  if (exercise.trackingMode === 'timed') {
    return 'A Tempo';
  }
  if (exercise.trackingMode === 'cardio') {
    return 'Cardio';
  }
  return null;
}

export function ExerciseCatalogView({
  mode = 'browse',
  filterController,
  activeFilterCategory,
  onOpenFilterCategory,
  selectedIds = [],
  alreadyInSessionIds = [],
  onToggleSelect,
  onSelectExercise,
  onCreateCustom,
  bottomPadding,
}: ExerciseCatalogViewProps) {
  const { theme } = useAppTheme();
  const totalCount = useExerciseStore((state) => state.totalCount);
  const toggleFavorite = useExerciseStore((state) => state.toggleFavorite);

  const {
    searchQuery,
    setSearchQuery,
    selectedMuscles,
    includeSecondaryMuscles,
    onlyCustom,
    onlyRecentOrFavorite,
    toggleOnlyCustom,
    toggleOnlyRecentOrFavorite,
    counts,
    hasActiveFilters,
    filteredExercises,
    resetFiltersAndShortcuts,
    resetAllFilters,
  } = filterController;

  const renderExerciseItem = ({ item }: { item: Exercise }) => {
    const equipmentMeta = getEquipmentMeta(item.equipment);
    const trackingBadge = getTrackingBadge(item);
    const isPicker = mode === 'picker';
    const isSelected = isPicker && selectedIds.includes(item.id);
    const isAlreadyInSession =
      isPicker && alreadyInSessionIds.includes(item.id);
    const isSecondaryMatch = isSecondaryOnlyMuscleMatch(
      item,
      selectedMuscles,
      includeSecondaryMuscles,
    );

    return (
      <Pressable
        onPress={() => {
          triggerLightHaptic();
          if (isPicker && onToggleSelect) {
            onToggleSelect(item.id);
          } else {
            onSelectExercise(item.id);
          }
        }}
        accessibilityRole="button"
        accessibilityState={isPicker ? { selected: isSelected } : undefined}
        accessibilityLabel={`${item.name}, ${getMuscleLabel(item.primaryMuscle)}${isSelected ? ', selezionato' : ''}`}
        style={({ pressed }) => [
          styles.exerciseCard,
          {
            backgroundColor: isSelected
              ? theme.accent.positiveSoft
              : theme.surface.card,
            borderColor: isSelected
              ? theme.accent.positive
              : theme.surface.border,
            borderWidth: isSelected ? 1 : theme.surface.borderWidth,
            opacity: pressed ? 0.78 : 1,
            transform: [{ scale: pressed ? 0.99 : 1 }],
          },
        ]}
      >
        <View
          style={[
            styles.iconContainer,
            { backgroundColor: theme.surface.cardSubtle },
          ]}
        >
          <AppSymbol
            name={equipmentMeta.sfSymbol}
            size={18}
            color={
              isSelected || item.isCustom
                ? theme.accent.positive
                : theme.text.primary
            }
            weight="semibold"
          />
        </View>

        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <ExerciseThumbnail exercise={item} size={36} />
            <Text
              numberOfLines={2}
              style={[
                typography.body,
                styles.exerciseName,
                { color: theme.text.primary },
              ]}
            >
              {item.name}
            </Text>
          </View>

          <View style={styles.badgesRow}>
            <View
              style={[
                styles.badgePill,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <Text
                style={[typography.micro, { color: theme.text.secondary }]}
                numberOfLines={1}
              >
                {getMuscleLabel(item.primaryMuscle)}
              </Text>
            </View>

            {isSecondaryMatch ? (
              <View
                style={[
                  styles.badgePill,
                  {
                    backgroundColor: theme.accent.warningSoft,
                    borderColor: theme.accent.warning,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.accent.warning }]}
                  numberOfLines={1}
                >
                  Secondario
                </Text>
              </View>
            ) : null}

            {trackingBadge ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.accent.restSoft },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.accent.rest }]}
                  numberOfLines={1}
                >
                  {trackingBadge}
                </Text>
              </View>
            ) : null}

            {item.isUnilateral ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                  numberOfLines={1}
                >
                  Unilaterale
                </Text>
              </View>
            ) : null}

            {item.isCustom ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.accent.positiveSoft },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.accent.positive }]}
                  numberOfLines={1}
                >
                  Personalizzato
                </Text>
              </View>
            ) : null}

            {isAlreadyInSession ? (
              <View
                style={[
                  styles.badgePill,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.text.muted }]}
                  numberOfLines={1}
                >
                  In sessione
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.trailingActions}>
          <Pressable
            onPress={(event) => {
              event.stopPropagation?.();
              triggerSelectionHaptic();
              toggleFavorite(item.id);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ selected: item.isFavorite }}
            accessibilityLabel={
              item.isFavorite
                ? `Rimuovi ${item.name} dai preferiti`
                : `Aggiungi ${item.name} ai preferiti`
            }
            style={({ pressed }) => [
              styles.favoriteButton,
              {
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <AppSymbol
              name={item.isFavorite ? 'star.fill' : 'star'}
              size={16}
              color={item.isFavorite ? theme.accent.pr : theme.text.muted}
              weight="semibold"
            />
          </Pressable>

          {isPicker ? (
            <View
              style={[
                styles.pickerCheckCircle,
                {
                  backgroundColor: isSelected
                    ? theme.accent.positive
                    : 'transparent',
                  borderColor: isSelected
                    ? theme.accent.positive
                    : theme.surface.borderHighlight,
                },
              ]}
            >
              {isSelected ? (
                <AppSymbol
                  name="checkmark"
                  size={13}
                  color={theme.isDark ? '#000000' : '#FFFFFF'}
                  weight="bold"
                />
              ) : null}
            </View>
          ) : (
            <AppSymbol
              name="chevron.right"
              size={13}
              color={theme.text.muted}
              weight="semibold"
            />
          )}
        </View>
      </Pressable>
    );
  };

  const listHeader = (
    <View style={styles.headerBlock}>
      {/* Search bar */}
      <View
        style={[
          styles.searchBar,
          {
            backgroundColor: theme.surface.card,
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <AppSymbol
          name="magnifyingglass"
          size={16}
          color={theme.text.secondary}
          weight="semibold"
        />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Cerca esercizio, muscolo o attrezzo..."
          placeholderTextColor={theme.text.muted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
          style={[
            typography.body,
            styles.searchInput,
            { color: theme.text.primary },
          ]}
        />
        {searchQuery.length > 0 ? (
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              setSearchQuery('');
            }}
            accessibilityRole="button"
            accessibilityLabel="Cancella ricerca"
            hitSlop={8}
            style={styles.clearButton}
          >
            <AppSymbol
              name="xmark.circle.fill"
              size={17}
              color={theme.text.secondary}
              weight="regular"
            />
          </Pressable>
        ) : null}
      </View>

      {/* 2 Chip Rapidi + 3 Pulsanti Filtro Principali (Tipo, Muscolo, Attrezzatura) */}
      <ExerciseFilterBar
        counts={counts}
        activeCategory={activeFilterCategory}
        onlyCustom={onlyCustom}
        onlyRecentOrFavorite={onlyRecentOrFavorite}
        includeSecondaryMuscles={includeSecondaryMuscles}
        onToggleOnlyCustom={toggleOnlyCustom}
        onToggleOnlyRecentOrFavorite={toggleOnlyRecentOrFavorite}
        onOpenCategory={onOpenFilterCategory}
        onResetFilters={resetFiltersAndShortcuts}
      />

      {/* Result Counter */}
      <View style={styles.counterRow}>
        <MonoText variant="micro" color={theme.text.muted}>
          {hasActiveFilters
            ? `${filteredExercises.length} RISULTATI SU ${totalCount}`
            : `${totalCount} ESERCIZI DISPONIBILI`}
        </MonoText>
      </View>
    </View>
  );

  const emptyState = (
    <SurfaceCard style={styles.emptyCard}>
      <View style={styles.emptyInner}>
        <View
          style={[
            styles.emptyIconWrap,
            { backgroundColor: theme.surface.cardSubtle },
          ]}
        >
          <AppSymbol
            name="magnifyingglass"
            size={22}
            color={theme.text.secondary}
            weight="semibold"
          />
        </View>
        <Text style={[typography.h2, { color: theme.text.primary }]}>
          Nessun esercizio trovato
        </Text>
        <Text
          style={[
            typography.caption,
            styles.emptySubtitle,
            { color: theme.text.secondary },
          ]}
        >
          Modifica i filtri attivi oppure crea un esercizio personalizzato nel
          tuo database locale.
        </Text>

        <View style={styles.emptyActions}>
          {hasActiveFilters ? (
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                resetAllFilters();
              }}
              style={({ pressed }) => [
                styles.emptySecondaryButton,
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
                  typography.caption,
                  { color: theme.button.secondaryText },
                ]}
              >
                Azzera filtri
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              triggerLightHaptic();
              onCreateCustom();
            }}
            style={({ pressed }) => [
              styles.emptyPrimaryButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.emptyPrimaryText,
                { color: theme.button.primaryText },
              ]}
            >
              Crea esercizio
            </Text>
          </Pressable>
        </View>
      </View>
    </SurfaceCard>
  );

  return (
    <FlatList
      data={filteredExercises}
      extraData={{
        selectedIds: mode === 'picker' ? selectedIds : null,
        selectedMuscles,
        includeSecondaryMuscles,
      }}
      keyExtractor={(item) => item.id}
      renderItem={renderExerciseItem}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={emptyState}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: bottomPadding },
      ]}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      bounces={mode !== 'picker'}
      alwaysBounceVertical={mode !== 'picker'}
      overScrollMode={mode === 'picker' ? 'never' : 'auto'}
      initialNumToRender={14}
      maxToRenderPerBatch={14}
      windowSize={9}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  headerBlock: {
    gap: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  searchBar: {
    minHeight: 46,
    borderRadius: radii.input + 2,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 0,
  },
  clearButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterRow: {
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  exerciseCard: {
    minHeight: 74,
    borderRadius: 22,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  exerciseName: {
    flex: 1,
    fontWeight: '600',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  trailingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  favoriteButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerCheckCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  separator: {
    height: spacing.sm + 2,
  },
  emptyCard: {
    marginTop: spacing.md,
  },
  emptyInner: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  emptyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    textAlign: 'center',
    maxWidth: 280,
  },
  emptyActions: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  emptySecondaryButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPrimaryButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPrimaryText: {
    fontWeight: '700',
  },
});
