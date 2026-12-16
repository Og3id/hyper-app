import type { DomainSetType } from './volume';

export type ClockMode = 'timer' | 'stopwatch';
export type TimerStatus = 'idle' | 'running' | 'paused';
export type StopwatchStatus = 'idle' | 'running';

export interface ActiveClockState {
  readonly sessionId: string | null;
  readonly mode: ClockMode;
  readonly timerStatus: TimerStatus;
  readonly timerTotalSec: number;
  readonly timerTargetEndAtMs: number | null;
  readonly timerPausedRemainingMs: number | null;
  readonly stopwatchStatus: StopwatchStatus;
  readonly stopwatchStartedAtMs: number | null;
  readonly stopwatchAccumulatedMs: number;
  readonly updatedAtMs: number;
}

export interface TimerSnapshot {
  readonly remainingMs: number;
  readonly progress: number;
  readonly isRunning: boolean;
  readonly isPaused: boolean;
  readonly isWarning: boolean;
  readonly isFinished: boolean;
}

export interface SupersetPeerProgress {
  readonly sessionExerciseId: string;
  readonly isSkipped: boolean;
  readonly completedWorkingSetsCount: number;
}

export interface AutoStartRestParams {
  readonly autoStartEnabled: boolean;
  readonly setType: DomainSetType;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly supersetGroupId?: string | null;
  readonly currentExerciseId?: string;
  readonly currentCompletedWorkingSetsCount?: number;
  readonly supersetPeers?: readonly SupersetPeerProgress[];
}

export type AutoStartRestReason =
  | 'disabled'
  | 'drop_set'
  | 'myo_reps'
  | 'warmup'
  | 'superset_pending_peer'
  | 'superset_round_complete'
  | 'normal'
  | 'zero_duration';

export interface AutoStartRestDecision {
  readonly shouldStart: boolean;
  readonly durationSec: number;
  readonly reason: AutoStartRestReason;
}

export function createInitialClockState(params?: {
  sessionId?: string | null;
  defaultTimerSec?: number;
  nowMs?: number;
}): ActiveClockState {
  const defaultSec = Math.max(0, Math.round(params?.defaultTimerSec ?? 90));
  return {
    sessionId: params?.sessionId ?? null,
    mode: 'timer',
    timerStatus: 'idle',
    timerTotalSec: defaultSec,
    timerTargetEndAtMs: null,
    timerPausedRemainingMs: null,
    stopwatchStatus: 'idle',
    stopwatchStartedAtMs: null,
    stopwatchAccumulatedMs: 0,
    updatedAtMs: params?.nowMs ?? 0,
  };
}

export function startRestTimer(
  state: ActiveClockState,
  durationSec: number,
  nowMs: number,
): ActiveClockState {
  const safeDuration = Math.max(0, Math.round(durationSec));
  if (safeDuration <= 0) {
    return {
      ...state,
      mode: 'timer',
      timerStatus: 'idle',
      timerTotalSec: 0,
      timerTargetEndAtMs: null,
      timerPausedRemainingMs: null,
      updatedAtMs: nowMs,
    };
  }

  return {
    ...state,
    mode: 'timer',
    timerStatus: 'running',
    timerTotalSec: safeDuration,
    timerTargetEndAtMs: nowMs + safeDuration * 1000,
    timerPausedRemainingMs: null,
    updatedAtMs: nowMs,
  };
}

export function pauseRestTimer(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  if (state.timerStatus !== 'running' || state.timerTargetEndAtMs === null) {
    return state;
  }

  const remainingMs = Math.max(0, state.timerTargetEndAtMs - nowMs);
  if (remainingMs === 0) {
    return {
      ...state,
      timerStatus: 'idle',
      timerTargetEndAtMs: null,
      timerPausedRemainingMs: 0,
      updatedAtMs: nowMs,
    };
  }

  return {
    ...state,
    timerStatus: 'paused',
    timerTargetEndAtMs: null,
    timerPausedRemainingMs: remainingMs,
    updatedAtMs: nowMs,
  };
}

