import { usePathname } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BackHandler,
  Keyboard,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { ActiveSessionContent } from '@/components/session/ActiveSessionContent';
import {
  useHasOpenRootSheet,
  useReduceMotion,
} from '@/components/ui/RootSheetPortal';
import {
  ACTIVE_SESSION_OVERLAY_ANIMATION,
  computeOverlayCloseDurationMs,
  computeOverlayExitFallbackMs,
  computeOverlayOpenDurationMs,
  isActiveSessionChildModalPath,
  isActiveSessionOverlayInteractive,
  resolveActiveSessionInstanceKey,
  shouldMountActiveSessionHost,
} from '@/domain/activeSessionOverlay';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve } from '@/theme/tokens';

const SESSION_OPEN_EASING = Easing.bezier(
  ACTIVE_SESSION_OVERLAY_ANIMATION.openBezier[0],
  ACTIVE_SESSION_OVERLAY_ANIMATION.openBezier[1],
  ACTIVE_SESSION_OVERLAY_ANIMATION.openBezier[2],
  ACTIVE_SESSION_OVERLAY_ANIMATION.openBezier[3],
);
const SESSION_CLOSE_EASING = Easing.out(Easing.cubic);

type OverlayAnimTarget = 'closed' | 'open' | 'minimized' | 'exiting';

export interface ActiveSessionOverlayController {
  /** Shared UI-thread progress: 0 = minimized/offscreen, 1 = fullscreen open. */
  readonly openProgress: SharedValue<number>;
  /** Opens the active session immediately on UI thread (0ms lag when already mounted). */
  readonly openSession: () => void;
  /** Minimizes the active session smoothly back to the floating pill. */
  readonly minimizeSession: () => void;
  /** Smoothly closes the overlay and executes `onClosed` before unmounting. */
  readonly closeSessionAndRun: (onClosed: () => void) => void;
}

interface ActiveSessionOverlayInternalContext
  extends ActiveSessionOverlayController {
  readonly isKeepingMountedForExit: boolean;
  readonly isHostMountedRef: { current: boolean };
  readonly animTargetRef: { current: OverlayAnimTarget };
}

const ActiveSessionOverlayContext =
  createContext<ActiveSessionOverlayInternalContext | null>(null);

export function ActiveSessionOverlayProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const openProgress = useSharedValue(0);
  const reduceMotion = useReduceMotion();
  const [isKeepingMountedForExit, setIsKeepingMountedForExit] = useState(false);

  const reduceMotionRef = useRef(reduceMotion);
  const isHostMountedRef = useRef(false);
  const animTargetRef = useRef<OverlayAnimTarget>('closed');
  const animRunIdRef = useRef(0);
  const exitFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const pendingExitCallbackRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  const clearExitFallbackTimer = useCallback(() => {
    if (exitFallbackTimerRef.current !== null) {
      clearTimeout(exitFallbackTimerRef.current);
      exitFallbackTimerRef.current = null;
    }
  }, []);

  const completeExitRun = useCallback(
    (runId: number) => {
      if (animRunIdRef.current !== runId) {
        return;
      }
      clearExitFallbackTimer();
      const callback = pendingExitCallbackRef.current;
      pendingExitCallbackRef.current = null;
      animTargetRef.current = 'closed';
      callback?.();
      setIsKeepingMountedForExit(false);
    },
    [clearExitFallbackTimer],
  );

  const openSession = useCallback(() => {
    const store = useActiveSessionStore.getState();
    if (!store.session && !store.lastFinishedSummary) {
      return;
    }

    clearExitFallbackTimer();
    pendingExitCallbackRef.current = null;
    animRunIdRef.current += 1;
    setIsKeepingMountedForExit(false);

    if (isHostMountedRef.current) {
      // 0ms input lag: drive the UI-thread SharedValue synchronously on frame 1
      // BEFORE React/Zustand schedules any re-render.
      animTargetRef.current = 'open';
      cancelAnimation(openProgress);
      openProgress.set(
        withTiming(1, {
          duration: computeOverlayOpenDurationMs(reduceMotionRef.current),
          easing: SESSION_OPEN_EASING,
        }),
      );
    } else {
      // Brand-new session mounting for the first time: stay at 0 so the host
      // starts the full 400ms slide-up right after its initial offscreen layout.
      animTargetRef.current = 'closed';
      cancelAnimation(openProgress);
      openProgress.set(0);
    }

    store.setMinimized(false);
  }, [clearExitFallbackTimer, openProgress]);

  const minimizeSession = useCallback(() => {
    Keyboard.dismiss();
    clearExitFallbackTimer();
    pendingExitCallbackRef.current = null;
    animRunIdRef.current += 1;
    animTargetRef.current = 'minimized';

    if (isHostMountedRef.current) {
      cancelAnimation(openProgress);
      openProgress.set(
        withTiming(0, {
          duration: computeOverlayCloseDurationMs(reduceMotionRef.current),
          easing: SESSION_CLOSE_EASING,
        }),
      );
    } else {
      cancelAnimation(openProgress);
      openProgress.set(0);
    }

    useActiveSessionStore.getState().setMinimized(true);
  }, [clearExitFallbackTimer, openProgress]);

  const closeSessionAndRun = useCallback(
    (onClosed: () => void) => {
      Keyboard.dismiss();
      clearExitFallbackTimer();
      animRunIdRef.current += 1;
      const runId = animRunIdRef.current;
      animTargetRef.current = 'exiting';
      pendingExitCallbackRef.current = onClosed;

      setIsKeepingMountedForExit(true);
      useActiveSessionStore.getState().setSessionExiting(true);

      if (!isHostMountedRef.current) {
        cancelAnimation(openProgress);
        openProgress.set(0);
        completeExitRun(runId);
        return;
      }

      const durationMs = computeOverlayCloseDurationMs(reduceMotionRef.current);
      const fallbackMs = computeOverlayExitFallbackMs(reduceMotionRef.current);

      exitFallbackTimerRef.current = setTimeout(() => {
        exitFallbackTimerRef.current = null;
        completeExitRun(runId);
      }, fallbackMs);

      cancelAnimation(openProgress);
      openProgress.set(
        withTiming(
          0,
          {
            duration: durationMs,
            easing: SESSION_CLOSE_EASING,
          },
          (finished) => {
            if (finished) {
              runOnJS(completeExitRun)(runId);
            }
          },
        ),
      );
    },
    [clearExitFallbackTimer, completeExitRun, openProgress],
  );

  useEffect(() => {
    return () => {
      clearExitFallbackTimer();
      pendingExitCallbackRef.current = null;
      animRunIdRef.current += 1;
      cancelAnimation(openProgress);
    };
  }, [clearExitFallbackTimer, openProgress]);

  const contextValue = useMemo<ActiveSessionOverlayInternalContext>(
    () => ({
      openProgress,
      openSession,
      minimizeSession,
      closeSessionAndRun,
      isKeepingMountedForExit,
      isHostMountedRef,
      animTargetRef,
    }),
    [
      openProgress,
      openSession,
      minimizeSession,
      closeSessionAndRun,
      isKeepingMountedForExit,
    ],
  );

  return (
    <ActiveSessionOverlayContext.Provider value={contextValue}>
      {children}
    </ActiveSessionOverlayContext.Provider>
  );
}

