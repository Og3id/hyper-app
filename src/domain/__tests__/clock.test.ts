import { describe, expect, it } from 'vitest';

import {
  adjustRestTimer,
  createInitialClockState,
  getStopwatchElapsedMs,
  getTimerSnapshot,
  pauseRestTimer,
  pauseStopwatch,
  resetStopwatch,
  resolveAutoStartRest,
  resumeRestTimer,
  skipRestTimer,
  startRestTimer,
  startStopwatch,
} from '../clock';

describe('clock (UTC timestamp timer & stopwatch)', () => {
  const T0 = 1_700_000_000_000;

  it('tracks timer accurately across +45s jump, pause, resume, +15s, -15s, and background expiration', () => {
    let clock = createInitialClockState({ sessionId: 's1', nowMs: T0 });
    clock = startRestTimer(clock, 90, T0);

    // After +45s jump -> 45s remaining, progress 0.5
    const snap45 = getTimerSnapshot(clock, T0 + 45_000, 3);
    expect(snap45.remainingMs).toBe(45_000);
    expect(snap45.progress).toBeCloseTo(0.5, 4);
    expect(snap45.isRunning).toBe(true);
    expect(snap45.isWarning).toBe(false);
    expect(snap45.isFinished).toBe(false);

    // Pause at +45s, wait 20s in paused state -> still 45s remaining
    clock = pauseRestTimer(clock, T0 + 45_000);
    const snapPaused = getTimerSnapshot(clock, T0 + 65_000, 3);
    expect(snapPaused.remainingMs).toBe(45_000);
    expect(snapPaused.isPaused).toBe(true);
    expect(snapPaused.isRunning).toBe(false);

    // Resume at +65s, then +15s adjustment at +65s -> 60s remaining
    clock = resumeRestTimer(clock, T0 + 65_000);
    clock = adjustRestTimer(clock, 15, T0 + 65_000);
    expect(getTimerSnapshot(clock, T0 + 65_000).remainingMs).toBe(60_000);

    // Expand beyond original 90s total (+60s -> 120s remaining, total updates to 120)
    clock = adjustRestTimer(clock, 60, T0 + 65_000);
    expect(clock.timerTotalSec).toBe(120);
    expect(getTimerSnapshot(clock, T0 + 65_000).remainingMs).toBe(120_000);

    // Subtract 15s -> 105s remaining
    clock = adjustRestTimer(clock, -15, T0 + 65_000);
    expect(getTimerSnapshot(clock, T0 + 65_000).remainingMs).toBe(105_000);

    // Warning window (last 3 seconds)
    const snapWarning = getTimerSnapshot(clock, T0 + 65_000 + 102_500, 3);
    expect(snapWarning.remainingMs).toBe(2500);
    expect(snapWarning.isWarning).toBe(true);
    expect(snapWarning.isRunning).toBe(true);

    // Background expiration (+10 minutes jump)
    const snapExpired = getTimerSnapshot(clock, T0 + 600_000, 3);
    expect(snapExpired.remainingMs).toBe(0);
    expect(snapExpired.progress).toBe(0);
    expect(snapExpired.isFinished).toBe(true);
    expect(snapExpired.isRunning).toBe(false);
    expect(snapExpired.isWarning).toBe(false);

    // Skip resets cleanly to idle
    clock = skipRestTimer(clock, T0 + 600_000);
    expect(clock.timerStatus).toBe('idle');
    expect(getTimerSnapshot(clock, T0 + 600_000).isFinished).toBe(false);
  });

  it('clamps negative timer adjustments to 0 cleanly', () => {
    let clock = createInitialClockState({ nowMs: T0 });
    clock = startRestTimer(clock, 10, T0);
    clock = adjustRestTimer(clock, -30, T0 + 2_000);

    expect(clock.timerStatus).toBe('idle');
    expect(getTimerSnapshot(clock, T0 + 2_000).remainingMs).toBe(0);
  });

  it('tracks stopwatch across time jumps, pause, resume, and reset', () => {
    let clock = createInitialClockState({ nowMs: T0 });
    clock = startStopwatch(clock, T0);

    // +45s jump
    expect(getStopwatchElapsedMs(clock, T0 + 45_000)).toBe(45_000);

    // Pause at +45s, wait 30s -> stays 45s
    clock = pauseStopwatch(clock, T0 + 45_000);
    expect(getStopwatchElapsedMs(clock, T0 + 75_000)).toBe(45_000);

    // Resume at +75s, run 15s -> 60s total
    clock = startStopwatch(clock, T0 + 75_000);
    expect(getStopwatchElapsedMs(clock, T0 + 90_000)).toBe(60_000);

    // Reset -> 0
    clock = resetStopwatch(clock, T0 + 90_000);
    expect(getStopwatchElapsedMs(clock, T0 + 100_000)).toBe(0);
  });
});

