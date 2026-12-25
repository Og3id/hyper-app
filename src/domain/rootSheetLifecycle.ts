export interface RootSheetLifecycleState {
  readonly isRendered: boolean;
  readonly lastVisible: boolean;
}

export type RootSheetLifecycleEvent =
  | { readonly type: 'sync_visible'; readonly visible: boolean }
  | { readonly type: 'exit_complete'; readonly visible: boolean }
  | { readonly type: 'force_unmount' };

export const ROOT_SHEET_EXIT_FALLBACK_BUFFER_MS = 120;

export function createRootSheetLifecycleState(
  initialVisible: boolean,
): RootSheetLifecycleState {
  return {
    isRendered: initialVisible,
    lastVisible: initialVisible,
  };
}

/**
 * Pure mount predicate for the two-layer `RootSheetPortal` wrapper.
 * Mounts on frame 0 as soon as `visible` flips true, and stays mounted
 * while `isRendered` is true so the close animation can finish cleanly.
 */
export function shouldMountRootSheet(
  visible: boolean,
  state: RootSheetLifecycleState,
): boolean {
  return visible || state.isRendered;
}

/**
 * Pure mount/unmount state machine for `RootSheetPortal`.
 * - Idempotent on repeated identical `visible` values (returns same reference).
 * - Preserves `isRendered = true` during `true -> false` transition until
 *   `exit_complete` fires (from either the animation callback or fallback timer).
 * - Ignores stale `exit_complete` events if `visible` has flipped back to `true`.
 * - Supports immediate `force_unmount` when a closed portal has no content to animate.
 */
export function reduceRootSheetLifecycle(
  state: RootSheetLifecycleState,
  event: RootSheetLifecycleEvent,
): RootSheetLifecycleState {
  if (event.type === 'sync_visible') {
    if (event.visible) {
      if (state.isRendered && state.lastVisible) {
        return state;
      }
      return {
        isRendered: true,
        lastVisible: true,
      };
    }

    if (!state.lastVisible) {
      return state;
    }
    return {
      isRendered: state.isRendered,
      lastVisible: false,
    };
  }

  if (event.type === 'exit_complete') {
    if (event.visible || state.lastVisible || !state.isRendered) {
      return state;
    }
    return {
      isRendered: false,
      lastVisible: false,
    };
  }

  // force_unmount
  if (!state.isRendered && !state.lastVisible) {
    return state;
  }
  return {
    isRendered: false,
    lastVisible: false,
  };
}

/**
 * Guaranteed JS fallback unmount timeout so `isRendered` can NEVER stay stuck at
 * `true` if a Reanimated close animation is interrupted, cancelled, or starts at 0.
 */
export function computeRootSheetExitFallbackDelayMs(params: {
  readonly closeDurationMs: number;
  readonly reduceMotion: boolean;
  readonly reduceMotionDurationMs: number;
}): number {
  const rawDuration = params.reduceMotion
    ? params.reduceMotionDurationMs
    : params.closeDurationMs;
  const safeDuration =
    Number.isFinite(rawDuration) && rawDuration > 0
      ? Math.ceil(rawDuration)
      : 0;
  return safeDuration + ROOT_SHEET_EXIT_FALLBACK_BUFFER_MS;
}

export interface RootSheetCloseRunTracker {
  beginOpen: () => void;
  beginClose: () => number;
  tryCompleteClose: (runId: number, currentVisible: boolean) => boolean;
  getCurrentRunId: () => number;
}

/**
 * Monotonic close-run guard ensuring:
 * - Only the active close run can invoke `onExitComplete`, and at most ONCE
 *   (whichever finishes first between the animation callback and fallback timer).
 * - Re-opening (`beginOpen`) immediately invalidates any in-flight close run.
 */
export function createRootSheetCloseRunTracker(): RootSheetCloseRunTracker {
  let currentRunId = 0;
  let activeCloseRunId: number | null = null;

  return {
    beginOpen() {
      currentRunId += 1;
      activeCloseRunId = null;
    },

    beginClose() {
      currentRunId += 1;
      activeCloseRunId = currentRunId;
      return currentRunId;
    },

    tryCompleteClose(runId, currentVisible) {
      if (currentVisible) {
        return false;
      }
      if (activeCloseRunId === null || runId !== activeCloseRunId) {
        return false;
      }
      activeCloseRunId = null;
      currentRunId += 1;
      return true;
    },

    getCurrentRunId() {
      return currentRunId;
    },
  };
}
