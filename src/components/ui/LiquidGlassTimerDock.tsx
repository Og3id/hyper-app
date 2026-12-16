import {
  GlassContainer,
  GlassView,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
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
import { useAppTheme } from '@/store/themeStore';
import {
  radii,
  spacing,
  touchTargets,
  typography,
  type SemanticTone,
} from '@/theme/tokens';

export type DockClockMode = 'timer' | 'stopwatch';

export interface LiquidGlassTimerDockProps {
  initialTimerSec?: number;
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
  style,
}: LiquidGlassTimerDockProps) {
  const { theme, isHighContrast } = useAppTheme();

  const [mode, setMode] = useState<DockClockMode>('timer');

  // Timer state (strictly UTC timestamp based)
  const [timerStatus, setTimerStatus] = useState<'idle' | 'running' | 'paused'>(
    'idle',
  );
  const [timerTotalSec, setTimerTotalSec] = useState(initialTimerSec);
  const [timerTargetEndAtMs, setTimerTargetEndAtMs] = useState<number | null>(
    null,
  );
  const [timerPausedRemainingMs, setTimerPausedRemainingMs] = useState<number>(
    initialTimerSec * 1000,
  );

  // Stopwatch state (strictly UTC timestamp based)
  const [stopwatchStatus, setStopwatchStatus] = useState<'idle' | 'running'>(
    'idle',
  );
  const [stopwatchStartedAtMs, setStopwatchStartedAtMs] = useState<
    number | null
  >(null);
  const [stopwatchAccumulatedMs, setStopwatchAccumulatedMs] = useState(0);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reduceTransparency, setReduceTransparency] = useState(false);

  const lastWarningSecondRef = useRef<number | null>(null);
  const didNotifyFinishRef = useRef(false);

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

  const isRunningAny =
    timerStatus === 'running' || stopwatchStatus === 'running';

  useEffect(() => {
    if (!isRunningAny) {
      return;
    }

    setNowMs(Date.now());

    const interval = setInterval(() => {
      const currentMs = Date.now();
      setNowMs(currentMs);

      if (timerStatus === 'running' && timerTargetEndAtMs !== null) {
        const remainingMs = Math.max(0, timerTargetEndAtMs - currentMs);
        const remainingSecCeil = Math.ceil(remainingMs / 1000);

        if (
          remainingSecCeil > 0 &&
          remainingSecCeil <= 3 &&
          lastWarningSecondRef.current !== remainingSecCeil
        ) {
          lastWarningSecondRef.current = remainingSecCeil;
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(
              () => {},
            );
          }
        }

        if (remainingMs <= 0 && !didNotifyFinishRef.current) {
          didNotifyFinishRef.current = true;
          lastWarningSecondRef.current = null;
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning,
            ).catch(() => {});
          }
          setTimerStatus('idle');
          setTimerTargetEndAtMs(null);
          setTimerPausedRemainingMs(timerTotalSec * 1000);
        }
      }
    }, 150);

    return () => {
      clearInterval(interval);
    };
  }, [isRunningAny, timerStatus, timerTargetEndAtMs, timerTotalSec]);

  const timerRemainingMs =
    timerStatus === 'running' && timerTargetEndAtMs !== null
      ? Math.max(0, timerTargetEndAtMs - nowMs)
      : timerPausedRemainingMs;

  const timerProgressRatio = Math.min(
    1,
    Math.max(0, timerRemainingMs / Math.max(1000, timerTotalSec * 1000)),
  );

  const stopwatchElapsedMs =
    stopwatchStatus === 'running' && stopwatchStartedAtMs !== null
      ? stopwatchAccumulatedMs + Math.max(0, nowMs - stopwatchStartedAtMs)
      : stopwatchAccumulatedMs;

  const isTimerFinal5s =
    mode === 'timer' &&
    timerStatus === 'running' &&
    timerRemainingMs > 0 &&
    timerRemainingMs <= 5000;

  const isTimerResting =
    mode === 'timer' && timerStatus === 'running' && timerRemainingMs > 5000;

  const dockTone: SemanticTone = isTimerFinal5s
    ? 'warning'
    : isTimerResting
      ? 'rest'
      : 'neutral';

  const dockAccentColor =
    dockTone === 'warning'
      ? theme.accent.warning
      : dockTone === 'rest'
        ? theme.accent.rest
        : theme.text.primary;

  const useNativeGlass =
    Platform.OS === 'ios' &&
    isLiquidGlassAvailable() &&
    !isHighContrast &&
    !reduceTransparency;

  const handleModeSwitch = (nextMode: DockClockMode) => {
    if (nextMode === mode) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setMode(nextMode);
  };

  const handleTimerToggle = () => {
    const currentMs = Date.now();
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    if (timerStatus === 'running' && timerTargetEndAtMs !== null) {
      const remainingMs = Math.max(0, timerTargetEndAtMs - currentMs);
      setTimerStatus('paused');
      setTimerTargetEndAtMs(null);
      setTimerPausedRemainingMs(remainingMs);
      return;
    }

    const baseRemainingMs =
      timerPausedRemainingMs > 0 ? timerPausedRemainingMs : timerTotalSec * 1000;
    didNotifyFinishRef.current = false;
    lastWarningSecondRef.current = null;
    setTimerStatus('running');
    setTimerTargetEndAtMs(currentMs + baseRemainingMs);
    setNowMs(currentMs);
  };

  const handleTimerAdjust = (deltaSec: number) => {
    const currentMs = Date.now();
    const deltaMs = deltaSec * 1000;

    if (timerStatus === 'running' && timerTargetEndAtMs !== null) {
      const nextRemainingMs = Math.max(
        5000,
        timerTargetEndAtMs - currentMs + deltaMs,
      );
      const nextTotalSec = Math.max(
        timerTotalSec,
        Math.ceil(nextRemainingMs / 1000),
      );
      setTimerTargetEndAtMs(currentMs + nextRemainingMs);
      setTimerTotalSec(nextTotalSec);
      setNowMs(currentMs);
      return;
    }

    const nextRemainingMs = Math.max(5000, timerPausedRemainingMs + deltaMs);
    const nextTotalSec = Math.ceil(nextRemainingMs / 1000);
    setTimerPausedRemainingMs(nextRemainingMs);
    setTimerTotalSec(nextTotalSec);
  };

  const handleTimerSkip = () => {
    didNotifyFinishRef.current = false;
    lastWarningSecondRef.current = null;
    setTimerStatus('idle');
    setTimerTargetEndAtMs(null);
    setTimerPausedRemainingMs(initialTimerSec * 1000);
    setTimerTotalSec(initialTimerSec);
  };

  const handleStopwatchToggle = () => {
    const currentMs = Date.now();
    if (stopwatchStatus === 'running' && stopwatchStartedAtMs !== null) {
      setStopwatchAccumulatedMs(
        (prev) => prev + Math.max(0, currentMs - stopwatchStartedAtMs),
      );
      setStopwatchStartedAtMs(null);
      setStopwatchStatus('idle');
      return;
    }

    setStopwatchStartedAtMs(currentMs);
    setStopwatchStatus('running');
    setNowMs(currentMs);
  };

  const handleStopwatchReset = () => {
    setStopwatchStatus('idle');
    setStopwatchStartedAtMs(null);
    setStopwatchAccumulatedMs(0);
  };

  const modeSwitcher = (
    <View style={styles.switchRow}>
      <Pressable
        onPress={() => handleModeSwitch('timer')}
        accessibilityRole="tab"
        accessibilityState={{ selected: mode === 'timer' }}
        accessibilityLabel="Modalità Timer"
        style={[
          styles.switchSegment,
          mode === 'timer' && {
            backgroundColor: theme.isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : '#E2E8F0',
          },
        ]}
      >
        <AppSymbol
          name="timer"
          size={13}
          color={mode === 'timer' ? theme.text.primary : theme.text.secondary}
          weight="semibold"
        />
        <Text
          style={[
            typography.micro,
            {
              color:
                mode === 'timer' ? theme.text.primary : theme.text.secondary,
            },
          ]}
        >
          Timer
        </Text>
      </Pressable>

      <Pressable
        onPress={() => handleModeSwitch('stopwatch')}
        accessibilityRole="tab"
        accessibilityState={{ selected: mode === 'stopwatch' }}
        accessibilityLabel="Modalità Cronometro"
        style={[
          styles.switchSegment,
          mode === 'stopwatch' && {
            backgroundColor: theme.isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : '#E2E8F0',
          },
        ]}
      >
        <AppSymbol
          name="stopwatch"
          size={13}
          color={
            mode === 'stopwatch' ? theme.text.primary : theme.text.secondary
          }
          weight="semibold"
        />
        <Text
          style={[
            typography.micro,
            {
              color:
                mode === 'stopwatch'
                  ? theme.text.primary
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
    <View style={styles.dockInner}>
      <View style={styles.topBarRow}>
        {modeSwitcher}

        {mode === 'timer' && timerStatus !== 'idle' ? (
          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                  () => {},
                );
              }
              handleTimerSkip();
            }}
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
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              Salta
            </Text>
          </Pressable>
        ) : (
          <Text
            style={[
              typography.micro,
              {
                color:
                  dockTone === 'warning'
                    ? theme.accent.warning
                    : dockTone === 'rest'
                      ? theme.accent.rest
                      : theme.text.muted,
              },
            ]}
          >
            {mode === 'timer'
              ? isTimerFinal5s
                ? 'ULTIMI 5S'
                : isTimerResting
                  ? 'RECUPERO'
                  : 'PRONTO'
              : stopwatchStatus === 'running'
                ? 'IN CORSO'
                : 'FERMO'}
          </Text>
        )}
      </View>

      {mode === 'timer' ? (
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
              timerStatus === 'running'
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
                name={timerStatus === 'running' ? 'pause.fill' : 'play.fill'}
                size={15}
                color={dockAccentColor}
                weight="bold"
              />
              <MonoText variant="displayTimer" color={dockAccentColor}>
                {formatClockMs(timerRemainingMs, true)}
              </MonoText>
            </View>

            <View
              style={[
                styles.progressTrack,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.14)'
                    : '#E2E8F0',
                },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${timerProgressRatio * 100}%`,
                    backgroundColor:
                      dockTone === 'neutral'
                        ? theme.text.primary
                        : dockAccentColor,
                  },
                ]}
              />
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
            <MonoText variant="displayTimer" color={theme.text.primary}>
              {formatClockMs(stopwatchElapsedMs, false)}
            </MonoText>
          </View>

          <View style={styles.stopwatchActions}>
            {stopwatchStatus === 'idle' && stopwatchElapsedMs > 0 ? (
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
              tone={stopwatchStatus === 'running' ? 'danger' : 'success'}
              icon={stopwatchStatus === 'running' ? 'stop.fill' : 'play.fill'}
              label={stopwatchStatus === 'running' ? 'Stop' : 'Avvia'}
              accessibilityLabel={
                stopwatchStatus === 'running'
                  ? 'Ferma cronometro'
                  : 'Avvia cronometro'
              }
              onPress={handleStopwatchToggle}
            />
          </View>
        </View>
      )}
    </View>
  );

  if (useNativeGlass) {
    return (
      <GlassContainer spacing={8} style={[styles.containerShadow, style]}>
        <GlassView
          glassEffectStyle="regular"
          isInteractive
          tintColor={theme.glass.semanticTints[dockTone]}
          colorScheme={theme.isDark ? 'dark' : 'light'}
          style={styles.dockGlass}
        >
          {dockBody}
        </GlassView>
      </GlassContainer>
    );
  }

  const fallbackBg =
    dockTone === 'warning'
      ? isHighContrast
        ? '#FFF7ED'
        : '#231A12'
      : dockTone === 'rest'
        ? isHighContrast
          ? '#F0FDFA'
          : '#112120'
        : theme.isDark
          ? '#16161A'
          : '#FFFFFF';

  const fallbackBorder =
    dockTone === 'warning'
      ? theme.accent.warning
      : dockTone === 'rest'
        ? theme.accent.rest
        : theme.glass.border;

  return (
    <View
      style={[
        styles.containerShadow,
        styles.dockFallback,
        {
          backgroundColor: fallbackBg,
          borderColor: fallbackBorder,
          borderWidth: isHighContrast ? 1.5 : 1,
        },
        style,
      ]}
    >
      {dockBody}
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
    borderRadius: 28,
    overflow: 'hidden',
  },
  dockFallback: {
    borderRadius: 28,
    overflow: 'hidden',
  },
  dockInner: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.md,
    gap: spacing.sm + 2,
  },
  topBarRow: {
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
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  skipPill: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  controlsRow: {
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
    gap: 6,
    paddingHorizontal: spacing.xs,
  },
  centerTimerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  progressTrack: {
    width: '100%',
    maxWidth: 132,
    height: 3.5,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  stopwatchDisplay: {
    paddingLeft: spacing.xs,
    justifyContent: 'center',
  },
  stopwatchActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