export function resumeRestTimer(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  if (state.timerStatus !== 'paused') {
    return state;
  }

  const remainingMs = Math.max(0, state.timerPausedRemainingMs ?? 0);
  if (remainingMs === 0) {
    return {
      ...state,
      timerStatus: 'idle',
      timerTargetEndAtMs: null,
      timerPausedRemainingMs: 0,
      updatedAtMs: nowMs,
    };
  }

  return {
    ...state,
    mode: 'timer',
    timerStatus: 'running',
    timerTargetEndAtMs: nowMs + remainingMs,
    timerPausedRemainingMs: null,
    updatedAtMs: nowMs,
  };
}

export function adjustRestTimer(
  state: ActiveClockState,
  deltaSec: number,
  nowMs: number,
): ActiveClockState {
  const deltaMs = Math.round(deltaSec * 1000);

  if (state.timerStatus === 'running' && state.timerTargetEndAtMs !== null) {
    const currentRemainingMs = Math.max(0, state.timerTargetEndAtMs - nowMs);
    const nextRemainingMs = Math.max(0, currentRemainingMs + deltaMs);
    const nextTotalSec = Math.max(
      state.timerTotalSec,
      Math.ceil(nextRemainingMs / 1000),
    );

    if (nextRemainingMs === 0) {
      return {
        ...state,
        timerStatus: 'idle',
        timerTotalSec: nextTotalSec,
        timerTargetEndAtMs: null,
        timerPausedRemainingMs: 0,
        updatedAtMs: nowMs,
      };
    }

    return {
      ...state,
      timerTotalSec: nextTotalSec,
      timerTargetEndAtMs: nowMs + nextRemainingMs,
      updatedAtMs: nowMs,
    };
  }

  if (state.timerStatus === 'paused') {
    const currentRemainingMs = Math.max(0, state.timerPausedRemainingMs ?? 0);
    const nextRemainingMs = Math.max(0, currentRemainingMs + deltaMs);
    const nextTotalSec = Math.max(
      state.timerTotalSec,
      Math.ceil(nextRemainingMs / 1000),
    );

    if (nextRemainingMs === 0) {
      return {
        ...state,
        timerStatus: 'idle',
        timerTotalSec: nextTotalSec,
        timerTargetEndAtMs: null,
        timerPausedRemainingMs: 0,
        updatedAtMs: nowMs,
      };
    }

    return {
      ...state,
      timerTotalSec: nextTotalSec,
      timerPausedRemainingMs: nextRemainingMs,
      updatedAtMs: nowMs,
    };
  }

  // Idle: adjust default total duration cleanly
  const nextTotalSec = Math.max(0, state.timerTotalSec + Math.round(deltaSec));
  return {
    ...state,
    timerTotalSec: nextTotalSec,
    updatedAtMs: nowMs,
  };
}

export function skipRestTimer(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  return {
    ...state,
    timerStatus: 'idle',
    timerTargetEndAtMs: null,
    timerPausedRemainingMs: null,
    updatedAtMs: nowMs,
  };
}

export function getTimerSnapshot(
  state: ActiveClockState,
  nowMs: number,
  warningSec = 3,
): TimerSnapshot {
  const totalMs = Math.max(0, state.timerTotalSec * 1000);
  const safeWarningMs = Math.max(0, warningSec * 1000);

  if (state.timerStatus === 'running' && state.timerTargetEndAtMs !== null) {
    const remainingMs = Math.max(0, state.timerTargetEndAtMs - nowMs);
    const isFinished = remainingMs === 0;
    const isRunning = !isFinished;
    const isWarning =
      isRunning && safeWarningMs > 0 && remainingMs <= safeWarningMs;
    const progress =
      totalMs > 0 ? Math.min(1, Math.max(0, remainingMs / totalMs)) : 0;

    return {
      remainingMs,
      progress,
      isRunning,
      isPaused: false,
      isWarning,
      isFinished,
    };
  }

  if (state.timerStatus === 'paused') {
    const remainingMs = Math.max(0, state.timerPausedRemainingMs ?? 0);
    const isFinished = remainingMs === 0;
    const progress =
      totalMs > 0 ? Math.min(1, Math.max(0, remainingMs / totalMs)) : 0;

    return {
      remainingMs,
      progress,
      isRunning: false,
      isPaused: !isFinished,
      isWarning: false,
      isFinished,
    };
  }

  return {
    remainingMs: 0,
    progress: 0,
    isRunning: false,
    isPaused: false,
    isWarning: false,
    isFinished: false,
  };
}

