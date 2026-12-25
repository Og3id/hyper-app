import { describe, expect, it, vi } from 'vitest';

import {
  computeRootSheetExitFallbackDelayMs,
  createRootSheetCloseRunTracker,
  createRootSheetLifecycleState,
  reduceRootSheetLifecycle,
  ROOT_SHEET_EXIT_FALLBACK_BUFFER_MS,
  shouldMountRootSheet,
} from '@/domain/rootSheetLifecycle';
import { createRootSheetPortalStore } from '@/domain/rootSheetPortalStore';
import { ROOT_SHEET_ANIMATION_BY_VARIANT } from '@/domain/rootSheetPresentation';

describe('rootSheetLifecycle state machine', () => {
  it('handles full false -> true -> false -> true cycle cleanly and ignores stale exit callbacks on reopen', () => {
    const tracker = createRootSheetCloseRunTracker();
    let state = createRootSheetLifecycleState(false);

    // Closed initially -> nothing mounted
    expect(shouldMountRootSheet(false, state)).toBe(false);
    expect(state.isRendered).toBe(false);

    // Open: false -> true (mounts immediately on frame 0 via shouldMountRootSheet)
    expect(shouldMountRootSheet(true, state)).toBe(true);
    tracker.beginOpen();
    state = reduceRootSheetLifecycle(state, {
      type: 'sync_visible',
      visible: true,
    });
    expect(state.isRendered).toBe(true);
    expect(state.lastVisible).toBe(true);

    // Start closing: true -> false (stays mounted while exit animation plays)
    state = reduceRootSheetLifecycle(state, {
      type: 'sync_visible',
      visible: false,
    });
    const firstCloseRunId = tracker.beginClose();
    expect(shouldMountRootSheet(false, state)).toBe(true);
    expect(state.isRendered).toBe(true);
    expect(state.lastVisible).toBe(false);

    // Rapid reopen before close finishes: false -> true
    tracker.beginOpen();
    state = reduceRootSheetLifecycle(state, {
      type: 'sync_visible',
      visible: true,
    });
    expect(shouldMountRootSheet(true, state)).toBe(true);
    expect(state.isRendered).toBe(true);
    expect(state.lastVisible).toBe(true);

    // Stale close callback from first close must be completely ignored
    expect(tracker.tryCompleteClose(firstCloseRunId, true)).toBe(false);
    const afterStale = reduceRootSheetLifecycle(state, {
      type: 'exit_complete',
      visible: true,
    });
    expect(afterStale).toBe(state);
    expect(afterStale.isRendered).toBe(true);

    // Final close completes cleanly and releases isRendered -> false
    state = reduceRootSheetLifecycle(state, {
      type: 'sync_visible',
      visible: false,
    });
    const secondCloseRunId = tracker.beginClose();
    expect(tracker.tryCompleteClose(secondCloseRunId, false)).toBe(true);
    // Duplicate completion (e.g. both animation callback and fallback timer) is a no-op
    expect(tracker.tryCompleteClose(secondCloseRunId, false)).toBe(false);

    state = reduceRootSheetLifecycle(state, {
      type: 'exit_complete',
      visible: false,
    });
    expect(state.isRendered).toBe(false);
    expect(shouldMountRootSheet(false, state)).toBe(false);
  });

  it('remains completely stable across repeated re-renders with fresh onClose closures (zero infinite loops)', () => {
    const store = createRootSheetPortalStore<{ readonly label: string }>();
    let parentRenderCount = 0;
    let openVisible = false;
    let lifecycle = createRootSheetLifecycleState(false);

    // Simulate ActiveSessionScreen subscribing via useHasOpenRootSheet()
    // AND re-rendering its child RootSheetPortal with a brand-new onClose & node each render.
    const renderParentWithPortal = () => {
      parentRenderCount += 1;
      if (parentRenderCount > 20) {
        throw new Error('Infinite render loop detected!');
      }

      const freshOnClose = () => {
        openVisible = false;
      };
      expect(typeof freshOnClose).toBe('function');

      lifecycle = reduceRootSheetLifecycle(lifecycle, {
        type: 'sync_visible',
        visible: openVisible,
      });

      if (shouldMountRootSheet(openVisible, lifecycle)) {
        // Every render produces a brand-new element/object reference (like JSX)
        store.upsert('sheet-1', { label: `render-${parentRenderCount}` });
      } else {
        store.remove('sheet-1');
      }
    };

    let lastHasOpen = store.getHasEntriesSnapshot();
    const unsubscribe = store.subscribeHasEntries(() => {
      const nextHasOpen = store.getHasEntriesSnapshot();
      if (nextHasOpen !== lastHasOpen) {
        lastHasOpen = nextHasOpen;
        renderParentWithPortal();
      }
    });

    // Initial closed render
    renderParentWithPortal();
    expect(parentRenderCount).toBe(1);
    expect(store.getHasEntriesSnapshot()).toBe(false);

    // Open sheet -> parent renders for open + at most 1 sync update for 0->1 transition, NEVER loops!
    openVisible = true;
    renderParentWithPortal();
    expect(parentRenderCount).toBe(3);
    expect(store.getHasEntriesSnapshot()).toBe(true);

    // 10 subsequent timer ticks / parent re-renders with new onClose + new JSX nodes trigger ZERO loop re-renders
    for (let i = 0; i < 10; i += 1) {
      const before = parentRenderCount;
      renderParentWithPortal();
      expect(parentRenderCount).toBe(before + 1);
    }
    expect(store.getHasEntriesSnapshot()).toBe(true);

    // Close and finish exit -> triggers exactly 1 transition back to false
    openVisible = false;
    renderParentWithPortal();
    lifecycle = reduceRootSheetLifecycle(lifecycle, {
      type: 'exit_complete',
      visible: false,
    });
    const beforeUnmount = parentRenderCount;
    renderParentWithPortal();
    expect(store.getHasEntriesSnapshot()).toBe(false);
    expect(parentRenderCount).toBe(beforeUnmount + 2);

    unsubscribe();
  });

  it('guarantees isRendered release on immediate close, cancelled animation fallback, and empty-content force unmount', () => {
    vi.useFakeTimers();
    try {
      const tracker = createRootSheetCloseRunTracker();
      let state = createRootSheetLifecycleState(false);

      // Immediate false -> true -> false before animation even starts
      state = reduceRootSheetLifecycle(state, {
        type: 'sync_visible',
        visible: true,
      });
      tracker.beginOpen();
      state = reduceRootSheetLifecycle(state, {
        type: 'sync_visible',
        visible: false,
      });
      const runId = tracker.beginClose();
      expect(state.isRendered).toBe(true);

      // Animation callback never fires (interrupted/cancelled) -> fallback timer guarantees release
      const fallbackDelayMs = computeRootSheetExitFallbackDelayMs({
        closeDurationMs: ROOT_SHEET_ANIMATION_BY_VARIANT.sheet.closeDurationMs,
        reduceMotion: false,
        reduceMotionDurationMs:
          ROOT_SHEET_ANIMATION_BY_VARIANT.sheet.reduceMotionDurationMs,
      });
      expect(fallbackDelayMs).toBe(
        ROOT_SHEET_ANIMATION_BY_VARIANT.sheet.closeDurationMs +
          ROOT_SHEET_EXIT_FALLBACK_BUFFER_MS,
      );

      setTimeout(() => {
        if (tracker.tryCompleteClose(runId, false)) {
          state = reduceRootSheetLifecycle(state, {
            type: 'exit_complete',
            visible: false,
          });
        }
      }, fallbackDelayMs);

      vi.advanceTimersByTime(fallbackDelayMs);
      expect(state.isRendered).toBe(false);
      expect(shouldMountRootSheet(false, state)).toBe(false);

      // Reduce-motion fallback delay uses reduceMotionDurationMs
      const reduceMotionDelay = computeRootSheetExitFallbackDelayMs({
        closeDurationMs: 210,
        reduceMotion: true,
        reduceMotionDurationMs: 110,
      });
      expect(reduceMotionDelay).toBe(110 + ROOT_SHEET_EXIT_FALLBACK_BUFFER_MS);

      // Force unmount releases isRendered immediately when closing with no cached children
      state = reduceRootSheetLifecycle(state, {
        type: 'sync_visible',
        visible: true,
      });
      expect(state.isRendered).toBe(true);
      state = reduceRootSheetLifecycle(state, { type: 'force_unmount' });
      expect(state.isRendered).toBe(false);
      expect(state.lastVisible).toBe(false);
      // Idempotent second force_unmount returns same state reference
      expect(reduceRootSheetLifecycle(state, { type: 'force_unmount' })).toBe(
        state,
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
