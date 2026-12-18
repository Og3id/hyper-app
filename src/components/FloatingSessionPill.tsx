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
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, spacing, typography } from '@/theme/tokens';
import type { ActiveWorkoutSession, SessionExerciseItem } from '@/types/domain';

const MINI_BAR_CIRCLE_DIAMETER = 44;
const MINI_BAR_CIRCLE_RADIUS = MINI_BAR_CIRCLE_DIAMETER / 2; // 22 pt
const MINI_BAR_PADDING = 6;
const MINI_BAR_OUTER_RADIUS = MINI_BAR_CIRCLE_RADIUS + MINI_BAR_PADDING; // 28 pt
const MINI_BAR_OUTER_HEIGHT = MINI_BAR_CIRCLE_DIAMETER + MINI_BAR_PADDING * 2; // 56 pt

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

function getActiveExerciseItem(
  session: ActiveWorkoutSession,
): SessionExerciseItem | undefined {
  const nextActive = session.exercises.find(
    (ex) => !ex.isSkipped && ex.sets.some((s) => !s.isCompleted),
  );
  if (nextActive) {
    return nextActive;
  }
  return session.exercises[session.exercises.length - 1];
}

function getActiveExerciseLabel(session: ActiveWorkoutSession): string {
  const active = getActiveExerciseItem(session);
  return active ? active.exercise.name : session.title;
}

function resolveMiniBarRestDurationSec(session: ActiveWorkoutSession): number {
  const active = getActiveExerciseItem(session);
  if (active && Number.isFinite(active.restSec) && active.restSec > 0) {
    return Math.round(active.restSec);
  }
  const defaultRest = useSettingsStore.getState().settings.default_rest_sec;
  if (Number.isFinite(defaultRest) && defaultRest > 0) {
    return Math.round(defaultRest);
  }
  return 90;
}

function useLiveSessionPillState() {
  const session = useActiveSessionStore((state) => state.session);
  const clock = useActiveSessionStore((state) => state.clock);
  const metrics = useActiveSessionStore((state) => state.metrics);
  const restWarningSec = useActiveSessionStore((state) => state.restWarningSec);
  const startTimer = useActiveSessionStore((state) => state.startTimer);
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
  const isTimerRunning = showRestCountdown && clock.timerStatus === 'running';
  const elapsedMs = Math.max(0, nowMs - session.startedAtMs);

  const handleToggleOrStartTimer = () => {
    setNowMs(Date.now());
    if (showRestCountdown) {
      toggleTimerPause();
    } else {
      startTimer(resolveMiniBarRestDurationSec(session));
    }
  };

  return {
    title: getActiveExerciseLabel(session),
    subtitle: `${session.title} • ${metrics.completedSetsCount} serie`,
    displayTime: showRestCountdown
      ? formatCountdown(timerSnapshot.remainingMs)
      : formatSessionDuration(elapsedMs),
    showRestCountdown,
    isTimerRunning,
    timerStatus: clock.timerStatus,
    isWarningWindow: showRestCountdown && timerSnapshot.isWarning,
    handleToggleOrStartTimer,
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
      : state.isTimerRunning
        ? theme.accent.rest
        : theme.text.secondary
    : theme.accent.positive;

  const rightActionSymbol: SFSymbol = state.isTimerRunning
    ? 'pause.fill'
    : 'play.fill';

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

  const handleTimerQuickAction = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    state.handleToggleOrStartTimer();
  };

  return (
    <View style={styles.row}>
      <Pressable
        onPress={handleOpenSession}
        accessibilityRole="button"
        accessibilityLabel="Riespandi sessione attiva"
        style={({ pressed }) => [styles.infoArea, pressed && styles.pressed]}
      >
        <View
          style={[
            styles.leftExpandCircle,
            {
              backgroundColor: theme.button.secondaryBg,
              borderColor: theme.button.secondaryBorder,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <AppSymbol
            name="chevron.up"
            size={17}
            color={theme.text.primary}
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
              style={[
                typography.microSubtle,
                { color: theme.text.secondary },
              ]}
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
          onPress={handleTimerQuickAction}
          accessibilityRole="button"
          accessibilityLabel={
            state.isTimerRunning
              ? 'Metti in pausa timer di recupero'
              : state.showRestCountdown
                ? 'Riprendi timer di recupero'
                : 'Avvia timer di recupero'
          }
          style={({ pressed }) => [
            styles.rightActionCircle,
            {
              backgroundColor: state.isTimerRunning
                ? state.isWarningWindow
                  ? theme.accent.warningSoft
                  : theme.accent.restSoft
                : theme.button.secondaryBg,
              borderColor: state.isTimerRunning
                ? state.isWarningWindow
                  ? theme.accent.warning
                  : theme.accent.rest
                : theme.button.secondaryBorder,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <AppSymbol
            name={rightActionSymbol}
            size={15}
            color={
              state.isTimerRunning ? timerAccentColor : theme.text.primary
            }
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
    <View style={styles.accessoryRoot}>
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
        radius={MINI_BAR_OUTER_RADIUS}
        style={styles.fallbackSurface}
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
  },
  fallbackWrapper: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 40,
  },
  fallbackSurface: {
    height: MINI_BAR_OUTER_HEIGHT,
    borderRadius: MINI_BAR_OUTER_RADIUS,
    ...continuousCurve,
    overflow: 'hidden',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 18,
    elevation: 10,
  },
  row: {
    width: '100%',
    height: MINI_BAR_OUTER_HEIGHT,
    borderRadius: MINI_BAR_OUTER_RADIUS,
    ...continuousCurve,
    padding: MINI_BAR_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  infoArea: {
    flex: 1,
    minWidth: MINI_BAR_CIRCLE_DIAMETER,
    height: MINI_BAR_CIRCLE_DIAMETER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  pressed: {
    opacity: 0.72,
  },
  leftExpandCircle: {
    width: MINI_BAR_CIRCLE_DIAMETER,
    height: MINI_BAR_CIRCLE_DIAMETER,
    borderRadius: MINI_BAR_CIRCLE_RADIUS,
    ...continuousCurve,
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
    height: MINI_BAR_CIRCLE_DIAMETER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  countdownText: {
    minWidth: 48,
    textAlign: 'right',
  },
  rightActionCircle: {
    width: MINI_BAR_CIRCLE_DIAMETER,
    height: MINI_BAR_CIRCLE_DIAMETER,
    borderRadius: MINI_BAR_CIRCLE_RADIUS,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
