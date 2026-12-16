import type { SFSymbol } from 'sf-symbols-typescript';
import { create } from 'zustand';

import type { AmbientState } from '@/theme/tokens';

export type PreviewTimerStatus = 'idle' | 'running' | 'paused';

export type ToastTone = 'neutral' | 'positive' | 'pr';

export interface ToastBannerPayload {
  id: number;
  title: string;
  subtitle?: string;
  symbol: SFSymbol;
  tone: ToastTone;
}

const DEFAULT_PREVIEW_COUNTDOWN_SEC = 90;

interface UiPreviewState {
  ambientState: AmbientState;
  pillVisible: boolean;
  pillExerciseName: string;
  pillSetLabel: string;
  timerStatus: PreviewTimerStatus;
  timerTotalSec: number;
  timerTargetEndAtMs: number | null;
  timerPausedRemainingMs: number | null;
  toast: ToastBannerPayload | null;
  setAmbientState: (ambientState: AmbientState) => void;
  openPreviewPill: (durationSec?: number) => void;
  closePreviewPill: () => void;
  togglePreviewPill: (durationSec?: number) => void;
  toggleTimerPause: () => void;
  adjustTimerSeconds: (deltaSec: number) => void;
  markCountdownFinished: () => void;
  showToast: (payload: Omit<ToastBannerPayload, 'id'>) => void;
  dismissToast: () => void;
}

export const useUiPreviewStore = create<UiPreviewState>((set, get) => ({
  ambientState: 'idle',
  pillVisible: false,
  pillExerciseName: 'Panca Piana Bilanciere',
  pillSetLabel: 'Serie 3 di 4 • Recupero',
  timerStatus: 'idle',
  timerTotalSec: DEFAULT_PREVIEW_COUNTDOWN_SEC,
  timerTargetEndAtMs: null,
  timerPausedRemainingMs: null,
  toast: null,

  setAmbientState: (ambientState) => set({ ambientState }),

  openPreviewPill: (durationSec = DEFAULT_PREVIEW_COUNTDOWN_SEC) => {
    const safeDuration = Math.max(5, Math.round(durationSec));
    const nowMs = Date.now();
    set({
      pillVisible: true,
      timerStatus: 'running',
      timerTotalSec: safeDuration,
      timerTargetEndAtMs: nowMs + safeDuration * 1000,
      timerPausedRemainingMs: null,
    });
  },

  closePreviewPill: () =>
    set({
      pillVisible: false,
      timerStatus: 'idle',
      timerTargetEndAtMs: null,
      timerPausedRemainingMs: null,
    }),

  togglePreviewPill: (durationSec = DEFAULT_PREVIEW_COUNTDOWN_SEC) => {
    if (get().pillVisible) {
      get().closePreviewPill();
    } else {
      get().openPreviewPill(durationSec);
    }
  },

  toggleTimerPause: () => {
    const state = get();
    const nowMs = Date.now();

    if (state.timerStatus === 'running' && state.timerTargetEndAtMs !== null) {
      const remainingMs = Math.max(0, state.timerTargetEndAtMs - nowMs);
      set({
        timerStatus: 'paused',
        timerTargetEndAtMs: null,
        timerPausedRemainingMs: remainingMs,
      });
      return;
    }

    if (state.timerStatus === 'paused') {
      const remainingMs =
        state.timerPausedRemainingMs && state.timerPausedRemainingMs > 0
          ? state.timerPausedRemainingMs
          : state.timerTotalSec * 1000;
      set({
        timerStatus: 'running',
        timerTargetEndAtMs: nowMs + remainingMs,
        timerPausedRemainingMs: null,
      });
      return;
    }

    state.openPreviewPill(state.timerTotalSec);
  },

  adjustTimerSeconds: (deltaSec) => {
    const state = get();
    const deltaMs = deltaSec * 1000;
    const nowMs = Date.now();

    if (state.timerStatus === 'running' && state.timerTargetEndAtMs !== null) {
      const nextRemainingMs = Math.max(
        0,
        state.timerTargetEndAtMs - nowMs + deltaMs,
      );
      const nextTotalSec = Math.max(
        state.timerTotalSec,
        Math.ceil(nextRemainingMs / 1000),
      );
      set({
        timerTargetEndAtMs: nowMs + nextRemainingMs,
        timerTotalSec: nextTotalSec,
      });
      return;
    }

    if (state.timerStatus === 'paused') {
      const baseRemainingMs = state.timerPausedRemainingMs ?? 0;
      const nextRemainingMs = Math.max(0, baseRemainingMs + deltaMs);
      const nextTotalSec = Math.max(
        state.timerTotalSec,
        Math.ceil(nextRemainingMs / 1000),
      );
      set({
        timerPausedRemainingMs: nextRemainingMs,
        timerTotalSec: nextTotalSec,
      });
    }
  },

  markCountdownFinished: () =>
    set({
      timerStatus: 'idle',
      timerTargetEndAtMs: null,
      timerPausedRemainingMs: 0,
    }),

  showToast: (payload) =>
    set({
      toast: {
        ...payload,
        id: Date.now(),
      },
    }),

  dismissToast: () => set({ toast: null }),
}));

export function getPreviewRemainingMs(
  timerStatus: PreviewTimerStatus,
  timerTargetEndAtMs: number | null,
  timerPausedRemainingMs: number | null,
  nowMs: number,
): number {
  if (timerStatus === 'running' && timerTargetEndAtMs !== null) {
    return Math.max(0, timerTargetEndAtMs - nowMs);
  }
  if (timerStatus === 'paused' && timerPausedRemainingMs !== null) {
    return Math.max(0, timerPausedRemainingMs);
  }
  return 0;
}
