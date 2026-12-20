import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FilterOptionMedia } from '@/components/catalog/FilterOptionMedia';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import {
  countMatchingExercisesWithCategoryDraft,
  toggleFilterValue,
  type ExerciseFilterCategory,
  type ExerciseFilterState,
  type FilterExercisesOptions,
} from '@/domain/exerciseFilters';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  TAXONOMY,
  type EquipmentKey,
  type Exercise,
  type MuscleGroupSectionKey,
  type TrainingTypeKey,
} from '@/types/domain';

type FilterListItem =
  | {
      readonly kind: 'sectionHeader';
      readonly key: string;
      readonly title: string;
      readonly isFirst: boolean;
    }
  | {
      readonly kind: 'option';
      readonly key: string;
      readonly value: string;
      readonly label: string;
      readonly subtitle?: string;
      readonly accessibilityGroup?: string;
      readonly showSeparatorAfter: boolean;
    };

const MUSCLE_SECTION_ORDER: readonly {
  readonly key: MuscleGroupSectionKey;
  readonly title: string;
}[] = [
  { key: 'upper_push', title: 'Spinta' },
  { key: 'upper_pull', title: 'Tirata' },
  { key: 'lower', title: 'Parte inferiore' },
  { key: 'core_other', title: 'Core e Altro' },
];

const EQUIPMENT_SUBTITLES: Record<EquipmentKey, string> = {
  bodyweight: 'Senza attrezzi, sbarra e parallele',
  barbell: 'Bilanciere olimpico standard',
  ez_special_bar: 'Bilanciere EZ, Trap bar e barre speciali',
  dumbbell: 'Manubri liberi',
  cable: 'Cavi e poliercolina',
  machine: 'Isotoniche a pacco pesi e plate-loaded',
  smith_machine: 'Guida verticale Multipower',
  kettlebell: 'Kettlebell balistico o forza',
  resistance_band: 'Elastici e loop band',
  suspension: 'TRX, cinghie e anelli',
  cardio_machine: 'Tapis roulant, vogatore, bike, SkiErg',
  other: 'Slitta, palla medica, funi e dischi',
};

function getCategoryTitle(category: ExerciseFilterCategory): string {
  switch (category) {
    case 'type':
      return 'Filtra per Tipo';
    case 'muscle':
      return 'Filtra per Muscolo';
    case 'equipment':
      return 'Filtra per Attrezzatura';
  }
}

