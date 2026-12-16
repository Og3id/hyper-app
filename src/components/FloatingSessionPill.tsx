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
import { useAppTheme } from '@/store/themeStore';
import {
  getPreviewRemainingMs,
  useUiPreviewStore,
} from '@/store/uiPreviewStore';
import { layoutMetrics, radii, spacing, typography } from '@/theme/tokens';

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function useLivePreviewCountdown() {
  const pillVisible = useUiPreviewStore((state) => state.pillVisible);
  const pillExerciseName = useUiPreviewStore((state) => state.pillExerciseName);
  const pillSetLabel = useUiPreviewStore((state) => state.pillSetLabel);
  const timerStatus = useUiPreviewStore((state) => state.timerStatus);
  const timerTotalSec = useUiPreviewStore((state) => state.timerTotalSec);
  const timerTargetEndAtMs = useUiPreviewStore(
    (state) => state.timerTargetEndAtMs,
  );
  const timerPausedRemainingMs = useUiPreviewStore(
    (state) => state.timerPausedRemainingMs,
  );
  const toggleTimerPause = useUiPreviewStore((state) => state.toggleTimerPause);
  const closePreviewPill = useUiPreviewStore((state) => state.closePreviewPill);
  const markCountdownFinished = useUiPreviewStore(
    (state) => state.markCountdownFinished,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const didNotifyFinishRef = useRef(false);

  useEffect(() => {
    if (!pillVisible || timerStatus !== 'running') {
      return;
    }

    didNotifyFinishRef.current = false;
    setNowMs(Date.now());

    const interval = setInterval(() => {
      const currentMs = Date.now();
      setNowMs(currentMs);

      if (
        timerTargetEndAtMs !== null &&
        currentMs >= timerTargetEndAtMs &&
        !didNotifyFinishRef.current
      ) {
        didNotifyFinishRef.current = true;
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          ).catch(() => {});
        }
        markCountdownFinished();
      }
    }, 200);

    return () => {
      clearInterval(interval);
    };
  }, [pillVisible, timerStatus, timerTargetEndAtMs, markCountdownFinished]);

  const remainingMs = getPreviewRemainingMs(
    timerStatus,
    timerTargetEndAtMs,
    timerPausedRemainingMs,
    nowMs,
  );
  const totalMs = Math.max(1000, timerTotalSec * 1000);
  const progressRatio = Math.min(1, Math.max(0, remainingMs / totalMs));
  const isWarningWindow =
    timerStatus === 'running' && remainingMs > 0 && remainingMs <= 3000;
  const isFinished = timerStatus === 'idle' && remainingMs === 0;

  return {
    pillVisible,
    pillExerciseName,
    pillSetLabel,
    timerStatus,
    remainingMs,
    progressRatio,
    isWarningWindow,
    isFinished,
    toggleTimerPause,
    closePreviewPill,
  };
}

function SessionPillBody({ compact }: { compact: boolean }) {
  const router = useRouter();
  const { theme } = useAppTheme();
  const {
    pillExerciseName,
    pillSetLabel,
    timerStatus,
    remainingMs,
    isWarningWindow,
    isFinished,
    toggleTimerPause,
    closePreviewPill,
  } = useLivePreviewCountdown();

  const timerAccentColor = isWarningWindow
    ? theme.accent.warning
    : isFinished
      ? theme.accent.positive
      : timerStatus === 'paused'
        ? theme.text.secondary
        : theme.accent.rest;

  const statusSymbol: SFSymbol = isFinished
    ? 'checkmark.circle.fill'
    : timerStatus === 'paused'
      ? 'pause.fill'
      : 'timer';

  const handleOpenWorkout = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.navigate('/(tabs)/index');
  };

  const handleQuickAction = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (isFinished) {
      closePreviewPill();
    } else {
      toggleTimerPause();
    }
  };

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <Pressable
        onPress={handleOpenWorkout}
        accessibilityRole="button"
        accessibilityLabel="Apri sessione attiva"
        style={({ pressed }) => [styles.infoArea, pressed && styles.pressed]}
      >
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: isWarningWindow
                ? theme.accent.warningSoft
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
            {pillExerciseName}
          </Text>
          {!compact ? (
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              {isFinished
                ? 'Recupero completato'
                : timerStatus === 'paused'
                  ? 'In pausa'
                  : pillSetLabel}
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
          {formatCountdown(remainingMs)}
        </MonoText>

        <Pressable
          onPress={handleQuickAction}
          accessibilityRole="button"
          accessibilityLabel={
            isFinished
              ? 'Chiudi pillola sessione'
              : timerStatus === 'running'
                ? 'Metti in pausa recupero'
                : 'Riprendi recupero'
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
              isFinished
                ? 'xmark'
                : timerStatus === 'running'
                  ? 'pause.fill'
                  : 'play.fill'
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
  const pillVisible = useUiPreviewStore((state) => state.pillVisible);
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

  if (!pillVisible) {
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
