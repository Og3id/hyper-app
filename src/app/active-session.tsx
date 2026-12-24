import * as Haptics from 'expo-haptics';
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from 'expo-keep-awake';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type KeyboardEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExerciseSessionCard } from '@/components/session/ExerciseSessionCard';
import { NoteTypeSheet } from '@/components/session/NoteTypeSheet';
import {
  SessionKeyboardAccessory,
  type BlurFieldTarget,
  type FocusedSessionInput,
  type SessionInputField,
  type ToolbarDraftSync,
} from '@/components/session/SessionKeyboardAccessory';
import { SessionSummaryModal } from '@/components/session/SessionSummaryModal';
import { SetTypeSheet } from '@/components/session/SetTypeSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import type { WheelPickerOption } from '@/components/ui/IOSWheelPicker';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { LiquidGlassTimerDock } from '@/components/ui/LiquidGlassTimerDock';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
  PickerDrawer,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { ExerciseNoteScope } from '@/domain/exerciseNotes';
import { resolveMesocycleWeekState } from '@/domain/mesocycle';
import { computeExerciseProgressionHint } from '@/domain/mesocycleProgression';
import {
  applyDraftChangeTransition,
  applyFocusTransition,
  resolveSessionScrollBottomPadding,
} from '@/domain/sessionKeyboard';
import {
  moveArrayItem,
  normalizeReorderedExercises,
} from '@/domain/sessionReorder';
import {
  RIR_QUICK_OPTIONS,
  computeSupersetBadgeMap,
  formatRestDurationCompact,
} from '@/domain/sessionTools';
import { formatWeight, resolveExerciseWeightUnit } from '@/domain/units';
import {
  useActiveSessionStore,
  type DeletedSetUndoSnapshot,
} from '@/store/activeSessionStore';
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
import { getMuscleLabel } from '@/types/domain';

const ACTIVE_SESSION_KEEP_AWAKE_TAG = 'hyper-active-session';

const REST_PRESET_SECONDS: readonly number[] = [
  0, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300,
];