export function startStopwatch(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  if (state.stopwatchStatus === 'running') {
    return {
      ...state,
      mode: 'stopwatch',
    };
  }

  return {
    ...state,
    mode: 'stopwatch',
    stopwatchStatus: 'running',
    stopwatchStartedAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export function pauseStopwatch(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  if (
    state.stopwatchStatus !== 'running' ||
    state.stopwatchStartedAtMs === null
  ) {
    return state;
  }

  const deltaMs = Math.max(0, nowMs - state.stopwatchStartedAtMs);
  return {
    ...state,
    stopwatchStatus: 'idle',
    stopwatchStartedAtMs: null,
    stopwatchAccumulatedMs: state.stopwatchAccumulatedMs + deltaMs,
    updatedAtMs: nowMs,
  };
}

export function resetStopwatch(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  return {
    ...state,
    stopwatchStatus: 'idle',
    stopwatchStartedAtMs: null,
    stopwatchAccumulatedMs: 0,
    updatedAtMs: nowMs,
  };
}

export function getStopwatchElapsedMs(
  state: ActiveClockState,
  nowMs: number,
): number {
  if (
    state.stopwatchStatus === 'running' &&
    state.stopwatchStartedAtMs !== null
  ) {
    return (
      state.stopwatchAccumulatedMs +
      Math.max(0, nowMs - state.stopwatchStartedAtMs)
    );
  }
  return Math.max(0, state.stopwatchAccumulatedMs);
}

/**
 * Resolves whether the rest timer should auto-start after completing a set,
 * following AGENTS.md rules for Supersets, Drop-sets ('D'), Myo-reps ('M'), and Warmup ('W').
 */
export function resolveAutoStartRest(
  params: AutoStartRestParams,
): AutoStartRestDecision {
  if (!params.autoStartEnabled) {
    return { shouldStart: false, durationSec: 0, reason: 'disabled' };
  }

  if (params.setType === 'D') {
    return { shouldStart: false, durationSec: 0, reason: 'drop_set' };
  }

  if (params.setType === 'M') {
    const duration = Math.max(0, Math.round(params.myoRestSec));
    return duration > 0
      ? { shouldStart: true, durationSec: duration, reason: 'myo_reps' }
      : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  if (params.setType === 'W') {
    const duration = Math.max(0, Math.round(params.warmupRestSec));
    return duration > 0
      ? { shouldStart: true, durationSec: duration, reason: 'warmup' }
      : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  // Superset check for working sets ('N' or 'F')
  if (params.supersetGroupId && params.supersetPeers) {
    const currentCount = params.currentCompletedWorkingSetsCount ?? 1;
    const pendingPeer = params.supersetPeers.some(
      (peer) =>
        !peer.isSkipped &&
        peer.sessionExerciseId !== params.currentExerciseId &&
        peer.completedWorkingSetsCount < currentCount,
    );

    if (pendingPeer) {
      return {
        shouldStart: false,
        durationSec: 0,
        reason: 'superset_pending_peer',
      };
    }

    const duration = Math.max(0, Math.round(params.restSec));
    return duration > 0
      ? {
          shouldStart: true,
          durationSec: duration,
          reason: 'superset_round_complete',
        }
      : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  const duration = Math.max(0, Math.round(params.restSec));
  return duration > 0
    ? { shouldStart: true, durationSec: duration, reason: 'normal' }
    : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
}
