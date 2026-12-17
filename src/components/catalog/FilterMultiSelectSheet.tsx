import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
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
import {
  toggleFilterValue,
  type ExerciseFilterCategory,
} from '@/domain/exerciseFilters';
import { useAppTheme } from '@/store/themeStore';
import { radii, spacing, touchTargets, typography } from '@/theme/tokens';
import { TAXONOMY, type EquipmentKey, type TrackingMode } from '@/types/domain';

interface FilterOptionRow {
  readonly value: string;
  readonly label: string;
  readonly subtitle: string;
}

const TYPE_OPTION_LABELS: Record<
  TrackingMode,
  { readonly label: string; readonly subtitle: string }
> = {
  strength: {
    label: 'Forza / Pesi',
    subtitle: 'Carico e ripetizioni',
  },
  dumbbell: {
    label: 'Manubri',
    subtitle: 'Per mano (×2) o coppia',
  },
  bodyweight: {
    label: 'Corpo Libero',
    subtitle: 'Sovraccarico o assistenza',
  },
  timed: {
    label: 'A Tempo',
    subtitle: 'Isometria e durata',
  },
  cardio: {
    label: 'Cardio',
    subtitle: 'Durata, distanza e intensità',
  },
};

const MUSCLE_GROUP_SUBTITLES: Record<string, string> = {
  upper_push: 'Spinta superiore',
  upper_pull: 'Tirata superiore',
  posterior_chain: 'Catena posteriore',
  lower: 'Parte inferiore',
  core: 'Core e stabilità',
  cardio: 'Cardio e completo',
};

const EQUIPMENT_SUBTITLES: Record<EquipmentKey, string> = {
  barbell: 'Bilanciere olimpico o EZ',
  dumbbell: 'Manubri liberi',
  machine: 'Macchine isotoniche guidate',
  cable: 'Cavi e poliercolina',
  bodyweight: 'Senza attrezzi o sbarra',
  kettlebell: 'Kettlebell balistico o forza',
  cardio_machine: 'Tapis roulant, bike, vogatore',
  other: 'Bande, dischi e accessori',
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

function getOptionsForCategory(
  category: ExerciseFilterCategory,
): FilterOptionRow[] {
  if (category === 'type') {
    return TAXONOMY.trackingModes.map((mode) => {
      const meta = TYPE_OPTION_LABELS[mode.key];
      return {
        value: mode.key,
        label: meta.label,
        subtitle: meta.subtitle,
      };
    });
  }

  if (category === 'muscle') {
    return TAXONOMY.muscles.map((muscle) => ({
      value: muscle.key,
      label: muscle.label,
      subtitle: MUSCLE_GROUP_SUBTITLES[muscle.group] ?? 'Gruppo muscolare',
    }));
  }

  return TAXONOMY.equipment.map((eq) => ({
    value: eq.key,
    label: eq.label,
    subtitle: EQUIPMENT_SUBTITLES[eq.key],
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

export interface FilterMultiSelectSheetProps {
  readonly visible: boolean;
  readonly category: ExerciseFilterCategory | null;
  readonly selectedValues: readonly string[];
  readonly onApply: (
    category: ExerciseFilterCategory,
    values: string[],
  ) => void;
  readonly onClose: () => void;
  readonly extraBottomPadding?: number;
}

interface FilterMultiSelectSheetContentProps {
  readonly category: ExerciseFilterCategory;
  readonly initialSelectedValues: readonly string[];
  readonly onApply: (
    category: ExerciseFilterCategory,
    values: string[],
  ) => void;
  readonly onClose: () => void;
  readonly extraBottomPadding: number;
}

function FilterMultiSelectSheetContent({
  category,
  initialSelectedValues,
  onApply,
  onClose,
  extraBottomPadding,
}: FilterMultiSelectSheetContentProps) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const [draftValues, setDraftValues] = useState<string[]>(() => [
    ...initialSelectedValues,
  ]);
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

  const handleClearCategory = () => {
    triggerLightHaptic();
    setDraftValues([]);
  };

  const handleApply = () => {
    triggerLightHaptic();
    onApply(category, draftValues);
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
  const options = getOptionsForCategory(category);
  const title = getCategoryTitle(category);
  const footerBottomPadding =
    Math.max(insets.bottom, spacing.lg) + extraBottomPadding;

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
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
                borderTopWidth: 1,
                borderLeftWidth: isHighContrast ? 1 : 0.5,
                borderRightWidth: isHighContrast ? 1 : 0.5,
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
              data={options}
              extraData={draftValues}
              keyExtractor={(item) => item.value}
              style={styles.optionsList}
              contentContainerStyle={styles.optionsListContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              ItemSeparatorComponent={() => (
                <View
                  style={[
                    styles.rowSeparator,
                    { backgroundColor: theme.surface.border },
                  ]}
                />
              )}
              renderItem={({ item }) => {
                const isSelected = draftValues.includes(item.value);

                return (
                  <Pressable
                    onPress={() => handleToggleOption(item.value)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={`${item.label}, ${item.subtitle}`}
                    style={({ pressed }) => [
                      styles.optionRow,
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
                      size={40}
                    />

                    <View style={styles.optionTextWrap}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          isSelected && styles.optionLabelSelected,
                          { color: theme.text.primary },
                        ]}
                      >
                        {item.label}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {item.subtitle}
                      </Text>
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
                );
              }}
            />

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
                disabled={draftValues.length === 0}
                accessibilityRole="button"
                accessibilityState={{ disabled: draftValues.length === 0 }}
                accessibilityLabel="Azzera selezione di questo filtro"
                style={({ pressed }) => [
                  styles.resetButton,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    borderWidth: theme.surface.borderWidth,
                    opacity:
                      draftValues.length === 0 ? 0.4 : pressed ? 0.75 : 1,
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
                accessibilityLabel={
                  draftValues.length > 0
                    ? `Applica ${draftValues.length} filtri`
                    : 'Applica filtro'
                }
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
                {draftValues.length > 0 ? (
                  <MonoText
                    variant="body"
                    color={theme.button.primaryText}
                    style={styles.applyButtonText}
                  >
                    ({draftValues.length})
                  </MonoText>
                ) : null}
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
  onApply,
  onClose,
  extraBottomPadding = 0,
}: FilterMultiSelectSheetProps) {
  if (!visible || !category) {
    return null;
  }

  return (
    <FilterMultiSelectSheetContent
      key={category}
      category={category}
      initialSelectedValues={selectedValues}
      onApply={onApply}
      onClose={onClose}
      extraBottomPadding={extraBottomPadding}
    />
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 70,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheetPositioner: {
    width: '100%',
    maxHeight: '84%',
  },
  sheetAnimatedWrap: {
    width: '100%',
    maxHeight: '100%',
  },
  sheetSurface: {
    width: '100%',
    maxHeight: '100%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 18,
  },
  dragHeaderArea: {
    minHeight: 78,
    width: '100%',
  },
  grabberWrap: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: 3,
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
    maxHeight: 420,
  },
  optionsListContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  optionRow: {
    minHeight: 58,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  optionLabelSelected: {
    fontWeight: '700',
  },
  rowSeparator: {
    height: 0.5,
    marginHorizontal: spacing.sm,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyButton: {
    flex: 1,
    minHeight: touchTargets.min + 2,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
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
