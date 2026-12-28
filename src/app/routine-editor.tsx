import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FolderEditorOverlay } from '@/components/routines/FolderEditorOverlay';
import {
  RoutineExerciseEditorCard,
  type RoutineDraftExercise,
  type RoutineSetInputField,
} from '@/components/routines/RoutineExerciseEditorCard';
import {
  showNativeActionMenu,
  type ActionSheetOption,
} from '@/components/routines/routineHelpers';
import { NoteTypeSheet } from '@/components/session/NoteTypeSheet';
import { ReorderExercisesList } from '@/components/session/ReorderExercisesList';
import { closeAllOpenSwipeRows } from '@/components/session/SetRowItem';
import { SetTypeSheet } from '@/components/session/SetTypeSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import type { WheelPickerOption } from '@/components/ui/IOSWheelPicker';
import {
  KeyboardAwareScrollView,
  KeyboardAwareTextInput,
} from '@/components/ui/KeyboardAwareScrollView';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { PickerDrawer } from '@/components/ui/PickerDrawer';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { updateExercisePinnedNotes } from '@/db/repositories/exerciseRepository';
import { buildStandardRestPresetSeconds } from '@/domain/clock';
import type { ExerciseNoteScope } from '@/domain/exerciseNotes';
import { validateRoutineExercisesForSave } from '@/domain/routines';
import {
  clampScrollOffsetForViewport,
  normalizeReorderedExercises,
} from '@/domain/sessionReorder';
import {
  computeSupersetBadgeMap,
  formatRestDurationCompact,
  groupAdjacentSupersetExercises,
} from '@/domain/sessionTools';
import {
  LIMITS,
  propagateRepsToFollowingSets,
  propagateWeightToFollowingSets,
  validateRestSec,
} from '@/domain/validation';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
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
import {
  getMuscleLabel,
  type RoutineTargetSet,
  type SetType,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

const BASE_REST_PRESETS_SEC: readonly number[] =
  buildStandardRestPresetSeconds({ includeOff: true });

function buildRestPickerOptions(
  currentRestSec: number,
): WheelPickerOption<number>[] {
  const clampedCurrent = Math.min(
    LIMITS.restSec.max,
    Math.max(LIMITS.restSec.min, Math.round(currentRestSec)),
  );
  const unique = Array.from(
    new Set([...BASE_REST_PRESETS_SEC, clampedCurrent]),
  )
    .filter((sec) => sec >= LIMITS.restSec.min && sec <= LIMITS.restSec.max)
    .sort((a, b) => a - b);

  return unique.map((sec) => ({
    value: sec,
    label: sec === 0 ? 'Disattivato (0:00)' : formatRestDurationCompact(sec),
  }));
}

function cleanupOrphanSupersets(
  exercises: readonly RoutineDraftExercise[],
): RoutineDraftExercise[] {
  const counts = new Map<string, number>();
  for (const ex of exercises) {
    if (ex.supersetGroupId) {
      counts.set(ex.supersetGroupId, (counts.get(ex.supersetGroupId) ?? 0) + 1);
    }
  }
  return exercises.map((ex) => {
    if (!ex.supersetGroupId) {
      return ex;
    }
    if ((counts.get(ex.supersetGroupId) ?? 0) < 2) {
      return { ...ex, supersetGroupId: null };
    }
    return ex;
  });
}

function configureReorderModeLayoutAnimation(reduceMotion: boolean): void {
  if (reduceMotion || Platform.OS === 'web') {
    return;
  }
  LayoutAnimation.configureNext({
    duration: 220,
    update: {
      type: LayoutAnimation.Types.easeInEaseOut,
    },
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

export default function RoutineEditorScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const params = useLocalSearchParams<{ id?: string; folderId?: string }>();

  const editingId = typeof params.id === 'string' ? params.id : undefined;
  const initialParamFolderId =
    typeof params.folderId === 'string' && params.folderId.length > 0
      ? params.folderId
      : null;

  const folders = useRoutineStore((state) => state.folders);
  const draft = useRoutineStore((state) => state.editorDraft);
  const initEditorDraft = useRoutineStore((state) => state.initEditorDraft);
  const clearEditorDraft = useRoutineStore((state) => state.clearEditorDraft);
  const updateEditorDraft = useRoutineStore((state) => state.updateEditorDraft);
  const createFolder = useRoutineStore((state) => state.createFolder);
  const saveRoutine = useRoutineStore((state) => state.saveRoutine);
  const setEditorExistingExerciseIds = useRoutineStore(
    (state) => state.setEditorExistingExerciseIds,
  );

  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const globalDistanceUnit = useActiveSessionStore(
    (state) => state.globalDistanceUnit,
  );
  const userBodyWeightKg = useSettingsStore(
    (state) => state.settings.user_bodyweight_kg,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const [draftFieldErrors, setDraftFieldErrors] = useState<
    Record<string, string>
  >({});
  const [restPickerExerciseId, setRestPickerExerciseId] = useState<
    string | null
  >(null);
  const [supersetSourceExerciseId, setSupersetSourceExerciseId] = useState<
    string | null
  >(null);
  const [setTypeSheetTarget, setSetTypeSheetTarget] = useState<{
    readonly exerciseId: string;
    readonly exerciseName: string;
    readonly setId: string;
    readonly currentSetType: SetType;
  } | null>(null);
  const [noteTypeSheetTarget, setNoteTypeSheetTarget] = useState<{
    readonly draftExerciseId: string;
    readonly exerciseName: string;
    readonly noteId: string;
    readonly currentScope: ExerciseNoteScope;
  } | null>(null);
  const noteTypeSelectCallbackRef = useRef<
    ((nextScope: ExerciseNoteScope) => void) | null
  >(null);
  const [folderOverlayVisible, setFolderOverlayVisible] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [isReorderOverlayMounted, setIsReorderOverlayMounted] = useState(false);
  const reorderProgress = useSharedValue(0);
  const normalScrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const normalScrollYRef = useRef(0);
  const normalViewportHeightRef = useRef(0);
  const normalContentHeightRef = useRef(0);

  const closePartnerOverlay = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setSupersetSourceExerciseId(null);
  };
  const isSavingRef = useRef(false);
  const isExitingRef = useRef(false);

  const exitEditor = useCallback(() => {
    if (isExitingRef.current) {
      return;
    }
    isExitingRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/routines');
    }
  }, [router]);

  // Initialize editor draft in Zustand store (never synchronous SQLite during render)
  useEffect(() => {
    isSavingRef.current = false;
    isExitingRef.current = false;
    initEditorDraft(editingId, initialParamFolderId);
    return () => {
      clearEditorDraft();
    };
  }, [editingId, initialParamFolderId, initEditorDraft, clearEditorDraft]);

  useEffect(() => {
    if (draft?.notFound) {
      Alert.alert(
        'Seduta non trovata',
        'Impossibile aprire la seduta richiesta.',
      );
      exitEditor();
    }
  }, [draft?.notFound, exitEditor]);

  const name = draft?.name ?? '';
  const notes = draft?.notes ?? '';
  const folderId = draft?.folderId ?? initialParamFolderId;
  const exercises = draft?.exercises ?? [];
  const isDirty = draft?.isDirty ?? false;
  const isLoaded = draft !== null && !draft.notFound;

  const handleRequestExit = () => {
    if (isExitingRef.current || isSavingRef.current) {
      return;
    }
    Keyboard.dismiss();
    if (!isDirty) {
      exitEditor();
      return;
    }

    Alert.alert(
      'Modifiche non salvate',
      'Hai apportato modifiche a questa seduta. Vuoi uscire senza salvare?',
      [
        { text: 'Continua modifica', style: 'cancel' },
        {
          text: 'Esci senza salvare',
          style: 'destructive',
          onPress: exitEditor,
        },
      ],
    );
  };

  useEffect(() => {
    cancelAnimation(reorderProgress);
    if (isReorderMode) {
      if (reduceMotion) {
        reorderProgress.set(1);
      } else {
        reorderProgress.set(
          withTiming(1, {
            duration: 220,
            easing: Easing.out(Easing.cubic),
          }),
        );
      }
      return;
    }

    if (!isReorderOverlayMounted) {
      reorderProgress.set(0);
      return;
    }

    if (reduceMotion) {
      reorderProgress.set(0);
      return;
    }

    reorderProgress.set(
      withTiming(
        0,
        {
          duration: 200,
          easing: Easing.out(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(setIsReorderOverlayMounted)(false);
          }
        },
      ),
    );
  }, [isReorderMode, isReorderOverlayMounted, reduceMotion, reorderProgress]);

  const animatedNormalLayerStyle = useAnimatedStyle(() => {
    const progress = reorderProgress.get();
    return {
      opacity: interpolate(
        progress,
        [0, 0.72, 1],
        [1, 0.12, 0],
        Extrapolation.CLAMP,
      ),
      transform: [
        {
          scale: interpolate(
            progress,
            [0, 1],
            [1, 0.985],
            Extrapolation.CLAMP,
          ),
        },
      ],
    };
  });

  const animatedReorderLayerStyle = useAnimatedStyle(() => {
    const progress = reorderProgress.get();
    return {
      opacity: interpolate(
        progress,
        [0, 0.25, 1],
        [0, 0.45, 1],
        Extrapolation.CLAMP,
      ),
      transform: [
        {
          translateY: interpolate(
            progress,
            [0, 1],
            [8, 0],
            Extrapolation.CLAMP,
          ),
        },
      ],
    };
  });

  const clampNormalScrollIfNeeded = () => {
    const clamped = clampScrollOffsetForViewport(
      normalScrollYRef.current,
      normalContentHeightRef.current,
      normalViewportHeightRef.current,
    );
    if (clamped < normalScrollYRef.current - 1) {
      normalScrollYRef.current = clamped;
      normalScrollViewRef.current?.scrollTo({
        y: clamped,
        animated: !reduceMotion,
      });
    }
  };

  const handleEnterReorderMode = () => {
    if (exercises.length < 2) {
      return;
    }
    Keyboard.dismiss();
    closeAllOpenSwipeRows();
    setRestPickerExerciseId(null);
    setSupersetSourceExerciseId(null);
    setSetTypeSheetTarget(null);
    setNoteTypeSheetTarget(null);
    noteTypeSelectCallbackRef.current = null;
    configureReorderModeLayoutAnimation(reduceMotion);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setIsReorderOverlayMounted(true);
    setIsReorderMode(true);
  };

  const handleCommitReorder = (targetIds: readonly string[]) => {
    if (targetIds.length === 0) {
      return;
    }
    updateEditorDraft((prev) => {
      const normalized = normalizeReorderedExercises(
        prev.exercises.map((ex) => ({
          id: ex.id,
          supersetGroupId: ex.supersetGroupId,
        })),
        targetIds,
      );
      const byId = new Map(prev.exercises.map((ex) => [ex.id, ex]));
      const nextExercises: RoutineDraftExercise[] = [];
      for (const entry of normalized.entries) {
        const found = byId.get(entry.id);
        if (found) {
          nextExercises.push({
            ...found,
            supersetGroupId: entry.supersetGroupId,
          });
        }
      }
      const orderChanged =
        nextExercises.length !== prev.exercises.length ||
        nextExercises.some(
          (ex, idx) =>
            ex.id !== prev.exercises[idx]?.id ||
            ex.supersetGroupId !== prev.exercises[idx]?.supersetGroupId,
        );
      if (!orderChanged) {
        return prev;
      }
      return {
        ...prev,
        exercises: nextExercises,
        isDirty: true,
      };
    });
  };

  const handleFinishReorderMode = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    configureReorderModeLayoutAnimation(reduceMotion);
    setIsReorderMode(false);
    if (reduceMotion) {
      cancelAnimation(reorderProgress);
      reorderProgress.set(0);
      setIsReorderOverlayMounted(false);
    }
    clampNormalScrollIfNeeded();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isReorderMode) {
        handleFinishReorderMode();
        return true;
      }
      if (folderOverlayVisible) {
        setFolderOverlayVisible(false);
        return true;
      }
      if (setTypeSheetTarget) {
        setSetTypeSheetTarget(null);
        return true;
      }
      if (noteTypeSheetTarget) {
        noteTypeSelectCallbackRef.current = null;
        setNoteTypeSheetTarget(null);
        return true;
      }
      if (supersetSourceExerciseId) {
        setSupersetSourceExerciseId(null);
        return true;
      }
      if (restPickerExerciseId) {
        setRestPickerExerciseId(null);
        return true;
      }
      handleRequestExit();
      return true;
    });
    return () => {
      sub.remove();
    };
  });

  const handleOpenFolderSelector = () => {
    Keyboard.dismiss();
    const options: ActionSheetOption[] = [
      {
        label:
          folderId === null ? 'Senza scheda (attuale)' : 'Senza scheda',
        onPress: () => {
          updateEditorDraft((prev) => ({
            ...prev,
            folderId: null,
            isDirty: true,
          }));
        },
      },
      ...folders.map((folder) => ({
        label:
          folderId === folder.id ? `${folder.name} (attuale)` : folder.name,
        onPress: () => {
          updateEditorDraft((prev) => ({
            ...prev,
            folderId: folder.id,
            isDirty: true,
          }));
        },
      })),
      {
        label: '+ Crea nuova scheda',
        onPress: () => setFolderOverlayVisible(true),
      },
    ];

    showNativeActionMenu({
      title: 'Seleziona Scheda',
      options,
    });
  };

  const handleCreateQuickFolder = (
    folderName: string,
    description: string | null,
  ) => {
    try {
      const created = createFolder(folderName, description);
      updateEditorDraft((prev) => ({
        ...prev,
        folderId: created.id,
        isDirty: true,
      }));
      setFolderOverlayVisible(false);
      showToast({
        title: 'Scheda creata',
        subtitle: created.name,
        symbol: 'folder.fill.badge.plus',
        tone: 'positive',
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Impossibile creare scheda.';
      Alert.alert('Errore', msg);
    }
  };

  const handleOpenExercisePicker = () => {
    Keyboard.dismiss();
    setEditorExistingExerciseIds(exercises.map((ex) => ex.exerciseId));
    router.push({
      pathname: '/exercise-picker-modal',
      params: { target: 'routine-editor' },
    });
  };

  const handleOpenExerciseDetail = (exerciseId: string) => {
    router.push({
      pathname: '/exercise-detail-modal',
      params: { id: exerciseId },
    });
  };

  const handleRemoveExercise = (draftId: string) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: cleanupOrphanSupersets(
        prev.exercises.filter((ex) => ex.id !== draftId),
      ),
      isDirty: true,
    }));
  };

  const handleUpdateExerciseRest = (draftId: string, restSec: number) => {
    const restValidation = validateRestSec(restSec);
    if (!restValidation.ok) {
      Alert.alert('Recupero fuori limite', restValidation.error);
      return;
    }
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.id === draftId ? { ...ex, restSec: restValidation.value } : ex,
      ),
      isDirty: true,
    }));
  };

  const handleUpdateExerciseScopedNotes = (
    draftId: string,
    pinnedNotes: string | null,
    templateNotes: string | null,
  ) => {
    updateEditorDraft((prev) => {
      const target = prev.exercises.find((ex) => ex.id === draftId);
      if (!target) {
        return prev;
      }
      return {
        ...prev,
        exercises: prev.exercises.map((ex) => {
          if (ex.id === draftId) {
            return {
              ...ex,
              recurringNotes: templateNotes,
              pinnedNotes,
            };
          }
          if (ex.exerciseId === target.exerciseId) {
            return {
              ...ex,
              pinnedNotes,
            };
          }
          return ex;
        }),
        isDirty: true,
      };
    });
  };

  const handleOpenNoteTypeSheet = (
    draftExerciseId: string,
    exerciseName: string,
    noteId: string,
    currentScope: ExerciseNoteScope,
    onSelectScope: (nextScope: ExerciseNoteScope) => void,
  ) => {
    Keyboard.dismiss();
    setRestPickerExerciseId(null);
    setSupersetSourceExerciseId(null);
    setSetTypeSheetTarget(null);
    noteTypeSelectCallbackRef.current = onSelectScope;
    setNoteTypeSheetTarget({
      draftExerciseId,
      exerciseName,
      noteId,
      currentScope,
    });
  };

  const handleSelectNoteScope = (nextScope: ExerciseNoteScope) => {
    const callback = noteTypeSelectCallbackRef.current;
    noteTypeSelectCallbackRef.current = null;
    setNoteTypeSheetTarget(null);
    if (nextScope !== 'session') {
      callback?.(nextScope);
    }
  };

  const handleLinkSuperset = (exerciseAId: string, exerciseBId: string) => {
    if (exerciseAId === exerciseBId) {
      return;
    }

    updateEditorDraft((prev) => {
      const exA = prev.exercises.find((ex) => ex.id === exerciseAId);
      const exB = prev.exercises.find((ex) => ex.id === exerciseBId);
      if (!exA || !exB) {
        return prev;
      }

      const targetGroupId =
        exA.supersetGroupId ?? exB.supersetGroupId ?? generateUuidV4();

      const updated = prev.exercises.map((ex) =>
        ex.id === exerciseAId || ex.id === exerciseBId
          ? { ...ex, supersetGroupId: targetGroupId }
          : ex,
      );

      const movedB = updated.find((ex) => ex.id === exerciseBId);
      if (!movedB) {
        return {
          ...prev,
          exercises: cleanupOrphanSupersets(updated),
          isDirty: true,
        };
      }

      const withoutB = updated.filter((ex) => ex.id !== exerciseBId);
      let insertAfterIdx = withoutB.findIndex((ex) => ex.id === exerciseAId);
      if (insertAfterIdx < 0) {
        return {
          ...prev,
          exercises: cleanupOrphanSupersets(updated),
          isDirty: true,
        };
      }

      for (let i = insertAfterIdx + 1; i < withoutB.length; i += 1) {
        if (withoutB[i].supersetGroupId === targetGroupId) {
          insertAfterIdx = i;
        } else {
          break;
        }
      }

      const reordered = [...withoutB];
      reordered.splice(insertAfterIdx + 1, 0, movedB);
      return {
        ...prev,
        exercises: cleanupOrphanSupersets(reordered),
        isDirty: true,
      };
    });
  };

  const handleUnlinkSuperset = (draftId: string) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: cleanupOrphanSupersets(
        prev.exercises.map((ex) =>
          ex.id === draftId ? { ...ex, supersetGroupId: null } : ex,
        ),
      ),
      isDirty: true,
    }));
  };

  const handleAddSet = (draftId: string) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.id !== draftId) {
          return ex;
        }
        const last = ex.targetSets[ex.targetSets.length - 1];
        const nextSet: RoutineTargetSet = last
          ? {
              ...last,
              id: generateUuidV4(),
              setType: last.setType === 'W' ? 'N' : last.setType,
              parentSetId: null,
            }
          : {
              id: generateUuidV4(),
              setType: 'N',
              side: ex.exercise.isUnilateral ? 'left' : 'both',
              parentSetId: null,
              weightKg: null,
              reps:
                ex.exercise.trackingMode === 'timed' ||
                ex.exercise.trackingMode === 'cardio'
                  ? null
                  : 10,
              repsMax: null,
              rir: null,
              durationSec: ex.exercise.trackingMode === 'timed' ? 45 : null,
              distanceM: null,
            };

        return {
          ...ex,
          targetSets: [...ex.targetSets, nextSet],
        };
      }),
      isDirty: true,
    }));
  };

  const handleRemoveSet = (draftId: string, setId: string) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.id !== draftId || ex.targetSets.length <= 1) {
          return ex;
        }
        return {
          ...ex,
          targetSets: ex.targetSets.filter((s) => s.id !== setId),
        };
      }),
      isDirty: true,
    }));
  };

  const handleUpdateSet = (
    draftId: string,
    setId: string,
    patch: Partial<RoutineTargetSet>,
  ) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.id !== draftId) {
          return ex;
        }
        return {
          ...ex,
          targetSets: ex.targetSets.map((s) =>
            s.id === setId ? { ...s, ...patch } : s,
          ),
        };
      }),
      isDirty: true,
    }));
  };

  const handleInsertLinkedSet = (
    draftId: string,
    anchorSetId: string,
    setType: 'D' | 'M',
  ) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.id !== draftId) {
          return ex;
        }
        const anchorIndex = ex.targetSets.findIndex(
          (s) => s.id === anchorSetId,
        );
        if (anchorIndex < 0) {
          return ex;
        }
        const anchorSet = ex.targetSets[anchorIndex];
        const rootParentId = anchorSet.parentSetId ?? anchorSet.id;
        let insertIndex = anchorIndex + 1;
        while (
          insertIndex < ex.targetSets.length &&
          ex.targetSets[insertIndex].parentSetId === rootParentId
        ) {
          insertIndex += 1;
        }
        const linkedSet: RoutineTargetSet = {
          ...anchorSet,
          id: generateUuidV4(),
          setType,
          parentSetId: rootParentId,
        };
        const nextSets = [...ex.targetSets];
        nextSets.splice(insertIndex, 0, linkedSet);
        return {
          ...ex,
          targetSets: nextSets,
        };
      }),
      isDirty: true,
    }));
  };

  const handlePropagateSetWeight = (
    draftId: string,
    setId: string,
    weightKg: number | null,
  ) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.id !== draftId) {
          return ex;
        }
        const indexedSets = ex.targetSets.map((s, idx) => ({
          ...s,
          setOrder: idx,
          isCompleted: false,
        }));
        const propagated = propagateWeightToFollowingSets(
          indexedSets,
          setId,
          weightKg,
        );
        return {
          ...ex,
          targetSets: propagated.sets.map(
            ({ setOrder: _order, isCompleted: _done, ...rest }) => rest,
          ),
        };
      }),
      isDirty: true,
    }));
  };

  const handlePropagateSetReps = (
    draftId: string,
    setId: string,
    reps: number | null,
    repsMax: number | null,
  ) => {
    updateEditorDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.id !== draftId) {
          return ex;
        }
        const indexedSets = ex.targetSets.map((s, idx) => ({
          ...s,
          setOrder: idx,
          isCompleted: false,
        }));
        const propagated = propagateRepsToFollowingSets(
          indexedSets,
          setId,
          reps,
          repsMax,
        );
        return {
          ...ex,
          targetSets: propagated.sets.map(
            ({ setOrder: _order, isCompleted: _done, ...rest }) => rest,
          ),
        };
      }),
      isDirty: true,
    }));
  };

  const handleFieldErrorChange = (
    draftExerciseId: string,
    setId: string,
    field: RoutineSetInputField,
    error: string | null,
  ) => {
    const key = `${draftExerciseId}:${setId}:${field}`;
    setDraftFieldErrors((prev) => {
      if (error === null) {
        if (!(key in prev)) {
          return prev;
        }
        const next = { ...prev };
        delete next[key];
        return next;
      }
      if (prev[key] === error) {
        return prev;
      }
      return { ...prev, [key]: error };
    });
  };

  const findActiveDraftError = (): string | null => {
    for (const ex of exercises) {
      for (const setItem of ex.targetSets) {
        for (const field of ['weight', 'reps', 'duration', 'distance'] as const) {
          const err = draftFieldErrors[`${ex.id}:${setItem.id}:${field}`];
          if (err) {
            return err;
          }
        }
      }
    }
    return null;
  };

  const handleSave = () => {
    if (isSavingRef.current || isExitingRef.current) {
      return;
    }
    Keyboard.dismiss();
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      Alert.alert(
        'Nome seduta obbligatorio',
        'Inserisci un nome per la seduta prima di salvare.',
      );
      return;
    }

    const activeDraftError = findActiveDraftError();
    if (activeDraftError) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Error,
        ).catch(() => {});
      }
      Alert.alert('Valori fuori limite', activeDraftError);
      return;
    }

    const routineValidation = validateRoutineExercisesForSave(
      exercises.map((ex) => ({
        id: ex.id,
        exerciseName: ex.exercise.name,
        trackingMode: ex.exercise.trackingMode,
        restSec: ex.restSec,
        warmupRestSec: ex.warmupRestSec,
        myoRestSec: ex.myoRestSec,
        targetSets: ex.targetSets,
      })),
      userBodyWeightKg,
    );
    if (!routineValidation.ok) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Error,
        ).catch(() => {});
      }
      Alert.alert('Valori fuori limite', routineValidation.error);
      return;
    }

    isSavingRef.current = true;
    try {
      const saved = saveRoutine({
        id: editingId,
        folderId,
        name: trimmedName,
        notes: notes.trim().length > 0 ? notes.trim() : null,
        exercises: exercises.map((ex) => ({
          id: ex.id,
          exerciseId: ex.exerciseId,
          supersetGroupId: ex.supersetGroupId,
          restSec: ex.restSec,
          warmupRestSec: ex.warmupRestSec,
          myoRestSec: ex.myoRestSec,
          weightUnitOverride: ex.weightUnitOverride,
          recurringNotes: ex.recurringNotes,
          templateNotes: ex.recurringNotes,
          targetSets: ex.targetSets,
        })),
      });

      const pinnedUpdatesByExerciseId = new Map<string, string | null>();
      for (const ex of exercises) {
        const originalPinned = ex.exercise.pinnedNotes ?? null;
        const nextPinned =
          ex.pinnedNotes !== undefined ? ex.pinnedNotes : originalPinned;
        if (nextPinned !== originalPinned) {
          pinnedUpdatesByExerciseId.set(ex.exerciseId, nextPinned);
        }
      }
      if (pinnedUpdatesByExerciseId.size > 0) {
        for (const [exerciseId, nextPinned] of pinnedUpdatesByExerciseId) {
          updateExercisePinnedNotes(exerciseId, nextPinned);
        }
        useExerciseStore.getState().refreshExercises();
      }

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }

      showToast({
        title: editingId ? 'Seduta aggiornata' : 'Seduta salvata',
        subtitle: saved.name,
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });

      updateEditorDraft((prev) => ({ ...prev, isDirty: false }));
      exitEditor();
    } catch (error) {
      isSavingRef.current = false;
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile salvare la seduta.';
      Alert.alert('Errore salvataggio', msg);
    }
  };

  const selectedFolder = folders.find((f) => f.id === folderId) ?? null;
  const supersetBadges = computeSupersetBadgeMap(exercises);
  const visualGroups = groupAdjacentSupersetExercises(exercises);
  const restPickerExercise = restPickerExerciseId
    ? exercises.find((ex) => ex.id === restPickerExerciseId)
    : undefined;
  const supersetSourceExercise = supersetSourceExerciseId
    ? exercises.find((ex) => ex.id === supersetSourceExerciseId)
    : undefined;
  const supersetCandidates = supersetSourceExercise
    ? exercises.filter((ex) => ex.id !== supersetSourceExercise.id)
    : [];
  const setTypeSheetExercise = setTypeSheetTarget
    ? exercises.find((ex) => ex.id === setTypeSheetTarget.exerciseId)
    : undefined;
  const canAddLinkedSetInSheet =
    setTypeSheetTarget !== null &&
    setTypeSheetExercise !== undefined &&
    setTypeSheetTarget.currentSetType !== 'W' &&
    setTypeSheetExercise.exercise.trackingMode !== 'timed' &&
    setTypeSheetExercise.exercise.trackingMode !== 'cardio';

  return (
    <ScreenBackground glowPlacement="none">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Navigation Bar (Normal vs Reorder Mode) */}
        {isReorderMode ? (
          <View
            style={[
              styles.headerBar,
              {
                paddingTop: insets.top + spacing.sm,
                minHeight:
                  insets.top +
                  spacing.sm +
                  touchTargets.min +
                  spacing.sm +
                  2,
                borderBottomColor: theme.surface.border,
                borderBottomWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <View style={styles.reorderHeaderTitleBlock}>
              <Text
                numberOfLines={1}
                style={[typography.h2, { color: theme.text.primary }]}
              >
                Riordina esercizi
              </Text>
              <Text
                numberOfLines={1}
                style={[typography.micro, { color: theme.text.secondary }]}
              >
                {exercises.length} ESERCIZI · TIENI PREMUTO E TRASCINA
              </Text>
            </View>

            <Pressable
              onPress={handleFinishReorderMode}
              accessibilityRole="button"
              accessibilityLabel="Fine riordino esercizi"
              style={({ pressed }) => [
                styles.saveButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.saveButtonLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Fine
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={[
              styles.headerBar,
              {
                paddingTop: insets.top + spacing.sm,
                minHeight:
                  insets.top +
                  spacing.sm +
                  touchTargets.min +
                  spacing.sm +
                  2,
                borderBottomColor: theme.surface.border,
                borderBottomWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <LiquidGlassButton
              variant="circle"
              size="md"
              tone="neutral"
              icon="xmark"
              iconSize={16}
              iconWeight="bold"
              accessibilityLabel="Chiudi editor seduta"
              onPress={handleRequestExit}
            />

            <View style={styles.headerTitleBlock}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                {editingId ? 'MODIFICA SEDUTA' : 'NUOVA SEDUTA'}
              </Text>
              <Text
                numberOfLines={1}
                style={[typography.h2, { color: theme.text.primary }]}
              >
                {name.trim() || 'Editor Seduta'}
              </Text>
            </View>

            <Pressable
              onPress={handleSave}
              disabled={!isLoaded}
              accessibilityRole="button"
              accessibilityLabel="Salva seduta"
              style={({ pressed }) => [
                styles.saveButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: !isLoaded ? 0.4 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.saveButtonLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Salva
              </Text>
            </Pressable>
          </View>
        )}

        <View style={styles.contentStage}>
          <Animated.View
            pointerEvents={isReorderMode ? 'none' : 'auto'}
            accessibilityElementsHidden={isReorderMode}
            importantForAccessibility={
              isReorderMode ? 'no-hide-descendants' : 'auto'
            }
            style={[styles.stageLayer, animatedNormalLayerStyle]}
          >
            <KeyboardAwareScrollView
              scrollRef={normalScrollViewRef}
              keyboardPaddingMode="sheet"
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              contentContainerStyle={[
                styles.scrollContent,
                { paddingBottom: Math.max(insets.bottom, 12) },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={32}
              onScroll={(event) => {
                normalScrollYRef.current = event.nativeEvent.contentOffset.y;
              }}
              onScrollBeginDrag={() => {
                closeAllOpenSwipeRows();
              }}
              onLayout={(event) => {
                normalViewportHeightRef.current =
                  event.nativeEvent.layout.height;
                clampNormalScrollIfNeeded();
              }}
              onContentSizeChange={(_w, h) => {
                normalContentHeightRef.current = h;
                clampNormalScrollIfNeeded();
              }}
            >
          {/* Routine Header Metadata Card */}
          <SurfaceCard>
            <View style={styles.formStack}>
              <View style={styles.fieldGroup}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  NOME SEDUTA
                </Text>
                <KeyboardAwareTextInput
                  value={name}
                  onChangeText={(text) => {
                    updateEditorDraft((prev) => ({
                      ...prev,
                      name: text,
                      isDirty: true,
                    }));
                  }}
                  placeholder="es. Upper A, Push Ipertrofia, Full Body..."
                  placeholderTextColor={theme.text.muted}
                  maxLength={70}
                  returnKeyType="next"
                  accessibilityLabel="Nome seduta"
                  style={[
                    typography.body,
                    styles.inputBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      color: theme.text.primary,
                    },
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  SCHEDA
                </Text>
                <Pressable
                  onPress={handleOpenFolderSelector}
                  accessibilityRole="button"
                  accessibilityLabel="Seleziona scheda"
                  style={({ pressed }) => [
                    styles.folderSelectorRow,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <View style={styles.folderSelectorLeft}>
                    <AppSymbol
                      name={selectedFolder ? 'folder.fill' : 'folder'}
                      size={16}
                      color={
                        selectedFolder
                          ? theme.accent.positive
                          : theme.text.secondary
                      }
                      weight="semibold"
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.body,
                        {
                          color: selectedFolder
                            ? theme.text.primary
                            : theme.text.secondary,
                        },
                      ]}
                    >
                      {selectedFolder ? selectedFolder.name : 'Senza scheda'}
                    </Text>
                  </View>

                  <AppSymbol
                    name="chevron.up.chevron.down"
                    size={13}
                    color={theme.text.muted}
                    weight="semibold"
                  />
                </Pressable>
              </View>

              <View style={styles.fieldGroup}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  NOTA SEDUTA (OPZIONALE)
                </Text>
                <KeyboardAwareTextInput
                  value={notes}
                  onChangeText={(text) => {
                    updateEditorDraft((prev) => ({
                      ...prev,
                      notes: text,
                      isDirty: true,
                    }));
                  }}
                  placeholder="Obiettivi, progressione o focus tecnico della seduta..."
                  placeholderTextColor={theme.text.muted}
                  multiline
                  numberOfLines={2}
                  maxLength={240}
                  textAlignVertical="top"
                  accessibilityLabel="Nota seduta"
                  style={[
                    typography.caption,
                    styles.notesBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      color: theme.text.primary,
                    },
                  ]}
                />
              </View>
            </View>
          </SurfaceCard>

          {/* Planned Exercises List */}
          <View style={styles.exercisesSection}>
            <View style={styles.sectionHeaderRow}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ESERCIZI IN SEDUTA ({exercises.length})
              </Text>
              {exercises.length >= 2 ? (
                <Pressable
                  onPress={handleEnterReorderMode}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Riordina esercizi della seduta"
                  style={({ pressed }) => [
                    styles.reorderTriggerPill,
                    {
                      backgroundColor: theme.brand.soft,
                      borderColor: theme.brand.border,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="arrow.up.arrow.down"
                    size={12}
                    color={theme.brand.accentText}
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.micro,
                      { color: theme.brand.accentText },
                    ]}
                  >
                    Riordina
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {exercises.length === 0 ? (
              <SurfaceCard>
                <View style={styles.emptyExercisesBox}>
                  <View
                    style={[
                      styles.emptyExercisesIcon,
                      { backgroundColor: theme.surface.cardSubtle },
                    ]}
                  >
                    <AppSymbol
                      name="dumbbell.fill"
                      size={22}
                      color={theme.text.secondary}
                      weight="semibold"
                    />
                  </View>
                  <Text
                    style={[
                      typography.body,
                      styles.emptyExercisesTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    Nessun esercizio ancora
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.emptyExercisesHint,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Aggiungi esercizi dal catalogo locale, imposta carichi
                    target, range ripetizioni, recuperi e superserie.
                  </Text>
                </View>
              </SurfaceCard>
            ) : (
              <View style={styles.groupsStack}>
                {visualGroups.map((group) => {
                  const isSupersetGroup =
                    group.supersetGroupId !== null && group.items.length >= 2;

                  const renderedCards = group.items.map((item) => {
                    const globalIndex = exercises.findIndex(
                      (ex) => ex.id === item.id,
                    );
                    return (
                      <RoutineExerciseEditorCard
                        key={item.id}
                        item={item}
                        exerciseNumber={globalIndex + 1}
                        canLinkSuperset={exercises.length >= 2}
                        supersetBadge={supersetBadges[item.id]}
                        globalWeightUnit={globalWeightUnit}
                        globalDistanceUnit={globalDistanceUnit}
                        userBodyWeightKg={userBodyWeightKg}
                        onOpenExerciseDetail={handleOpenExerciseDetail}
                        onOpenRestPicker={setRestPickerExerciseId}
                        onOpenNoteTypeSheet={(
                          noteId,
                          currentScope,
                          onSelectScope,
                        ) =>
                          handleOpenNoteTypeSheet(
                            item.id,
                            item.exercise.name,
                            noteId,
                            currentScope,
                            onSelectScope,
                          )
                        }
                        onRequestLinkSuperset={setSupersetSourceExerciseId}
                        onUnlinkSuperset={handleUnlinkSuperset}
                        onRemoveExercise={() => handleRemoveExercise(item.id)}
                        onUpdateScopedNotes={(pinnedNotes, templateNotes) =>
                          handleUpdateExerciseScopedNotes(
                            item.id,
                            pinnedNotes,
                            templateNotes,
                          )
                        }
                        onAddSet={() => handleAddSet(item.id)}
                        onRemoveSet={(setId) => handleRemoveSet(item.id, setId)}
                        onUpdateSet={(setId, patch) =>
                          handleUpdateSet(item.id, setId, patch)
                        }
                        onOpenSetTypePicker={(setItem) => {
                          Keyboard.dismiss();
                          setSetTypeSheetTarget({
                            exerciseId: item.id,
                            exerciseName: item.exercise.name,
                            setId: setItem.id,
                            currentSetType: setItem.setType,
                          });
                        }}
                        onPropagateSetWeight={(setId, weightKg) =>
                          handlePropagateSetWeight(item.id, setId, weightKg)
                        }
                        onPropagateSetReps={(setId, reps, repsMax) =>
                          handlePropagateSetReps(item.id, setId, reps, repsMax)
                        }
                        onFieldErrorChange={(setId, field, error) =>
                          handleFieldErrorChange(item.id, setId, field, error)
                        }
                      />
                    );
                  });

                  if (!isSupersetGroup) {
                    return (
                      <View key={group.items[0].id} style={styles.singleWrap}>
                        {renderedCards}
                      </View>
                    );
                  }

                  return (
                    <View
                      key={group.supersetGroupId ?? group.items[0].id}
                      style={styles.supersetGroupRow}
                    >
                      <View
                        style={[
                          styles.supersetRail,
                          { backgroundColor: theme.accent.rest },
                        ]}
                      />
                      <View style={styles.supersetCardsCol}>
                        {renderedCards}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Add Exercises Button */}
            <Pressable
              onPress={handleOpenExercisePicker}
              accessibilityRole="button"
              accessibilityLabel="Aggiungi esercizi alla seduta"
              style={({ pressed }) => [
                styles.addExercisesButton,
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
                  styles.addExercisesLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Aggiungi Esercizi
              </Text>
            </Pressable>
          </View>
            </KeyboardAwareScrollView>
          </Animated.View>

          {isReorderOverlayMounted ? (
            <Animated.View
              pointerEvents={isReorderMode ? 'auto' : 'none'}
              style={[styles.reorderOverlayLayer, animatedReorderLayerStyle]}
            >
              <ReorderExercisesList
                items={exercises}
                bottomPadding={Math.max(insets.bottom, spacing.xl) + spacing.lg}
                onOrderChange={handleCommitReorder}
              />
            </Animated.View>
          ) : null}
        </View>
      </KeyboardAvoidingView>

      {/* Per-Exercise Rest Picker Drawer */}
      <PickerDrawer
        visible={restPickerExercise !== undefined}
        variant="center"
        mode="wheel"
        title={
          restPickerExercise
            ? `Recupero · ${restPickerExercise.exercise.name}`
            : 'Recupero esercizio'
        }
        options={buildRestPickerOptions(restPickerExercise?.restSec ?? 120)}
        selectedValue={restPickerExercise?.restSec ?? 120}
        mono
        onValueChange={(nextSec) => {
          if (restPickerExercise) {
            handleUpdateExerciseRest(restPickerExercise.id, nextSec);
          }
        }}
        onClose={() => setRestPickerExerciseId(null)}
      />

      {/* In-Tree Superset Partner Picker Overlay (Zero Modal/Alert Conflict) */}
      <RootSheetPortal
        visible={supersetSourceExercise !== undefined}
        variant="sheet"
        onRequestClose={closePartnerOverlay}
        backdropAccessibilityLabel="Chiudi selettore partner superserie"
        zIndex={70}
        maxHeight="86%"
      >
        {supersetSourceExercise ? (
          <View
            style={[
              styles.partnerSheetInner,
              { paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <RootSheetDragHeader
              onDismiss={closePartnerOverlay}
              style={[
                styles.partnerDragHeader,
                { backgroundColor: theme.overlay.sheetSurface },
              ]}
            >
              <View style={styles.partnerGrabberWrap}>
                <View
                  style={[
                    styles.partnerGrabber,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.36)'
                        : 'rgba(0, 0, 0, 0.28)',
                    },
                  ]}
                />
              </View>
              <View style={styles.partnerHeader}>
                <View style={styles.partnerTitleWrap}>
                  <Text
                    style={[
                      typography.micro,
                      { color: theme.accent.rest },
                    ]}
                  >
                    COLLEGA IN SUPERSERIE
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[typography.h2, { color: theme.text.primary }]}
                  >
                    {supersetSourceExercise.exercise.name}
                  </Text>
                </View>

                <LiquidGlassButton
                  variant="circle"
                  size="md"
                  tone="neutral"
                  icon="xmark"
                  iconSize={15}
                  iconWeight="bold"
                  accessibilityLabel="Annulla collegamento superserie"
                  onPress={closePartnerOverlay}
                />
              </View>
            </RootSheetDragHeader>

            <Text
              style={[
                typography.caption,
                styles.partnerSubtitle,
                { color: theme.text.secondary },
              ]}
            >
              Scegli l’esercizio partner da alternare:
            </Text>

            <ScrollView
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              style={styles.partnerList}
              contentContainerStyle={styles.partnerListContent}
              showsVerticalScrollIndicator={false}
            >
              {supersetCandidates.map((candidate) => (
                <Pressable
                  key={candidate.id}
                  onPress={() => {
                    handleLinkSuperset(
                      supersetSourceExercise.id,
                      candidate.id,
                    );
                    setSupersetSourceExerciseId(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Collega con ${candidate.exercise.name}`}
                  style={({ pressed }) => [
                    styles.partnerRow,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <View style={styles.partnerRowText}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.body,
                        styles.partnerName,
                        { color: theme.text.primary },
                      ]}
                    >
                      {candidate.exercise.name}
                    </Text>
                    <Text
                      style={[
                        typography.caption,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {getMuscleLabel(candidate.exercise.primaryMuscle)}
                    </Text>
                  </View>
                  <AppSymbol
                    name="link"
                    size={16}
                    color={theme.accent.rest}
                    weight="semibold"
                  />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </RootSheetPortal>

      {/* Set Type Picker Sheet (identical to Active Session) */}
      <SetTypeSheet
        visible={setTypeSheetTarget !== null}
        exerciseName={setTypeSheetTarget?.exerciseName ?? ''}
        currentSetType={setTypeSheetTarget?.currentSetType ?? 'N'}
        canAddDropSet={canAddLinkedSetInSheet}
        canAddMyoRep={canAddLinkedSetInSheet}
        onSelectSetType={(nextType) => {
          if (setTypeSheetTarget) {
            handleUpdateSet(
              setTypeSheetTarget.exerciseId,
              setTypeSheetTarget.setId,
              {
                setType: nextType,
                ...(nextType !== 'D' && nextType !== 'M'
                  ? { parentSetId: null }
                  : {}),
              },
            );
          }
          setSetTypeSheetTarget(null);
        }}
        onAddDropSet={() => {
          if (setTypeSheetTarget) {
            handleInsertLinkedSet(
              setTypeSheetTarget.exerciseId,
              setTypeSheetTarget.setId,
              'D',
            );
          }
          setSetTypeSheetTarget(null);
        }}
        onAddMyoRep={() => {
          if (setTypeSheetTarget) {
            handleInsertLinkedSet(
              setTypeSheetTarget.exerciseId,
              setTypeSheetTarget.setId,
              'M',
            );
          }
          setSetTypeSheetTarget(null);
        }}
        onClose={() => setSetTypeSheetTarget(null)}
      />

      {/* Exercise Note Scope Picker Sheet (pinned + template only, no session scope) */}
      <NoteTypeSheet
        visible={noteTypeSheetTarget !== null}
        exerciseName={noteTypeSheetTarget?.exerciseName ?? ''}
        currentScope={noteTypeSheetTarget?.currentScope ?? 'template'}
        canUseTemplateScope={true}
        allowSessionScope={false}
        onSelectScope={handleSelectNoteScope}
        onClose={() => {
          noteTypeSelectCallbackRef.current = null;
          setNoteTypeSheetTarget(null);
        }}
      />

      {/* Quick Create Folder Overlay */}
      <FolderEditorOverlay
        visible={folderOverlayVisible}
        mode="create"
        onCancel={() => setFolderOverlayVisible(false)}
        onSubmit={handleCreateQuickFolder}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  contentStage: {
    flex: 1,
    position: 'relative',
  },
  stageLayer: {
    flex: 1,
  },
  reorderOverlayLayer: {
    ...StyleSheet.absoluteFill,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.sm + 2,
  },
  headerTitleBlock: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  reorderHeaderTitleBlock: {
    flex: 1,
    gap: 2,
  },
  saveButton: {
    minHeight: touchTargets.min,
    minWidth: 74,
    borderRadius: radii.pill,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonLabel: {
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  formStack: {
    gap: spacing.sm + 2,
  },
  fieldGroup: {
    gap: 4,
  },
  inputBox: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  folderSelectorRow: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  folderSelectorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  notesBox: {
    minHeight: 68,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  exercisesSection: {
    gap: spacing.sm + 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  reorderTriggerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
  },
  emptyExercisesBox: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  emptyExercisesIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyExercisesTitle: {
    fontWeight: '600',
  },
  emptyExercisesHint: {
    textAlign: 'center',
    maxWidth: 300,
  },
  groupsStack: {
    gap: spacing.sm + 2,
  },
  singleWrap: {
    width: '100%',
  },
  supersetGroupRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.xs + 2,
  },
  supersetRail: {
    width: 3,
    borderRadius: 2,
    marginVertical: spacing.sm,
  },
  supersetCardsCol: {
    flex: 1,
    gap: spacing.sm,
  },
  addExercisesButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
    marginTop: 2,
  },
  addExercisesLabel: {
    fontWeight: '700',
  },
  partnerSheetInner: {
    width: '100%',
  },
  partnerDragHeader: {
    minHeight: 72,
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  partnerGrabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  partnerGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  partnerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  partnerTitleWrap: {
    flex: 1,
    gap: 2,
  },
  partnerSubtitle: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  partnerList: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 300,
  },
  partnerListContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  partnerRow: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  partnerRowText: {
    flex: 1,
    gap: 2,
  },
  partnerName: {
    fontWeight: '600',
  },
});
