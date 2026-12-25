export interface RootSheetPortalEntry<TNode = unknown> {
  readonly id: string;
  readonly node: TNode;
}

export interface RootSheetPortalStore<TNode = unknown> {
  upsert: (id: string, node: TNode) => void;
  remove: (id: string) => void;
  clear: () => void;
  getSnapshot: () => readonly RootSheetPortalEntry<TNode>[];
  subscribe: (listener: () => void) => () => void;
  /** Primitive boolean snapshot (`entries.length > 0`) immune to upsert re-renders. */
  getHasEntriesSnapshot: () => boolean;
  /** Fires ONLY when `entries.length > 0` actually flips `false <-> true`. */
  subscribeHasEntries: (listener: () => void) => () => void;
}

/**
 * Returns true ONLY when a portal sheet is currently visible AND the active
 * navigation pathname actually changed from its previous value (never on initial mount).
 */
export function shouldClosePortalOnRouteChange(params: {
  readonly visible: boolean;
  readonly previousPathname: string;
  readonly currentPathname: string;
}): boolean {
  return params.visible && params.currentPathname !== params.previousPathname;
}

/**
 * Lightweight pub/sub store for in-tree root overlays.
 * Updating/mounting a sheet only notifies `<RootSheetPortalHost />`, never re-rendering
 * the wrapped navigation tree. Zero native `<Modal>` usage.
 */
export function createRootSheetPortalStore<
  TNode = unknown,
>(): RootSheetPortalStore<TNode> {
  const emptyEntries: readonly RootSheetPortalEntry<TNode>[] = [];
  let entries: RootSheetPortalEntry<TNode>[] = [];
  let hasEntries = false;
  const listeners = new Set<() => void>();
  const hasEntriesListeners = new Set<() => void>();

  const emit = () => {
    listeners.forEach((listener) => {
      listener();
    });

    const nextHasEntries = entries.length > 0;
    if (nextHasEntries !== hasEntries) {
      hasEntries = nextHasEntries;
      hasEntriesListeners.forEach((listener) => {
        listener();
      });
    }
  };

  return {
    upsert(id, node) {
      const existingIndex = entries.findIndex((item) => item.id === id);
      if (existingIndex >= 0) {
        if (entries[existingIndex].node === node) {
          return;
        }
        const next = entries.slice();
        next[existingIndex] = { id, node };
        entries = next;
      } else {
        entries = [...entries, { id, node }];
      }
      emit();
    },

    remove(id) {
      const existingIndex = entries.findIndex((item) => item.id === id);
      if (existingIndex < 0) {
        return;
      }
      entries = entries.filter((item) => item.id !== id);
      emit();
    },

    clear() {
      if (entries.length === 0) {
        return;
      }
      entries = [];
      emit();
    },

    getSnapshot() {
      return entries.length === 0 ? emptyEntries : entries;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getHasEntriesSnapshot() {
      return entries.length > 0;
    },

    subscribeHasEntries(listener) {
      hasEntriesListeners.add(listener);
      return () => {
        hasEntriesListeners.delete(listener);
      };
    },
  };
}
