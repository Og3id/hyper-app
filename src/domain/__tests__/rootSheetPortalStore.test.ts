import { describe, expect, it, vi } from 'vitest';

import {
  createRootSheetPortalStore,
  shouldClosePortalOnRouteChange,
} from '@/domain/rootSheetPortalStore';

describe('createRootSheetPortalStore', () => {
  it('starts empty and preserves insertion stacking order', () => {
    const store = createRootSheetPortalStore<string>();
    expect(store.getSnapshot()).toEqual([]);

    store.upsert('sheet-1', 'first');
    store.upsert('sheet-2', 'second');

    expect(store.getSnapshot()).toEqual([
      { id: 'sheet-1', node: 'first' },
      { id: 'sheet-2', node: 'second' },
    ]);
  });

  it('updates an existing entry in place without changing order and skips no-op updates', () => {
    const store = createRootSheetPortalStore<string>();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.upsert('sheet-1', 'v1');
    store.upsert('sheet-2', 'other');
    expect(listener).toHaveBeenCalledTimes(2);

    // Same reference -> no-op
    store.upsert('sheet-1', 'v1');
    expect(listener).toHaveBeenCalledTimes(2);

    // New value -> updates in place at index 0
    store.upsert('sheet-1', 'v2');
    expect(listener).toHaveBeenCalledTimes(3);
    expect(store.getSnapshot()).toEqual([
      { id: 'sheet-1', node: 'v2' },
      { id: 'sheet-2', node: 'other' },
    ]);

    unsubscribe();
  });

  it('removes entries cleanly on close/unmount and ignores missing ids', () => {
    const store = createRootSheetPortalStore<string>();
    const listener = vi.fn();
    store.subscribe(listener);

    store.remove('missing');
    expect(listener).not.toHaveBeenCalled();

    store.upsert('sheet-a', 'A');
    store.upsert('sheet-b', 'B');
    store.remove('sheet-a');

    expect(store.getSnapshot()).toEqual([{ id: 'sheet-b', node: 'B' }]);

    store.clear();
    expect(store.getSnapshot()).toEqual([]);
  });

  it('notifies subscribeHasEntries ONLY on 0 <-> >=1 transitions, never on in-place upserts while open', () => {
    const store = createRootSheetPortalStore<string>();
    const hasEntriesListener = vi.fn();
    const unsubscribe = store.subscribeHasEntries(hasEntriesListener);

    expect(store.getHasEntriesSnapshot()).toBe(false);

    // 0 -> 1 fires once
    store.upsert('sheet-1', 'v1');
    expect(store.getHasEntriesSnapshot()).toBe(true);
    expect(hasEntriesListener).toHaveBeenCalledTimes(1);

    // Repeated upserts of new node references while open fire ZERO times
    store.upsert('sheet-1', 'v2');
    store.upsert('sheet-1', 'v3');
    store.upsert('sheet-2', 'other');
    expect(store.getHasEntriesSnapshot()).toBe(true);
    expect(hasEntriesListener).toHaveBeenCalledTimes(1);

    // 2 -> 1 stays open -> fires ZERO times
    store.remove('sheet-2');
    expect(store.getHasEntriesSnapshot()).toBe(true);
    expect(hasEntriesListener).toHaveBeenCalledTimes(1);

    // 1 -> 0 closes -> fires once (total 2)
    store.remove('sheet-1');
    expect(store.getHasEntriesSnapshot()).toBe(false);
    expect(hasEntriesListener).toHaveBeenCalledTimes(2);

    unsubscribe();
  });
});

describe('shouldClosePortalOnRouteChange', () => {
  it('returns false on initial mount (same pathname)', () => {
    expect(
      shouldClosePortalOnRouteChange({
        visible: true,
        previousPathname: '/routines',
        currentPathname: '/routines',
      }),
    ).toBe(false);
  });

  it('returns false when pathname changes while portal is hidden', () => {
    expect(
      shouldClosePortalOnRouteChange({
        visible: false,
        previousPathname: '/routines',
        currentPathname: '/profile',
      }),
    ).toBe(false);
  });

  it('returns true only when visible and pathname actually changes', () => {
    expect(
      shouldClosePortalOnRouteChange({
        visible: true,
        previousPathname: '/routines',
        currentPathname: '/profile',
      }),
    ).toBe(true);
  });
});
