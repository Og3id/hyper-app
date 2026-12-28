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
  readonly plannedWorkingSetsCount?: number;
}

export interface AutoStartRestParams {
  readonly autoStartEnabled: boolean;
  readonly setType: DomainSetType;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  /** True when another linked drop-set follows immediately in the same cluster. */
  readonly hasPendingDropChildren?: boolean;
  readonly supersetGroupId?: string | null;
  readonly currentExerciseId?: string;
  readonly currentCompletedWorkingSetsCount?: number;
  readonly supersetPeers?: readonly SupersetPeerProgress[];
}

export type AutoStartRestReason =
  | 'disabled'
  | 'drop_set'
  | 'drop_cluster_complete'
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

function safeNonNegNumber(value: number | null | undefined, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

export interface StandardRestPresetOptions {
  readonly includeOff?: boolean;
}

/**
 * Canonical rest timer duration presets shared across all rest pickers in HYPER:
 * - Optional `0` ("Disattivato / Off") when `includeOff: true`
 * - `15s` steps from `15s` (`0:15`) up to `300s` (`5:00`)
 * - `30s` steps from `330s` (`5:30`) up to `600s` (`10:00`)
 */
export function buildStandardRestPresetSeconds(
  options?: StandardRestPresetOptions,
): number[] {
  const presets: number[] = [];

  if (options?.includeOff) {
    presets.push(0);
  }

  for (let sec = 15; sec <= 300; sec += 15) {
    presets.push(sec);
  }

  for (let sec = 330; sec <= 600; sec += 30) {
    presets.push(sec);
  }

  return presets;
}

export function createInitialClockState(params?: {
  sessionId?: string | null;
  defaultTimerSec?: number;
  nowMs?: number;
}): ActiveClockState {
  const defaultSec = Math.round(safeNonNegNumber(params?.defaultTimerSec, 90));
  const nowMs =
    params?.nowMs !== undefined && Number.isFinite(params.nowMs)
      ? params.nowMs
      : 0;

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
    updatedAtMs: nowMs,
  };
}

