export const TOAST_DEFAULT_MIN_BOTTOM_PADDING = 12;
export const TOAST_STANDARD_BOTTOM_OFFSET = 76;
export const TOAST_FLOATING_PILL_BOTTOM_OFFSET = 138;
export const TOAST_TIMER_DOCK_BOTTOM_OFFSET = 148;
export const TOAST_KEYBOARD_BOTTOM_OFFSET = 64;

export interface ResolveToastBottomOffsetInput {
  /** Safe area bottom inset in pt. */
  readonly bottomInset: number;
  /** Minimum bottom padding when safe area inset is smaller (default: 12pt = spacing.md). */
  readonly minBottomPadding?: number;
  /** True when the active session's LiquidGlassTimerDock is currently visible on screen. */
  readonly isSessionTimerDockVisible: boolean;
  /** True when the minimized FloatingSessionPill is currently visible on screen. */
  readonly isFloatingSessionPillVisible: boolean;
  /** True when the software keyboard is currently visible. */
  readonly isKeyboardVisible?: boolean;
  /** Height of the open software keyboard in pt (0 when closed). */
  readonly keyboardHeight?: number;
}

function toNonNegativeFinite(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

/**
 * Resolves the vertical `bottom` offset (in pt) for `LiquidGlassToast` so that
 * notifications and validation alerts NEVER overlap the active session timer/stopwatch
 * dock, the minimized floating session pill, the native tab bar, or the open keyboard.
 */
export function resolveToastBottomOffset(
  input: ResolveToastBottomOffsetInput,
): number {
  const safeInset = toNonNegativeFinite(input.bottomInset, 0);
  const safeMinPadding = toNonNegativeFinite(
    input.minBottomPadding,
    TOAST_DEFAULT_MIN_BOTTOM_PADDING,
  );
  const baseBottom = Math.max(safeInset, safeMinPadding);
  const safeKeyboardHeight = toNonNegativeFinite(input.keyboardHeight, 0);

  if (input.isKeyboardVisible && safeKeyboardHeight > 0) {
    return safeKeyboardHeight + TOAST_KEYBOARD_BOTTOM_OFFSET;
  }

  if (input.isSessionTimerDockVisible) {
    return baseBottom + TOAST_TIMER_DOCK_BOTTOM_OFFSET;
  }

  if (input.isFloatingSessionPillVisible) {
    return baseBottom + TOAST_FLOATING_PILL_BOTTOM_OFFSET;
  }

  return baseBottom + TOAST_STANDARD_BOTTOM_OFFSET;
}
