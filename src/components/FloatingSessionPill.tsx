import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { MonoText } from '@/components/ui/MonoText';
import { getTimerSnapshot } from '@/domain/clock';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { layoutMetrics, radii, spacing, typography } from '@/theme/tokens';
import type { ActiveWorkoutSession } from '@/types/domain';

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatSessionDuration(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getActiveExerciseLabel(session: ActiveWorkoutSession): string {
  const nextActive = session.exercises.find(
    (ex) => !ex.isSkipped && ex.sets.some((s) => !s.isCompleted),
  );
  if (nextActive) {
    return nextActive.exercise.name;
  }
  const lastExercise = session.exercises[session.exercises.length - 1];
  if (lastExercise) {
    return lastExercise.exercise.name;
  }
  return session.title;
}

function useLiveSessionPillState() {
  const session = useActiveSessionStore((state) => state.session);
  const clock = useActiveSessionStore((state) => state.clock);
  const metrics = useActiveSessionStore((state) => state.metrics);
  const restWarningSec = useActiveSessionStore((state) => state.restWarningSec);
  const toggleTimerPause = useActiveSessionStore(
    (state) => state.toggleTimerPause,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());

  const isTimerActive =
    clock.timerStatus === 'running' || clock.timerStatus === 'paused';

  useEffect(() => {
    if (!session) {
      return;
    }

    const tickMs = clock.timerStatus === 'running' ? 250 : 1000;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, tickMs);

    return () => {
      clearInterval(interval);
    };
  }, [session, clock.timerStatus]);

  if (!session) {
    return null;
  }

  const warningSec = Math.max(0, Math.round(restWarningSec));
  const timerSnapshot = getTimerSnapshot(clock, nowMs, warningSec);
  const showRestCountdown =
    isTimerActive && !timerSnapshot.isFinished && timerSnapshot.remainingMs > 0;
  const elapsedMs = Math.max(0, nowMs - session.startedAtMs);

  return {
    title: getActiveExerciseLabel(session),
    subtitle: showRestCountdown
      ? clock.timerStatus === 'paused'
        ? 'Recupero in pausa'
        : 'Recupero in corso'
      : `${session.title} • ${metrics.completedSetsCount} serie`,
    displayTime: showRestCountdown
      ? formatCountdown(timerSnapshot.remainingMs)
      : formatSessionDuration(elapsedMs),
    showRestCountdown,
    timerStatus: clock.timerStatus,
    isWarningWindow: showRestCountdown && timerSnapshot.isWarning,
    toggleTimerPause,
  };
}

function SessionPillBody({ compact }: { compact: boolean }) {
  const router = useRouter();
  const { theme } = useAppTheme();
  const state = useLiveSessionPillState();
  const lastNavigateAtRef = useRef(0);

  if (!state) {
    return null;
  }

  const timerAccentColor = state.showRestCountdown
    ? state.isWarningWindow
      ? theme.accent.warning
      : state.timerStatus === 'paused'
        ? theme.text.secondary
        : theme.accent.rest
    : theme.accent.positive;

  const statusSymbol: SFSymbol = state.showRestCountdown
    ? state.timerStatus === 'paused'
      ? 'pause.fill'
      : 'timer'
    : 'dumbbell.fill';

  const navigateToActiveSession = () => {
    const now = Date.now();
    if (
      useActiveSessionStore.getState().isSessionScreenOpen ||
      now - lastNavigateAtRef.current < 600
    ) {
      return;
    }
    lastNavigateAtRef.current = now;
    router.navigate('/active-session');
  };

  const handleOpenSession = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    navigateToActiveSession();
  };

  const handleQuickAction = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (state.showRestCountdown) {
      state.toggleTimerPause();
    } else {
      navigateToActiveSession();
    }
  };

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <Pressable
        onPress={handleOpenSession}
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        accessibilityRole="button"
        accessibilityLabel="Riapri sessione attiva"
        style={({ pressed }) => [styles.infoArea, pressed && styles.pressed]}
      >
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: state.isWarningWindow
                ? theme.accent.warningSoft
                : state.showRestCountdown
                  ? theme.accent.restSoft
                  : theme.accent.positiveSoft,
            },
          ]}
        >
          <AppSymbol
            name={statusSymbol}
            size={compact ? 14 : 16}
            color={timerAccentColor}
            weight="semibold"
          />
        </View>

        <View style={styles.textBlock}>
          <Text
            numberOfLines={1}
            style={[
              typography.body,
              styles.exerciseTitle,
              { color: theme.text.primary },
            ]}
          >
            {state.title}
          </Text>
          {!compact ? (
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              {state.subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <View style={styles.rightCluster}>
        <MonoText
          variant={compact ? 'body' : 'h2'}
          color={timerAccentColor}
          style={styles.countdownText}
        >
          {state.displayTime}
        </MonoText>

        <Pressable
          onPress={handleQuickAction}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={
            state.showRestCountdown
              ? state.timerStatus === 'running'
                ? 'Metti in pausa recupero'
                : 'Riprendi recupero'
              : 'Apri sessione attiva'
          }
          style={({ pressed }) => [
            styles.quickActionButton,
            {
              backgroundColor: theme.button.secondaryBg,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <AppSymbol
            name={
              state.showRestCountdown
                ? state.timerStatus === 'running'
                  ? 'pause.fill'
                  : 'play.fill'
                : 'chevron.up'
            }
            size={14}
            color={theme.text.primary}
            weight="bold"
          />
        </Pressable>
      </View>
    </View>
  );
}

export function SessionBottomAccessoryContent() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const isInline = placement === 'inline';

  return (
    <View style={[styles.accessoryRoot, isInline && styles.accessoryInline]}>
      <SessionPillBody compact={isInline} />
    </View>
  );
}

export function FloatingSessionPillFallback() {
  const insets = useSafeAreaInsets();
  const showPill = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  if (!showPill) {
    return null;
  }

  const bottomOffset = Math.max(insets.bottom, 12) + 64;

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(200)}
      exiting={reduceMotion ? undefined : FadeOutDown.duration(160)}
      style={[styles.fallbackWrapper, { bottom: bottomOffset }]}
    >
      <LiquidGlassSurface
        isInteractive
        radius={radii.pill}
        style={styles.fallbackShadow}
      >
        <SessionPillBody compact={false} />
      </LiquidGlassSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  accessoryRoot: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  accessoryInline: {
    paddingHorizontal: spacing.sm,
  },
  fallbackWrapper: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 40,
  },
  fallbackShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 18,
    elevation: 10,
  },
  row: {
    minHeight: layoutMetrics.pillHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
  },
  rowCompact: {
    minHeight: 40,
    paddingHorizontal: spacing.xs,
  },
  infoArea: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.72,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
    gap: 1,
  },
  exerciseTitle: {
    fontWeight: '600',
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  countdownText: {
    minWidth: 50,
    textAlign: 'right',
  },
  quickActionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
