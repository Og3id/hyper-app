import type { SFSymbol } from 'sf-symbols-typescript';
import { create } from 'zustand';

import {
  adjustRestTimer,
  createInitialClockState,
  pauseRestTimer,
  resumeRestTimer,
  skipRestTimer,
  startRestTimer,
  type ActiveClockState,
} from '@/domain/clock';
import type { AmbientState } from '@/theme/tokens';

export type ToastTone = 'neutral' | 'positive' | 'pr' | 'warning' | 'danger';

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
  clock: ActiveClockState;
  toast: ToastBannerPayload | null;
  isSessionTimerDockVisible: boolean;
  setAmbientState: (ambientState: AmbientState) => void;
  setSessionTimerDockVisible: (visible: boolean) => void;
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
  clock: createInitialClockState({
    defaultTimerSec: DEFAULT_PREVIEW_COUNTDOWN_SEC,
  }),
  toast: null,
  isSessionTimerDockVisible: false,

  setAmbientState: (ambientState) => set({ ambientState }),

  setSessionTimerDockVisible: (visible) =>
    set((state) =>
      state.isSessionTimerDockVisible === visible
        ? state
        : { isSessionTimerDockVisible: visible },
    ),

  openPreviewPill: (durationSec = DEFAULT_PREVIEW_COUNTDOWN_SEC) => {
    const safeDuration = Number.isFinite(durationSec)
      ? Math.max(5, Math.round(durationSec))
      : DEFAULT_PREVIEW_COUNTDOWN_SEC;
    const nowMs = Date.now();
    set((state) => ({
      pillVisible: true,
      clock: startRestTimer(state.clock, safeDuration, nowMs),
    }));
  },

  closePreviewPill: () => {
    const nowMs = Date.now();
    set((state) => ({
      pillVisible: false,
      clock: skipRestTimer(state.clock, nowMs),
    }));
  },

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

    if (state.clock.timerStatus === 'running') {
      set({ clock: pauseRestTimer(state.clock, nowMs) });
      return;
    }

    if (state.clock.timerStatus === 'paused') {
      const resumed = resumeRestTimer(state.clock, nowMs);
      if (resumed.timerStatus === 'running') {
        set({ clock: resumed });
        return;
      }
    }

    const fallbackSec =
      state.clock.timerTotalSec > 0
        ? state.clock.timerTotalSec
        : DEFAULT_PREVIEW_COUNTDOWN_SEC;
    set({
      pillVisible: true,
      clock: startRestTimer(state.clock, fallbackSec, nowMs),
    });
  },

  adjustTimerSeconds: (deltaSec) => {
    const nowMs = Date.now();
    set((state) => ({
      clock: adjustRestTimer(state.clock, deltaSec, nowMs),
    }));
  },

  markCountdownFinished: () => {
    const nowMs = Date.now();
    set((state) => ({
      clock: skipRestTimer(state.clock, nowMs),
    }));
  },

  showToast: (payload) =>
    set({
      toast: {
        ...payload,
        id: Date.now(),
      },
    }),

  dismissToast: () => set({ toast: null }),
}));
