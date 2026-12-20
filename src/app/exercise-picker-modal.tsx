import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  FilterMultiSelectSheet,
  type FilterMultiSelectSheetApplyMeta,
} from '@/components/catalog/FilterMultiSelectSheet';
import { ExerciseCatalogView } from '@/components/exercises/ExerciseCatalogView';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { RootSheetPortalProvider } from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import type {
  EquipmentId,
  ExerciseFilterCategory,
  ExerciseFilterState,
  MuscleGroupId,
} from '@/domain/exerciseFilters';
import { areTrackingModesCompatible } from '@/domain/sessionReorder';
import { useExerciseFilters } from '@/hooks/useExerciseFilters';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
import { useRoutineStore } from '@/store/routineStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { TrainingTypeKey } from '@/types/domain';

export default function ExercisePickerModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{
    target?: string;
    mode?: string;
    sessionExerciseId?: string;
  }>();
  const isRoutineTarget = params.target === 'routine-editor';
  const replaceSessionExerciseId =
    params.mode === 'replace' && typeof params.sessionExerciseId === 'string'
      ? params.sessionExerciseId
      : null;
  const isReplaceMode =
    replaceSessionExerciseId !== null && replaceSessionExerciseId.length > 0;

  const session = useActiveSessionStore((state) => state.session);
  const addExercises = useActiveSessionStore((state) => state.addExercises);
  const replaceSessionExercise = useActiveSessionStore(
    (state) => state.replaceSessionExercise,
  );
  const editorExistingExerciseIds = useRoutineStore(
    (state) => state.editorExistingExerciseIds,
  );
  const submitPickedExercisesForEditor = useRoutineStore(
    (state) => state.submitPickedExercisesForEditor,
  );

  const allExercises = useExerciseStore((state) => state.exercises);
  const recentExerciseIds = useExerciseStore(
    (state) => state.recentExerciseIds,
  );
  const pickerFilters = useExerciseFilters(allExercises, { recentExerciseIds });
  const [openPickerFilter, setOpenPickerFilter] =
    useState<ExerciseFilterCategory | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const isSubmittingRef = useRef(false);

  const replaceTargetItem = isReplaceMode
    ? session?.exercises.find((item) => item.id === replaceSessionExerciseId)
    : undefined;

  const getSelectedValuesForPickerCategory = (
    category: ExerciseFilterCategory | null,
  ): readonly string[] => {
    if (category === 'type') {
      return pickerFilters.selectedTypes;
    }
    if (category === 'muscle') {
      return pickerFilters.selectedMuscles;
    }
    if (category === 'equipment') {
      return pickerFilters.selectedEquipment;
    }
    return [];
  };

  const handleApplyPickerFilter = (
    category: ExerciseFilterCategory,
    values: string[],
    meta?: FilterMultiSelectSheetApplyMeta,
  ) => {
    if (category === 'type') {
      pickerFilters.setSelectedTypes(values as TrainingTypeKey[]);
    } else if (category === 'muscle') {
      pickerFilters.setSelectedMuscles(values as MuscleGroupId[]);
      if (typeof meta?.includeSecondaryMuscles === 'boolean') {
        pickerFilters.setIncludeSecondaryMuscles(meta.includeSecondaryMuscles);
      }
    } else if (category === 'equipment') {
      pickerFilters.setSelectedEquipment(values as EquipmentId[]);
    }
    setOpenPickerFilter(null);
  };

  const alreadyInSessionIds = isRoutineTarget
    ? editorExistingExerciseIds
    : (session?.exercises.map((item) => item.exerciseId) ?? []);

  const handleToggleSelect = (id: string) => {
    if (isReplaceMode) {
      if (replaceTargetItem && id === replaceTargetItem.exerciseId) {
        return;
      }
      setSelectedIds((prev) => (prev[0] === id ? [] : [id]));
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const executeReplace = (sessionExerciseId: string, newExerciseId: string) => {
    replaceSessionExercise(sessionExerciseId, newExerciseId);
    router.back();
  };

  const handleConfirm = () => {
    if (selectedIds.length === 0 || isSubmittingRef.current) {
      return;
    }

    if (isReplaceMode) {
      if (!replaceTargetItem) {
        router.back();
        return;
      }
      const nextExerciseId = selectedIds[0];
      if (!nextExerciseId || nextExerciseId === replaceTargetItem.exerciseId) {
        return;
      }
      const nextExercise = allExercises.find((e) => e.id === nextExerciseId);
      if (!nextExercise) {
        return;
      }

      const compatible = areTrackingModesCompatible(
        replaceTargetItem.exercise.trackingMode,
        nextExercise.trackingMode,
      );
      const hasCompletedSets = replaceTargetItem.sets.some(
        (s) => s.isCompleted,
      );

      if (!compatible && hasCompletedSets) {
        isSubmittingRef.current = true;
        Alert.alert(
          'Modello di tracciamento diverso',
          `Stai sostituendo "${replaceTargetItem.exercise.name}" con "${nextExercise.name}". Le serie già completate verranno adattate al nuovo modello senza dati incoerenti. Vuoi continuare?`,
          [
            {
              text: 'Annulla',
              style: 'cancel',
              onPress: () => {
                isSubmittingRef.current = false;
              },
            },
            {
              text: 'Sostituisci',
              style: 'destructive',
              onPress: () => {
                executeReplace(replaceTargetItem.id, nextExerciseId);
              },
            },
          ],
        );
        return;
      }

      isSubmittingRef.current = true;
      executeReplace(replaceTargetItem.id, nextExerciseId);
      return;
    }

    isSubmittingRef.current = true;
    if (isRoutineTarget) {
      submitPickedExercisesForEditor(selectedIds);
    } else {
      addExercises(selectedIds);
    }
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    }
    router.back();
  };

  const handleCreateCustom = () => {
    router.push('/exercise-form-modal');
  };

  const handleClose = () => {
    router.back();
  };

  const footerBottomPadding = Math.max(insets.bottom, 12);
  const defaultFooterHeight =
    footerBottomPadding + spacing.md + touchTargets.sessionControl + 4;
  const [measuredFooterHeight, setMeasuredFooterHeight] =
    useState<number>(defaultFooterHeight);
  const listBottomPadding = Math.max(measuredFooterHeight, defaultFooterHeight) + 12;
  const isFilterSheetOpen = openPickerFilter !== null;
  const pickerCurrentFilters: ExerciseFilterState = {
    searchQuery: pickerFilters.searchQuery,
    selectedTypes: pickerFilters.selectedTypes,
    selectedMuscles: pickerFilters.selectedMuscles,
    selectedEquipment: pickerFilters.selectedEquipment,
    includeSecondaryMuscles: pickerFilters.includeSecondaryMuscles,
    onlyCustom: pickerFilters.onlyCustom,
    onlyRecentOrFavorite: pickerFilters.onlyRecentOrFavorite,
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <Stack.Screen options={{ gestureEnabled: !isFilterSheetOpen }} />
      <RootSheetPortalProvider>
        <ScreenBackground glowPlacement="none">
      <View style={styles.root}>
        <View style={styles.topHeader}>
          <View style={styles.titleBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              {isReplaceMode ? 'SOSTITUISCI ESERCIZIO' : 'CATALOGO ESERCIZI'}
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.h1, { color: theme.text.primary }]}
            >
              {isReplaceMode
                ? (replaceTargetItem?.exercise.name ?? 'Sostituisci Esercizio')
                : 'Aggiungi Esercizi'}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <LiquidGlassButton
              variant="circle"
              tone="success"
              icon="plus"
              iconWeight="bold"
              accessibilityLabel="Crea esercizio personalizzato"
              onPress={handleCreateCustom}
            />
            <LiquidGlassButton
              variant="circle"
              tone="neutral"
              icon="xmark"
              iconSize={16}
              iconWeight="bold"
              accessibilityLabel="Chiudi selettore esercizi"
              onPress={handleClose}
            />
          </View>
        </View>

        <ExerciseCatalogView
          mode="picker"
          filterController={pickerFilters}
          activeFilterCategory={openPickerFilter}
          onOpenFilterCategory={setOpenPickerFilter}
          selectedIds={selectedIds}
          alreadyInSessionIds={alreadyInSessionIds}
          onToggleSelect={handleToggleSelect}
          onSelectExercise={handleToggleSelect}
          onCreateCustom={handleCreateCustom}
          bottomPadding={listBottomPadding}
        />

        <View
          onLayout={(event) => {
            const nextHeight = Math.ceil(event.nativeEvent.layout.height);
            if (nextHeight > 0 && nextHeight !== measuredFooterHeight) {
              setMeasuredFooterHeight(nextHeight);
            }
          }}
          style={[
            styles.footerBar,
            {
              paddingBottom: footerBottomPadding,
              backgroundColor: theme.bg.canvas,
              borderTopColor: theme.surface.border,
              borderTopWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <Pressable
            onPress={handleConfirm}
            disabled={selectedIds.length === 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: selectedIds.length === 0 }}
            accessibilityLabel={
              selectedIds.length > 0
                ? isReplaceMode
                  ? 'Conferma sostituzione esercizio'
                  : isRoutineTarget
                    ? `Aggiungi ${selectedIds.length} esercizi alla seduta`
                    : `Aggiungi ${selectedIds.length} esercizi alla sessione`
                : 'Seleziona almeno un esercizio'
            }
            style={({ pressed }) => [
              styles.confirmButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity:
                  selectedIds.length === 0 ? 0.35 : pressed ? 0.86 : 1,
                transform: [
                  {
                    scale: pressed && selectedIds.length > 0 ? 0.985 : 1,
                  },
                ],
              },
            ]}
          >
            <AppSymbol
              name={isReplaceMode ? 'arrow.triangle.2.circlepath' : 'plus'}
              size={15}
              color={theme.button.primaryText}
              weight="bold"
            />
            <Text
              style={[
                typography.body,
                styles.confirmLabel,
                { color: theme.button.primaryText },
              ]}
            >
              {isReplaceMode ? 'Sostituisci' : 'Aggiungi'}
            </Text>
            {!isReplaceMode && selectedIds.length > 0 ? (
              <MonoText
                variant="body"
                color={theme.button.primaryText}
                style={styles.confirmLabel}
              >
                ({selectedIds.length})
              </MonoText>
            ) : null}
          </Pressable>
        </View>

        <FilterMultiSelectSheet
          visible={isFilterSheetOpen}
          category={openPickerFilter}
          selectedValues={getSelectedValuesForPickerCategory(openPickerFilter)}
          includeSecondaryMuscles={pickerFilters.includeSecondaryMuscles}
          exercises={allExercises}
          currentFilters={pickerCurrentFilters}
          filterOptions={{ recentExerciseIds }}
          onApply={handleApplyPickerFilter}
          onClose={() => setOpenPickerFilter(null)}
        />
      </View>
        </ScreenBackground>
      </RootSheetPortalProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  footerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  confirmButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
  },
  confirmLabel: {
    fontWeight: '700',
  },
});
