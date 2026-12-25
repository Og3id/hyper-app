/**
 * Pure domain constants and state/lifecycle helpers for the persistent
 * root Active Session Overlay (`ActiveSessionHost` + `FloatingSessionPill`).
 *
 * Kept 100% React/RN-free so every transition, timing invariant, and edge case
 * can be unit-tested deterministically in Vitest.
 */

export const ACTIVE_SESSION_OVERLAY_ANIMATION = {
  /** Slower, fluid iOS-like appearance duration (within 380-420ms target). */
  openDurationMs: 400,
  /** Fast initial takeoff on frame 1 with long silky deceleration, zero bounce. */
  openBezier: [0.22, 1, 0.36, 1] as readonly [number, number, number, number],
  /** Smooth minimize back to the floating pill. */
  minimizeDurationMs: 320,
  /** Smooth close before unmounting on discard or post-summary exit. */
  exitDurationMs: 320,
  /** Short fade when iOS Reduce Motion is enabled. */
  reduceMotionDurationMs: 140,
  /** Subtle top-corner rounding as the session expands/collapses. */
  collapsedBorderRadius: 24,
  expandedBorderRadius: 0,
  /** Soft backdrop dim behind the rising fullscreen session. */
  backdropMaxOpacity: 0.45,
  /** Progress point where the minimized pill finishes fading out / starts fading in. */
  pillFadeOutEndProgress: 0.32,
  /** Subtle vertical shift for the pill during coordinated fade. */
  pillSlideOffsetPx: 12,
  /** Guaranteed fallback buffer beyond exit animation duration before forced unmount. */
  exitFallbackBufferMs: 120,
} as const;

export interface ActiveSessionOverlayStoreSlice {
  readonly hasSession: boolean;
  readonly hasSummary: boolean;
  readonly isMinimized: boolean;
  readonly isSessionScreenOpen: boolean;
  readonly isSessionExiting: boolean;
}

export type ActiveSessionOverlayAction =
  | { readonly type: 'open' }
  | { readonly type: 'minimize' }
  | { readonly type: 'begin_exit' }
  | { readonly type: 'complete_exit' }
  | { readonly type: 'start_session' }
  | { readonly type: 'finish_session' }
  | { readonly type: 'clear_summary' }
  | { readonly type: 'discard_session' }
  | { readonly type: 'hydrate'; readonly hasSession: boolean };

export function createInitialActiveSessionOverlaySlice(): ActiveSessionOverlayStoreSlice {
  return {
    hasSession: false,
    hasSummary: false,
    isMinimized: true,
    isSessionScreenOpen: false,
    isSessionExiting: false,
  };
}

/**
 * Pure transition table verifying strict lockstep between `isMinimized` and
 * `isSessionScreenOpen` across open, minimize, finish, discard, and hydrate.
 */
export function reduceActiveSessionOverlaySlice(
  state: ActiveSessionOverlayStoreSlice,
  action: ActiveSessionOverlayAction,
): ActiveSessionOverlayStoreSlice {
  switch (action.type) {
    case 'open': {
      if (!state.hasSession && !state.hasSummary) {
        return state;
      }
      return {
        ...state,
        isMinimized: false,
        isSessionScreenOpen: true,
        isSessionExiting: false,
      };
    }

    case 'minimize': {
      return {
        ...state,
        isMinimized: true,
        isSessionScreenOpen: false,
      };
    }

    case 'begin_exit': {
      return {
        ...state,
        isMinimized: true,
        isSessionScreenOpen: false,
        isSessionExiting: true,
      };
    }

    case 'complete_exit': {
      return {
        ...state,
        isMinimized: true,
        isSessionScreenOpen: false,
        isSessionExiting: false,
      };
    }

    case 'start_session': {
      return {
        ...state,
        hasSession: true,
        hasSummary: false,
        isSessionExiting: false,
      };
    }

    case 'finish_session': {
      return {
        ...state,
        hasSession: false,
        hasSummary: true,
        isSessionExiting: false,
      };
    }

    case 'clear_summary': {
      return {
        ...state,
        hasSummary: false,
      };
    }

    case 'discard_session': {
      return {
        hasSession: false,
        hasSummary: false,
        isMinimized: true,
        isSessionScreenOpen: false,
        isSessionExiting: false,
      };
    }

    case 'hydrate': {
      return {
        hasSession: action.hasSession,
        hasSummary: false,
        isMinimized: true,
        isSessionScreenOpen: false,
        isSessionExiting: false,
      };
    }
  }
}

