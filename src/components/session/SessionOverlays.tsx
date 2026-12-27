import * as Haptics from 'expo-haptics';
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from 'expo-keep-awake';
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassTimerDock } from '@/components/ui/LiquidGlassTimerDock';
import { MonoText } from '@/components/ui/MonoText';
import { useReduceMotion } from '@/components/ui/RootSheetPortal';
import {
  useActiveSessionStore,
  type DeletedSetUndoSnapshot,
} from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

const ACTIVE_SESSION_KEEP_AWAKE_TAG = 'hyper-active-session';

const UNDO_BANNER_AUTO_DISMISS_MS = 3000;
const UNDO_BANNER_ENTER_TRANSLATE_Y = 64;
const UNDO_BANNER_EXIT_TRANSLATE_Y = 120;
const UNDO_BANNER_EXIT_DURATION_MS = 220;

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

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

/**
 * Isolated 1-second session duration display so elapsed ticks NEVER re-render
 * `ActiveSessionContent` or any `ExerciseSessionCard` / `SetRowItem`.
 * Automatically freezes its interval while the session overlay is minimized.
 */
export const SessionElapsedText = memo(function SessionElapsedText({
  startedAtMs,
  color,
}: {
  readonly startedAtMs: number;
  readonly color: string;
}) {
  const isSessionScreenOpen = useActiveSessionStore(
    (state) => state.isSessionScreenOpen,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isSessionScreenOpen) {
      return;
    }
    const rafId = requestAnimationFrame(() => {
      setNowMs(Date.now());
    });
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(interval);
    };
  }, [isSessionScreenOpen, startedAtMs]);

  return (
    <MonoText variant="h2" color={color} style={styles.durationDigits}>
      {formatElapsedMs(Math.max(0, nowMs - startedAtMs))}
    </MonoText>
  );
});

/**
 * Isolated keep-awake controller leaf so toggling `isSessionScreenOpen` never
 * re-renders `ActiveSessionContent` or any exercise card.
 */
export const SessionKeepAwake = memo(function SessionKeepAwake() {
  const hasSession = useActiveSessionStore((state) => state.session !== null);
  const isSessionScreenOpen = useActiveSessionStore(
    (state) => state.isSessionScreenOpen,
  );
  const keepAwakeEnabled = useSettingsStore(
    (state) => state.settings.keep_awake_enabled,
  );

  useEffect(() => {
    if (
      !keepAwakeEnabled ||
      !hasSession ||
      !isSessionScreenOpen ||
      Platform.OS === 'web'
    ) {
      deactivateKeepAwake(ACTIVE_SESSION_KEEP_AWAKE_TAG).catch(() => {});
      return;
    }

    activateKeepAwakeAsync(ACTIVE_SESSION_KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(ACTIVE_SESSION_KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwakeEnabled, hasSession, isSessionScreenOpen]);

  return null;
});

/**
 * Isolated timer/stopwatch dock wrapper that freezes internal 150ms/50ms
 * intervals while minimized without re-rendering `ActiveSessionContent`.
 */
export const SessionTimerDockOverlay = memo(function SessionTimerDockOverlay({
  bottomInset,
}: {
  readonly bottomInset: number;
}) {
  const isSessionScreenOpen = useActiveSessionStore(
    (state) => state.isSessionScreenOpen,
  );
  const setSessionTimerDockVisible = useUiPreviewStore(
    (state) => state.setSessionTimerDockVisible,
  );

  useEffect(() => {
    setSessionTimerDockVisible(isSessionScreenOpen);
    return () => {
      setSessionTimerDockVisible(false);
    };
  }, [isSessionScreenOpen, setSessionTimerDockVisible]);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockOverlay, { bottom: bottomInset }]}
    >
      <LiquidGlassTimerDock isActive={isSessionScreenOpen} />
    </View>
  );
});

export interface UndoDeleteSetBannerProps {
  readonly snapshot: DeletedSetUndoSnapshot | null;
  readonly hidden: boolean;
  readonly bottomOffset: number;
  readonly onUndo: (snapshot: DeletedSetUndoSnapshot) => void;
  readonly onDismissed: (snapshot: DeletedSetUndoSnapshot) => void;
}

export function UndoDeleteSetBanner({
  snapshot,
  hidden,
  bottomOffset,
  onUndo,
  onDismissed,
}: UndoDeleteSetBannerProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReduceMotion();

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

const styles = StyleSheet.create({
  durationDigits: {
    fontWeight: '700',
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
});
