import { BlurView } from 'expo-blur';
import {
  GlassContainer,
  GlassView,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { useReduceTransparency } from '@/components/ui/RootSheetPortal';
import { StopwatchTimeDisplay } from '@/components/ui/StopwatchTimeDisplay';
import {
  getTimerSnapshot,
  resolveTimerProgressBarTone,
  type ClockMode,
} from '@/domain/clock';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  borderWidths,
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
  type SemanticTone,
} from '@/theme/tokens';

export type DockClockMode = ClockMode;

export interface LiquidGlassTimerDockProps {
  initialTimerSec?: number;
  /** When false (e.g. session minimized offscreen), freezes internal timer/stopwatch intervals. */
  isActive?: boolean;
  style?: StyleProp<ViewStyle>;
}

function formatClockMs(ms: number, ceilForCountdown: boolean): string {
  const safeMs = Math.max(0, ms);
  const totalSec = ceilForCountdown
    ? Math.ceil(safeMs / 1000)
    : Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function LiquidGlassTimerDock({
  initialTimerSec = 90,
  isActive = true,
  style,
}: LiquidGlassTimerDockProps) {
  const { theme } = useAppTheme();

  const clock = useActiveSessionStore((state) => state.clock);
  const restWarningSec = useSettingsStore(
    (state) => state.settings.rest_countdown_warning_sec,
  );
  const setClockMode = useActiveSessionStore((state) => state.setClockMode);
  const toggleTimerPause = useActiveSessionStore(
    (state) => state.toggleTimerPause,
  );
  const adjustTimer = useActiveSessionStore((state) => state.adjustTimer);
  const skipTimer = useActiveSessionStore((state) => state.skipTimer);
  const toggleStopwatch = useActiveSessionStore(
    (state) => state.toggleStopwatch,
  );
  const resetStopwatchAction = useActiveSessionStore(
    (state) => state.resetStopwatchAction,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const reduceTransparency = useReduceTransparency();

  const isTimerRunning = clock.timerStatus === 'running';

  useEffect(() => {
    if (!isActive || !isTimerRunning) {
      return;
    }

    const rafId = requestAnimationFrame(() => {
      setNowMs(Date.now());
    });
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 150);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(interval);
    };
  }, [isActive, isTimerRunning]);

  const warningWindow = Math.max(0, Math.round(restWarningSec));
  const timerSnapshot = getTimerSnapshot(clock, nowMs, warningWindow);
  const displayTimerMs =
    clock.timerStatus === 'idle'
      ? Math.max(0, clock.timerTotalSec > 0 ? clock.timerTotalSec : initialTimerSec) *
        1000
      : timerSnapshot.remainingMs;
  const displayProgressRatio =
    clock.timerStatus === 'idle' ? 1 : timerSnapshot.progress;
  const clampedProgressPct = Math.max(
    0,
    Math.min(100, displayProgressRatio * 100),
  );

  const hasStopwatchElapsed = clock.stopwatchAccumulatedMs > 0;

  const isTimerFinalWindow =
    clock.mode === 'timer' && timerSnapshot.isWarning;

  const isTimerResting =
    clock.mode === 'timer' &&
    timerSnapshot.isRunning &&
    !timerSnapshot.isWarning;

  // Main session timer accent rule (R20B + R25):
  // When running, apply green (`theme.accent.positive`) — or orange (`theme.accent.warning`)
  // in the final warning window — to the time digits, Pause button icon, and progress line.
  // Keep the container background, border, secondary labels, and all other controls
  // (-15s/+15s/skip) strictly neutral; when paused/idle, keep the progress bar neutral too.
  const timerProgressTone = resolveTimerProgressBarTone({
    isRunning: clock.mode === 'timer' && timerSnapshot.isRunning,
    isWarning: isTimerFinalWindow,
  });

  const timerProgressFillColor =
    timerProgressTone === 'warning'
      ? theme.accent.warning
      : timerProgressTone === 'positive'
        ? theme.accent.positive
        : theme.text.primary;

  const timerTimeAndPauseColor = timerProgressFillColor;

  const dockTone: SemanticTone = 'neutral';

  const useNativeGlass =
    Platform.OS === 'ios' && isLiquidGlassAvailable() && !reduceTransparency;
  const useBlurFallback = Platform.OS === 'ios' && !reduceTransparency;

  const handleModeSwitch = (nextMode: DockClockMode) => {
    if (nextMode === clock.mode) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setClockMode(nextMode);
  };

  const handleTimerToggle = () => {
    setNowMs(Date.now());
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    toggleTimerPause();
  };

  const handleTimerAdjust = (deltaSec: number) => {
    setNowMs(Date.now());
    adjustTimer(deltaSec);
  };

  const handleTimerSkip = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    skipTimer();
  };

  const handleStopwatchToggle = () => {
    toggleStopwatch();
  };

  const handleStopwatchReset = () => {
    resetStopwatchAction();
  };

  const modeSwitcher = (
    <View style={styles.switchRow}>
      <Pressable
        onPress={() => handleModeSwitch('timer')}
        accessibilityRole="tab"
        accessibilityState={{ selected: clock.mode === 'timer' }}
        accessibilityLabel="Modalità Timer"
        style={[
          styles.switchSegment,
          clock.mode === 'timer' && {
            backgroundColor: theme.brand.soft,
          },
        ]}
      >
        <AppSymbol
          name="timer"
          size={13}
          color={
            clock.mode === 'timer'
              ? theme.brand.accentText
              : theme.text.secondary
          }
          weight="semibold"
        />
        <Text
          style={[
            typography.micro,
            {
              color:
                clock.mode === 'timer'
                  ? theme.brand.accentText
                  : theme.text.secondary,
            },
          ]}
        >
          Timer
        </Text>
      </Pressable>

      <Pressable
        onPress={() => handleModeSwitch('stopwatch')}
        accessibilityRole="tab"
        accessibilityState={{ selected: clock.mode === 'stopwatch' }}
        accessibilityLabel="Modalità Cronometro"
        style={[
          styles.switchSegment,
          clock.mode === 'stopwatch' && {
            backgroundColor: theme.brand.soft,
          },
        ]}
      >
        <AppSymbol
          name="stopwatch"
          size={13}
          color={
            clock.mode === 'stopwatch'
              ? theme.brand.accentText
              : theme.text.secondary
          }
          weight="semibold"
        />
        <Text
          style={[
            typography.micro,
            {
              color:
                clock.mode === 'stopwatch'
                  ? theme.brand.accentText
                  : theme.text.secondary,
            },
          ]}
        >
          Cronometro
        </Text>
      </Pressable>
    </View>
  );

  const dockBody = (
    <View style={styles.dockClipBox}>
      <View style={styles.dockInner}>
        <View style={styles.topBarRow}>
          {modeSwitcher}

          {clock.mode === 'timer' && clock.timerStatus !== 'idle' ? (
            <View style={styles.topRightCluster}>
              <Pressable
                onPress={handleTimerSkip}
                accessibilityRole="button"
                accessibilityLabel="Salta e reimposta timer"
                style={({ pressed }) => [
                  styles.skipPill,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <AppSymbol
                  name="forward.end.fill"
                  size={12}
                  color={theme.text.secondary}
                  weight="semibold"
                />
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  Salta
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text
              style={[
                typography.micro,
                {
                  color: theme.text.muted,
                },
              ]}
            >
              {clock.mode === 'timer'
                ? isTimerResting
                  ? 'RECUPERO'
                  : 'PRONTO'
                : clock.stopwatchStatus === 'running'
                  ? 'IN CORSO'
                  : 'FERMO'}
            </Text>
          )}
        </View>

        {clock.mode === 'timer' ? (
          <View
            pointerEvents="none"
            style={[
              styles.progressTrack,
              {
                backgroundColor: theme.surface.border,
              },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${clampedProgressPct}%`,
                  backgroundColor: timerProgressFillColor,
                },
              ]}
            />
          </View>
        ) : null}

        {clock.mode === 'timer' ? (
          <View style={styles.controlsRow}>
            <LiquidGlassButton
              variant="compact"
              tone="neutral"
              label="-15s"
              monoLabel
              accessibilityLabel="Riduci recupero di 15 secondi"
              onPress={() => handleTimerAdjust(-15)}
            />

            <Pressable
              onPress={handleTimerToggle}
              accessibilityRole="button"
              accessibilityLabel={
                clock.timerStatus === 'running'
                  ? 'Metti in pausa il timer'
                  : 'Avvia il timer di recupero'
              }
              style={({ pressed }) => [
                styles.centerTimerPressable,
                { opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <View style={styles.centerTimerTop}>
                <AppSymbol
                  name={
                    clock.timerStatus === 'running' ? 'pause.fill' : 'play.fill'
                  }
                  size={15}
                  color={timerTimeAndPauseColor}
                  weight="bold"
                />
                <MonoText
                  variant="displayTimer"
                  color={timerTimeAndPauseColor}
                >
                  {formatClockMs(displayTimerMs, true)}
                </MonoText>
              </View>
            </Pressable>

            <LiquidGlassButton
              variant="compact"
              tone="neutral"
              label="+15s"
              monoLabel
              accessibilityLabel="Aumenta recupero di 15 secondi"
              onPress={() => handleTimerAdjust(15)}
            />
          </View>
        ) : (
          <View style={styles.controlsRow}>
            <View style={styles.stopwatchDisplay}>
              <StopwatchTimeDisplay
                status={clock.stopwatchStatus}
                startedAtMs={clock.stopwatchStartedAtMs}
                accumulatedMs={clock.stopwatchAccumulatedMs}
                isActive={isActive}
                color={theme.text.primary}
              />
            </View>

            <View style={styles.stopwatchActions}>
              {clock.stopwatchStatus === 'idle' && hasStopwatchElapsed ? (
                <LiquidGlassButton
                  variant="compact"
                  tone="neutral"
                  icon="arrow.counterclockwise"
                  label="Reset"
                  accessibilityLabel="Azzera cronometro"
                  onPress={handleStopwatchReset}
                />
              ) : null}

              <LiquidGlassButton
                variant="pill"
                tone={
                  clock.stopwatchStatus === 'running' ? 'danger' : 'success'
                }
                icon={
                  clock.stopwatchStatus === 'running'
                    ? 'stop.fill'
                    : 'play.fill'
                }
                label={clock.stopwatchStatus === 'running' ? 'Stop' : 'Avvia'}
                accessibilityLabel={
                  clock.stopwatchStatus === 'running'
                    ? 'Ferma cronometro'
                    : 'Avvia cronometro'
                }
                onPress={handleStopwatchToggle}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );

  const fallbackBorder = theme.glass.border;
  const adaptiveShadow = { shadowOpacity: theme.isDark ? 0.34 : 0.14 };

  if (useNativeGlass) {
    return (
      <GlassContainer
        spacing={8}
        style={[styles.containerShadow, adaptiveShadow, style]}
      >
        <GlassView
          glassEffectStyle="regular"
          isInteractive
          tintColor={theme.glass.semanticTints[dockTone]}
          colorScheme={theme.isDark ? 'dark' : 'light'}
          style={styles.dockGlass}
        >
          {dockBody}
          {!theme.isDark ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.dockFallbackBorderOverlay,
                {
                  borderColor: fallbackBorder,
                  borderWidth: borderWidths.glass,
                },
              ]}
            />
          ) : null}
        </GlassView>
      </GlassContainer>
    );
  }

  return (
    <View
      style={[
        styles.containerShadow,
        adaptiveShadow,
        styles.dockFallback,
        {
          backgroundColor: useBlurFallback
            ? 'transparent'
            : theme.glass.fallbackSurface,
        },
        style,
      ]}
    >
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
                  ? 'rgba(26, 26, 30, 0.42)'
                  : 'rgba(244, 245, 248, 0.42)',
              },
            ]}
          />
        </>
      ) : null}
      {dockBody}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.dockFallbackBorderOverlay,
          {
            borderColor: fallbackBorder,
            borderWidth: borderWidths.glass,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  containerShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.34,
    shadowRadius: 22,
    elevation: 12,
  },
  dockGlass: {
    borderRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
  },
  dockFallback: {
    borderRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
  },
  dockFallbackBorderOverlay: {
    borderRadius: radii.cardLarge,
    ...continuousCurve,
  },
  dockClipBox: {
    position: 'relative',
    width: '100%',
    borderRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
  },
  dockInner: {
    paddingTop: spacing.xs + 2,
    paddingBottom: spacing.sm + 2,
    gap: spacing.xs + 2,
  },
  topBarRow: {
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  switchSegment: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  topRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  skipPill: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  controlsRow: {
    paddingHorizontal: spacing.md,
    minHeight: touchTargets.sessionControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  centerTimerPressable: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  centerTimerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  progressTrack: {
    left: 0,
    right: 0,
    width: '100%',
    height: 5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  stopwatchDisplay: {
    flex: 1,
    minWidth: 0,
    paddingLeft: spacing.xs,
    justifyContent: 'center',
  },
  stopwatchActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