export function startRestTimer(
  state: ActiveClockState,
  durationSec: number,
  nowMs: number,
): ActiveClockState {
  if (!Number.isFinite(durationSec) || !Number.isFinite(nowMs)) {
    return state;
  }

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
  if (
    !Number.isFinite(nowMs) ||
    state.timerStatus !== 'running' ||
    state.timerTargetEndAtMs === null ||
    !Number.isFinite(state.timerTargetEndAtMs)
  ) {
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
  if (!Number.isFinite(nowMs) || state.timerStatus !== 'paused') {
    return state;
  }

  const remainingMs = safeNonNegNumber(state.timerPausedRemainingMs, 0);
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
  if (!Number.isFinite(deltaSec) || !Number.isFinite(nowMs)) {
    return state;
  }

  const deltaMs = Math.round(deltaSec * 1000);
  const currentTotalSec = safeNonNegNumber(state.timerTotalSec, 0);

  if (
    state.timerStatus === 'running' &&
    state.timerTargetEndAtMs !== null &&
    Number.isFinite(state.timerTargetEndAtMs)
  ) {
    const currentRemainingMs = Math.max(0, state.timerTargetEndAtMs - nowMs);
    const nextRemainingMs = Math.max(0, currentRemainingMs + deltaMs);
    const nextTotalSec = Math.max(
      currentTotalSec,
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
    const currentRemainingMs = safeNonNegNumber(state.timerPausedRemainingMs, 0);
    const nextRemainingMs = Math.max(0, currentRemainingMs + deltaMs);
    const nextTotalSec = Math.max(
      currentTotalSec,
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

  const nextTotalSec = Math.max(0, currentTotalSec + Math.round(deltaSec));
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
  if (!Number.isFinite(nowMs)) {
    return state;
  }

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
  const totalMs = safeNonNegNumber(state.timerTotalSec, 0) * 1000;
  const safeWarningMs = safeNonNegNumber(warningSec, 3) * 1000;

  if (
    state.timerStatus === 'running' &&
    state.timerTargetEndAtMs !== null &&
    Number.isFinite(state.timerTargetEndAtMs) &&
    Number.isFinite(nowMs)
  ) {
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
    const remainingMs = safeNonNegNumber(state.timerPausedRemainingMs, 0);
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
  if (!Number.isFinite(nowMs)) {
    return state;
  }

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
    !Number.isFinite(nowMs) ||
    state.stopwatchStatus !== 'running' ||
    state.stopwatchStartedAtMs === null ||
    !Number.isFinite(state.stopwatchStartedAtMs)
  ) {
    return state;
  }

  const deltaMs = Math.max(0, nowMs - state.stopwatchStartedAtMs);
  const accumulated = safeNonNegNumber(state.stopwatchAccumulatedMs, 0);
  return {
    ...state,
    stopwatchStatus: 'idle',
    stopwatchStartedAtMs: null,
    stopwatchAccumulatedMs: accumulated + deltaMs,
    updatedAtMs: nowMs,
  };
}

export function resetStopwatch(
  state: ActiveClockState,
  nowMs: number,
): ActiveClockState {
  if (!Number.isFinite(nowMs)) {
    return state;
  }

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
  const accumulated = safeNonNegNumber(state.stopwatchAccumulatedMs, 0);
  if (
    state.stopwatchStatus === 'running' &&
    state.stopwatchStartedAtMs !== null &&
    Number.isFinite(state.stopwatchStartedAtMs) &&
    Number.isFinite(nowMs)
  ) {
    return accumulated + Math.max(0, nowMs - state.stopwatchStartedAtMs);
  }
  return accumulated;
}

export type TimerProgressBarTone = 'neutral' | 'positive' | 'warning';

export interface TimerProgressBarToneParams {
  readonly isRunning: boolean;
  readonly isWarning: boolean;
}

/**
 * Resolves the semantic color tone for the active-session main timer progress bar:
 * - `'warning'`  (orange) when the timer is running inside the warning window.
 * - `'positive'` (green)  when the timer is running normally.
 * - `'neutral'`  (theme base neutral) when the timer is idle, paused, or finished.
 */
export function resolveTimerProgressBarTone(
  params: TimerProgressBarToneParams,
): TimerProgressBarTone {
  if (!params.isRunning) {
    return 'neutral';
  }
  return params.isWarning ? 'warning' : 'positive';
}

export type MiniBarTimerColorState = 'neutral' | 'active' | 'warning';

export interface MiniBarTimerColorParams {
  readonly isTimerRunning: boolean;
  readonly remainingSeconds: number;
  readonly warningThresholdSeconds: number;
}

/**
 * Resolves the 3 visual color states for the minimized workout mini-bar timer:
 * 1. `'neutral'` — timer stopped, paused, idle, or finished (0s).
 * 2. `'active'`  — timer running strictly above warning threshold (or threshold disabled at 0).
 * 3. `'warning'` — timer running in the final warning window (`0 < remainingSeconds <= warningThresholdSeconds`).
 */
export function resolveMiniBarTimerColorState(
  params: MiniBarTimerColorParams,
): MiniBarTimerColorState {
  if (
    !params.isTimerRunning ||
    !Number.isFinite(params.remainingSeconds) ||
    params.remainingSeconds <= 0
  ) {
    return 'neutral';
  }

  const threshold =
    Number.isFinite(params.warningThresholdSeconds) &&
    params.warningThresholdSeconds > 0
      ? params.warningThresholdSeconds
      : 0;

  if (threshold > 0 && params.remainingSeconds <= threshold) {
    return 'warning';
  }

  return 'active';
}

/**
 * Formats stopwatch elapsed milliseconds with 2-digit centiseconds:
 * - Under 1 hour: `MM:SS.cc` (e.g. `00:14.38`)
 * - 1 hour or more: `HH:MM:SS.cc` (e.g. `01:02:05.09`)
 */
export function formatStopwatchCentiseconds(elapsedMs: number): string {
  const safeMs =
    typeof elapsedMs === 'number' && Number.isFinite(elapsedMs)
      ? Math.max(0, Math.floor(elapsedMs))
      : 0;
  const totalCentiseconds = Math.floor(safeMs / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const cc = String(centiseconds).padStart(2, '0');

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}.${cc}`;
  }

  return `${mm}:${ss}.${cc}`;
}

/**
 * Resolves whether the rest timer should auto-start after completing a set,
 * following AGENTS.md rules for Supersets (including asymmetric set counts),
 * Drop-set clusters (mother -> child -> final child), Myo-reps ('M'), and Warmup ('W').
 */
export function resolveAutoStartRest(
  params: AutoStartRestParams,
): AutoStartRestDecision {
  if (!params.autoStartEnabled) {
    return { shouldStart: false, durationSec: 0, reason: 'disabled' };
  }

  // If another drop child immediately follows (mother 'N'/'F' or intermediate 'D'), never auto-start
  if (params.hasPendingDropChildren === true) {
    return { shouldStart: false, durationSec: 0, reason: 'drop_set' };
  }

  // Drop-set without explicit hasPendingDropChildren === false defaults to no auto-start
  if (params.setType === 'D' && params.hasPendingDropChildren !== false) {
    return { shouldStart: false, durationSec: 0, reason: 'drop_set' };
  }

  if (params.setType === 'M') {
    const duration = Math.round(safeNonNegNumber(params.myoRestSec, 0));
    return duration > 0
      ? { shouldStart: true, durationSec: duration, reason: 'myo_reps' }
      : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  if (params.setType === 'W') {
    const duration = Math.round(safeNonNegNumber(params.warmupRestSec, 0));
    return duration > 0
      ? { shouldStart: true, durationSec: duration, reason: 'warmup' }
      : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  // Superset check for working sets ('N', 'F') and final drop-set of a cluster ('D' with hasPendingDropChildren === false)
  if (params.supersetGroupId && params.supersetPeers) {
    const currentCount = safeNonNegNumber(
      params.currentCompletedWorkingSetsCount,
      1,
    );
    const pendingPeer = params.supersetPeers.some((peer) => {
      if (peer.isSkipped || peer.sessionExerciseId === params.currentExerciseId) {
        return false;
      }
      // If peer has completed all its planned working sets, it never blocks other exercises
      if (
        peer.plannedWorkingSetsCount !== undefined &&
        Number.isFinite(peer.plannedWorkingSetsCount) &&
        peer.completedWorkingSetsCount >= peer.plannedWorkingSetsCount
      ) {
        return false;
      }
      return peer.completedWorkingSetsCount < currentCount;
    });

    if (pendingPeer) {
      return {
        shouldStart: false,
        durationSec: 0,
        reason: 'superset_pending_peer',
      };
    }

    const duration = Math.round(safeNonNegNumber(params.restSec, 0));
    return duration > 0
      ? {
          shouldStart: true,
          durationSec: duration,
          reason: 'superset_round_complete',
        }
      : { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  const duration = Math.round(safeNonNegNumber(params.restSec, 0));
  if (duration <= 0) {
    return { shouldStart: false, durationSec: 0, reason: 'zero_duration' };
  }

  return {
    shouldStart: true,
    durationSec: duration,
    reason: params.setType === 'D' ? 'drop_cluster_complete' : 'normal',
  };
}
