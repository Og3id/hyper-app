import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  FilterMultiSelectSheet,
  type FilterMultiSelectSheetApplyMeta,
} from '@/components/catalog/FilterMultiSelectSheet';
import { ExploreFeedView } from '@/components/explore/ExploreFeedView';
import { ExerciseCatalogView } from '@/components/exercises/ExerciseCatalogView';
import { MesocycleSheet } from '@/components/mesocycle/MesocycleSheet';
import { MesocycleSummaryCard } from '@/components/mesocycle/MesocycleSummaryCard';
import {
  CollapsibleFolderSection,
  CollapsibleRoutineCard,
} from '@/components/routines/CollapsibleRoutineCard';
import { FolderEditorOverlay } from '@/components/routines/FolderEditorOverlay';
import {
  isSessionLaunchLocked,
  launchSessionFromRoutine,
  showNativeActionMenu,
  type ActionSheetOption,
} from '@/components/routines/routineHelpers';
import { useActiveSessionOverlay } from '@/components/session/ActiveSessionHost';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type {
  EquipmentId,
  ExerciseFilterCategory,
  ExerciseFilterState,
  MuscleGroupId,
} from '@/domain/exerciseFilters';
import { useExerciseFilters } from '@/hooks/useExerciseFilters';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useMesocycleStore } from '@/store/mesocycleStore';
import { useRoutineStore } from '@/store/routineStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type {
  Exercise,
  RoutineFolder,
  RoutineSummary,
  TrainingTypeKey,
} from '@/types/domain';

const EMPTY_EXERCISES: readonly Exercise[] = [];

type RoutinesSegment = 'feed' | 'routines' | 'catalog';

const EXPLORE_SEGMENT_OPTIONS: readonly SlidingSegmentedOption<RoutinesSegment>[] =
  [
    {
      value: 'feed',
      label: 'Feed',
      accessibilityLabel: 'Feed community',
    },
    {
      value: 'routines',
      label: 'Schede',
      accessibilityLabel: 'Le tue schede',
    },
    {
      value: 'catalog',
      label: 'Esercizi',
      accessibilityLabel: 'Catalogo esercizi',
    },
  ] as const;

type FolderOverlayState =
  | { readonly visible: false }
  | { readonly visible: true; readonly mode: 'create' }
  | {
      readonly visible: true;
      readonly mode: 'rename';
      readonly folder: RoutineFolder;
    };