export function useActiveSessionOverlay(): ActiveSessionOverlayController {
  const ctx = useContext(ActiveSessionOverlayContext);
  if (!ctx) {
    throw new Error(
      'useActiveSessionOverlay must be used inside ActiveSessionOverlayProvider.',
    );
  }
  return ctx;
}

interface ActiveSessionHostFrameProps {
  readonly sessionId: string | null;
  readonly summarySessionId: string | null;
  readonly isMinimized: boolean;
  readonly isSessionExiting: boolean;
  readonly ctx: ActiveSessionOverlayInternalContext;
}

function ActiveSessionHostFrame({
  sessionId,
  summarySessionId,
  isMinimized,
  isSessionExiting,
  ctx,
}: ActiveSessionHostFrameProps) {
  const { theme } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const hasOpenPortalSheet = useHasOpenRootSheet();
  const pathname = usePathname();

  const {
    openProgress,
    minimizeSession,
    closeSessionAndRun,
    isHostMountedRef,
    animTargetRef,
  } = ctx;

  const hasSession = sessionId !== null;
  const hasSummary = summarySessionId !== null;
  const isInteractive = isActiveSessionOverlayInteractive({
    hasSession,
    hasSummary,
    isMinimized,
    isSessionExiting,
  });

  const liveInstanceKey = resolveActiveSessionInstanceKey({
    sessionId,
    summarySessionId,
  });
  const [stickyInstanceKey, setStickyInstanceKey] = useState(liveInstanceKey);
  if (liveInstanceKey !== 'empty' && liveInstanceKey !== stickyInstanceKey) {
    setStickyInstanceKey(liveInstanceKey);
  }

  const effectiveInstanceKey =
    liveInstanceKey !== 'empty' ? liveInstanceKey : stickyInstanceKey;

  const safeScreenHeight = Math.max(windowHeight, 600);
  const screenHeightSv = useSharedValue(safeScreenHeight);
  const reduceMotionSv = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    screenHeightSv.set(safeScreenHeight);
  }, [safeScreenHeight, screenHeightSv]);

  useEffect(() => {
    reduceMotionSv.set(reduceMotion ? 1 : 0);
  }, [reduceMotion, reduceMotionSv]);

  useLayoutEffect(() => {
    isHostMountedRef.current = true;
    return () => {
      isHostMountedRef.current = false;
      animTargetRef.current = 'closed';
      cancelAnimation(openProgress);
      openProgress.set(0);
    };
  }, [isHostMountedRef, animTargetRef, openProgress]);

  // Synchronizes animations when a brand-new session mounts open (Case 2)
  // or when store `isMinimized` is updated directly outside the tap controller.
  useEffect(() => {
    if (isInteractive) {
      if (animTargetRef.current !== 'open') {
        animTargetRef.current = 'open';
        cancelAnimation(openProgress);
        openProgress.set(
          withTiming(1, {
            duration: computeOverlayOpenDurationMs(reduceMotion),
            easing: SESSION_OPEN_EASING,
          }),
        );
      }
      return;
    }

    if (!isSessionExiting && animTargetRef.current === 'open') {
      animTargetRef.current = 'minimized';
      cancelAnimation(openProgress);
      openProgress.set(
        withTiming(0, {
          duration: computeOverlayCloseDurationMs(reduceMotion),
          easing: SESSION_CLOSE_EASING,
        }),
      );
    }
  }, [isInteractive, isSessionExiting, reduceMotion, animTargetRef, openProgress]);

  // Android hardware back minimizes the open session when no secondary sheet or
  // native child modal is above it.
  useEffect(() => {
    if (
      !isInteractive ||
      !hasSession ||
      hasOpenPortalSheet ||
      isActiveSessionChildModalPath(pathname)
    ) {
      return;
    }

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      minimizeSession();
      return true;
    });

    return () => {
      sub.remove();
    };
  }, [isInteractive, hasSession, hasOpenPortalSheet, pathname, minimizeSession]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      openProgress.value,
      [0, 1],
      [0, ACTIVE_SESSION_OVERLAY_ANIMATION.backdropMaxOpacity],
      Extrapolation.CLAMP,
    ),
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => {
    const p = openProgress.value;
    if (reduceMotionSv.value === 1) {
      return {
        opacity: p,
        transform: [{ translateY: p <= 0.001 ? screenHeightSv.value : 0 }],
        borderTopLeftRadius: 0,
        borderTopRightRadius: 0,
      };
    }

    const translateY = interpolate(
      p,
      [0, 1],
      [screenHeightSv.value, 0],
      Extrapolation.CLAMP,
    );
    const topRadius = interpolate(
      p,
      [0, 0.92, 1],
      [
        ACTIVE_SESSION_OVERLAY_ANIMATION.collapsedBorderRadius,
        8,
        ACTIVE_SESSION_OVERLAY_ANIMATION.expandedBorderRadius,
      ],
      Extrapolation.CLAMP,
    );

    return {
      opacity: 1,
      transform: [{ translateY }],
      borderTopLeftRadius: topRadius,
      borderTopRightRadius: topRadius,
    };
  });

  return (
    <View
      style={styles.hostRoot}
      pointerEvents={isInteractive ? 'box-none' : 'none'}
      accessibilityElementsHidden={!isInteractive}
      importantForAccessibility={isInteractive ? 'auto' : 'no-hide-descendants'}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.backdrop, backdropAnimatedStyle]}
      />

      <Animated.View
        pointerEvents={isInteractive ? 'auto' : 'none'}
        style={[
          styles.sheetContainer,
          { backgroundColor: theme.bg.canvas },
          sheetAnimatedStyle,
        ]}
      >
        <ActiveSessionContent
          key={effectiveInstanceKey}
          onMinimize={minimizeSession}
          onCloseAndRun={closeSessionAndRun}
        />
      </Animated.View>
    </View>
  );
}

