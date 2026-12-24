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
import { ExerciseCatalogView } from '@/components/exercises/ExerciseCatalogView';
import { MesocycleSheet } from '@/components/mesocycle/MesocycleSheet';
import { MesocycleSummaryCard } from '@/components/mesocycle/MesocycleSummaryCard';
import { FolderEditorOverlay } from '@/components/routines/FolderEditorOverlay';
import {
  formatRoutineLastPerformed,
  isSessionLaunchLocked,
  launchSessionFromRoutine,
  showNativeActionMenu,
  type ActionSheetOption,
} from '@/components/routines/routineHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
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
import { useMesocycleStore } from '@/store/mesocycleStore';
import { useRoutineStore } from '@/store/routineStore';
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
import {
  getMuscleLabel,
  type Exercise,
  type RoutineFolder,
  type RoutineSummary,
  type TrainingTypeKey,
} from '@/types/domain';

const EMPTY_EXERCISES: readonly Exercise[] = [];

type RoutinesSegment = 'routines' | 'catalog';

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

  const [segment, setSegment] = useState<RoutinesSegment>('routines');
  const [mesocycleSheetOpen, setMesocycleSheetOpen] = useState(false);
  const [folderOverlay, setFolderOverlay] = useState<FolderOverlayState>({
    visible: false,
  });

  const allExercises = useExerciseStore((state) => state.exercises);
  const recentExerciseIds = useExerciseStore(
    (state) => state.recentExerciseIds,
  );
  const totalCount = useExerciseStore((state) => state.totalCount);
  // Skip filtering the entire 300+ exercise catalog while on the Schede tab so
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

  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );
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
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
    router.navigate('/active-session');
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

  const renderRoutineCard = (routine: RoutineSummary) => {
    const remainingExercises = Math.max(
      0,
      routine.exerciseCount - routine.exercisePreviewNames.length,
    );

    return (
      <SurfaceCard key={routine.id} style={styles.routineCard}>
        <View style={styles.routineCardTop}>
          <Pressable
            onPress={() => handleOpenEditRoutine(routine.id)}
            accessibilityRole="button"
            accessibilityLabel={`Apri seduta ${routine.name}`}
            style={styles.routineTitlePressable}
          >
            <Text
              numberOfLines={1}
              style={[typography.cardTitle, { color: theme.text.primary }]}
            >
              {routine.name}
            </Text>
            <View style={styles.routineMetaRow}>
              <MonoText variant="caption" color={theme.text.secondary}>
                {routine.exerciseCount}{' '}
                {routine.exerciseCount === 1 ? 'esercizio' : 'esercizi'}
              </MonoText>
              <Text style={[typography.caption, { color: theme.text.muted }]}>
                ·
              </Text>
              <MonoText variant="caption" color={theme.text.secondary}>
                {routine.totalSetsCount}{' '}
                {routine.totalSetsCount === 1 ? 'serie' : 'serie'}
              </MonoText>
              <Text style={[typography.caption, { color: theme.text.muted }]}>
                ·
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.lastPerformedText,
                  { color: theme.text.muted },
                ]}
              >
                {formatRoutineLastPerformed(routine.lastPerformedAtMs)}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => handleOpenRoutineMenu(routine)}
            accessibilityRole="button"
            accessibilityLabel={`Opzioni seduta ${routine.name}`}
            style={({ pressed }) => [
              styles.cardMenuButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="ellipsis"
              size={16}
              color={theme.text.secondary}
              weight="semibold"
            />
          </Pressable>
        </View>

        {routine.exercisePreviewNames.length > 0 ? (
          <View style={styles.exercisePreviewList}>
            {routine.exercisePreviewNames.map((exName, idx) => (
              <View key={`${routine.id}_${idx}`} style={styles.previewLine}>
                <View
                  style={[
                    styles.previewIndexBadge,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                    },
                  ]}
                >
                  <MonoText
                    variant="micro"
                    color={theme.text.secondary}
                    style={styles.previewIndexText}
                  >
                    {idx + 1}
                  </MonoText>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.previewExerciseText,
                    { color: theme.text.secondary },
                  ]}
                >
                  {exName}
                </Text>
              </View>
            ))}
            {remainingExercises > 0 ? (
              <MonoText
                variant="microSubtle"
                color={theme.text.muted}
                style={styles.moreExercisesText}
              >
                +{remainingExercises}{' '}
                {remainingExercises === 1 ? 'altro esercizio' : 'altri esercizi'}
              </MonoText>
            ) : null}
          </View>
        ) : (
          <Text
            style={[
              typography.caption,
              styles.emptyRoutineHint,
              { color: theme.text.muted },
            ]}
          >
            Nessun esercizio pianificato · Tocca per modificare
          </Text>
        )}

        {routine.primaryMuscles.length > 0 ? (
          <View style={styles.musclesRow}>
            {routine.primaryMuscles.map((muscleKey) => (
              <View
                key={muscleKey}
                style={[
                  styles.muscleChip,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  {getMuscleLabel(muscleKey)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.cardFooterRow}>
          <Pressable
            onPress={() => handleStartRoutine(routine)}
            accessibilityRole="button"
            accessibilityLabel={`Avvia seduta ${routine.name}`}
            style={({ pressed }) => [
              styles.startRoutineButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.86 : 1,
                transform: [{ scale: pressed ? 0.985 : 1 }],
              },
            ]}
          >
            <AppSymbol
              name="play.fill"
              size={14}
              color={theme.button.primaryText}
              weight="bold"
            />
            <Text
              style={[
                typography.body,
                styles.startRoutineLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Avvia seduta
            </Text>
          </Pressable>
        </View>
      </SurfaceCard>
    );
  };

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
              {segment === 'catalog' ? 'DATABASE LOCALE' : 'SCHEDE E SEDUTE'}
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              {segment === 'catalog' ? 'Esercizi' : 'Schede'}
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

        <View
          style={[
            styles.segmentedControl,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <Pressable
            onPress={() => handleSegmentChange('routines')}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === 'routines' }}
            style={[
              styles.segmentTab,
              segment === 'routines' && {
                backgroundColor: theme.button.primaryBg,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.segmentLabel,
                {
                  color:
                    segment === 'routines'
                      ? theme.button.primaryText
                      : theme.text.secondary,
                },
              ]}
            >
              Schede
            </Text>
            {routines.length > 0 ? (
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor:
                      segment === 'routines'
                        ? 'rgba(255, 255, 255, 0.22)'
                        : theme.surface.cardSubtle,
                  },
                ]}
              >
                <MonoText
                  variant="micro"
                  color={
                    segment === 'routines'
                      ? theme.button.primaryText
                      : theme.text.secondary
                  }
                >
                  {routines.length}
                </MonoText>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => handleSegmentChange('catalog')}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === 'catalog' }}
            style={[
              styles.segmentTab,
              segment === 'catalog' && {
                backgroundColor: theme.button.primaryBg,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.segmentLabel,
                {
                  color:
                    segment === 'catalog'
                      ? theme.button.primaryText
                      : theme.text.secondary,
                },
              ]}
            >
              Esercizi
            </Text>
            <View
              style={[
                styles.countPill,
                {
                  backgroundColor:
                    segment === 'catalog'
                      ? 'rgba(255, 255, 255, 0.22)'
                      : theme.surface.cardSubtle,
                },
              ]}
            >
              <MonoText
                variant="micro"
                color={
                  segment === 'catalog'
                    ? theme.button.primaryText
                    : theme.text.secondary
                }
              >
                {totalCount}
              </MonoText>
            </View>
          </Pressable>
        </View>
      </View>

      {segment === 'catalog' ? (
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

              {/* Program / Folder Sections */}
              {folders.map((folder, index) => {
                const folderRoutines = routinesByFolderId.get(folder.id) ?? [];

                return (
                  <View key={folder.id} style={styles.folderSection}>
                    <View style={styles.folderHeaderRow}>
                      <View style={styles.folderHeaderLeft}>
                        <View
                          style={[
                            styles.folderIconBox,
                            { backgroundColor: theme.surface.cardSubtle },
                          ]}
                        >
                          <AppSymbol
                            name="folder.fill"
                            size={15}
                            color={theme.text.primary}
                            weight="semibold"
                          />
                        </View>
                        <View style={styles.folderTitleGroup}>
                          <View style={styles.folderTitleLine}>
                            <Text
                              numberOfLines={1}
                              style={[
                                typography.h2,
                                styles.folderNameText,
                                { color: theme.text.primary },
                              ]}
                            >
                              {folder.name}
                            </Text>
                            <MonoText
                              variant="micro"
                              color={theme.text.muted}
                            >
                              ({folderRoutines.length})
                            </MonoText>
                          </View>
                          {folder.description ? (
                            <Text
                              numberOfLines={1}
                              style={[
                                typography.caption,
                                { color: theme.text.secondary },
                              ]}
                            >
                              {folder.description}
                            </Text>
                          ) : null}
                        </View>
                      </View>

                      <View style={styles.folderHeaderActions}>
                        <Pressable
                          onPress={() => handleOpenCreateRoutine(folder.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Aggiungi seduta a ${folder.name}`}
                          style={({ pressed }) => [
                            styles.folderIconAction,
                            {
                              backgroundColor: theme.accent.positiveSoft,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="plus"
                            size={15}
                            color={theme.accent.positive}
                            weight="bold"
                          />
                        </Pressable>

                        <Pressable
                          onPress={() => handleOpenFolderMenu(folder, index)}
                          accessibilityRole="button"
                          accessibilityLabel={`Gestisci scheda ${folder.name}`}
                          style={({ pressed }) => [
                            styles.folderIconAction,
                            {
                              backgroundColor: theme.surface.cardSubtle,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="ellipsis"
                            size={15}
                            color={theme.text.secondary}
                            weight="semibold"
                          />
                        </Pressable>
                      </View>
                    </View>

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
                  </View>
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
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 4,
    gap: 4,
  },
  segmentTab: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  segmentLabel: {
    fontWeight: '600',
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.md,
  },
  sectionsStack: {
    gap: spacing.lg,
  },
  folderSection: {
    gap: spacing.sm + 2,
  },
  folderHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  folderHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  folderIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTitleGroup: {
    flex: 1,
    gap: 1,
  },
  folderTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  folderNameText: {
    flexShrink: 1,
  },
  folderHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  folderIconAction: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unassignedHeader: {
    paddingHorizontal: 2,
  },
  cardsStack: {
    gap: spacing.sm + 2,
  },
  routineCard: {
    width: '100%',
  },
  routineCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  routineTitlePressable: {
    flex: 1,
    minHeight: touchTargets.min,
    justifyContent: 'center',
    gap: 3,
  },
  routineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  lastPerformedText: {
    flexShrink: 1,
  },
  cardMenuButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exercisePreviewList: {
    marginTop: spacing.sm + 2,
    gap: 4,
  },
  previewLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  previewIndexBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 6,
    ...continuousCurve,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewIndexText: {
    fontWeight: '700',
  },
  previewExerciseText: {
    flex: 1,
  },
  moreExercisesText: {
    marginTop: 2,
    marginLeft: 28,
  },
  emptyRoutineHint: {
    marginTop: spacing.sm + 2,
  },
  musclesRow: {
    marginTop: spacing.sm + 2,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  muscleChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  cardFooterRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  startRoutineButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
  },
  startRoutineLabel: {
    fontWeight: '700',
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
