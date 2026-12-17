import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { getTimerSnapshot } from '@/domain/clock';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * Single foreground observer for the persisted UTC rest timer.
 * Triggers warning haptics on the final countdown seconds and completes
 * the timer cleanly when it reaches 0, including after returning from background.
 */
export function ActiveClockWatcher() {
  const clock = useActiveSessionStore((state) => state.clock);
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const restWarningSec = useSettingsStore(
    (state) => state.settings.rest_countdown_warning_sec,
  );
  const completeTimerCountdown = useActiveSessionStore(
    (state) => state.completeTimerCountdown,
  );

  const lastWarningSecondRef = useRef<number | null>(null);
  const finishedTargetRef = useRef<number | null>(null);

  useEffect(() => {
    if (clock.timerStatus !== 'running' || clock.timerTargetEndAtMs === null) {
      lastWarningSecondRef.current = null;
      return;
    }

    const targetEndAtMs = clock.timerTargetEndAtMs;

    const checkTick = () => {
      const nowMs = Date.now();
      const snapshot = getTimerSnapshot(clock, nowMs, restWarningSec);

      if (snapshot.isFinished) {
        if (finishedTargetRef.current !== targetEndAtMs) {
          finishedTargetRef.current = targetEndAtMs;
          lastWarningSecondRef.current = null;
          completeTimerCountdown();
        }
        return;
      }

      const remainingSecCeil = Math.ceil(snapshot.remainingMs / 1000);
      if (
        restWarningSec > 0 &&
        remainingSecCeil > 0 &&
        remainingSecCeil <= restWarningSec &&
        lastWarningSecondRef.current !== remainingSecCeil
      ) {
        lastWarningSecondRef.current = remainingSecCeil;
        if (hapticsEnabled && Platform.OS !== 'web') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(
            () => {},
          );
        }
      }
    };

    checkTick();
    const interval = setInterval(checkTick, 200);
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkTick();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [clock, hapticsEnabled, restWarningSec, completeTimerCountdown]);

  return null;
}