/**
 * Persistent root-level host for the active workout session (iOS mini-player pattern).
 * - Unmounted (`return null`) when no session or summary exists (zero idle cost).
 * - Stays mounted offscreen (`translateY = screenHeight`) while minimized so tapping
 *   the floating pill starts animating on Frame 1 with 0ms mount/layout lag.
 * - Mounted inside `RootSheetPortalProvider` above `<Stack />` and below
 *   `RootSheetPortalHost` so all secondary sheets (`Termina`, `Timer`, `Tipo set`,
 *   `Note`, `Superserie`, `Riepilogo`) render cleanly above the session.
 */
export function ActiveSessionHost() {
  const ctx = useContext(ActiveSessionOverlayContext);
  const sessionId = useActiveSessionStore((state) => state.session?.id ?? null);
  const summarySessionId = useActiveSessionStore(
    (state) => state.lastFinishedSummary?.id ?? null,
  );
  const isMinimized = useActiveSessionStore((state) => state.isMinimized);
  const isSessionExiting = useActiveSessionStore(
    (state) => state.isSessionExiting,
  );

  if (!ctx) {
    return null;
  }

  const shouldMount = shouldMountActiveSessionHost({
    hasSession: sessionId !== null,
    hasSummary: summarySessionId !== null,
    isKeepingMountedForExit: ctx.isKeepingMountedForExit,
  });

  if (!shouldMount) {
    return null;
  }

  return (
    <ActiveSessionHostFrame
      sessionId={sessionId}
      summarySessionId={summarySessionId}
      isMinimized={isMinimized}
      isSessionExiting={isSessionExiting}
      ctx={ctx}
    />
  );
}

const styles = StyleSheet.create({
  hostRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
  sheetContainer: {
    ...StyleSheet.absoluteFill,
    ...continuousCurve,
    overflow: 'hidden',
  },
});
