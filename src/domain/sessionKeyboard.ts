import type { WeightUnit } from '@/domain/units';
import type { TrackingMode } from '@/types/domain';

export type SessionInputField =
  | 'weight'
  | 'reps'
  | 'duration'
  | 'distance'
  | 'intensity';

export interface FocusedFieldIdentity {
  readonly sessionExerciseId: string;
  readonly setId: string;
  readonly field: SessionInputField;
}

export interface FocusedSessionInput extends FocusedFieldIdentity {
  readonly draftText: string;
  readonly focusToken: number;
}

export interface BlurFieldTarget extends FocusedFieldIdentity {
  readonly focusToken?: number;
}

export const SESSION_KEYBOARD_BAR_HEIGHT = 48;
export const SESSION_KEYBOARD_BAR_GAP = 8;
export const SESSION_KEYBOARD_BAR_HORIZONTAL_MARGIN = 12;
export const SESSION_KEYBOARD_DOCK_CLEARANCE =
  SESSION_KEYBOARD_BAR_HEIGHT + SESSION_KEYBOARD_BAR_GAP;

export interface SessionKeyboardStepOption {
  readonly delta: number;
  readonly label: string;
  readonly accessibilityLabel: string;
}

export interface SessionKeyboardControls {
  readonly field: SessionInputField;
  readonly showWeightTools: boolean;
  readonly showStepButtons: boolean;
  readonly minusLabel: string;
  readonly plusLabel: string;
  readonly stepDelta: number;
  readonly stepOptions: readonly SessionKeyboardStepOption[];
  readonly showPlatesButton: boolean;
  readonly showRir: boolean;
}

export interface SessionKeyboardBarLayout {
  readonly visible: boolean;
  readonly bottomOffset: number;
  readonly barHeight: number;
  readonly gap: number;
}

export function isSameFocusedField(
  a: FocusedFieldIdentity | null | undefined,
  b: FocusedFieldIdentity | null | undefined,
): boolean {
  if (!a || !b) {
    return false;
  }
  return (
    a.sessionExerciseId === b.sessionExerciseId &&
    a.setId === b.setId &&
    a.field === b.field
  );
}

/**
 * Pure resolver for which contextual controls must appear on the active-session
 * keyboard accessory bar for a given field and unit.
 * - `weight`: always shows weight steppers (`-2.5`/`+2.5` kg or `-5`/`+5` lb) + `Dischi`, never `RIR`.
 * - `reps`: shows `RIR` (and `-1`/`+1` rep steppers), never weight/plate tools.
 * - `duration` / `distance` / `intensity`: shows respective steppers only.
 */
