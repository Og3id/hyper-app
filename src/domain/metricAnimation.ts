export const VOLUME_COUNTER_DURATION_MS = 380;

/**
 * Smooth cubic ease-out curve (`1 - (1 - t)^3`) for numeric KPI transitions.
 */
export function easeOutCubic(progress: number): number {
  if (!Number.isFinite(progress)) {
    return 1;
  }
  const clamped = Math.max(0, Math.min(1, progress));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Computes clamped linear progress in `[0, 1]` from elapsed and total duration.
 */
export function computeAnimationProgress(
  elapsedMs: number,
  durationMs: number,
): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return 1;
  }
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return 0;
  }
  return Math.min(1, elapsedMs / durationMs);
}

/**
 * Pure, NaN-safe ease-out cubic interpolation between two numeric metric values.
 * Handles increases, decreases, clamped progress, and mid-flight restarts from
 * an arbitrary intermediate value without ever producing `NaN` or `-0`.
 */
export function interpolateMetricValue(
  start: number,
  end: number,
  progress: number,
): number {
  const safeStart = Number.isFinite(start) ? start : 0;
  const safeEnd = Number.isFinite(end) ? end : 0;

  if (!Number.isFinite(progress)) {
    return Object.is(safeEnd, -0) ? 0 : safeEnd;
  }

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) {
    return Object.is(safeStart, -0) ? 0 : safeStart;
  }
  if (clamped >= 1) {
    return Object.is(safeEnd, -0) ? 0 : safeEnd;
  }

  const eased = easeOutCubic(clamped);
  const value = safeStart + (safeEnd - safeStart) * eased;
  return Object.is(value, -0) ? 0 : value;
}