/**
 * Determines whether the root `ActiveSessionHost` should be mounted in the tree.
 * - `false` when no active session and no summary exist (and no exit animation is finishing)
 *   so idle memory/render cost is strictly zero.
 * - `true` whenever a session exists (even when minimized!) so reopening has 0ms mount lag.
 */
export function shouldMountActiveSessionHost(params: {
  readonly hasSession: boolean;
  readonly hasSummary: boolean;
  readonly isKeepingMountedForExit: boolean;
}): boolean {
  return (
    params.hasSession ||
    params.hasSummary ||
    params.isKeepingMountedForExit
  );
}

/**
 * Determines whether the session overlay accepts touches and accessibility focus.
 */
export function isActiveSessionOverlayInteractive(params: {
  readonly hasSession: boolean;
  readonly hasSummary: boolean;
  readonly isMinimized: boolean;
  readonly isSessionExiting: boolean;
}): boolean {
  return (
    (params.hasSession || params.hasSummary) &&
    !params.isMinimized &&
    !params.isSessionExiting
  );
}

/**
 * Determines whether internal background timers/intervals inside the hidden
 * session screen must be frozen to guarantee 0 background CPU/re-renders.
 */
export function shouldFreezeHiddenSessionUpdates(params: {
  readonly isMinimized: boolean;
  readonly isSessionExiting: boolean;
}): boolean {
  return params.isMinimized || params.isSessionExiting;
}

/**
 * Determines whether the minimized floating session pill should be mounted.
 * Keeps the pill unmounted during brand-new session launches (`!isMinimized && !wasArmedForSession`)
 * and during discard/finish exits (`isSessionExiting`), while keeping it mounted for
 * frame-locked UI-thread fade-out when reopening from a minimized state.
 */
export function shouldMountFloatingSessionPill(params: {
  readonly sessionId: string | null;
  readonly isMinimized: boolean;
  readonly isSessionExiting: boolean;
  readonly armedSessionId: string | null;
}): boolean {
  if (params.sessionId === null || params.isSessionExiting) {
    return false;
  }
  return params.isMinimized || params.armedSessionId === params.sessionId;
}

/**
 * Resolves the stable React key for `ActiveSessionContent` so a single session
 * keeps its exact mounted instance from start -> minimize -> reopen -> finish -> summary,
 * while discarding & launching a different session cleanly resets local UI state.
 */
export function resolveActiveSessionInstanceKey(params: {
  readonly sessionId: string | null;
  readonly summarySessionId: string | null;
}): string {
  return params.sessionId ?? params.summarySessionId ?? 'empty';
}

export function computeOverlayOpenDurationMs(reduceMotion: boolean): number {
  return reduceMotion
    ? ACTIVE_SESSION_OVERLAY_ANIMATION.reduceMotionDurationMs
    : ACTIVE_SESSION_OVERLAY_ANIMATION.openDurationMs;
}

export function computeOverlayCloseDurationMs(reduceMotion: boolean): number {
  return reduceMotion
    ? ACTIVE_SESSION_OVERLAY_ANIMATION.reduceMotionDurationMs
    : ACTIVE_SESSION_OVERLAY_ANIMATION.minimizeDurationMs;
}

export function computeOverlayExitFallbackMs(reduceMotion: boolean): number {
  const duration = reduceMotion
    ? ACTIVE_SESSION_OVERLAY_ANIMATION.reduceMotionDurationMs
    : ACTIVE_SESSION_OVERLAY_ANIMATION.exitDurationMs;
  return duration + ACTIVE_SESSION_OVERLAY_ANIMATION.exitFallbackBufferMs;
}

const SESSION_CHILD_MODAL_PATHNAMES = new Set([
  '/exercise-picker-modal',
  '/exercise-detail-modal',
  '/plate-calculator-modal',
  '/warmup-generator-modal',
]);

/**
 * Returns true when a native child modal pushed from inside the active session
 * is currently the active route, so Android hardware Back pops the modal instead
 * of minimizing the session underneath.
 */
export function isActiveSessionChildModalPath(pathname: string): boolean {
  return SESSION_CHILD_MODAL_PATHNAMES.has(pathname);
}