function getListItemsForCategory(
  category: ExerciseFilterCategory,
): FilterListItem[] {
  if (category === 'type') {
    const types = TAXONOMY.trainingTypes;
    return types.map((typeItem, index) => ({
      kind: 'option',
      key: `type:${typeItem.key}`,
      value: typeItem.key satisfies TrainingTypeKey,
      label: typeItem.label,
      subtitle: typeItem.description,
      showSeparatorAfter: index < types.length - 1,
    }));
  }

  if (category === 'muscle') {
    const items: FilterListItem[] = [];
    MUSCLE_SECTION_ORDER.forEach((section, sectionIndex) => {
      const musclesInSection = TAXONOMY.muscles.filter(
        (muscle) => muscle.group === section.key,
      );
      if (musclesInSection.length === 0) {
        return;
      }
      items.push({
        kind: 'sectionHeader',
        key: `section:${section.key}`,
        title: section.title,
        isFirst: sectionIndex === 0,
      });
      musclesInSection.forEach((muscle, index) => {
        items.push({
          kind: 'option',
          key: `muscle:${muscle.key}`,
          value: muscle.key,
          label: muscle.label,
          accessibilityGroup: section.title,
          showSeparatorAfter: index < musclesInSection.length - 1,
        });
      });
    });
    return items;
  }

  const equipmentList = TAXONOMY.equipment;
  return equipmentList.map((eq, index) => ({
    kind: 'option',
    key: `equipment:${eq.key}`,
    value: eq.key,
    label: eq.label,
    subtitle: EQUIPMENT_SUBTITLES[eq.key],
    showSeparatorAfter: index < equipmentList.length - 1,
  }));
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

export interface FilterMultiSelectSheetApplyMeta {
  readonly includeSecondaryMuscles?: boolean;
}

export interface FilterMultiSelectSheetProps {
  readonly visible: boolean;
  readonly category: ExerciseFilterCategory | null;
  readonly selectedValues: readonly string[];
  readonly includeSecondaryMuscles?: boolean;
  readonly exercises: readonly Exercise[];
  readonly currentFilters: ExerciseFilterState;
  readonly filterOptions?: FilterExercisesOptions;
  readonly onApply: (
    category: ExerciseFilterCategory,
    values: string[],
    meta?: FilterMultiSelectSheetApplyMeta,
  ) => void;
  readonly onClose: () => void;
  readonly extraBottomPadding?: number;
}

interface FilterMultiSelectSheetContentProps {
  readonly category: ExerciseFilterCategory;
  readonly initialSelectedValues: readonly string[];
  readonly initialIncludeSecondary: boolean;
  readonly exercises: readonly Exercise[];
  readonly currentFilters: ExerciseFilterState;
  readonly filterOptions?: FilterExercisesOptions;
  readonly onApply: (
    category: ExerciseFilterCategory,
    values: string[],
    meta?: FilterMultiSelectSheetApplyMeta,
  ) => void;
  readonly onClose: () => void;
  readonly extraBottomPadding: number;
}

function FilterMultiSelectSheetContent({
  category,
  initialSelectedValues,
  initialIncludeSecondary,
  exercises,
  currentFilters,
  filterOptions,
  onApply,
  onClose,
  extraBottomPadding,
}: FilterMultiSelectSheetContentProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const [draftValues, setDraftValues] = useState<string[]>(() => [
    ...initialSelectedValues,
  ]);
  const [draftIncludeSecondary, setDraftIncludeSecondary] = useState<boolean>(
    initialIncludeSecondary,
  );
  const [reduceMotion, setReduceMotion] = useState(false);
  const translateY = useSharedValue(0);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const motionSub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      motionSub.remove();
    };
  }, []);

  const handleClose = () => {
    triggerLightHaptic();
    onClose();
  };

  const handleToggleOption = (value: string) => {
    triggerSelectionHaptic();
    setDraftValues((prev) => toggleFilterValue(prev, value));
  };

  const handleToggleIncludeSecondary = (nextValue: boolean) => {
    triggerSelectionHaptic();
    setDraftIncludeSecondary(nextValue);
  };

  const handleClearCategory = () => {
    triggerLightHaptic();
    setDraftValues([]);
    if (category === 'muscle') {
      setDraftIncludeSecondary(false);
    }
  };

  const handleApply = () => {
    triggerLightHaptic();
    onApply(
      category,
      draftValues,
      category === 'muscle'
        ? { includeSecondaryMuscles: draftIncludeSecondary }
        : undefined,
    );
  };

  const topPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(handleClose)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  const sheetDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const sheetBg = theme.overlay.sheetSurface;
  const listItems = getListItemsForCategory(category);
  const title = getCategoryTitle(category);
  const canClearDraft =
    draftValues.length > 0 || (category === 'muscle' && draftIncludeSecondary);
  const matchingResultsCount = useMemo(
    () =>
      countMatchingExercisesWithCategoryDraft(
        exercises,
        currentFilters,
        {
          category,
          values: draftValues,
          includeSecondaryMuscles:
            category === 'muscle' ? draftIncludeSecondary : undefined,
        },
        filterOptions,
      ),
    [
      exercises,
      currentFilters,
      category,
      draftValues,
      draftIncludeSecondary,
      filterOptions,
    ],
  );
  const footerBottomPadding = Math.max(insets.bottom, 12) + extraBottomPadding;

  return (
    <View
      style={styles.overlayRoot}
      pointerEvents="box-none"
      accessibilityViewIsModal
    >
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
        exiting={reduceMotion ? undefined : FadeOut.duration(140)}
        style={[styles.backdrop, { backgroundColor: theme.overlay.scrim }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel={`Chiudi ${title}`}
        />
      </Animated.View>

      <Animated.View
        entering={
          reduceMotion
            ? undefined
            : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
        }
        exiting={reduceMotion ? undefined : SlideOutDown.duration(180)}
        style={styles.sheetPositioner}
      >
        <Animated.View style={[styles.sheetAnimatedWrap, sheetDragStyle]}>
          <View
            style={[
              styles.sheetSurface,
              {
                backgroundColor: sheetBg,
                borderColor: theme.overlay.sheetBorder,
                borderTopWidth: theme.surface.borderWidth,
                borderLeftWidth: theme.surface.borderWidth,
                borderRightWidth: theme.surface.borderWidth,
                borderBottomWidth: 0,
              },
            ]}
          >
            {/* Fascia superiore dedicata allo swipe-down (fuori dallo scroll lista) */}
            <GestureDetector gesture={topPanGesture}>
              <View
                collapsable={false}
                style={[styles.dragHeaderArea, { backgroundColor: sheetBg }]}
              >
                <View style={styles.grabberWrap}>
                  <View
                    style={[
                      styles.grabber,
                      { backgroundColor: theme.text.muted },
                    ]}
                  />
                </View>

                <View
                  style={[
                    styles.headerBar,
                    {
                      borderBottomColor: theme.surface.border,
                      borderBottomWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <View style={styles.headerTitleGroup}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.h2,
                        styles.headerTitle,
                        { color: theme.text.primary },
                      ]}
                    >
                      {title}
                    </Text>

                    {draftValues.length > 0 ? (
                      <View
                        style={[
                          styles.countBadge,
                          { backgroundColor: theme.accent.positiveSoft },
                        ]}
                      >
                        <MonoText variant="micro" color={theme.accent.positive}>
                          {draftValues.length}
                        </MonoText>
                      </View>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={handleClose}
                    accessibilityRole="button"
                    accessibilityLabel="Chiudi filtri"
                    style={({ pressed }) => [
                      styles.closeButton,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="xmark"
                      size={15}
                      color={theme.text.primary}
                      weight="bold"
                    />
                  </Pressable>
                </View>
              </View>
            </GestureDetector>

            {/* Lista verticale multi-selezione (scroll nativo senza conflitto con pan header) */}
            <FlatList
              data={listItems}
              extraData={draftValues}
              keyExtractor={(item) => item.key}
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              style={styles.optionsList}
              contentContainerStyle={styles.optionsListContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              renderItem={({ item }) => {
                if (item.kind === 'sectionHeader') {
                  return (
                    <View
                      style={[
                        styles.sectionHeaderRow,
                        !item.isFirst && styles.sectionHeaderSpacing,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.micro,
                          styles.sectionHeaderText,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {item.title}
                      </Text>
                    </View>
                  );
                }

                const isSelected = draftValues.includes(item.value);
                const accessibilityDescription = item.subtitle
                  ? `${item.label}, ${item.subtitle}`
                  : item.accessibilityGroup
                    ? `${item.label}, ${item.accessibilityGroup}`
                    : item.label;

                return (
                  <View>
                    <Pressable
                      onPress={() => handleToggleOption(item.value)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: isSelected }}
                      accessibilityLabel={accessibilityDescription}
                      style={({ pressed }) => [
                        styles.optionRow,
                        !item.subtitle && styles.optionRowCompact,
                        {
                          backgroundColor: isSelected
                            ? theme.accent.positiveSoft
                            : 'transparent',
                          opacity: pressed ? 0.76 : 1,
                        },
                      ]}
                    >
                      <FilterOptionMedia
                        category={category}
                        optionKey={item.value}
                        selected={isSelected}
                        size={item.subtitle ? 40 : 36}
                      />

                      <View style={styles.optionTextWrap}>
                        <Text
                          style={[
                            typography.body,
                            isSelected && styles.optionLabelSelected,
                            { color: theme.text.primary },
                          ]}
                        >
                          {item.label}
                        </Text>
                        {item.subtitle ? (
                          <Text
                            style={[
                              typography.caption,
                              styles.optionSubtitle,
                              { color: theme.text.secondary },
                            ]}
                          >
                            {item.subtitle}
                          </Text>
                        ) : null}
                      </View>

                      <AppSymbol
                        name={isSelected ? 'checkmark.circle.fill' : 'circle'}
                        size={22}
                        color={
                          isSelected ? theme.accent.positive : theme.text.muted
                        }
                        weight="semibold"
                      />
                    </Pressable>

                    {item.showSeparatorAfter ? (
                      <View
                        style={[
                          styles.rowSeparator,
                          { backgroundColor: theme.surface.border },
                        ]}
                      />
                    ) : null}
                  </View>
                );
              }}
            />

            {/* Toggle opzionale per includere i muscoli secondari (solo foglio Muscolo) */}
            {category === 'muscle' ? (
              <Pressable
                onPress={() =>
                  handleToggleIncludeSecondary(!draftIncludeSecondary)
                }
                accessibilityRole="switch"
                accessibilityState={{ checked: draftIncludeSecondary }}
                accessibilityLabel="Includi muscoli secondari"
                style={[
                  styles.secondaryToggleBar,
                  {
                    backgroundColor: sheetBg,
                    borderTopColor: theme.surface.border,
                    borderTopWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <View style={styles.secondaryToggleTextWrap}>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.body,
                      styles.secondaryToggleTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    Includi muscoli secondari
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.optionSubtitle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {draftIncludeSecondary
                      ? 'Primari in cima, secondari subito sotto'
                      : 'Solo muscolo primario (predefinito)'}
                  </Text>
                </View>

                <Switch
                  value={draftIncludeSecondary}
                  onValueChange={handleToggleIncludeSecondary}
                  trackColor={{
                    false: theme.surface.cardSubtle,
                    true: theme.accent.positive,
                  }}
                  thumbColor="#FFFFFF"
                />
              </Pressable>
            ) : null}

            {/* Footer fisso con Azzera (solo questo filtro) e Applica */}
            <View
              style={[
                styles.footerBar,
                {
                  paddingBottom: footerBottomPadding,
                  backgroundColor: sheetBg,
                  borderTopColor: theme.surface.border,
                  borderTopWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Pressable
                onPress={handleClearCategory}
                disabled={!canClearDraft}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canClearDraft }}
                accessibilityLabel="Azzera selezione di questo filtro"
                style={({ pressed }) => [
                  styles.resetButton,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    borderWidth: theme.surface.borderWidth,
                    opacity: !canClearDraft ? 0.4 : pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    styles.footerButtonText,
                    { color: theme.button.secondaryText },
                  ]}
                >
                  Azzera
                </Text>
              </Pressable>

              <Pressable
                onPress={handleApply}
                accessibilityRole="button"
                accessibilityLabel={`Applica filtro, ${matchingResultsCount} ${matchingResultsCount === 1 ? 'esercizio risultante' : 'esercizi risultanti'}`}
                style={({ pressed }) => [
                  styles.applyButton,
                  {
                    backgroundColor: theme.button.primaryBg,
                    opacity: pressed ? 0.85 : 1,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    styles.applyButtonText,
                    { color: theme.button.primaryText },
                  ]}
                >
                  Applica
                </Text>
                <MonoText
                  variant="body"
                  color={theme.button.primaryText}
                  style={styles.applyButtonText}
                >
                  ({matchingResultsCount})
                </MonoText>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

export function FilterMultiSelectSheet({
  visible,
  category,
  selectedValues,
  includeSecondaryMuscles = false,
  exercises,
  currentFilters,
  filterOptions,
  onApply,
  onClose,
  extraBottomPadding = 0,
}: FilterMultiSelectSheetProps) {
  const isShown = visible && category !== null;

  return (
    <RootSheetPortal visible={isShown} onRequestClose={onClose}>
      {isShown && category ? (
        <FilterMultiSelectSheetContent
          key={category}
          category={category}
          initialSelectedValues={selectedValues}
          initialIncludeSecondary={includeSecondaryMuscles}
          exercises={exercises}
          currentFilters={currentFilters}
          filterOptions={filterOptions}
          onApply={onApply}
          onClose={onClose}
          extraBottomPadding={extraBottomPadding}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 70,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheetPositioner: {
    width: '100%',
    maxHeight: '88%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetAnimatedWrap: {
    width: '100%',
    maxHeight: '100%',
  },
  sheetSurface: {
    width: '100%',
    maxHeight: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
    ...continuousCurve,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 18,
  },
  dragHeaderArea: {
    minHeight: 76,
    width: '100%',
  },
  grabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
    opacity: 0.6,
  },
  headerBar: {
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitle: {
    fontSize: 18,
    lineHeight: 23,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  closeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsList: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 460,
  },
  optionsListContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  sectionHeaderRow: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs + 2,
    paddingBottom: spacing.xs,
  },
  sectionHeaderSpacing: {
    paddingTop: spacing.md,
  },
  sectionHeaderText: {
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  optionRow: {
    minHeight: 58,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderRadius: 16,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  optionRowCompact: {
    minHeight: 52,
    paddingVertical: spacing.xs + 2,
  },
  optionTextWrap: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    gap: 2,
  },
  optionLabelSelected: {
    fontWeight: '700',
  },
  optionSubtitle: {
    lineHeight: 18,
  },
  rowSeparator: {
    height: 0.5,
    marginHorizontal: spacing.sm,
  },
  secondaryToggleBar: {
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  secondaryToggleTextWrap: {
    flex: 1,
    gap: 2,
  },
  secondaryToggleTitle: {
    fontWeight: '600',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  resetButton: {
    minHeight: touchTargets.min + 2,
    minWidth: 108,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyButton: {
    flex: 1,
    minHeight: touchTargets.min + 2,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  footerButtonText: {
    fontWeight: '600',
  },
  applyButtonText: {
    fontWeight: '700',
  },
});