describe('resolveAutoStartRest rules', () => {
  it('respects global autoStartEnabled toggle and normal/failure sets', () => {
    expect(
      resolveAutoStartRest({
        autoStartEnabled: false,
        setType: 'N',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: false, durationSec: 0, reason: 'disabled' });

    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'N',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: true, durationSec: 120, reason: 'normal' });

    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'F',
        restSec: 150,
        warmupRestSec: 60,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: true, durationSec: 150, reason: 'normal' });
  });

  it('handles Drop-set (D), Myo-reps (M), and Warmup (W) with 0s vs 60s', () => {
    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'D',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: false, durationSec: 0, reason: 'drop_set' });

    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'M',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: true, durationSec: 15, reason: 'myo_reps' });

    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'W',
        restSec: 120,
        warmupRestSec: 0,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: false, durationSec: 0, reason: 'zero_duration' });

    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'W',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
      }),
    ).toEqual({ shouldStart: true, durationSec: 60, reason: 'warmup' });
  });

  it('starts rest only on the final exercise of a 2-exercise or 3-exercise superset round', () => {
    // 2-exercise superset: Exercise 1 finishes set 1, Exercise 2 has 0 -> no timer
    const ss2First = resolveAutoStartRest({
      autoStartEnabled: true,
      setType: 'N',
      restSec: 90,
      warmupRestSec: 60,
      myoRestSec: 15,
      supersetGroupId: 'ss-A',
      currentExerciseId: 'ex-1',
      currentCompletedWorkingSetsCount: 1,
      supersetPeers: [
        {
          sessionExerciseId: 'ex-1',
          isSkipped: false,
          completedWorkingSetsCount: 1,
        },
        {
          sessionExerciseId: 'ex-2',
          isSkipped: false,
          completedWorkingSetsCount: 0,
        },
      ],
    });
    expect(ss2First).toEqual({
      shouldStart: false,
      durationSec: 0,
      reason: 'superset_pending_peer',
    });

    // Exercise 2 finishes set 1 -> round complete -> starts 90s rest
    const ss2Second = resolveAutoStartRest({
      autoStartEnabled: true,
      setType: 'N',
      restSec: 90,
      warmupRestSec: 60,
      myoRestSec: 15,
      supersetGroupId: 'ss-A',
      currentExerciseId: 'ex-2',
      currentCompletedWorkingSetsCount: 1,
      supersetPeers: [
        {
          sessionExerciseId: 'ex-1',
          isSkipped: false,
          completedWorkingSetsCount: 1,
        },
        {
          sessionExerciseId: 'ex-2',
          isSkipped: false,
          completedWorkingSetsCount: 1,
        },
      ],
    });
    expect(ss2Second).toEqual({
      shouldStart: true,
      durationSec: 90,
      reason: 'superset_round_complete',
    });

    // 3-exercise superset (triset): Ex 2 finishes while Ex 3 still behind -> no timer
    const ss3Middle = resolveAutoStartRest({
      autoStartEnabled: true,
      setType: 'N',
      restSec: 120,
      warmupRestSec: 60,
      myoRestSec: 15,
      supersetGroupId: 'ss-B',
      currentExerciseId: 'ex-2',
      currentCompletedWorkingSetsCount: 2,
      supersetPeers: [
        {
          sessionExerciseId: 'ex-1',
          isSkipped: false,
          completedWorkingSetsCount: 2,
        },
        {
          sessionExerciseId: 'ex-2',
          isSkipped: false,
          completedWorkingSetsCount: 2,
        },
        {
          sessionExerciseId: 'ex-3',
          isSkipped: false,
          completedWorkingSetsCount: 1,
        },
      ],
    });
    expect(ss3Middle.shouldStart).toBe(false);

    // If Ex 3 is skipped, completing Ex 2 DOES complete the round and starts rest!
    const ss3WithSkipped = resolveAutoStartRest({
      autoStartEnabled: true,
      setType: 'N',
      restSec: 120,
      warmupRestSec: 60,
      myoRestSec: 15,
      supersetGroupId: 'ss-B',
      currentExerciseId: 'ex-2',
      currentCompletedWorkingSetsCount: 2,
      supersetPeers: [
        {
          sessionExerciseId: 'ex-1',
          isSkipped: false,
          completedWorkingSetsCount: 2,
        },
        {
          sessionExerciseId: 'ex-2',
          isSkipped: false,
          completedWorkingSetsCount: 2,
        },
        {
          sessionExerciseId: 'ex-3',
          isSkipped: true,
          completedWorkingSetsCount: 1,
        },
      ],
    });
    expect(ss3WithSkipped).toEqual({
      shouldStart: true,
      durationSec: 120,
      reason: 'superset_round_complete',
    });
  });
});
