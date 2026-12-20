import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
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
import { MonoText } from '@/components/ui/MonoText';
import {
  getTimerSnapshot,
  resolveMiniBarTimerColorState,
} from '@/domain/clock';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { borderWidths, continuousCurve, spacing } from '@/theme/tokens';
import type { ActiveWorkoutSession, SessionExerciseItem } from '@/types/domain';

const P = 7; // identico su top, bottom, left, right
const D = 46; // diametro esatto dei 2 bottoni circolari
const H = D + P * 2; // 60 pt esatti
const OUTER_R = H / 2; // 30 pt
const BTN_R = D / 2; // 23 pt -> OUTER_R - BTN_R === P (7 pt esatti ovunque)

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
  const restWarningSec = useSettingsStore(
    (state) => state.settings.rest_countdown_warning_sec,
  );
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
  const remainingSeconds = showRestCountdown
    ? Math.ceil(timerSnapshot.remainingMs / 1000)
    : 0;
  const timerColorState = resolveMiniBarTimerColorState({
    isTimerRunning,
    remainingSeconds,
    warningThresholdSeconds: warningSec,
  });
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
    subtitle: `${session.title} · ${metrics.completedSetsCount} serie`,
    displayTime: showRestCountdown
      ? formatCountdown(timerSnapshot.remainingMs)
      : formatSessionDuration(elapsedMs),
    showRestCountdown,
    isTimerRunning,
    timerColorState,
    handleToggleOrStartTimer,
  };
}

function SessionPillCapsule() {
  const router = useRouter();
  const { theme } = useAppTheme();
  const state = useLiveSessionPillState();
  const lastNavigateAtRef = useRef(0);
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (active) {
          setReduceTransparency(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      (enabled) => {
        setReduceTransparency(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  if (!state) {
    return null;
  }

  const canUseNativeLiquidGlass =
    Platform.OS === 'ios' && isLiquidGlassAvailable() && !reduceTransparency;

  const useBlurFallback = Platform.OS === 'ios' && !reduceTransparency;

  const circleBg = theme.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(9, 9, 11, 0.06)';
  const circleBorder = theme.glass.border;
  const titleColor = theme.text.primary;
  const subtitleColor = theme.text.secondary;
  const neutralIconColor = theme.text.primary;

  const timerColor =
    state.timerColorState === 'warning'
      ? theme.accent.warning
      : state.timerColorState === 'active'
        ? theme.accent.positive
        : theme.text.primary;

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

  const innerContent = (
    <View style={styles.innerRow}>
      <Pressable
        onPress={handleOpenSession}
        accessibilityRole="button"
        accessibilityLabel="Riespandi sessione attiva"
        style={({ pressed }) => [
          styles.circleButton,
          {
            backgroundColor: circleBg,
            borderColor: circleBorder,
            opacity: pressed ? 0.72 : 1,
          },
        ]}
      >
        <AppSymbol
          name="chevron.up"
          size={17}
          color={neutralIconColor}
          weight="semibold"
        />
      </Pressable>

      <Pressable
        onPress={handleOpenSession}
        accessibilityRole="button"
        accessibilityLabel="Apri sessione attiva"
        style={({ pressed }) => [
          styles.textPressable,
          pressed && styles.pressed,
        ]}
      >
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.exerciseTitle, { color: titleColor }]}
        >
          {state.title}
        </Text>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.exerciseSubtitle, { color: subtitleColor }]}
        >
          {state.subtitle}
        </Text>
      </Pressable>

      <Pressable
        onPress={handleOpenSession}
        accessibilityRole="button"
        accessibilityLabel="Apri sessione attiva"
        style={({ pressed }) => [
          styles.timerPressable,
          pressed && styles.pressed,
        ]}
      >
        <MonoText color={timerColor} style={styles.timerText}>
          {state.displayTime}
        </MonoText>
      </Pressable>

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
          styles.circleButton,
          {
            backgroundColor: circleBg,
            borderColor: circleBorder,
            opacity: pressed ? 0.72 : 1,
          },
        ]}
      >
        <AppSymbol
          name={rightActionSymbol}
          size={16}
          color={timerColor}
          weight="semibold"
        />
      </Pressable>
    </View>
  );

  if (canUseNativeLiquidGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme={theme.isDark ? 'dark' : 'light'}
        tintColor={
          theme.isDark ? 'rgba(28, 28, 30, 0.22)' : theme.glass.tintColor
        }
        style={styles.capsuleGlass}
      >
        {innerContent}
        {!theme.isDark ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.fallbackBorderOverlay,
              {
                borderColor: theme.glass.border,
                borderWidth: borderWidths.glass,
              },
            ]}
          />
        ) : null}
      </GlassView>
    );
  }

  const fallbackBg = useBlurFallback
    ? 'transparent'
    : theme.glass.fallbackSurface;

  return (
    <View style={[styles.capsuleFallback, { backgroundColor: fallbackBg }]}>
      {useBlurFallback ? (
        <>
          <BlurView
            intensity={theme.glass.blurIntensity}
            tint={theme.isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(28, 28, 30, 0.35)'
                  : 'rgba(255, 255, 255, 0.72)',
              },
            ]}
          />
        </>
      ) : null}

      {innerContent}

      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.fallbackBorderOverlay,
          {
            borderColor: theme.glass.border,
            borderWidth: borderWidths.glass,
          },
        ]}
      />
    </View>
  );
}

export function FloatingSessionPill() {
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
      style={[styles.floatingWrapper, { bottom: bottomOffset }]}
    >
      <SessionPillCapsule />
    </Animated.View>
  );
}

export const FloatingSessionPillFallback = FloatingSessionPill;

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 40,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 10,
  },
  capsuleGlass: {
    width: '100%',
    height: H,
    borderRadius: OUTER_R,
    ...continuousCurve,
    overflow: 'hidden',
  },
  capsuleFallback: {
    width: '100%',
    height: H,
    borderRadius: OUTER_R,
    ...continuousCurve,
    overflow: 'hidden',
  },
  fallbackBorderOverlay: {
    borderRadius: OUTER_R,
    ...continuousCurve,
  },
  innerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: P,
  },
  circleButton: {
    width: D,
    height: D,
    borderRadius: BTN_R,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    margin: 0,
    padding: 0,
    borderWidth: 1,
    flexShrink: 0,
  },
  textPressable: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    marginLeft: 12,
    marginRight: 10,
  },
  timerPressable: {
    flexShrink: 0,
    marginRight: 10,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  exerciseTitle: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 20,
  },
  exerciseSubtitle: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 17,
    marginTop: 1,
  },
  timerText: {
    fontSize: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
