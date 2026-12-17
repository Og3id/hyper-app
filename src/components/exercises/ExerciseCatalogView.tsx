import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  hasActiveExerciseFilters,
  useExerciseStore,
} from '@/store/exerciseStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  TAXONOMY,
  getEquipmentMeta,
  getMuscleLabel,
  type Exercise,
} from '@/types/domain';

type FilterDrawer = 'muscle' | 'equipment' | null;

export interface ExerciseCatalogViewProps {
  mode?: 'browse' | 'picker';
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
  selectedIds = [],
  alreadyInSessionIds = [],
  onToggleSelect,
  onSelectExercise,
  onCreateCustom,
  bottomPadding,
}: ExerciseCatalogViewProps) {
  const { theme } = useAppTheme();

  const exercises = useExerciseStore((state) => state.exercises);
  const totalCount = useExerciseStore((state) => state.totalCount);
  const customCount = useExerciseStore((state) => state.customCount);
  const filters = useExerciseStore((state) => state.filters);
  const setQuery = useExerciseStore((state) => state.setQuery);
  const setDiscipline = useExerciseStore((state) => state.setDiscipline);
  const setPrimaryMuscle = useExerciseStore((state) => state.setPrimaryMuscle);
  const setEquipment = useExerciseStore((state) => state.setEquipment);
  const toggleOnlyCustom = useExerciseStore((state) => state.toggleOnlyCustom);
  const resetFilters = useExerciseStore((state) => state.resetFilters);

  const [openDrawer, setOpenDrawer] = useState<FilterDrawer>(null);

  const hasFilters = hasActiveExerciseFilters(filters);

  const renderExerciseItem = ({ item }: { item: Exercise }) => {
    const equipmentMeta = getEquipmentMeta(item.equipment);
    const trackingBadge = getTrackingBadge(item);
    const isPicker = mode === 'picker';
    const isSelected = isPicker && selectedIds.includes(item.id);
    const isAlreadyInSession =
      isPicker && alreadyInSessionIds.includes(item.id);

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
          value={filters.query}
          onChangeText={setQuery}
          placeholder="Cerca esercizio o muscolo..."
          placeholderTextColor={theme.text.muted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
          style={[typography.body, styles.searchInput, { color: theme.text.primary }]}
        />
        {filters.query.length > 0 ? (
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              setQuery('');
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

      {/* Row 1: Only Custom + Disciplines */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsScrollContent}
      >
        <Pressable
          onPress={() => {
            triggerLightHaptic();
            toggleOnlyCustom();
          }}
          hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
          accessibilityRole="button"
          accessibilityState={{ selected: filters.onlyCustom }}
          style={({ pressed }) => [
            styles.filterChip,
            {
              backgroundColor: filters.onlyCustom
                ? theme.accent.positiveSoft
                : theme.surface.card,
              borderColor: filters.onlyCustom
                ? theme.accent.positive
                : theme.surface.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <AppSymbol
            name="star.fill"
            size={12}
            color={
              filters.onlyCustom ? theme.accent.positive : theme.text.secondary
            }
            weight="semibold"
          />
          <Text
            style={[
              typography.caption,
              {
                color: filters.onlyCustom
                  ? theme.accent.positive
                  : theme.text.secondary,
              },
            ]}
          >
            Personalizzati
          </Text>
          {customCount > 0 ? (
            <MonoText
              variant="micro"
              color={
                filters.onlyCustom
                  ? theme.accent.positive
                  : theme.text.muted
              }
            >
              {customCount}
            </MonoText>
          ) : null}
        </Pressable>

        {TAXONOMY.disciplines.map((disc) => {
          const selected = filters.discipline === disc.key;
          return (
            <Pressable
              key={disc.key}
              onPress={() => {
                triggerLightHaptic();
                setDiscipline(disc.key);
              }}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: selected
                    ? theme.button.primaryBg
                    : theme.surface.card,
                  borderColor: selected
                    ? theme.button.primaryBg
                    : theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <AppSymbol
                name={disc.sfSymbol}
                size={13}
                color={
                  selected ? theme.button.primaryText : theme.text.secondary
                }
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  {
                    color: selected
                      ? theme.button.primaryText
                      : theme.text.secondary,
                  },
                ]}
              >
                {disc.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Row 2: Secondary Filter Expanders (Muscle & Equipment) + Reset */}
      <View style={styles.secondaryFilterRow}>
        <Pressable
          onPress={() => {
            triggerLightHaptic();
            setOpenDrawer((prev) => (prev === 'muscle' ? null : 'muscle'));
          }}
          hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
          accessibilityRole="button"
          accessibilityLabel="Filtra per muscolo primario"
          style={({ pressed }) => [
            styles.drawerTogglePill,
            {
              backgroundColor:
                filters.primaryMuscle !== null || openDrawer === 'muscle'
                  ? theme.surface.cardSubtle
                  : theme.surface.card,
              borderColor:
                filters.primaryMuscle !== null
                  ? theme.accent.rest
                  : openDrawer === 'muscle'
                    ? theme.surface.borderHighlight
                    : theme.surface.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              typography.caption,
              {
                color:
                  filters.primaryMuscle !== null
                    ? theme.accent.rest
                    : theme.text.secondary,
              },
            ]}
          >
            {filters.primaryMuscle
              ? getMuscleLabel(filters.primaryMuscle)
              : 'Muscolo'}
          </Text>
          <AppSymbol
            name={openDrawer === 'muscle' ? 'chevron.up' : 'chevron.down'}
            size={11}
            color={
              filters.primaryMuscle !== null
                ? theme.accent.rest
                : theme.text.muted
            }
            weight="bold"
          />
        </Pressable>

        <Pressable
          onPress={() => {
            triggerLightHaptic();
            setOpenDrawer((prev) =>
              prev === 'equipment' ? null : 'equipment',
            );
          }}
          hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
          accessibilityRole="button"
          accessibilityLabel="Filtra per attrezzatura"
          style={({ pressed }) => [
            styles.drawerTogglePill,
            {
              backgroundColor:
                filters.equipment !== null || openDrawer === 'equipment'
                  ? theme.surface.cardSubtle
                  : theme.surface.card,
              borderColor:
                filters.equipment !== null
                  ? theme.accent.rest
                  : openDrawer === 'equipment'
                    ? theme.surface.borderHighlight
                    : theme.surface.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              typography.caption,
              {
                color:
                  filters.equipment !== null
                    ? theme.accent.rest
                    : theme.text.secondary,
              },
            ]}
          >
            {filters.equipment
              ? getEquipmentMeta(filters.equipment).label
              : 'Attrezzatura'}
          </Text>
          <AppSymbol
            name={openDrawer === 'equipment' ? 'chevron.up' : 'chevron.down'}
            size={11}
            color={
              filters.equipment !== null ? theme.accent.rest : theme.text.muted
            }
            weight="bold"
          />
        </Pressable>

        {hasFilters ? (
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              resetFilters();
              setOpenDrawer(null);
            }}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel="Azzera tutti i filtri"
            style={({ pressed }) => [
              styles.resetPill,
              {
                backgroundColor: theme.accent.dangerSoft,
                borderColor: theme.accent.danger,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={11}
              color={theme.accent.danger}
              weight="bold"
            />
            <Text style={[typography.micro, { color: theme.accent.danger }]}>
              Azzera
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Expanded Muscle Chips */}
      {openDrawer === 'muscle' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScrollContent}
        >
          {TAXONOMY.muscles.map((muscle) => {
            const selected = filters.primaryMuscle === muscle.key;
            return (
              <Pressable
                key={muscle.key}
                onPress={() => {
                  triggerLightHaptic();
                  setPrimaryMuscle(muscle.key);
                }}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.subChip,
                  {
                    backgroundColor: selected
                      ? theme.accent.restSoft
                      : theme.surface.card,
                    borderColor: selected
                      ? theme.accent.rest
                      : theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color: selected
                        ? theme.accent.rest
                        : theme.text.secondary,
                    },
                  ]}
                >
                  {muscle.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Expanded Equipment Chips */}
      {openDrawer === 'equipment' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScrollContent}
        >
          {TAXONOMY.equipment.map((eq) => {
            const selected = filters.equipment === eq.key;
            return (
              <Pressable
                key={eq.key}
                onPress={() => {
                  triggerLightHaptic();
                  setEquipment(eq.key);
                }}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.subChip,
                  {
                    backgroundColor: selected
                      ? theme.accent.restSoft
                      : theme.surface.card,
                    borderColor: selected
                      ? theme.accent.rest
                      : theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name={eq.sfSymbol}
                  size={13}
                  color={selected ? theme.accent.rest : theme.text.secondary}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    {
                      color: selected
                        ? theme.accent.rest
                        : theme.text.secondary,
                    },
                  ]}
                >
                  {eq.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Result Counter */}
      <View style={styles.counterRow}>
        <MonoText variant="micro" color={theme.text.muted}>
          {hasFilters
            ? `${exercises.length} RISULTATI SU ${totalCount}`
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
          {hasFilters ? (
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                resetFilters();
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
      data={exercises}
      extraData={mode === 'picker' ? selectedIds : undefined}
      keyExtractor={(item) => item.id}
      renderItem={renderExerciseItem}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={emptyState}
      contentContainerStyle={[
        styles.listContent,
        { paddingBottom: bottomPadding },
      ]}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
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
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScrollContent: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  secondaryFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  drawerTogglePill: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 168,
  },
  resetPill: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginLeft: 'auto',
  },
  subChip: {
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  counterRow: {
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  exerciseCard: {
    minHeight: 74,
    borderRadius: 22,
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
  exerciseName: {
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
