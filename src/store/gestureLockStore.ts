import { create } from 'zustand';

const activeLockOwners = new Set<string>();

interface GestureLockStoreState {
  isSegmentedInteracting: boolean;
  lockSegmentedGesture: (ownerId?: string) => void;
  unlockSegmentedGesture: (ownerId?: string) => void;
  resetSegmentedGestureLock: () => void;
}

export const useGestureLockStore = create<GestureLockStoreState>((set) => ({
  isSegmentedInteracting: false,

  lockSegmentedGesture: (ownerId = 'default') => {
    const wasEmpty = activeLockOwners.size === 0;
    activeLockOwners.add(ownerId);
    if (wasEmpty) {
      set({ isSegmentedInteracting: true });
    }
  },

  unlockSegmentedGesture: (ownerId = 'default') => {
    if (!activeLockOwners.delete(ownerId)) {
      return;
    }
    if (activeLockOwners.size === 0) {
      set({ isSegmentedInteracting: false });
    }
  },

  resetSegmentedGestureLock: () => {
    if (activeLockOwners.size === 0) {
      return;
    }
    activeLockOwners.clear();
    set({ isSegmentedInteracting: false });
  },
}));

export function lockSegmentedGesture(ownerId?: string): void {
  useGestureLockStore.getState().lockSegmentedGesture(ownerId);
}

export function unlockSegmentedGesture(ownerId?: string): void {
  useGestureLockStore.getState().unlockSegmentedGesture(ownerId);
}

export function useIsSegmentedInteracting(): boolean {
  return useGestureLockStore((state) => state.isSegmentedInteracting);
}
