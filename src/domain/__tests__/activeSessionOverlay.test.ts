import { describe, expect, it } from 'vitest';

import {
  ACTIVE_SESSION_OVERLAY_ANIMATION,
  computeOverlayCloseDurationMs,
  computeOverlayExitFallbackMs,
  computeOverlayOpenDurationMs,
  createInitialActiveSessionOverlaySlice,
  isActiveSessionChildModalPath,
  isActiveSessionOverlayInteractive,
  reduceActiveSessionOverlaySlice,
  resolveActiveSessionInstanceKey,
  shouldFreezeHiddenSessionUpdates,
  shouldMountActiveSessionHost,
  shouldMountFloatingSessionPill,
} from '@/domain/activeSessionOverlay';

describe('Blocco R24.1 — ActiveSessionOverlay animation & timing contract', () => {
  it('uses a slower, fluid iOS opening animation (380-420ms, bezier(0.22, 1, 0.36, 1)) and 320ms smooth minimize', () => {
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.openDurationMs).toBeGreaterThanOrEqual(
      380,
    );
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.openDurationMs).toBeLessThanOrEqual(
      420,
    );
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.openDurationMs).toBe(400);
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.openBezier).toEqual([
      0.22, 1, 0.36, 1,
    ]);
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.minimizeDurationMs).toBe(320);
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.collapsedBorderRadius).toBe(24);
    expect(ACTIVE_SESSION_OVERLAY_ANIMATION.expandedBorderRadius).toBe(0);
  });

  it('respects reduceMotion for open, close, and exit fallback durations', () => {
    expect(computeOverlayOpenDurationMs(false)).toBe(400);
    expect(computeOverlayOpenDurationMs(true)).toBe(
      ACTIVE_SESSION_OVERLAY_ANIMATION.reduceMotionDurationMs,
    );

    expect(computeOverlayCloseDurationMs(false)).toBe(320);
    expect(computeOverlayCloseDurationMs(true)).toBe(
      ACTIVE_SESSION_OVERLAY_ANIMATION.reduceMotionDurationMs,
    );

    expect(computeOverlayExitFallbackMs(false)).toBeGreaterThan(
      ACTIVE_SESSION_OVERLAY_ANIMATION.exitDurationMs,
    );
    expect(computeOverlayExitFallbackMs(true)).toBeGreaterThan(
      ACTIVE_SESSION_OVERLAY_ANIMATION.reduceMotionDurationMs,
    );
  });
});

describe('Blocco R24.1 — ActiveSessionOverlay state transitions (open / minimize / finish / discard)', () => {
  it('keeps isMinimized and isSessionScreenOpen in strict lockstep across the full workout lifecycle', () => {
    let state = createInitialActiveSessionOverlaySlice();
    expect(state).toEqual({
      hasSession: false,
      hasSummary: false,
      isMinimized: true,
      isSessionScreenOpen: false,
      isSessionExiting: false,
    });

    // Opening with no active session or summary is a no-op
    state = reduceActiveSessionOverlaySlice(state, { type: 'open' });
    expect(state.isMinimized).toBe(true);
    expect(state.isSessionScreenOpen).toBe(false);

    // Start new session -> open fullscreen
    state = reduceActiveSessionOverlaySlice(state, { type: 'start_session' });
    state = reduceActiveSessionOverlaySlice(state, { type: 'open' });
    expect(state.hasSession).toBe(true);
    expect(state.isMinimized).toBe(false);
    expect(state.isSessionScreenOpen).toBe(true);
    expect(state.isSessionExiting).toBe(false);

    // Minimize -> stays mounted offscreen, non-interactive, timers frozen
    state = reduceActiveSessionOverlaySlice(state, { type: 'minimize' });
    expect(state.hasSession).toBe(true);
    expect(state.isMinimized).toBe(true);
    expect(state.isSessionScreenOpen).toBe(false);
    expect(
      shouldMountActiveSessionHost({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isKeepingMountedForExit: false,
      }),
    ).toBe(true);
    expect(
      isActiveSessionOverlayInteractive({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isMinimized: state.isMinimized,
        isSessionExiting: state.isSessionExiting,
      }),
    ).toBe(false);
    expect(
      shouldFreezeHiddenSessionUpdates({
        isMinimized: state.isMinimized,
        isSessionExiting: state.isSessionExiting,
      }),
    ).toBe(true);

    // Reopen from minimized pill -> immediately interactive, timers active
    state = reduceActiveSessionOverlaySlice(state, { type: 'open' });
    expect(state.isMinimized).toBe(false);
    expect(state.isSessionScreenOpen).toBe(true);
    expect(
      isActiveSessionOverlayInteractive({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isMinimized: state.isMinimized,
        isSessionExiting: state.isSessionExiting,
      }),
    ).toBe(true);
    expect(
      shouldFreezeHiddenSessionUpdates({
        isMinimized: state.isMinimized,
        isSessionExiting: state.isSessionExiting,
      }),
    ).toBe(false);

    // Finish session -> summary shown while session becomes null
    state = reduceActiveSessionOverlaySlice(state, { type: 'finish_session' });
    expect(state.hasSession).toBe(false);
    expect(state.hasSummary).toBe(true);
    expect(
      shouldMountActiveSessionHost({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isKeepingMountedForExit: false,
      }),
    ).toBe(true);

    // Close summary -> smooth exit, then clean unmount
    state = reduceActiveSessionOverlaySlice(state, { type: 'begin_exit' });
    state = reduceActiveSessionOverlaySlice(state, { type: 'clear_summary' });
    expect(state.isSessionExiting).toBe(true);
    expect(state.isMinimized).toBe(true);
    expect(state.isSessionScreenOpen).toBe(false);
    expect(
      shouldMountActiveSessionHost({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isKeepingMountedForExit: true,
      }),
    ).toBe(true);

    state = reduceActiveSessionOverlaySlice(state, { type: 'complete_exit' });
    expect(
      shouldMountActiveSessionHost({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isKeepingMountedForExit: false,
      }),
    ).toBe(false);
  });

  it('handles discard cleanly and unmounts the host after exit completes', () => {
    let state = createInitialActiveSessionOverlaySlice();
    state = reduceActiveSessionOverlaySlice(state, { type: 'start_session' });
    state = reduceActiveSessionOverlaySlice(state, { type: 'open' });
    state = reduceActiveSessionOverlaySlice(state, { type: 'begin_exit' });

    expect(state.isSessionExiting).toBe(true);
    expect(state.isMinimized).toBe(true);
    expect(state.isSessionScreenOpen).toBe(false);
    expect(
      isActiveSessionOverlayInteractive({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isMinimized: state.isMinimized,
        isSessionExiting: state.isSessionExiting,
      }),
    ).toBe(false);

    state = reduceActiveSessionOverlaySlice(state, { type: 'discard_session' });
    expect(state.hasSession).toBe(false);
    expect(state.isSessionExiting).toBe(false);
    expect(
      shouldMountActiveSessionHost({
        hasSession: state.hasSession,
        hasSummary: state.hasSummary,
        isKeepingMountedForExit: false,
      }),
    ).toBe(false);
  });

  it('hydrates an existing in_progress session as minimized so the host pre-mounts offscreen for 0ms first tap', () => {
    const hydratedWithSession = reduceActiveSessionOverlaySlice(
      createInitialActiveSessionOverlaySlice(),
      { type: 'hydrate', hasSession: true },
    );
    expect(hydratedWithSession.hasSession).toBe(true);
    expect(hydratedWithSession.isMinimized).toBe(true);
    expect(hydratedWithSession.isSessionScreenOpen).toBe(false);
    expect(
      shouldMountActiveSessionHost({
        hasSession: hydratedWithSession.hasSession,
        hasSummary: hydratedWithSession.hasSummary,
        isKeepingMountedForExit: false,
      }),
    ).toBe(true);

    const hydratedEmpty = reduceActiveSessionOverlaySlice(
      createInitialActiveSessionOverlaySlice(),
      { type: 'hydrate', hasSession: false },
    );
    expect(
      shouldMountActiveSessionHost({
        hasSession: hydratedEmpty.hasSession,
        hasSummary: hydratedEmpty.hasSummary,
        isKeepingMountedForExit: false,
      }),
    ).toBe(false);
  });
});