export function resolveSessionKeyboardControls(params: {
  readonly field: SessionInputField;
  readonly weightUnit: WeightUnit;
  readonly trackingMode?: TrackingMode;
}): SessionKeyboardControls {
  const { field, weightUnit } = params;

  if (field === 'weight') {
    const stepDelta = weightUnit === 'lb' ? 5 : 2.5;
    const largeDelta = weightUnit === 'lb' ? 10 : 5;
    return {
      field,
      showWeightTools: true,
      showStepButtons: true,
      minusLabel: `-${stepDelta}`,
      plusLabel: `+${stepDelta}`,
      stepDelta,
      stepOptions: [
        {
          delta: -largeDelta,
          label: `-${largeDelta}`,
          accessibilityLabel: `Riduci di ${largeDelta} ${weightUnit}`,
        },
        {
          delta: -stepDelta,
          label: `-${stepDelta}`,
          accessibilityLabel: `Riduci di ${stepDelta} ${weightUnit}`,
        },
        {
          delta: stepDelta,
          label: `+${stepDelta}`,
          accessibilityLabel: `Aumenta di ${stepDelta} ${weightUnit}`,
        },
        {
          delta: largeDelta,
          label: `+${largeDelta}`,
          accessibilityLabel: `Aumenta di ${largeDelta} ${weightUnit}`,
        },
      ],
      showPlatesButton: true,
      showRir: false,
    };
  }

  if (field === 'reps') {
    return {
      field,
      showWeightTools: false,
      showStepButtons: true,
      minusLabel: '-1',
      plusLabel: '+1',
      stepDelta: 1,
      stepOptions: [
        {
          delta: -2,
          label: '-2',
          accessibilityLabel: 'Riduci di 2 ripetizioni',
        },
        {
          delta: -1,
          label: '-1',
          accessibilityLabel: 'Riduci di 1 ripetizione',
        },
        {
          delta: 1,
          label: '+1',
          accessibilityLabel: 'Aumenta di 1 ripetizione',
        },
        {
          delta: 2,
          label: '+2',
          accessibilityLabel: 'Aumenta di 2 ripetizioni',
        },
      ],
      showPlatesButton: false,
      showRir: true,
    };
  }

  if (field === 'duration') {
    return {
      field,
      showWeightTools: false,
      showStepButtons: true,
      minusLabel: '-5s',
      plusLabel: '+5s',
      stepDelta: 5,
      stepOptions: [
        {
          delta: -15,
          label: '-15s',
          accessibilityLabel: 'Riduci di 15 secondi',
        },
        {
          delta: -5,
          label: '-5s',
          accessibilityLabel: 'Riduci di 5 secondi',
        },
        {
          delta: 5,
          label: '+5s',
          accessibilityLabel: 'Aumenta di 5 secondi',
        },
        {
          delta: 15,
          label: '+15s',
          accessibilityLabel: 'Aumenta di 15 secondi',
        },
      ],
      showPlatesButton: false,
      showRir: false,
    };
  }

  if (field === 'distance') {
    return {
      field,
      showWeightTools: false,
      showStepButtons: true,
      minusLabel: '-0.5',
      plusLabel: '+0.5',
      stepDelta: 0.5,
      stepOptions: [
        {
          delta: -1,
          label: '-1',
          accessibilityLabel: 'Riduci distanza di 1',
        },
        {
          delta: -0.5,
          label: '-0.5',
          accessibilityLabel: 'Riduci distanza di 0.5',
        },
        {
          delta: 0.5,
          label: '+0.5',
          accessibilityLabel: 'Aumenta distanza di 0.5',
        },
        {
          delta: 1,
          label: '+1',
          accessibilityLabel: 'Aumenta distanza di 1',
        },
      ],
      showPlatesButton: false,
      showRir: false,
    };
  }

  return {
    field: 'intensity',
    showWeightTools: false,
    showStepButtons: true,
    minusLabel: '-1',
    plusLabel: '+1',
    stepDelta: 1,
    stepOptions: [
      {
        delta: -2,
        label: '-2',
        accessibilityLabel: 'Riduci intensità di 2',
      },
      {
        delta: -1,
        label: '-1',
        accessibilityLabel: 'Riduci intensità di 1',
      },
      {
        delta: 1,
        label: '+1',
        accessibilityLabel: 'Aumenta intensità di 1',
      },
      {
        delta: 2,
        label: '+2',
        accessibilityLabel: 'Aumenta intensità di 2',
      },
    ],
    showPlatesButton: false,
    showRir: false,
  };
}

/**
 * Records a newly focused field with a monotonically increasing token so stale
 * blurs from previous fields (or earlier focus generations of the same field)
 * can never wipe out the active focus.
 */
export function applyFocusTransition(
  nextInput: Omit<FocusedSessionInput, 'focusToken'>,
  nextToken: number,
): FocusedSessionInput {
  return {
    sessionExerciseId: nextInput.sessionExerciseId,
    setId: nextInput.setId,
    field: nextInput.field,
    draftText: nextInput.draftText,
    focusToken: nextToken,
  };
}

/**
 * Guarded blur transition: clears focus ONLY when the blurring field matches
 * the currently focused field identity AND (when provided) its focusToken.
 */
