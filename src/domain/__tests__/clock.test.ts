import { describe, expect, it } from 'vitest';

import {
  adjustRestTimer,
  buildStandardRestPresetSeconds,
  createInitialClockState,
  formatStopwatchCentiseconds,
  getStopwatchElapsedMs,
  getTimerSnapshot,
  pauseRestTimer,
  pauseStopwatch,
  resetStopwatch,
  resolveAutoStartRest,
  resolveMiniBarTimerColorState,
  resolveTimerProgressBarTone,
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

    const snap45 = getTimerSnapshot(clock, T0 + 45_000, 3);
    expect(snap45.remainingMs).toBe(45_000);
    expect(snap45.progress).toBeCloseTo(0.5, 4);
    expect(snap45.isRunning).toBe(true);
    expect(snap45.isWarning).toBe(false);
    expect(snap45.isFinished).toBe(false);

    clock = pauseRestTimer(clock, T0 + 45_000);
    const snapPaused = getTimerSnapshot(clock, T0 + 65_000, 3);
    expect(snapPaused.remainingMs).toBe(45_000);
    expect(snapPaused.isPaused).toBe(true);
    expect(snapPaused.isRunning).toBe(false);

    clock = resumeRestTimer(clock, T0 + 65_000);
    clock = adjustRestTimer(clock, 15, T0 + 65_000);
    expect(getTimerSnapshot(clock, T0 + 65_000).remainingMs).toBe(60_000);

    clock = adjustRestTimer(clock, 60, T0 + 65_000);
    expect(clock.timerTotalSec).toBe(120);
    expect(getTimerSnapshot(clock, T0 + 65_000).remainingMs).toBe(120_000);

    clock = adjustRestTimer(clock, -15, T0 + 65_000);
    expect(getTimerSnapshot(clock, T0 + 65_000).remainingMs).toBe(105_000);

    const snapWarning = getTimerSnapshot(clock, T0 + 65_000 + 102_500, 3);
    expect(snapWarning.remainingMs).toBe(2500);
    expect(snapWarning.isWarning).toBe(true);
    expect(snapWarning.isRunning).toBe(true);

    const snapExpired = getTimerSnapshot(clock, T0 + 600_000, 3);
    expect(snapExpired.remainingMs).toBe(0);
    expect(snapExpired.progress).toBe(0);
    expect(snapExpired.isFinished).toBe(true);
    expect(snapExpired.isRunning).toBe(false);
    expect(snapExpired.isWarning).toBe(false);

    clock = skipRestTimer(clock, T0 + 600_000);
    expect(clock.timerStatus).toBe('idle');
    expect(getTimerSnapshot(clock, T0 + 600_000).isFinished).toBe(false);
  });

  it('guards against NaN and Infinity inputs without corrupting timer or stopwatch state', () => {
    const initial = createInitialClockState({
      defaultTimerSec: Number.NaN,
      nowMs: Number.NaN,
    });
    expect(initial.timerTotalSec).toBe(90);
    expect(initial.updatedAtMs).toBe(0);

    const running = startRestTimer(initial, 90, T0);
    expect(startRestTimer(running, Number.NaN, T0)).toBe(running);
    expect(startRestTimer(running, Number.POSITIVE_INFINITY, T0)).toBe(running);
    expect(adjustRestTimer(running, Number.NaN, T0 + 1000)).toBe(running);
    expect(pauseRestTimer(running, Number.NaN)).toBe(running);

    const paused = pauseRestTimer(running, T0 + 10_000);
    expect(resumeRestTimer(paused, Number.NaN)).toBe(paused);

    const badSnapshot = getTimerSnapshot(running, Number.NaN, Number.NaN);
    expect(badSnapshot.remainingMs).toBe(0);
    expect(Number.isFinite(badSnapshot.progress)).toBe(true);

    const swRunning = startStopwatch(initial, T0);
    expect(getStopwatchElapsedMs(swRunning, Number.NaN)).toBe(0);
    expect(getStopwatchElapsedMs(swRunning, Number.POSITIVE_INFINITY)).toBe(0);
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

    expect(getStopwatchElapsedMs(clock, T0 + 45_000)).toBe(45_000);

    clock = pauseStopwatch(clock, T0 + 45_000);
    expect(getStopwatchElapsedMs(clock, T0 + 75_000)).toBe(45_000);

    clock = startStopwatch(clock, T0 + 75_000);
    expect(getStopwatchElapsedMs(clock, T0 + 90_000)).toBe(60_000);

    clock = resetStopwatch(clock, T0 + 90_000);
    expect(getStopwatchElapsedMs(clock, T0 + 100_000)).toBe(0);
  });

  it('formats stopwatch centiseconds as MM:SS.cc and HH:MM:SS.cc over 1 hour', () => {
    expect(formatStopwatchCentiseconds(0)).toBe('00:00.00');
    expect(formatStopwatchCentiseconds(-500)).toBe('00:00.00');
    expect(formatStopwatchCentiseconds(Number.NaN)).toBe('00:00.00');
    expect(formatStopwatchCentiseconds(Number.POSITIVE_INFINITY)).toBe('00:00.00');
    expect(formatStopwatchCentiseconds(9)).toBe('00:00.00');
    expect(formatStopwatchCentiseconds(10)).toBe('00:00.01');
    expect(formatStopwatchCentiseconds(14_387)).toBe('00:14.38');
    expect(formatStopwatchCentiseconds(59 * 60_000 + 59_999)).toBe('59:59.99');
    expect(formatStopwatchCentiseconds(3_600_000)).toBe('01:00:00.00');
    expect(formatStopwatchCentiseconds(3_600_000 + 2 * 60_000 + 5_095)).toBe(
      '01:02:05.09',
    );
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

  it('handles drop-set clusters (mother -> child -> final child), Myo-reps (M), and Warmup (W)', () => {
    // Mother set ('N') with pending drop child -> no timer
    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'N',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
        hasPendingDropChildren: true,
      }),
    ).toEqual({ shouldStart: false, durationSec: 0, reason: 'drop_set' });

    // Intermediate drop child ('D') with another pending drop -> no timer
    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'D',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
        hasPendingDropChildren: true,
      }),
    ).toEqual({ shouldStart: false, durationSec: 0, reason: 'drop_set' });

    // Final drop child ('D') with hasPendingDropChildren: false -> starts standard rest!
    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'D',
        restSec: 120,
        warmupRestSec: 60,
        myoRestSec: 15,
        hasPendingDropChildren: false,
      }),
    ).toEqual({
      shouldStart: true,
      durationSec: 120,
      reason: 'drop_cluster_complete',
    });

    // Drop set without explicit flag defaults safely to no auto-start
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

  it('handles 2-exercise, 3-exercise, skipped, and asymmetric (4 vs 3 sets) supersets', () => {
    // 2-exercise superset: Ex 1 finishes set 1, Ex 2 has 0/3 -> no timer
    expect(
      resolveAutoStartRest({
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
            plannedWorkingSetsCount: 4,
          },
          {
            sessionExerciseId: 'ex-2',
            isSkipped: false,
            completedWorkingSetsCount: 0,
            plannedWorkingSetsCount: 3,
          },
        ],
      }),
    ).toEqual({
      shouldStart: false,
      durationSec: 0,
      reason: 'superset_pending_peer',
    });

    // Asymmetric 4 vs 3 superset: Ex 1 finishes set 4 while Ex 2 already finished 3/3 planned sets -> starts rest!
    expect(
      resolveAutoStartRest({
        autoStartEnabled: true,
        setType: 'N',
        restSec: 90,
        warmupRestSec: 60,
        myoRestSec: 15,
        supersetGroupId: 'ss-A',
        currentExerciseId: 'ex-1',
        currentCompletedWorkingSetsCount: 4,
        supersetPeers: [
          {
            sessionExerciseId: 'ex-1',
            isSkipped: false,
            completedWorkingSetsCount: 4,
            plannedWorkingSetsCount: 4,
          },
          {
            sessionExerciseId: 'ex-2',
            isSkipped: false,
            completedWorkingSetsCount: 3,
            plannedWorkingSetsCount: 3,
          },
        ],
      }),
    ).toEqual({
      shouldStart: true,
      durationSec: 90,
      reason: 'superset_round_complete',
    });

    // 3-exercise superset with Ex 3 skipped -> completing Ex 2 completes the round
    expect(
      resolveAutoStartRest({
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
      }),
    ).toEqual({
      shouldStart: true,
      durationSec: 120,
      reason: 'superset_round_complete',
    });
  });

  describe('resolveMiniBarTimerColorState (3 dynamic colors)', () => {
    it('returns neutral when timer is stopped, paused, or at 0 seconds', () => {
      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: false,
          remainingSeconds: 0,
          warningThresholdSeconds: 3,
        }),
      ).toBe('neutral');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: false,
          remainingSeconds: 45,
          warningThresholdSeconds: 3,
        }),
      ).toBe('neutral');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: false,
          remainingSeconds: 2,
          warningThresholdSeconds: 3,
        }),
      ).toBe('neutral');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 0,
          warningThresholdSeconds: 3,
        }),
      ).toBe('neutral');
    });

    it('returns active (green) when timer is running strictly above warning threshold', () => {
      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 60,
          warningThresholdSeconds: 3,
        }),
      ).toBe('active');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 4,
          warningThresholdSeconds: 3,
        }),
      ).toBe('active');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 6,
          warningThresholdSeconds: 5,
        }),
      ).toBe('active');
    });

    it('returns warning (orange) when timer is running exactly on or below warning threshold', () => {
      // Esattamente sulla soglia
      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 3,
          warningThresholdSeconds: 3,
        }),
      ).toBe('warning');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 5,
          warningThresholdSeconds: 5,
        }),
      ).toBe('warning');

      // Sotto soglia
      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 2,
          warningThresholdSeconds: 3,
        }),
      ).toBe('warning');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 1,
          warningThresholdSeconds: 5,
        }),
      ).toBe('warning');
    });

    it('keeps active (green) until 0 when warningThresholdSeconds is 0 (disabled)', () => {
      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 30,
          warningThresholdSeconds: 0,
        }),
      ).toBe('active');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 3,
          warningThresholdSeconds: 0,
        }),
      ).toBe('active');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 1,
          warningThresholdSeconds: 0,
        }),
      ).toBe('active');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 0,
          warningThresholdSeconds: 0,
        }),
      ).toBe('neutral');
    });

    it('safely guards NaN and negative values', () => {
      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: Number.NaN,
          warningThresholdSeconds: 3,
        }),
      ).toBe('neutral');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: -5,
          warningThresholdSeconds: 3,
        }),
      ).toBe('neutral');

      expect(
        resolveMiniBarTimerColorState({
          isTimerRunning: true,
          remainingSeconds: 2,
          warningThresholdSeconds: -3,
        }),
      ).toBe('active');
    });
  });

  describe('resolveTimerProgressBarTone (R25 main timer progress line)', () => {
    it('returns positive (green) when running normally', () => {
      expect(
        resolveTimerProgressBarTone({
          isRunning: true,
          isWarning: false,
        }),
      ).toBe('positive');
    });

    it('returns warning (orange) when running inside warning threshold', () => {
      expect(
        resolveTimerProgressBarTone({
          isRunning: true,
          isWarning: true,
        }),
      ).toBe('warning');
    });

    it('returns neutral when paused or idle (even if warning flag is true)', () => {
      expect(
        resolveTimerProgressBarTone({
          isRunning: false,
          isWarning: false,
        }),
      ).toBe('neutral');

      expect(
        resolveTimerProgressBarTone({
          isRunning: false,
          isWarning: true,
        }),
      ).toBe('neutral');
    });
  });

  describe('buildStandardRestPresetSeconds (R40 canonical rest scale)', () => {
    const EXPECTED_WITHOUT_OFF = [
      15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240,
      255, 270, 285, 300, 330, 360, 390, 420, 450, 480, 510, 540, 570, 600,
    ];

    it('generates exact 15s steps from 15s to 300s (5:00) and 30s steps from 330s to 600s (10:00) without Off', () => {
      const defaultScale = buildStandardRestPresetSeconds();
      const explicitNoOff = buildStandardRestPresetSeconds({ includeOff: false });

      expect(defaultScale).toEqual(EXPECTED_WITHOUT_OFF);
      expect(explicitNoOff).toEqual(EXPECTED_WITHOUT_OFF);
      expect(defaultScale).toHaveLength(30);
      expect(defaultScale[0]).toBe(15);
      expect(defaultScale[19]).toBe(300);
      expect(defaultScale[20]).toBe(330);
      expect(defaultScale[defaultScale.length - 1]).toBe(600);

      for (let i = 1; i <= 19; i += 1) {
        expect(defaultScale[i] - defaultScale[i - 1]).toBe(15);
      }
      for (let i = 20; i < defaultScale.length; i += 1) {
        expect(defaultScale[i] - defaultScale[i - 1]).toBe(30);
      }
    });

    it('prepends 0 (Off) when includeOff is true and returns a fresh array on each call', () => {
      const withOff = buildStandardRestPresetSeconds({ includeOff: true });
      const withOffSecond = buildStandardRestPresetSeconds({ includeOff: true });

      expect(withOff).toEqual([0, ...EXPECTED_WITHOUT_OFF]);
      expect(withOff).toHaveLength(31);
      expect(withOff[0]).toBe(0);
      expect(withOff[1]).toBe(15);
      expect(withOff[withOff.length - 1]).toBe(600);

      withOff.push(999);
      expect(withOffSecond).toHaveLength(31);
    });
  });
});