describe('Blocco R24.1 — FloatingSessionPill visibility, instance key, and child modal path helpers', () => {
  it('prevents pill flash on brand-new session launch and during discard, while keeping coordinated fade-out on reopen', () => {
    // No session -> never mounted
    expect(
      shouldMountFloatingSessionPill({
        sessionId: null,
        isMinimized: true,
        isSessionExiting: false,
        armedSessionId: null,
      }),
    ).toBe(false);

    // Brand-new session started directly open -> never flashes pill
    expect(
      shouldMountFloatingSessionPill({
        sessionId: 'sess-1',
        isMinimized: false,
        isSessionExiting: false,
        armedSessionId: null,
      }),
    ).toBe(false);

    // Minimized -> mounted and interactive
    expect(
      shouldMountFloatingSessionPill({
        sessionId: 'sess-1',
        isMinimized: true,
        isSessionExiting: false,
        armedSessionId: 'sess-1',
      }),
    ).toBe(true);

    // Reopening from minimized -> stays mounted for UI-thread coordinated fade-out
    expect(
      shouldMountFloatingSessionPill({
        sessionId: 'sess-1',
        isMinimized: false,
        isSessionExiting: false,
        armedSessionId: 'sess-1',
      }),
    ).toBe(true);

    // Discarding / exiting -> immediately unmounted so it never flashes during close
    expect(
      shouldMountFloatingSessionPill({
        sessionId: 'sess-1',
        isMinimized: true,
        isSessionExiting: true,
        armedSessionId: 'sess-1',
      }),
    ).toBe(false);
  });

  it('preserves a single stable instance key across active -> finished summary and resets on new session', () => {
    expect(
      resolveActiveSessionInstanceKey({
        sessionId: 'sess-A',
        summarySessionId: null,
      }),
    ).toBe('sess-A');

    // Finish transitions session -> null and summary -> 'sess-A' with SAME key
    expect(
      resolveActiveSessionInstanceKey({
        sessionId: null,
        summarySessionId: 'sess-A',
      }),
    ).toBe('sess-A');

    // Discarding & starting a new session produces a fresh key
    expect(
      resolveActiveSessionInstanceKey({
        sessionId: 'sess-B',
        summarySessionId: null,
      }),
    ).toBe('sess-B');
  });

  it('recognizes child modal routes pushed from inside the active session', () => {
    expect(isActiveSessionChildModalPath('/exercise-picker-modal')).toBe(true);
    expect(isActiveSessionChildModalPath('/exercise-detail-modal')).toBe(true);
    expect(isActiveSessionChildModalPath('/plate-calculator-modal')).toBe(true);
    expect(isActiveSessionChildModalPath('/warmup-generator-modal')).toBe(true);
    expect(isActiveSessionChildModalPath('/')).toBe(false);
    expect(isActiveSessionChildModalPath('/routines')).toBe(false);
  });
});