function formatElapsedMs(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildRestPickerOptions(currentRestSec: number): WheelPickerOption<number>[] {
  const unique = Array.from(
    new Set([...REST_PRESET_SECONDS, Math.max(0, Math.round(currentRestSec))]),
  ).sort((a, b) => a - b);

  return unique.map((sec) => ({
    value: sec,
    label: sec === 0 ? 'Disattivato (Off)' : formatRestDurationCompact(sec),
  }));
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

const UNDO_BANNER_AUTO_DISMISS_MS = 3000;
const UNDO_BANNER_ENTER_TRANSLATE_Y = 64;
const UNDO_BANNER_EXIT_TRANSLATE_Y = 120;
const UNDO_BANNER_EXIT_DURATION_MS = 220;

interface UndoDeleteSetBannerProps {
  readonly snapshot: DeletedSetUndoSnapshot | null;
  readonly hidden: boolean;
  readonly bottomOffset: number;
  readonly onUndo: (snapshot: DeletedSetUndoSnapshot) => void;
  readonly onDismissed: (snapshot: DeletedSetUndoSnapshot) => void;
}

function UndoDeleteSetBanner({
  snapshot,
  hidden,
  bottomOffset,
  onUndo,
  onDismissed,
}: UndoDeleteSetBannerProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();

  const [renderedSnapshot, setRenderedSnapshot] =
    useState<DeletedSetUndoSnapshot | null>(null);

  const reduceMotionRef = useRef(reduceMotion);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animTokenRef = useRef(0);
  const isExitingRef = useRef(false);
  const activeSnapshotRef = useRef<DeletedSetUndoSnapshot | null>(null);

  const translateY = useSharedValue(UNDO_BANNER_EXIT_TRANSLATE_Y);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.94);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const finishExit = (expectedToken: number) => {
    if (animTokenRef.current !== expectedToken) {
      return;
    }
    isExitingRef.current = false;
    const finishedSnapshot = activeSnapshotRef.current;
    activeSnapshotRef.current = null;
    setRenderedSnapshot(null);
    if (finishedSnapshot) {
      onDismissed(finishedSnapshot);
    }
  };

  const startExit = (expectedToken: number) => {
    if (animTokenRef.current !== expectedToken || isExitingRef.current) {
      return;
    }
    clearTimer();
    isExitingRef.current = true;

    if (reduceMotionRef.current) {
      translateY.value = UNDO_BANNER_EXIT_TRANSLATE_Y;
      opacity.value = 0;
      scale.value = 0.96;
      finishExit(expectedToken);
      return;
    }

    opacity.value = withTiming(0, {
      duration: 200,
      easing: Easing.in(Easing.quad),
    });
    scale.value = withTiming(0.96, {
      duration: UNDO_BANNER_EXIT_DURATION_MS,
      easing: Easing.in(Easing.cubic),
    });
    translateY.value = withTiming(
      UNDO_BANNER_EXIT_TRANSLATE_Y,
      {
        duration: UNDO_BANNER_EXIT_DURATION_MS,
        easing: Easing.in(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          runOnJS(finishExit)(expectedToken);
        }
      },
    );
  };

  useEffect(() => {
    if (hidden || !snapshot) {
      if (activeSnapshotRef.current !== null && !isExitingRef.current) {
        startExit(animTokenRef.current);
      }
      return;
    }

    clearTimer();
    animTokenRef.current += 1;
    const token = animTokenRef.current;
    isExitingRef.current = false;
    activeSnapshotRef.current = snapshot;
    setRenderedSnapshot(snapshot);

    cancelAnimation(translateY);
    cancelAnimation(opacity);
    cancelAnimation(scale);

    if (reduceMotionRef.current) {
      translateY.value = 0;
      opacity.value = 1;
      scale.value = 1;
    } else {
      translateY.value = UNDO_BANNER_ENTER_TRANSLATE_Y;
      opacity.value = 0;
      scale.value = 0.94;

      translateY.value = withSpring(0, {
        damping: 18,
        stiffness: 240,
        mass: 0.85,
      });
      scale.value = withSpring(1, {
        damping: 18,
        stiffness: 240,
        mass: 0.85,
      });
      opacity.value = withTiming(1, { duration: 150 });
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      startExit(token);
    }, UNDO_BANNER_AUTO_DISMISS_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, hidden]);

  useEffect(() => {
    return () => {
      clearTimer();
      animTokenRef.current += 1;
      cancelAnimation(translateY);
      cancelAnimation(opacity);
      cancelAnimation(scale);
    };
  }, [translateY, opacity, scale]);

  const handlePressUndo = () => {
    const target = activeSnapshotRef.current;
    if (!target || isExitingRef.current) {
      return;
    }
    triggerLightHaptic();
    onUndo(target);
    startExit(animTokenRef.current);
  };

  const handlePressDismiss = () => {
    startExit(animTokenRef.current);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  if (!renderedSnapshot) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.undoToastWrap, { bottom: bottomOffset }, animatedStyle]}
    >
      <View
        style={[
          styles.undoToastCard,
          {
            backgroundColor: theme.overlay.sheetSurface,
            borderColor: theme.overlay.sheetBorder,
          },
        ]}
      >
        <Pressable
          onPress={handlePressDismiss}
          accessibilityRole="button"
          accessibilityLabel={`Serie eliminata da ${renderedSnapshot.exerciseName}. Tocca per chiudere`}
          style={styles.undoToastInfo}
        >
          <AppSymbol
            name="trash"
            size={15}
            color={theme.accent.danger}
            weight="semibold"
          />
          <View style={styles.undoToastTextCol}>
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.undoToastTitle,
                { color: theme.text.primary },
              ]}
            >
              Serie eliminata
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.micro, { color: theme.text.secondary }]}
            >
              {renderedSnapshot.exerciseName}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={handlePressUndo}
          accessibilityRole="button"
          accessibilityLabel="Annulla eliminazione serie"
          style={({ pressed }) => [
            styles.undoButton,
            {
              backgroundColor: theme.button.primaryBg,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              styles.undoButtonText,
              { color: theme.button.primaryText },
            ]}
          >
            Annulla
          </Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

export default function ActiveSessionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();

  const session = useActiveSessionStore((state) => state.session);
  const clock = useActiveSessionStore((state) => state.clock);
  const metrics = useActiveSessionStore((state) => state.metrics);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const globalDistanceUnit = useActiveSessionStore(
    (state) => state.globalDistanceUnit,
  );
  const userBodyWeightKg = useActiveSessionStore(
    (state) => state.userBodyWeightKg,
  );
  const keepAwakeEnabled = useSettingsStore(
    (state) => state.settings.keep_awake_enabled,
  );
  const lastFinishedSummary = useActiveSessionStore(
    (state) => state.lastFinishedSummary,
  );
  const lastFinishedRoutineDiff = useActiveSessionStore(
    (state) => state.lastFinishedRoutineDiff,
  );
  const lastFinishedRoutineName = useActiveSessionStore(
    (state) => state.lastFinishedRoutineName,
  );

  const setSessionScreenOpen = useActiveSessionStore(
    (state) => state.setSessionScreenOpen,
  );
  const removeExercise = useActiveSessionStore((state) => state.removeExercise);
  const reorderExercises = useActiveSessionStore(
    (state) => state.reorderExercises,
  );
  const toggleExerciseSkipped = useActiveSessionStore(
    (state) => state.toggleExerciseSkipped,
  );
  const updateExerciseScopedNotes = useActiveSessionStore(
    (state) => state.updateExerciseScopedNotes,
  );
  const refreshPreviousSessionNotesAsync = useActiveSessionStore(
    (state) => state.refreshPreviousSessionNotesAsync,
  );
  const updateExerciseRestSec = useActiveSessionStore(
    (state) => state.updateExerciseRestSec,
  );
  const linkSuperset = useActiveSessionStore((state) => state.linkSuperset);
  const unlinkSuperset = useActiveSessionStore((state) => state.unlinkSuperset);
  const addSet = useActiveSessionStore((state) => state.addSet);
  const addDropSetChild = useActiveSessionStore(
    (state) => state.addDropSetChild,
  );
  const addMyoRepSet = useActiveSessionStore((state) => state.addMyoRepSet);
  const deleteSet = useActiveSessionStore((state) => state.deleteSet);
  const restoreSet = useActiveSessionStore((state) => state.restoreSet);
  const updateSetFields = useActiveSessionStore(
    (state) => state.updateSetFields,
  );
  const toggleSetCompleted = useActiveSessionStore(
    (state) => state.toggleSetCompleted,
  );
  const finishActiveSession = useActiveSessionStore(
    (state) => state.finishActiveSession,
  );
  const saveCompletedSessionNotes = useActiveSessionStore(
    (state) => state.saveCompletedSessionNotes,
  );
  const clearLastFinishedSummary = useActiveSessionStore(
    (state) => state.clearLastFinishedSummary,
  );
  const discardActiveSession = useActiveSessionStore(
    (state) => state.discardActiveSession,
  );
  const deloadAppliedSessionId = useActiveSessionStore(
    (state) => state.deloadAppliedSessionId,
  );
  const applyDeloadToActiveSession = useActiveSessionStore(
    (state) => state.applyDeloadToActiveSession,
  );
  const activeMesocycle = useMesocycleStore((state) => state.activeMesocycle);
  const mesocycleHydrated = useMesocycleStore((state) => state.isHydrated);
  const loadMesocycles = useMesocycleStore((state) => state.loadMesocycles);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [focusedInput, setFocusedInput] = useState<FocusedSessionInput | null>(
    null,
  );
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [toolbarSync, setToolbarSync] = useState<ToolbarDraftSync | null>(null);
  const [restPickerExerciseId, setRestPickerExerciseId] = useState<
    string | null
  >(null);
  const [supersetSourceExerciseId, setSupersetSourceExerciseId] = useState<
    string | null
  >(null);
  const [setTypeSheetTarget, setSetTypeSheetTarget] = useState<{
    readonly sessionExerciseId: string;
    readonly setId: string;
  } | null>(null);
  const [noteTypeSheetTarget, setNoteTypeSheetTarget] = useState<{
    readonly sessionExerciseId: string;
    readonly noteId: string;
    readonly currentScope: ExerciseNoteScope;
  } | null>(null);
  const noteTypeSelectCallbackRef = useRef<
    ((nextScope: ExerciseNoteScope) => void) | null
  >(null);
  const [undoDeleteSnapshot, setUndoDeleteSnapshot] =
    useState<DeletedSetUndoSnapshot | null>(null);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [reorderDraftIds, setReorderDraftIds] = useState<
    readonly string[] | null
  >(null);
  const [finishConfirmState, setFinishConfirmState] = useState<{
    readonly completedCount: number;
    readonly incompleteCount: number;
  } | null>(null);

  const replaceNavLockRef = useRef(0);

  const partnerTranslateY = useSharedValue(0);

  useEffect(() => {
    partnerTranslateY.value = 0;
  }, [supersetSourceExerciseId, partnerTranslateY]);

  const closePartnerOverlay = () => {
    triggerLightHaptic();
    setSupersetSourceExerciseId(null);
  };

  const partnerPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      partnerTranslateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(closePartnerOverlay)();
      } else {
        partnerTranslateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        partnerTranslateY.value = withTiming(0, { duration: 180 });
      }
    });

  const partnerDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: partnerTranslateY.value }],
  }));

  const confirmTranslateY = useSharedValue(0);

  const closeFinishConfirm = () => {
    triggerLightHaptic();
    setFinishConfirmState(null);
  };

  const confirmPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      confirmTranslateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(closeFinishConfirm)();
      } else {
        confirmTranslateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        confirmTranslateY.value = withTiming(0, { duration: 180 });
      }
    });

  useEffect(() => {
    confirmTranslateY.value = 0;
  }, [finishConfirmState, confirmTranslateY]);

  const confirmDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: confirmTranslateY.value }],
  }));

  const syncSeqRef = useRef(0);
  const focusTokenCounterRef = useRef(0);
  const activeFocusedInputRef = useRef<FocusedSessionInput | null>(null);
  const hasExitedRef = useRef(false);

  const clearFocusedInputNow = () => {
    activeFocusedInputRef.current = null;
    setFocusedInput(null);
  };

  useEffect(() => {
    const applyKeyboardShown = (event: KeyboardEvent) => {
      const nextHeight = Math.max(
        0,
        Math.round(event.endCoordinates?.height ?? 0),
      );
      setKeyboardVisible(true);
      setKeyboardHeight(nextHeight);
    };

    const handleFrameChange = (event: KeyboardEvent) => {
      const endCoordinates = event.endCoordinates;
      const nextHeight = Math.max(
        0,
        Math.round(endCoordinates?.height ?? 0),
      );
      const windowHeight = Dimensions.get('window').height;
      const isOffscreen =
        typeof endCoordinates?.screenY === 'number' &&
        endCoordinates.screenY >= windowHeight - 1;

      if (isOffscreen || nextHeight <= 0) {
        setKeyboardHeight(0);
        setKeyboardVisible(false);
        return;
      }

      setKeyboardHeight(nextHeight);
      setKeyboardVisible(true);
    };

    const handleWillHide = () => {
      // Drop height immediately so the toolbar hides in sync with the keyboard,
      // while keeping focusedInput alive until keyboardDidHide so RIR/Dischi taps never race.
      setKeyboardHeight(0);
      setKeyboardVisible(false);
    };

    const handleDidHide = () => {
      setKeyboardHeight(0);
      setKeyboardVisible(false);
      activeFocusedInputRef.current = null;
      setFocusedInput(null);
    };

    if (Platform.OS === 'ios') {
      const willShowSub = Keyboard.addListener(
        'keyboardWillShow',
        applyKeyboardShown,
      );
      const willChangeFrameSub = Keyboard.addListener(
        'keyboardWillChangeFrame',
        handleFrameChange,
      );
      const didShowSub = Keyboard.addListener(
        'keyboardDidShow',
        applyKeyboardShown,
      );
      const willHideSub = Keyboard.addListener(
        'keyboardWillHide',
        handleWillHide,
      );
      const didHideSub = Keyboard.addListener('keyboardDidHide', handleDidHide);

      return () => {
        willShowSub.remove();
        willChangeFrameSub.remove();
        didShowSub.remove();
        willHideSub.remove();
        didHideSub.remove();
      };
    }

    const didShowSub = Keyboard.addListener(
      'keyboardDidShow',
      applyKeyboardShown,
    );
    const didHideSub = Keyboard.addListener('keyboardDidHide', handleDidHide);

    return () => {
      didShowSub.remove();
      didHideSub.remove();
    };
  }, []);

  const exitSessionScreen = useCallback(() => {
    if (hasExitedRef.current) {
      return;
    }
    hasExitedRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      setSessionScreenOpen(true);
      return () => {
        setSessionScreenOpen(false);
      };
    }, [setSessionScreenOpen]),
  );

  useEffect(() => {
    if (!keepAwakeEnabled || !session || Platform.OS === 'web') {
      deactivateKeepAwake(ACTIVE_SESSION_KEEP_AWAKE_TAG).catch(() => {});
      return;
    }

    activateKeepAwakeAsync(ACTIVE_SESSION_KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(ACTIVE_SESSION_KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwakeEnabled, session]);

  useEffect(() => {
    if (!mesocycleHydrated) {
      loadMesocycles();
    }
  }, [mesocycleHydrated, loadMesocycles]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      clearInterval(interval);
    };
  }, [session]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const needsAsyncNotesBackfill = session.exercises.some(
      (ex) => ex.previousSessionNotes === undefined,
    );
    if (needsAsyncNotesBackfill) {
      refreshPreviousSessionNotesAsync().catch(() => {});
    }
  }, [session, refreshPreviousSessionNotesAsync]);

  useEffect(() => {
    if (!session && !lastFinishedSummary) {
      exitSessionScreen();
    }
  }, [session, lastFinishedSummary, exitSessionScreen]);

  const handleMinimize = () => {
    Keyboard.dismiss();
    exitSessionScreen();
  };

  const handleOpenPicker = () => {
    Keyboard.dismiss();
    triggerLightHaptic();
    router.push('/exercise-picker-modal');
  };

  const handleEnterReorderMode = () => {
    if (!session || session.exercises.length < 2) {
      return;
    }
    Keyboard.dismiss();
    clearFocusedInputNow();
    setRestPickerExerciseId(null);
    setSupersetSourceExerciseId(null);
    setSetTypeSheetTarget(null);
    setNoteTypeSheetTarget(null);
    setFinishConfirmState(null);
    setReorderDraftIds(session.exercises.map((ex) => ex.id));
    triggerLightHaptic();
    setIsReorderMode(true);
  };

  const handleMoveExerciseInline = (
    exerciseId: string,
    direction: 'up' | 'down',
  ) => {
    setReorderDraftIds((prev) => {
      const base =
        prev ?? (session ? session.exercises.map((ex) => ex.id) : []);
      const fromIndex = base.indexOf(exerciseId);
      if (fromIndex < 0) {
        return base;
      }
      const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;
      if (toIndex < 0 || toIndex >= base.length) {
        return base;
      }
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      return moveArrayItem(base, fromIndex, toIndex);
    });
  };

  const handleFinishReorderMode = () => {
    triggerLightHaptic();
    if (reorderDraftIds && reorderDraftIds.length > 0) {
      reorderExercises(reorderDraftIds);
    }
    setReorderDraftIds(null);
    setIsReorderMode(false);
  };

  const handleReplaceExercise = (sessionExerciseId: string) => {
    const now = Date.now();
    if (now - replaceNavLockRef.current < 650) {
      return;
    }
    replaceNavLockRef.current = now;
    Keyboard.dismiss();
    clearFocusedInputNow();
    triggerLightHaptic();
    router.push({
      pathname: '/exercise-picker-modal',
      params: {
        mode: 'replace',
        sessionExerciseId,
      },
    });
  };

  const handleOpenExerciseDetail = (exerciseId: string) => {
    Keyboard.dismiss();
    router.push({
      pathname: '/exercise-detail-modal',
      params: { id: exerciseId },
    });
  };

  const handleOpenPlateCalculator = (
    sessionExerciseId: string,
    setId?: string,
  ) => {
    Keyboard.dismiss();
    router.push({
      pathname: '/plate-calculator-modal',
      params: setId ? { sessionExerciseId, setId } : { sessionExerciseId },
    });
  };

  const handleOpenRirPicker = (sessionExerciseId: string, setId: string) => {
    Keyboard.dismiss();
    const options = [
      ...RIR_QUICK_OPTIONS.map((o) =>
        o.value === null ? 'Rimuovi RIR' : `RIR ${o.label}`,
      ),
      'Annulla',
    ];
    const cancelButtonIndex = options.length - 1;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: 'Ripetizioni in Riserva (RIR)',
          options,
          cancelButtonIndex,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < RIR_QUICK_OPTIONS.length) {
            updateSetFields(sessionExerciseId, setId, {
              rir: RIR_QUICK_OPTIONS[buttonIndex].value,
            });
          }
        },
      );
      return;
    }

    Alert.alert('Ripetizioni in Riserva (RIR)', undefined, [
      ...RIR_QUICK_OPTIONS.map((o) => ({
        text: o.value === null ? 'Rimuovi RIR' : `RIR ${o.label}`,
        onPress: () =>
          updateSetFields(sessionExerciseId, setId, { rir: o.value }),
      })),
      { text: 'Annulla', style: 'cancel' as const },
    ]);
  };

  const handleOpenWarmupGenerator = (sessionExerciseId: string) => {
    Keyboard.dismiss();
    router.push({
      pathname: '/warmup-generator-modal',
      params: { sessionExerciseId },
    });
  };

  const handleOpenRestPicker = (sessionExerciseId: string) => {
    Keyboard.dismiss();
    setRestPickerExerciseId(sessionExerciseId);
  };

  const handleOpenSetTypeSheet = (
    sessionExerciseId: string,
    setId: string,
  ) => {
    Keyboard.dismiss();
    setSetTypeSheetTarget({ sessionExerciseId, setId });
  };

  const handleOpenNoteTypeSheet = (
    sessionExerciseId: string,
    noteId: string,
    currentScope: ExerciseNoteScope,
    onSelectScope: (nextScope: ExerciseNoteScope) => void,
  ) => {
    Keyboard.dismiss();
    noteTypeSelectCallbackRef.current = onSelectScope;
    setNoteTypeSheetTarget({ sessionExerciseId, noteId, currentScope });
  };

  const handleSelectNoteScope = (nextScope: ExerciseNoteScope) => {
    const callback = noteTypeSelectCallbackRef.current;
    noteTypeSelectCallbackRef.current = null;
    setNoteTypeSheetTarget(null);
    callback?.(nextScope);
  };

  const handleDeleteSet = (
    sessionExerciseId: string,
    setId: string,
    options?: { readonly skipUndoToast?: boolean },
  ) => {
    const deleted = deleteSet(sessionExerciseId, setId);
    if (!deleted || options?.skipUndoToast) {
      return;
    }

    setUndoDeleteSnapshot(deleted);
  };

  const handleUndoDeleteSet = (snapshot: DeletedSetUndoSnapshot) => {
    restoreSet(snapshot);
    setUndoDeleteSnapshot((prev) => (prev === snapshot ? null : prev));
  };

  const handleUndoBannerDismissed = (snapshot: DeletedSetUndoSnapshot) => {
    setUndoDeleteSnapshot((prev) => (prev === snapshot ? null : prev));
  };

  const handleRequestLinkSuperset = (sourceExerciseId: string) => {
    if (!session) {
      return;
    }
    Keyboard.dismiss();
    const candidates = session.exercises.filter(
      (ex) => ex.id !== sourceExerciseId,
    );
    if (candidates.length === 0) {
      return;
    }
    if (candidates.length === 1) {
      linkSuperset(sourceExerciseId, candidates[0].id);
      return;
    }
    setSupersetSourceExerciseId(sourceExerciseId);
  };

  const handleFocusInput = (
    input: Omit<FocusedSessionInput, 'focusToken'>,
  ): number => {
    focusTokenCounterRef.current += 1;
    const nextToken = focusTokenCounterRef.current;
    const nextState = applyFocusTransition(input, nextToken);
    activeFocusedInputRef.current = nextState;
    setFocusedInput(nextState);
    return nextToken;
  };

  const handleBlurInput = (_target: BlurFieldTarget) => {
    // Do not clear focusedInput on TextInput blur: switching KG <-> RIP or across sets
    // must never wipe active focus. Focus is cleared deterministically on keyboardDidHide
    // or when focusing a non-set input (e.g. exercise notes).
  };

  const handleDraftChange = (
    setId: string,
    field: SessionInputField,
    text: string,
  ) => {
    const nextState = applyDraftChangeTransition(
      activeFocusedInputRef.current,
      { setId, field, text },
    );
    activeFocusedInputRef.current = nextState;
    setFocusedInput((prev) =>
      applyDraftChangeTransition(prev, { setId, field, text }),
    );
  };

  const handleSyncDraft = (
    setId: string,
    field: SessionInputField,
    text: string,
  ) => {
    syncSeqRef.current += 1;
    setToolbarSync({
      seq: syncSeqRef.current,
      setId,
      field,
      text,
    });
    const nextState = applyDraftChangeTransition(
      activeFocusedInputRef.current,
      { setId, field, text },
    );
    activeFocusedInputRef.current = nextState;
    setFocusedInput((prev) =>
      applyDraftChangeTransition(prev, { setId, field, text }),
    );
  };

  const handleDiscard = () => {
    Keyboard.dismiss();
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {},
      );
    }
    Alert.alert(
      'Scarta allenamento',
      'Tutti i dati di questa sessione attiva andranno persi. Sei sicuro?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Scarta',
          style: 'destructive',
          onPress: () => {
            discardActiveSession();
            exitSessionScreen();
          },
        },
      ],
    );
  };

  const handleFinishPress = () => {
    if (!session) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic();

    let completedCount = 0;
    let incompleteCount = 0;

    for (const ex of session.exercises) {
      if (ex.isSkipped) {
        continue;
      }
      for (const s of ex.sets) {
        if (s.isCompleted) {
          completedCount += 1;
        } else {
          incompleteCount += 1;
        }
      }
    }

    setFinishConfirmState({ completedCount, incompleteCount });
  };

  const handleConfirmFinishAndSave = () => {
    if (!finishConfirmState || finishConfirmState.completedCount === 0) {
      return;
    }
    const removeIncompleteSets = finishConfirmState.incompleteCount > 0;
    setFinishConfirmState(null);
    finishActiveSession({ removeIncompleteSets });
  };

  const handleConfirmDiscardFromFinish = () => {
    setFinishConfirmState(null);
    discardActiveSession();
    exitSessionScreen();
  };

  const handleCloseSummary = (finalNotes?: string | null) => {
    if (lastFinishedSummary && finalNotes !== undefined) {
      saveCompletedSessionNotes(lastFinishedSummary.id, finalNotes);
    }
    clearLastFinishedSummary();
    exitSessionScreen();
  };

  const handleSaveSessionAsRoutine = (summary: {
    readonly id: string;
    readonly title: string;
    readonly endedAtMs: number;
  }): boolean => {
    try {
      const date = new Date(summary.endedAtMs);
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const defaultName =
        summary.title.trim().toLowerCase() === 'allenamento libero'
          ? `Seduta ${day}/${month}`
          : summary.title.trim() || `Seduta ${day}/${month}`;

      const created = useRoutineStore
        .getState()
        .createRoutineFromSession(summary.id, defaultName, null);

      useUiPreviewStore.getState().showToast({
        title: 'Seduta creata',
        subtitle: created.name,
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });
      return true;
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile salvare questa sessione come seduta.';
      Alert.alert('Errore salvataggio seduta', msg);
      return false;
    }
  };

  const handleUpdateRoutineFromSession = (
    summary: {
      readonly id: string;
      readonly templateDayId?: string | null;
    },
    mode: 'targets_only' | 'full',
  ): boolean => {
    if (!summary.templateDayId) {
      return false;
    }
    try {
      const updated = useRoutineStore
        .getState()
        .updateRoutineFromSession(summary.templateDayId, summary.id, mode);

      useUiPreviewStore.getState().showToast({
        title: 'Seduta aggiornata',
        subtitle:
          mode === 'targets_only'
            ? `${updated.name} · Carichi e ripetizioni`
            : `${updated.name} · Struttura e target`,
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });
      return true;
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile aggiornare la seduta originale.';
      Alert.alert('Errore aggiornamento seduta', msg);
      return false;
    }
  };

  const elapsedMs = session ? Math.max(0, nowMs - session.startedAtMs) : 0;
  const dockBottomInset = Math.max(insets.bottom, spacing.md);
  const scrollBottomPadding = dockBottomInset + 168;

  const displayedExercises = (() => {
    if (!session) {
      return [];
    }
    if (!isReorderMode || !reorderDraftIds) {
      return session.exercises;
    }
    const byId = new Map(session.exercises.map((ex) => [ex.id, ex]));
    const ordered: (typeof session.exercises)[number][] = [];
    const seen = new Set<string>();
    for (const id of reorderDraftIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        seen.add(id);
        ordered.push(found);
      }
    }
    for (const ex of session.exercises) {
      if (!seen.has(ex.id)) {
        ordered.push(ex);
      }
    }
    return ordered;
  })();

  const supersetBadges = (() => {
    if (!session) {
      return {};
    }
    if (isReorderMode && reorderDraftIds) {
      const normalized = normalizeReorderedExercises(
        session.exercises.map((ex) => ({
          id: ex.id,
          supersetGroupId: ex.supersetGroupId,
        })),
        reorderDraftIds,
      );
      return computeSupersetBadgeMap(normalized.entries);
    }
    return computeSupersetBadgeMap(session.exercises);
  })();
  const totalExercises = session?.exercises.length ?? 0;
  const activeMesocycleWeekState = activeMesocycle
    ? resolveMesocycleWeekState(activeMesocycle)
    : null;
  const isDeloadApplied =
    session !== null && deloadAppliedSessionId === session.id;

  const handleApplyDeload = () => {
    if (!activeMesocycleWeekState || isDeloadApplied) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic();
    applyDeloadToActiveSession(
      activeMesocycleWeekState.loadModifier,
      activeMesocycleWeekState.setDelta,
    );
  };

  const restPickerExercise =
    session && restPickerExerciseId
      ? session.exercises.find((e) => e.id === restPickerExerciseId)
      : undefined;

  const supersetSourceExercise =
    session && supersetSourceExerciseId
      ? session.exercises.find((e) => e.id === supersetSourceExerciseId)
      : undefined;

  const supersetPartnerCandidates =
    session && supersetSourceExercise
      ? session.exercises.filter((e) => e.id !== supersetSourceExercise.id)
      : [];

  const setTypeSheetExercise =
    session && setTypeSheetTarget
      ? session.exercises.find(
          (e) => e.id === setTypeSheetTarget.sessionExerciseId,
        )
      : undefined;

  const setTypeSheetSet =
    setTypeSheetExercise && setTypeSheetTarget
      ? setTypeSheetExercise.sets.find(
          (s) => s.id === setTypeSheetTarget.setId,
        )
      : undefined;

  const setTypeSheetIsResistance =
    setTypeSheetExercise !== undefined &&
    setTypeSheetExercise.exercise.trackingMode !== 'cardio' &&
    setTypeSheetExercise.exercise.trackingMode !== 'timed';

  const setTypeSheetCanAddDrop =
    setTypeSheetIsResistance &&
    setTypeSheetSet !== undefined &&
    (setTypeSheetSet.setType === 'N' ||
      setTypeSheetSet.setType === 'F' ||
      setTypeSheetSet.setType === 'D');

  const noteTypeSheetExercise =
    session && noteTypeSheetTarget
      ? session.exercises.find(
          (e) => e.id === noteTypeSheetTarget.sessionExerciseId,
        )
      : undefined;

  const noteTypeSheetCanUseTemplate =
    session !== null &&
    session.templateDayId !== null &&
    Boolean(noteTypeSheetExercise?.templateExerciseId);

  return (
    <ScreenBackground
      ambientState={clock.timerStatus === 'running' ? 'resting' : 'idle'}
      glowPlacement="hero"
    >
      {session ? (
        <View style={styles.flex}>
          {/* Compact Top Bar (Normal vs iOS Reorder Mode) */}
          {isReorderMode ? (
            <View
              style={[
                styles.headerBar,
                {
                  paddingTop: insets.top + spacing.sm,
                  minHeight: insets.top + spacing.sm + touchTargets.min + spacing.sm + 2,
                  borderBottomColor: theme.surface.border,
                  borderBottomWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View style={styles.reorderHeaderTitleWrap}>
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
                  {totalExercises} ESERCIZI · USA LE FRECCE PER SPOSTARE
                </Text>
              </View>

              <Pressable
                onPress={handleFinishReorderMode}
                accessibilityRole="button"
                accessibilityLabel="Fine riordino esercizi"
                style={({ pressed }) => [
                  styles.finishButton,
                  {
                    backgroundColor: theme.button.primaryBg,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.finishButtonText,
                    { color: theme.button.primaryText },
                  ]}
                >
                  Fine riordino
                </Text>
              </Pressable>
            </View>
          ) : (
            <View
              style={[
                styles.headerBar,
                {
                  paddingTop: insets.top + spacing.sm,
                  minHeight: insets.top + spacing.sm + touchTargets.min + spacing.sm + 2,
                  borderBottomColor: theme.surface.border,
                  borderBottomWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <LiquidGlassButton
                variant="circle"
                size="md"
                tone="neutral"
                icon="chevron.down"
                iconSize={17}
                iconWeight="bold"
                accessibilityLabel="Riduci sessione a pillola"
                onPress={handleMinimize}
              />

              <View style={styles.headerCenter}>
                <View style={styles.headerMetricsRow}>
                  <MonoText
                    variant="h2"
                    color={theme.text.primary}
                    style={styles.durationDigits}
                  >
                    {formatElapsedMs(elapsedMs)}
                  </MonoText>
                  <View
                    style={[
                      styles.headerDot,
                      { backgroundColor: theme.surface.borderHighlight },
                    ]}
                  />
                  <MonoText variant="caption" color={theme.text.secondary}>
                    {formatWeight(metrics.totalVolumeKg, globalWeightUnit, 0)}
                  </MonoText>
                </View>
                <Text
                  numberOfLines={1}
                  style={[typography.micro, { color: theme.text.muted }]}
                >
                  {session.title.toUpperCase()} • {metrics.workingSetsCount} SERIE
                </Text>
              </View>

              <Pressable
                onPress={handleFinishPress}
                accessibilityRole="button"
                accessibilityLabel="Termina allenamento"
                style={({ pressed }) => [
                  styles.finishButton,
                  {
                    backgroundColor: theme.button.primaryBg,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.finishButtonText,
                    { color: theme.button.primaryText },
                  ]}
                >
                  Termina
                </Text>
              </Pressable>
            </View>
          )}

          {/* Inline Exercise List (stays mounted across normal & inline reorder modes) */}
          <ScrollView
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            contentContainerStyle={[
              styles.scrollContent,
              isReorderMode && styles.scrollContentReorder,
              {
                paddingBottom: isReorderMode
                  ? Math.max(insets.bottom, spacing.xl) + spacing.lg
                  : resolveSessionScrollBottomPadding({
                      baseBottomPadding: scrollBottomPadding,
                      keyboardVisible,
                      keyboardHeight,
                    }),
              },
            ]}
            keyboardShouldPersistTaps="always"
            showsVerticalScrollIndicator={false}
          >
            {/* Compact Active Mesocycle Live Banner (visible only when a mesocycle is active) */}
            {!isReorderMode && activeMesocycle && activeMesocycleWeekState ? (
              <View
                style={[
                  styles.mesocycleBanner,
                  {
                    backgroundColor: activeMesocycleWeekState.isDeloadWeek
                      ? theme.accent.warningSoft
                      : theme.brand.soft,
                    borderColor: activeMesocycleWeekState.isDeloadWeek
                      ? theme.accent.warning
                      : theme.brand.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <View style={styles.mesocycleBannerLeft}>
                  <View style={styles.mesocycleBannerTopLine}>
                    <AppSymbol
                      name={
                        activeMesocycleWeekState.isDeloadWeek
                          ? 'arrow.down.circle.fill'
                          : 'calendar.badge.clock'
                      }
                      size={13}
                      color={
                        activeMesocycleWeekState.isDeloadWeek
                          ? theme.accent.warning
                          : theme.brand.primary
                      }
                      weight="semibold"
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        styles.mesocycleBannerName,
                        { color: theme.text.primary },
                      ]}
                    >
                      {activeMesocycle.name}
                    </Text>
                    <MonoText
                      variant="micro"
                      color={theme.text.secondary}
                      style={styles.mesocycleBannerWeek}
                    >
                      Sett. {activeMesocycleWeekState.currentWeek}/
                      {activeMesocycleWeekState.plannedWeeks}
                    </MonoText>
                  </View>

                  <View
                    style={[
                      styles.mesocycleTargetPill,
                      {
                        backgroundColor: activeMesocycleWeekState.isDeloadWeek
                          ? theme.surface.card
                          : theme.brand.primary,
                        borderColor: activeMesocycleWeekState.isDeloadWeek
                          ? theme.accent.warning
                          : theme.brand.primary,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <MonoText
                      variant="micro"
                      color={
                        activeMesocycleWeekState.isDeloadWeek
                          ? theme.accent.warning
                          : theme.brand.onPrimary
                      }
                      style={styles.mesocycleTargetPillText}
                    >
                      {activeMesocycleWeekState.isDeloadWeek
                        ? 'Deload · -15% / -1 serie'
                        : `Target RIR ${activeMesocycleWeekState.targetRir}`}
                    </MonoText>
                  </View>
                </View>

                {activeMesocycleWeekState.isDeloadWeek ? (
                  isDeloadApplied ? (
                    <View
                      style={[
                        styles.deloadAppliedBadge,
                        {
                          backgroundColor: theme.accent.positiveSoft,
                          borderColor: theme.accent.positive,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="checkmark.circle.fill"
                        size={13}
                        color={theme.accent.positive}
                        weight="semibold"
                      />
                      <Text
                        style={[
                          typography.micro,
                          styles.deloadActionText,
                          { color: theme.accent.positive },
                        ]}
                      >
                        Deload attivo
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={handleApplyDeload}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      accessibilityRole="button"
                      accessibilityLabel="Applica Deload alla sessione attiva"
                      style={({ pressed }) => [
                        styles.deloadApplyButton,
                        {
                          backgroundColor: theme.accent.warning,
                          opacity: pressed ? 0.84 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.micro,
                          styles.deloadActionText,
                          { color: '#FFFFFF' },
                        ]}
                      >
                        Applica Deload
                      </Text>
                    </Pressable>
                  )
                ) : null}
              </View>
            ) : null}

            {session.exercises.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <View style={styles.emptyInner}>
                  <View
                    style={[
                      styles.emptyIconCircle,
                      { backgroundColor: theme.surface.cardSubtle },
                    ]}
                  >
                    <AppSymbol
                      name="dumbbell.fill"
                      size={24}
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
                    Sessione pronta
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.emptySubtitle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Aggiungi uno o più esercizi dal catalogo per iniziare a
                    registrare le serie. Ogni dato viene salvato in tempo reale.
                  </Text>

                  <Pressable
                    onPress={handleOpenPicker}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi il primo esercizio"
                    style={({ pressed }) => [
                      styles.primaryAddButton,
                      {
                        backgroundColor: theme.button.primaryBg,
                        opacity: pressed ? 0.86 : 1,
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
                        styles.primaryAddLabel,
                        { color: theme.button.primaryText },
                      ]}
                    >
                      Aggiungi Esercizio
                    </Text>
                  </Pressable>
                </View>
              </SurfaceCard>
            ) : (
              displayedExercises.map((item, idx) => {
                const badge = supersetBadges[item.id];
                const isLinkedMember = badge !== undefined;
                const itemWeightUnit = resolveExerciseWeightUnit(
                  item.weightUnitOverride,
                  globalWeightUnit,
                );
                const progressionHint = activeMesocycleWeekState
                  ? computeExerciseProgressionHint({
                      weekState: activeMesocycleWeekState,
                      unit: itemWeightUnit,
                      targetRepRange: item.targetRepRange ?? null,
                      previousSets: item.previousSets,
                      trackingMode: item.exercise.trackingMode,
                    })
                  : null;

                return (
                  <Animated.View
                    key={item.id}
                    layout={
                      reduceMotion
                        ? undefined
                        : LinearTransition.duration(220).easing(
                            Easing.out(Easing.cubic),
                          )
                    }
                    style={
                      !isReorderMode && isLinkedMember
                        ? styles.supersetGroupRow
                        : undefined
                    }
                  >
                    {!isReorderMode && isLinkedMember ? (
                      <View
                        style={[
                          styles.supersetRail,
                          { backgroundColor: theme.accent.rest },
                        ]}
                      />
                    ) : null}
                    <View style={styles.supersetCardsStack}>
                      <ExerciseSessionCard
                        item={item}
                        canUseTemplateNotes={
                          session.templateDayId !== null &&
                          Boolean(item.templateExerciseId)
                        }
                        canReorder={totalExercises >= 2}
                        canLinkSuperset={totalExercises >= 2}
                        supersetBadge={badge}
                        progressionHint={progressionHint}
                        isReorderMode={isReorderMode}
                        reorderIndex={idx}
                        reorderTotal={displayedExercises.length}
                        onMoveUp={() => handleMoveExerciseInline(item.id, 'up')}
                        onMoveDown={() =>
                          handleMoveExerciseInline(item.id, 'down')
                        }
                        globalWeightUnit={globalWeightUnit}
                        globalDistanceUnit={globalDistanceUnit}
                        userBodyWeightKg={userBodyWeightKg}
                        toolbarSync={toolbarSync}
                        onFocusInput={handleFocusInput}
                        onBlurInput={handleBlurInput}
                        onFocusNoteInput={clearFocusedInputNow}
                        onDraftChange={handleDraftChange}
                        onOpenExerciseDetail={handleOpenExerciseDetail}
                        onOpenPlateCalculator={handleOpenPlateCalculator}
                        onOpenWarmupGenerator={handleOpenWarmupGenerator}
                        onOpenRestPicker={handleOpenRestPicker}
                        onOpenSetTypeSheet={(setItem) =>
                          handleOpenSetTypeSheet(item.id, setItem.id)
                        }
                        onOpenNoteTypeSheet={(
                          noteId,
                          currentScope,
                          onSelectScope,
                        ) =>
                          handleOpenNoteTypeSheet(
                            item.id,
                            noteId,
                            currentScope,
                            onSelectScope,
                          )
                        }
                        onRequestLinkSuperset={handleRequestLinkSuperset}
                        onUnlinkSuperset={unlinkSuperset}
                        onUpdateScopedNotes={(notes) =>
                          updateExerciseScopedNotes(item.id, notes)
                        }
                        onToggleSkipped={() => toggleExerciseSkipped(item.id)}
                        onEnterReorderMode={handleEnterReorderMode}
                        onReplaceExercise={() => handleReplaceExercise(item.id)}
                        onRemoveExercise={() => removeExercise(item.id)}
                        onAddSet={() => addSet(item.id)}
                        onDeleteSet={(setId, options) =>
                          handleDeleteSet(item.id, setId, options)
                        }
                        onUpdateSetFields={(setId, patch) =>
                          updateSetFields(item.id, setId, patch)
                        }
                        onToggleSetCompleted={(setId) =>
                          toggleSetCompleted(item.id, setId)
                        }
                      />
                    </View>
                  </Animated.View>
                );
              })
            )}

            {/* Footer Session Actions (hidden during inline reorder mode) */}
            {!isReorderMode ? (
              <View style={styles.footerActions}>
                {session.exercises.length > 0 ? (
                  <Pressable
                    onPress={handleOpenPicker}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi esercizio alla sessione"
                    style={({ pressed }) => [
                      styles.primaryAddButton,
                      {
                        backgroundColor: theme.button.primaryBg,
                        opacity: pressed ? 0.86 : 1,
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
                        styles.primaryAddLabel,
                        { color: theme.button.primaryText },
                      ]}
                    >
                      Aggiungi Esercizio
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={handleDiscard}
                  accessibilityRole="button"
                  accessibilityLabel="Scarta allenamento"
                  style={({ pressed }) => [
                    styles.discardButton,
                    {
                      backgroundColor: theme.accent.dangerSoft,
                      borderColor: theme.accent.danger,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="trash"
                    size={15}
                    color={theme.accent.danger}
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.body,
                      styles.discardLabel,
                      { color: theme.accent.danger },
                    ]}
                  >
                    Scarta Allenamento
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>

          {/* Discrete 3s Bottom Undo Toast for Swipe-to-Delete (animated downward exit) */}
          <UndoDeleteSetBanner
            snapshot={undoDeleteSnapshot}
            hidden={isReorderMode}
            bottomOffset={dockBottomInset + 132}
            onUndo={handleUndoDeleteSet}
            onDismissed={handleUndoBannerDismissed}
          />

          {/* Anchored UTC Liquid Glass Timer / Stopwatch Dock */}
          {!isReorderMode && !keyboardVisible ? (
            <View
              pointerEvents="box-none"
              style={[styles.dockOverlay, { bottom: dockBottomInset }]}
            >
              <LiquidGlassTimerDock />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Anchored Single Keyboard Toolbar (direct child of full-screen root, 0pt gap above iOS keyboard) */}
      <SessionKeyboardAccessory
        focusedInput={isReorderMode ? null : focusedInput}
        keyboardVisible={!isReorderMode && keyboardVisible}
        keyboardHeight={keyboardHeight}
        onSyncDraft={handleSyncDraft}
        onOpenPlateCalculator={handleOpenPlateCalculator}
        onOpenRirPicker={handleOpenRirPicker}
      />

      {/* Per-Exercise Rest Picker Drawer (IOSWheelPicker) */}
      <PickerDrawer
        visible={restPickerExercise !== undefined}
        mode="wheel"
        title="Recupero"
        subtitle={restPickerExercise?.exercise.name}
        options={buildRestPickerOptions(restPickerExercise?.restSec ?? 90)}
        selectedValue={restPickerExercise?.restSec ?? 90}
        mono
        onValueChange={(nextSec) => {
          if (restPickerExercise) {
            updateExerciseRestSec(restPickerExercise.id, nextSec);
          }
        }}
        onClose={() => setRestPickerExerciseId(null)}
      />

      {/* In-Tree Superset Partner Picker Overlay (Zero UIKit Modal/Alert Conflict) */}
      <RootSheetPortal
        visible={supersetSourceExercise !== undefined}
        onRequestClose={() => setSupersetSourceExerciseId(null)}
      >
        {supersetSourceExercise ? (
          <View
            style={styles.partnerOverlayRoot}
            pointerEvents="box-none"
            accessibilityViewIsModal
          >
            <Pressable
              style={[
                styles.partnerBackdrop,
                { backgroundColor: theme.overlay.scrim },
              ]}
              onPress={closePartnerOverlay}
              accessibilityRole="button"
              accessibilityLabel="Chiudi selettore partner superserie"
            />
            <Animated.View
              style={[styles.partnerSheetPositioner, partnerDragStyle]}
            >
              <View
                style={[
                  styles.partnerSheetSurface,
                  {
                    backgroundColor: theme.overlay.sheetSurface,
                    borderColor: theme.overlay.sheetBorder,
                    borderTopWidth: theme.surface.borderWidth,
                    borderLeftWidth: theme.surface.borderWidth,
                    borderRightWidth: theme.surface.borderWidth,
                    borderBottomWidth: 0,
                    paddingBottom: Math.max(insets.bottom, 12),
                  },
                ]}
              >
                <GestureDetector gesture={partnerPanGesture}>
                  <View
                    collapsable={false}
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
                  </View>
                </GestureDetector>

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
                {supersetPartnerCandidates.map((candidate) => (
                  <Pressable
                    key={candidate.id}
                    onPress={() => {
                      linkSuperset(supersetSourceExercise.id, candidate.id);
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
            </Animated.View>
          </View>
        ) : null}
      </RootSheetPortal>

      {/* In-Tree Set Type Sheet with Inline "?" Help */}
      <SetTypeSheet
        visible={
          setTypeSheetExercise !== undefined && setTypeSheetSet !== undefined
        }
        exerciseName={setTypeSheetExercise?.exercise.name ?? ''}
        currentSetType={setTypeSheetSet?.setType ?? 'N'}
        canAddDropSet={setTypeSheetCanAddDrop}
        canAddMyoRep={setTypeSheetIsResistance}
        onSelectSetType={(nextType) => {
          if (setTypeSheetExercise && setTypeSheetSet) {
            updateSetFields(setTypeSheetExercise.id, setTypeSheetSet.id, {
              setType: nextType,
            });
          }
          setSetTypeSheetTarget(null);
        }}
        onAddDropSet={() => {
          if (setTypeSheetExercise && setTypeSheetSet) {
            addDropSetChild(setTypeSheetExercise.id, setTypeSheetSet.id);
          }
          setSetTypeSheetTarget(null);
        }}
        onAddMyoRep={() => {
          if (setTypeSheetExercise && setTypeSheetSet) {
            addMyoRepSet(setTypeSheetExercise.id, setTypeSheetSet.id);
          }
          setSetTypeSheetTarget(null);
        }}
        onClose={() => setSetTypeSheetTarget(null)}
      />

      {/* In-Tree Opaque Note Type Selector Sheet */}
      <NoteTypeSheet
        visible={
          noteTypeSheetExercise !== undefined && noteTypeSheetTarget !== null
        }
        exerciseName={noteTypeSheetExercise?.exercise.name ?? ''}
        currentScope={noteTypeSheetTarget?.currentScope ?? 'session'}
        canUseTemplateScope={noteTypeSheetCanUseTemplate}
        onSelectScope={handleSelectNoteScope}
        onClose={() => setNoteTypeSheetTarget(null)}
      />

      {/* In-Tree Opaque Finish Confirmation Sheet (Zero Alert->Modal conflict) */}
      <RootSheetPortal
        visible={finishConfirmState !== null}
        onRequestClose={() => setFinishConfirmState(null)}
      >
        {finishConfirmState ? (
          <View
            style={styles.confirmOverlayRoot}
            pointerEvents="box-none"
            accessibilityViewIsModal
          >
            <Pressable
              style={[
                styles.partnerBackdrop,
                { backgroundColor: theme.overlay.scrim },
              ]}
              onPress={closeFinishConfirm}
              accessibilityRole="button"
              accessibilityLabel="Chiudi conferma chiusura sessione"
            />
            <Animated.View style={[styles.confirmSheetPositioner, confirmDragStyle]}>
              <View
                style={[
                  styles.confirmSheetSurface,
                  {
                    backgroundColor: theme.overlay.sheetSurface,
                    borderColor: theme.overlay.sheetBorder,
                    borderTopWidth: theme.surface.borderWidth,
                    borderLeftWidth: theme.surface.borderWidth,
                    borderRightWidth: theme.surface.borderWidth,
                    borderBottomWidth: 0,
                    paddingBottom: Math.max(insets.bottom, 12),
                  },
                ]}
              >
                <GestureDetector gesture={confirmPanGesture}>
                  <View
                    collapsable={false}
                    style={[
                      styles.confirmDragHeader,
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

                    <View style={styles.confirmHeaderRow}>
                      <View
                        style={[
                          styles.confirmIconCircle,
                          {
                            backgroundColor:
                              finishConfirmState.completedCount === 0 ||
                              finishConfirmState.incompleteCount > 0
                                ? theme.accent.warningSoft
                                : theme.accent.positiveSoft,
                          },
                        ]}
                      >
                        <AppSymbol
                          name={
                            finishConfirmState.completedCount === 0 ||
                            finishConfirmState.incompleteCount > 0
                              ? 'exclamationmark.circle.fill'
                              : 'checkmark.circle.fill'
                          }
                          size={22}
                          color={
                            finishConfirmState.completedCount === 0 ||
                            finishConfirmState.incompleteCount > 0
                              ? theme.accent.warning
                              : theme.accent.positive
                          }
                          weight="semibold"
                        />
                      </View>

                      <Text
                        style={[
                          typography.h2,
                          styles.confirmTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        {finishConfirmState.completedCount === 0
                          ? 'Nessuna serie completata'
                          : "Terminare l'allenamento?"}
                      </Text>
                    </View>
                  </View>
                </GestureDetector>

                <View style={styles.confirmBody}>

              {finishConfirmState.completedCount === 0 ? (
                <Text
                  style={[
                    typography.body,
                    styles.confirmDescription,
                    { color: theme.text.secondary },
                  ]}
                >
                  Spunta almeno una serie prima di salvare, oppure scarta questa
                  sessione.
                </Text>
              ) : (
                <>
                  <View
                    style={[
                      styles.confirmSummaryBox,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                      },
                    ]}
                  >
                    <View style={styles.confirmSummaryRow}>
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Serie completate
                      </Text>
                      <MonoText
                        variant="body"
                        color={theme.accent.positive}
                        style={styles.confirmSummaryValue}
                      >
                        {String(finishConfirmState.completedCount)}
                      </MonoText>
                    </View>

                    {finishConfirmState.incompleteCount > 0 ? (
                      <View
                        style={[
                          styles.confirmSummaryRow,
                          styles.confirmSummaryRowBorder,
                          { borderTopColor: theme.surface.border },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            { color: theme.text.secondary },
                          ]}
                        >
                          Serie non completate
                        </Text>
                        <MonoText
                          variant="body"
                          color={theme.accent.warning}
                          style={styles.confirmSummaryValue}
                        >
                          {String(finishConfirmState.incompleteCount)}
                        </MonoText>
                      </View>
                    ) : null}
                  </View>

                  <Text
                    style={[
                      typography.caption,
                      styles.confirmDescription,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {finishConfirmState.incompleteCount > 0
                      ? 'Le serie non spuntate verranno escluse dal salvataggio.'
                      : 'Tutte le serie pianificate sono completate e pronte per il salvataggio.'}
                  </Text>
                </>
              )}

              <View style={styles.confirmButtonsRow}>
                <Pressable
                  onPress={() => {
                    triggerLightHaptic();
                    setFinishConfirmState(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Continua allenamento"
                  style={({ pressed }) => [
                    styles.confirmActionButton,
                    {
                      backgroundColor: theme.button.secondaryBg,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.confirmActionText,
                      { color: theme.button.secondaryText },
                    ]}
                  >
                    Continua
                  </Text>
                </Pressable>

                {finishConfirmState.completedCount === 0 ? (
                  <Pressable
                    onPress={handleConfirmDiscardFromFinish}
                    accessibilityRole="button"
                    accessibilityLabel="Scarta allenamento"
                    style={({ pressed }) => [
                      styles.confirmActionButton,
                      {
                        backgroundColor: theme.accent.danger,
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        styles.confirmActionText,
                        { color: '#FFFFFF' },
                      ]}
                    >
                      Scarta
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={handleConfirmFinishAndSave}
                    accessibilityRole="button"
                    accessibilityLabel="Termina e salva allenamento"
                    style={({ pressed }) => [
                      styles.confirmActionButton,
                      {
                        backgroundColor: theme.button.primaryBg,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        styles.confirmActionText,
                        { color: theme.button.primaryText },
                      ]}
                    >
                      Termina e salva
                    </Text>
                  </Pressable>
                )}
              </View>
                </View>
              </View>
            </Animated.View>
          </View>
        ) : null}
      </RootSheetPortal>

      <SessionSummaryModal
        summary={lastFinishedSummary}
        weightUnit={globalWeightUnit}
        routineDiff={lastFinishedRoutineDiff}
        routineName={lastFinishedRoutineName}
        onUpdateRoutine={handleUpdateRoutineFromSession}
        onSaveAsRoutine={handleSaveSessionAsRoutine}
        onClose={handleCloseSummary}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.sm + 2,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  reorderHeaderTitleWrap: {
    flex: 1,
    gap: 2,
  },
  headerMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  durationDigits: {
    fontWeight: '700',
  },
  headerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  finishButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishButtonText: {
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  scrollContentReorder: {
    gap: spacing.sm,
  },
  mesocycleBanner: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mesocycleBannerLeft: {
    flex: 1,
    gap: 5,
  },
  mesocycleBannerTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mesocycleBannerName: {
    flexShrink: 1,
    fontWeight: '700',
  },
  mesocycleBannerWeek: {
    flexShrink: 0,
    fontWeight: '600',
  },
  mesocycleTargetPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  mesocycleTargetPillText: {
    fontWeight: '700',
  },
  deloadApplyButton: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  deloadAppliedBadge: {
    minHeight: 32,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  deloadActionText: {
    fontWeight: '700',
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
  supersetCardsStack: {
    flex: 1,
    gap: spacing.sm,
  },
  emptyCard: {
    marginTop: spacing.sm,
  },
  emptyInner: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    maxWidth: 290,
    marginBottom: spacing.md,
  },
  footerActions: {
    gap: spacing.sm + 2,
    marginTop: 2,
  },
  primaryAddButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  primaryAddLabel: {
    fontWeight: '700',
  },
  discardButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  discardLabel: {
    fontWeight: '600',
  },
  dockOverlay: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 35,
  },
  undoToastWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 55,
  },
  undoToastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 10,
  },
  undoToastInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  undoToastTextCol: {
    flex: 1,
    gap: 1,
  },
  undoToastTitle: {
    fontWeight: '700',
  },
  undoButton: {
    minHeight: touchTargets.min,
    minWidth: 84,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoButtonText: {
    fontWeight: '700',
  },
  partnerOverlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 65,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  partnerBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  partnerSheetPositioner: {
    width: '100%',
    maxHeight: '86%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  partnerSheetSurface: {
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
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 18,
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
  confirmOverlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 75,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  confirmSheetPositioner: {
    width: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  confirmSheetSurface: {
    width: '100%',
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
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 20,
  },
  confirmDragHeader: {
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  confirmBody: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  confirmHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingTop: spacing.xs,
  },
  confirmIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  confirmTitle: {
    flex: 1,
  },
  confirmSummaryBox: {
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  confirmSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs + 2,
  },
  confirmSummaryRowBorder: {
    borderTopWidth: 0.5,
  },
  confirmSummaryValue: {
    fontWeight: '700',
  },
  confirmDescription: {
    lineHeight: 19,
  },
  confirmButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  confirmActionButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmActionText: {
    fontWeight: '700',
  },
});