export function applyBlurTransition(
  current: FocusedSessionInput | null,
  blurTarget: BlurFieldTarget,
): FocusedSessionInput | null {
  if (!current) {
    return null;
  }
  if (!isSameFocusedField(current, blurTarget)) {
    return current;
  }
  if (
    blurTarget.focusToken !== undefined &&
    current.focusToken !== blurTarget.focusToken
  ) {
    return current;
  }
  return null;
}

export function applyDraftChangeTransition(
  current: FocusedSessionInput | null,
  target: {
    readonly sessionExerciseId?: string;
    readonly setId: string;
    readonly field: SessionInputField;
    readonly text: string;
  },
): FocusedSessionInput | null {
  if (!current) {
    return null;
  }
  if (
    current.setId !== target.setId ||
    current.field !== target.field ||
    (target.sessionExerciseId !== undefined &&
      current.sessionExerciseId !== target.sessionExerciseId)
  ) {
    return current;
  }
  return {
    ...current,
    draftText: target.text,
  };
}

/**
 * Pure resolver for the floating Liquid Glass keyboard capsule visibility and vertical offset.
 * - iOS: floats `SESSION_KEYBOARD_BAR_GAP` (8pt) above the keyboard at `bottom = keyboardHeight + 8`.
 * - Android: floats `SESSION_KEYBOARD_BAR_GAP` (8pt) above the resized window bottom.
 * - Web: hidden.
 */
export function resolveSessionKeyboardBarLayout(params: {
  readonly platform: 'ios' | 'android' | 'web';
  readonly hasActiveTarget: boolean;
  readonly keyboardVisible: boolean;
  readonly keyboardHeight: number;
}): SessionKeyboardBarLayout {
  const { platform, hasActiveTarget, keyboardVisible, keyboardHeight } = params;
  const normalizedHeight = Number.isFinite(keyboardHeight)
    ? Math.max(0, Math.round(keyboardHeight))
    : 0;

  if (!hasActiveTarget) {
    return {
      visible: false,
      bottomOffset: 0,
      barHeight: SESSION_KEYBOARD_BAR_HEIGHT,
      gap: SESSION_KEYBOARD_BAR_GAP,
    };
  }

  if (platform === 'ios') {
    const visible = keyboardVisible && normalizedHeight > 0;
    return {
      visible,
      bottomOffset: visible ? normalizedHeight + SESSION_KEYBOARD_BAR_GAP : 0,
      barHeight: SESSION_KEYBOARD_BAR_HEIGHT,
      gap: SESSION_KEYBOARD_BAR_GAP,
    };
  }

  if (platform === 'android') {
    return {
      visible: keyboardVisible,
      bottomOffset: keyboardVisible ? SESSION_KEYBOARD_BAR_GAP : 0,
      barHeight: SESSION_KEYBOARD_BAR_HEIGHT,
      gap: SESSION_KEYBOARD_BAR_GAP,
    };
  }

  return {
    visible: false,
    bottomOffset: 0,
    barHeight: SESSION_KEYBOARD_BAR_HEIGHT,
    gap: SESSION_KEYBOARD_BAR_GAP,
  };
}

/**
 * Pure resolver for ScrollView bottom padding so the last set of the last exercise
 * always remains scrollable above the keyboard + floating capsule (48pt + 8pt gap).
 */
export function resolveSessionScrollBottomPadding(params: {
  readonly baseBottomPadding: number;
  readonly keyboardVisible: boolean;
  readonly keyboardHeight: number;
}): number {
  const normalizedHeight = Number.isFinite(params.keyboardHeight)
    ? Math.max(0, Math.round(params.keyboardHeight))
    : 0;
  if (!params.keyboardVisible) {
    return params.baseBottomPadding;
  }
  return (
    params.baseBottomPadding +
    normalizedHeight +
    SESSION_KEYBOARD_DOCK_CLEARANCE
  );
}