export default function RoutinesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();

  const [segment, setSegment] = useState<RoutinesSegment>('routines');
  const [mesocycleSheetOpen, setMesocycleSheetOpen] = useState(false);
  const [folderOverlay, setFolderOverlay] = useState<FolderOverlayState>({
    visible: false,
  });
  const [expandedRoutineOverrides, setExpandedRoutineOverrides] = useState<
    Record<string, boolean>
  >({});
  const [expandedFolderOverrides, setExpandedFolderOverrides] = useState<
    Record<string, boolean>
  >({});
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );

  const allExercises = useExerciseStore((state) => state.exercises);
  const recentExerciseIds = useExerciseStore(
    (state) => state.recentExerciseIds,
  );
  // Skip filtering the entire 300+ exercise catalog while not on the Esercizi tab so
  // opening/closing Nuova Scheda or Mesociclo never stalls frame 0 on the JS thread.
  const catalogFilters = useExerciseFilters(
    segment === 'catalog' ? allExercises : EMPTY_EXERCISES,
    { recentExerciseIds },
  );
  const [openCatalogFilter, setOpenCatalogFilter] =
    useState<ExerciseFilterCategory | null>(null);
  const folders = useRoutineStore((state) => state.folders);
  const routines = useRoutineStore((state) => state.routines);
  const createFolder = useRoutineStore((state) => state.createFolder);
  const renameFolder = useRoutineStore((state) => state.renameFolder);
  const moveFolder = useRoutineStore((state) => state.moveFolder);
  const deleteFolder = useRoutineStore((state) => state.deleteFolder);
  const duplicateRoutine = useRoutineStore((state) => state.duplicateRoutine);
  const moveRoutineToFolder = useRoutineStore(
    (state) => state.moveRoutineToFolder,
  );
  const deleteRoutine = useRoutineStore((state) => state.deleteRoutine);
  const activeMesocycle = useMesocycleStore((state) => state.activeMesocycle);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const { openSession } = useActiveSessionOverlay();
  const pillVisible = useActiveSessionStore((state) => state.session !== null);
  const navLockRef = useRef(false);
  const pushLockRef = useRef(false);

  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.lg);

  const handleSegmentChange = (next: RoutinesSegment) => {
    if (next === segment) {
      return;
    }
    if (next !== 'catalog') {
      setOpenCatalogFilter(null);
    }
    setSegment(next);
  };

  const getSelectedValuesForCatalogCategory = (
    category: ExerciseFilterCategory | null,
  ): readonly string[] => {
    if (category === 'type') {
      return catalogFilters.selectedTypes;
    }
    if (category === 'muscle') {
      return catalogFilters.selectedMuscles;
    }
    if (category === 'equipment') {
      return catalogFilters.selectedEquipment;
    }
    return [];
  };

  const handleApplyCatalogFilter = (
    category: ExerciseFilterCategory,
    values: string[],
    meta?: FilterMultiSelectSheetApplyMeta,
  ) => {
    if (category === 'type') {
      catalogFilters.setSelectedTypes(values as TrainingTypeKey[]);
    } else if (category === 'muscle') {
      catalogFilters.setSelectedMuscles(values as MuscleGroupId[]);
      if (typeof meta?.includeSecondaryMuscles === 'boolean') {
        catalogFilters.setIncludeSecondaryMuscles(
          meta.includeSecondaryMuscles,
        );
      }
    } else if (category === 'equipment') {
      catalogFilters.setSelectedEquipment(values as EquipmentId[]);
    }
    setOpenCatalogFilter(null);
  };

  const lockPushBriefly = (): boolean => {
    if (pushLockRef.current) {
      return false;
    }
    pushLockRef.current = true;
    setTimeout(() => {
      pushLockRef.current = false;
    }, 500);
    return true;
  };

  const navigateToActiveSession = () => {
    if (
      useActiveSessionStore.getState().isSessionScreenOpen ||
      navLockRef.current
    ) {
      return;
    }
    navLockRef.current = true;
    setTimeout(() => {
      navLockRef.current = false;
    }, 600);
    openSession();
  };

  const handleOpenCreateExercise = () => {
    if (!lockPushBriefly()) {
      return;
    }
    router.push('/exercise-form-modal');
  };

  const handleOpenExerciseDetail = (id: string) => {
    if (!lockPushBriefly()) {
      return;
    }
    router.push({
      pathname: '/exercise-detail-modal',
      params: { id },
    });
  };

  const handleOpenCreateRoutine = (folderId?: string | null) => {
    if (!lockPushBriefly()) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (folderId) {
      router.push({
        pathname: '/routine-editor',
        params: { folderId },
      });
      return;
    }
    router.push('/routine-editor');
  };

  const handleOpenEditRoutine = (routineId: string) => {
    if (!lockPushBriefly()) {
      return;
    }
    router.push({
      pathname: '/routine-editor',
      params: { id: routineId },
    });
  };

  const handleStartRoutine = (routine: RoutineSummary) => {
    if (isSessionLaunchLocked() || navLockRef.current) {
      return;
    }
    launchSessionFromRoutine({
      routineId: routine.id,
      routineName: routine.name,
      onNavigateToSession: navigateToActiveSession,
    });
  };

  const handleOpenMoveRoutineMenu = (routine: RoutineSummary) => {
    const options: ActionSheetOption[] = [];

    for (const folder of folders) {
      const isCurrent = routine.folderId === folder.id;
      options.push({
        label: isCurrent ? `${folder.name} (Attuale)` : folder.name,
        onPress: () => {
          if (!isCurrent) {
            moveRoutineToFolder(routine.id, folder.id);
            showToast({
              title: 'Seduta spostata',
              subtitle: `${routine.name} → ${folder.name}`,
              symbol: 'folder.fill',
              tone: 'positive',
            });
          }
        },
      });
    }

    if (routine.folderId !== null) {
      options.push({
        label: 'Senza scheda',
        onPress: () => {
          moveRoutineToFolder(routine.id, null);
          showToast({
            title: 'Seduta spostata',
            subtitle: `${routine.name} fuori dalla scheda`,
            symbol: 'folder',
            tone: 'neutral',
          });
        },
      });
    }

    if (options.length === 0) {
      setFolderOverlay({ visible: true, mode: 'create' });
      return;
    }

    showNativeActionMenu({
      title: 'Sposta in Scheda',
      message: routine.name,
      options,
    });
  };

  const handleOpenRoutineMenu = (routine: RoutineSummary) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    const options: ActionSheetOption[] = [
      {
        label: 'Modifica seduta',
        onPress: () => handleOpenEditRoutine(routine.id),
      },
      {
        label: 'Duplica seduta',
        onPress: () => {
          const cloned = duplicateRoutine(routine.id);
          showToast({
            title: 'Seduta duplicata',
            subtitle: cloned.name,
            symbol: 'doc.on.doc.fill',
            tone: 'positive',
          });
        },
      },
      {
        label:
          folders.length > 0 || routine.folderId !== null
            ? 'Sposta in Scheda'
            : 'Crea Scheda',
        onPress: () => handleOpenMoveRoutineMenu(routine),
      },
      {
        label: 'Elimina seduta',
        destructive: true,
        onPress: () => {
          Alert.alert(
            'Elimina seduta',
            `Vuoi eliminare definitivamente "${routine.name}"? Lo storico degli allenamenti già svolti resterà intatto.`,
            [
              { text: 'Annulla', style: 'cancel' },
              {
                text: 'Elimina',
                style: 'destructive',
                onPress: () => {
                  deleteRoutine(routine.id);
                  showToast({
                    title: 'Seduta eliminata',
                    subtitle: routine.name,
                    symbol: 'trash',
                    tone: 'neutral',
                  });
                },
              },
            ],
          );
        },
      },
    ];

    showNativeActionMenu({
      title: routine.name,
      options,
    });
  };

  const handleOpenFolderMenu = (folder: RoutineFolder, index: number) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    const options: ActionSheetOption[] = [
      {
        label: 'Nuova seduta in questa scheda',
        onPress: () => handleOpenCreateRoutine(folder.id),
      },
      {
        label: 'Rinomina scheda',
        onPress: () =>
          setFolderOverlay({ visible: true, mode: 'rename', folder }),
      },
    ];

    if (index > 0) {
      options.push({
        label: 'Sposta scheda su',
        onPress: () => moveFolder(folder.id, 'up'),
      });
    }

    if (index < folders.length - 1) {
      options.push({
        label: 'Sposta scheda giù',
        onPress: () => moveFolder(folder.id, 'down'),
      });
    }

    options.push({
      label: 'Elimina scheda',
      destructive: true,
      onPress: () => {
        Alert.alert(
          'Elimina scheda',
          folder.routineCount > 0
            ? `Eliminare "${folder.name}"? Le ${folder.routineCount} sedute al suo interno NON verranno eliminate ma spostate in "Senza scheda".`
            : `Vuoi eliminare la scheda vuota "${folder.name}"?`,
          [
            { text: 'Annulla', style: 'cancel' },
            {
              text: 'Elimina scheda',
              style: 'destructive',
              onPress: () => {
                deleteFolder(folder.id);
                showToast({
                  title: 'Scheda eliminata',
                  subtitle:
                    folder.routineCount > 0
                      ? 'Sedute spostate in Senza scheda'
                      : folder.name,
                  symbol: 'folder.badge.minus',
                  tone: 'neutral',
                });
              },
            },
          ],
        );
      },
    });

    showNativeActionMenu({
      title: folder.name,
      message: folder.description ?? undefined,
      options,
    });
  };

  const handleCancelFolderOverlay = useCallback(() => {
    setFolderOverlay({ visible: false });
  }, []);

  const handleSubmitFolderOverlay = useCallback(
    (name: string, description: string | null) => {
      if (!folderOverlay.visible) {
        return;
      }

      try {
        if (folderOverlay.mode === 'create') {
          const created = createFolder(name, description);
          showToast({
            title: 'Scheda creata',
            subtitle: created.name,
            symbol: 'folder.fill.badge.plus',
            tone: 'positive',
          });
        } else {
          const updated = renameFolder(
            folderOverlay.folder.id,
            name,
            description,
          );
          showToast({
            title: 'Scheda aggiornata',
            subtitle: updated.name,
            symbol: 'folder.fill',
            tone: 'positive',
          });
        }
        setFolderOverlay({ visible: false });
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Errore salvataggio scheda.';
        Alert.alert('Errore', msg);
      }
    },
    [folderOverlay, createFolder, renameFolder, showToast],
  );

  const unassignedRoutines = routines.filter((r) => r.folderId === null);
  const routinesByFolderId = new Map<string, RoutineSummary[]>();
  for (const routine of routines) {
    if (routine.folderId !== null) {
      const list = routinesByFolderId.get(routine.folderId);
      if (list) {
        list.push(routine);
      } else {
        routinesByFolderId.set(routine.folderId, [routine]);
      }
    }
  }

  const firstFolderId = folders[0]?.id ?? null;
  const firstRoutineId =
    (firstFolderId
      ? routinesByFolderId.get(firstFolderId)?.[0]?.id
      : undefined) ??
    routines[0]?.id ??
    null;

  const isFolderExpanded = (folderId: string): boolean => {
    const override = expandedFolderOverrides[folderId];
    if (override !== undefined) {
      return override;
    }
    return folders.length <= 1 || folderId === firstFolderId;
  };

  const isRoutineExpanded = (routineId: string): boolean => {
    const override = expandedRoutineOverrides[routineId];
    if (override !== undefined) {
      return override;
    }
    return routines.length <= 1 || routineId === firstRoutineId;
  };

  const handleToggleFolderExpanded = (folderId: string) => {
    const current = isFolderExpanded(folderId);
    setExpandedFolderOverrides((prev) => ({
      ...prev,
      [folderId]: !current,
    }));
  };

  const handleToggleRoutineExpanded = (routineId: string) => {
    const current = isRoutineExpanded(routineId);
    setExpandedRoutineOverrides((prev) => ({
      ...prev,
      [routineId]: !current,
    }));
  };

  const hasMultipleCollapsibleItems = routines.length > 1 || folders.length > 1;
  const allItemsExpanded =
    folders.every((f) => isFolderExpanded(f.id)) &&
    routines.every((r) => isRoutineExpanded(r.id));

  const handleToggleExpandCollapseAll = () => {
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const nextExpanded = !allItemsExpanded;
    const nextFolders: Record<string, boolean> = {};
    for (const f of folders) {
      nextFolders[f.id] = nextExpanded;
    }
    const nextRoutines: Record<string, boolean> = {};
    for (const r of routines) {
      nextRoutines[r.id] = nextExpanded;
    }
    setExpandedFolderOverrides(nextFolders);
    setExpandedRoutineOverrides(nextRoutines);
  };

  const renderRoutineCard = (routine: RoutineSummary) => (
    <CollapsibleRoutineCard
      key={routine.id}
      routine={routine}
      expanded={isRoutineExpanded(routine.id)}
      hapticsEnabled={hapticsEnabled}
      onToggleExpanded={handleToggleRoutineExpanded}
      onStart={handleStartRoutine}
      onEdit={handleOpenEditRoutine}
      onOpenMenu={handleOpenRoutineMenu}
    />
  );

  const catalogCurrentFilters: ExerciseFilterState = {
    searchQuery: catalogFilters.searchQuery,
    selectedTypes: catalogFilters.selectedTypes,
    selectedMuscles: catalogFilters.selectedMuscles,
    selectedEquipment: catalogFilters.selectedEquipment,
    includeSecondaryMuscles: catalogFilters.includeSecondaryMuscles,
    onlyCustom: catalogFilters.onlyCustom,
    onlyRecentOrFavorite: catalogFilters.onlyRecentOrFavorite,
  };

  return (
    <ScreenBackground glowPlacement="none">
      <View
        style={[
          styles.topArea,
          {
            paddingTop: insets.top + spacing.md,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              {segment === 'feed'
                ? 'COMMUNITY & ISPIRAZIONE'
                : segment === 'catalog'
                  ? 'DATABASE LOCALE'
                  : 'SCHEDE E SEDUTE'}
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Esplora
            </Text>
          </View>

          {segment === 'catalog' ? (
            <LiquidGlassButton
              variant="circle"
              tone="success"
              icon="plus"
              iconWeight="bold"
              accessibilityLabel="Crea nuovo esercizio personalizzato"
              onPress={handleOpenCreateExercise}
            />
          ) : null}
        </View>

        <SlidingSegmentedControl
          options={EXPLORE_SEGMENT_OPTIONS}
          value={segment}
          onChange={handleSegmentChange}
          size="md"
          surface="card"
          accessibilityRole="tablist"
          itemAccessibilityRole="tab"
        />
      </View>

      {segment === 'feed' ? (
        <ExploreFeedView
          bottomPadding={bottomPadding}
          onOpenRoutines={() => handleSegmentChange('routines')}
          onOpenProfile={() => router.push('/(tabs)/profile')}
        />
      ) : segment === 'catalog' ? (
        <ExerciseCatalogView
          filterController={catalogFilters}
          activeFilterCategory={openCatalogFilter}
          onOpenFilterCategory={setOpenCatalogFilter}
          onSelectExercise={handleOpenExerciseDetail}
          onCreateCustom={handleOpenCreateExercise}
          bottomPadding={bottomPadding}
        />
      ) : (
        <ScrollView
          scrollEnabled={!isSegmentedInteracting}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomPadding },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <MesocycleSummaryCard
            activeMesocycle={activeMesocycle}
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                  () => {},
                );
              }
              setMesocycleSheetOpen(true);
            }}
          />

          {routines.length === 0 && folders.length === 0 ? (
            <SurfaceCard style={styles.emptyStateCard}>
              <View style={styles.emptyStateInner}>
                <View
                  style={[
                    styles.emptyIconCircle,
                    { backgroundColor: theme.accent.positiveSoft },
                  ]}
                >
                  <AppSymbol
                    name="square.grid.2x2.fill"
                    size={26}
                    color={theme.accent.positive}
                    weight="semibold"
                  />
                </View>

                <Text
                  style={[
                    typography.h2,
                    styles.emptyTitle,
                    { color: theme.text.primary },
                  ]}
                >
                  Costruisci le tue sedute
                </Text>

                <Text
                  style={[
                    typography.caption,
                    styles.emptySubtitle,
                    { color: theme.text.secondary },
                  ]}
                >
                  Organizza le tue sedute in Schede (es. Upper / Lower, Push
                  Pull Legs), imposta serie, recuperi e superserie e avvia con
                  un tocco.
                </Text>

                <View style={styles.emptyActionsStack}>
                  <Pressable
                    onPress={() => handleOpenCreateRoutine(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Crea la tua prima seduta"
                    style={({ pressed }) => [
                      styles.primaryCtaButton,
                      {
                        backgroundColor: theme.button.primaryBg,
                        opacity: pressed ? 0.86 : 1,
                        transform: [{ scale: pressed ? 0.985 : 1 }],
                      },
                    ]}
                  >
                    <AppSymbol
                      name="plus"
                      size={16}
                      color={theme.button.primaryText}
                      weight="bold"
                    />
                    <Text
                      style={[
                        typography.body,
                        styles.primaryCtaLabel,
                        { color: theme.button.primaryText },
                      ]}
                    >
                      Nuova Seduta
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      setFolderOverlay({ visible: true, mode: 'create' })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Crea una nuova scheda"
                    style={({ pressed }) => [
                      styles.secondaryCtaButton,
                      {
                        backgroundColor: theme.button.secondaryBg,
                        borderColor: theme.button.secondaryBorder,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="folder.badge.plus"
                      size={16}
                      color={theme.button.secondaryText}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.body,
                        styles.secondaryCtaLabel,
                        { color: theme.button.secondaryText },
                      ]}
                    >
                      Nuova Scheda
                    </Text>
                  </Pressable>
                </View>
              </View>
            </SurfaceCard>
          ) : (
            <View style={styles.sectionsStack}>
              {/* Inline Creation Actions (kept accessible in body with clean header) */}
              <View style={styles.inlineCreationRow}>
                <Pressable
                  onPress={() => handleOpenCreateRoutine(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Crea nuova seduta"
                  style={({ pressed }) => [
                    styles.inlinePrimaryCta,
                    {
                      backgroundColor: theme.button.primaryBg,
                      opacity: pressed ? 0.86 : 1,
                      transform: [{ scale: pressed ? 0.985 : 1 }],
                    },
                  ]}
                >
                  <AppSymbol
                    name="plus"
                    size={15}
                    color={theme.button.primaryText}
                    weight="bold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.inlinePrimaryCtaLabel,
                      { color: theme.button.primaryText },
                    ]}
                  >
                    Nuova Seduta
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    setFolderOverlay({ visible: true, mode: 'create' })
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Crea nuova scheda"
                  style={({ pressed }) => [
                    styles.inlineSecondaryCta,
                    {
                      backgroundColor: theme.button.secondaryBg,
                      borderColor: theme.button.secondaryBorder,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.78 : 1,
                      transform: [{ scale: pressed ? 0.985 : 1 }],
                    },
                  ]}
                >
                  <AppSymbol
                    name="folder.badge.plus"
                    size={15}
                    color={theme.button.secondaryText}
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.inlineSecondaryCtaLabel,
                      { color: theme.button.secondaryText },
                    ]}
                  >
                    Nuova Scheda
                  </Text>
                </Pressable>
              </View>

              {hasMultipleCollapsibleItems ? (
                <View style={styles.collapseToggleRow}>
                  <Pressable
                    onPress={handleToggleExpandCollapseAll}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={
                      allItemsExpanded
                        ? 'Riduci tutte le schede'
                        : 'Espandi tutte le schede'
                    }
                    style={({ pressed }) => [
                      styles.collapseTogglePill,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="chevron.up.chevron.down"
                      size={11}
                      color={theme.text.secondary}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.microSubtle,
                        styles.collapseToggleLabel,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {allItemsExpanded ? 'Riduci tutte' : 'Espandi tutte'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Program / Folder Sections */}
              {folders.map((folder, index) => {
                const folderRoutines = routinesByFolderId.get(folder.id) ?? [];

                return (
                  <CollapsibleFolderSection
                    key={folder.id}
                    folder={folder}
                    routinesCount={folderRoutines.length}
                    expanded={isFolderExpanded(folder.id)}
                    hapticsEnabled={hapticsEnabled}
                    onToggleExpanded={handleToggleFolderExpanded}
                    onAddRoutine={handleOpenCreateRoutine}
                    onOpenMenu={() => handleOpenFolderMenu(folder, index)}
                  >
                    {folderRoutines.length > 0 ? (
                      <View style={styles.cardsStack}>
                        {folderRoutines.map(renderRoutineCard)}
                      </View>
                    ) : (
                      <SurfaceCard style={styles.emptyFolderCard}>
                        <View style={styles.emptyFolderRow}>
                          <Text
                            style={[
                              typography.caption,
                              styles.emptyFolderText,
                              { color: theme.text.muted },
                            ]}
                          >
                            Nessuna seduta in questa scheda.
                          </Text>
                          <Pressable
                            onPress={() => handleOpenCreateRoutine(folder.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`Aggiungi prima seduta in ${folder.name}`}
                            style={({ pressed }) => [
                              styles.inlineAddButton,
                              {
                                backgroundColor: theme.surface.cardSubtle,
                                opacity: pressed ? 0.72 : 1,
                              },
                            ]}
                          >
                            <AppSymbol
                              name="plus"
                              size={13}
                              color={theme.accent.positive}
                              weight="bold"
                            />
                            <Text
                              style={[
                                typography.caption,
                                {
                                  color: theme.accent.positive,
                                  fontWeight: '600',
                                },
                              ]}
                            >
                              Aggiungi seduta
                            </Text>
                          </Pressable>
                        </View>
                      </SurfaceCard>
                    )}
                  </CollapsibleFolderSection>
                );
              })}

              {/* Unassigned Routines */}
              {unassignedRoutines.length > 0 ? (
                <View style={styles.folderSection}>
                  {folders.length > 0 ? (
                    <View style={styles.unassignedHeader}>
                      <Text
                        style={[
                          typography.micro,
                          { color: theme.text.secondary },
                        ]}
                      >
                        SEDUTE SINGOLE ({unassignedRoutines.length})
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.cardsStack}>
                    {unassignedRoutines.map(renderRoutineCard)}
                  </View>
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
      )}

      <FolderEditorOverlay
        visible={folderOverlay.visible}
        mode={folderOverlay.visible ? folderOverlay.mode : 'create'}
        initialName={
          folderOverlay.visible && folderOverlay.mode === 'rename'
            ? folderOverlay.folder.name
            : ''
        }
        initialDescription={
          folderOverlay.visible && folderOverlay.mode === 'rename'
            ? folderOverlay.folder.description
            : null
        }
        onCancel={handleCancelFolderOverlay}
        onSubmit={handleSubmitFolderOverlay}
      />

      <MesocycleSheet
        visible={mesocycleSheetOpen}
        onClose={() => setMesocycleSheetOpen(false)}
      />

      <FilterMultiSelectSheet
        visible={segment === 'catalog' && openCatalogFilter !== null}
        category={openCatalogFilter}
        selectedValues={getSelectedValuesForCatalogCategory(openCatalogFilter)}
        includeSecondaryMuscles={catalogFilters.includeSecondaryMuscles}
        exercises={allExercises}
        currentFilters={catalogCurrentFilters}
        filterOptions={{ recentExerciseIds }}
        onApply={handleApplyCatalogFilter}
        onClose={() => setOpenCatalogFilter(null)}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  topArea: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.sm + 2,
    paddingBottom: spacing.sm + 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  inlineCreationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  inlinePrimaryCta: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
  },
  inlinePrimaryCtaLabel: {
    fontWeight: '700',
  },
  inlineSecondaryCta: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
  },
  inlineSecondaryCtaLabel: {
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.md,
  },
  sectionsStack: {
    gap: spacing.md + 2,
  },
  collapseToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: -spacing.xs,
  },
  collapseTogglePill: {
    minHeight: 32,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  collapseToggleLabel: {
    fontWeight: '600',
  },
  folderSection: {
    gap: spacing.sm + 2,
  },
  unassignedHeader: {
    paddingHorizontal: 2,
  },
  cardsStack: {
    gap: spacing.sm + 2,
  },
  emptyFolderCard: {
    width: '100%',
  },
  emptyFolderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  emptyFolderText: {
    flex: 1,
  },
  inlineAddButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyStateCard: {
    marginTop: spacing.xs,
  },
  emptyStateInner: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    maxWidth: 320,
  },
  emptyActionsStack: {
    width: '100%',
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  primaryCtaButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
  },
  primaryCtaLabel: {
    fontWeight: '700',
  },
  secondaryCtaButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
  },
  secondaryCtaLabel: {
    fontWeight: '600',
  },
});
