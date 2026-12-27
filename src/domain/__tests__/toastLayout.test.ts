import { describe, expect, it } from 'vitest';

import {
  resolveToastBottomOffset,
  TOAST_FLOATING_PILL_BOTTOM_OFFSET,
  TOAST_KEYBOARD_BOTTOM_OFFSET,
  TOAST_STANDARD_BOTTOM_OFFSET,
  TOAST_TIMER_DOCK_BOTTOM_OFFSET,
} from '@/domain/toastLayout';

describe('resolveToastBottomOffset', () => {
  it('positions toast clearly above the active session timer/stopwatch dock with >= 16pt clearance', () => {
    // Dock sits at max(insets.bottom, 12) and is ~125pt tall => top edge at baseBottom + 125.
    const bottomInset = 34;
    const offset = resolveToastBottomOffset({
      bottomInset,
      minBottomPadding: 12,
      isSessionTimerDockVisible: true,
      isFloatingSessionPillVisible: false,
    });

    expect(offset).toBe(bottomInset + TOAST_TIMER_DOCK_BOTTOM_OFFSET);
    expect(offset).toBe(34 + 148);
    expect(offset - (bottomInset + 125)).toBeGreaterThanOrEqual(16);
  });

  it('uses minimum bottom padding when safe area inset is 0 (e.g. home-button device)', () => {
    const offset = resolveToastBottomOffset({
      bottomInset: 0,
      minBottomPadding: 12,
      isSessionTimerDockVisible: true,
      isFloatingSessionPillVisible: false,
    });

    expect(offset).toBe(12 + TOAST_TIMER_DOCK_BOTTOM_OFFSET);
  });

  it('positions toast cleanly above FloatingSessionPill when session is minimized on tabs', () => {
    // FloatingSessionPill sits at max(insets.bottom, 12) + 64 with height 60 => top edge at baseBottom + 124.
    const bottomInset = 34;
    const offset = resolveToastBottomOffset({
      bottomInset,
      minBottomPadding: 12,
      isSessionTimerDockVisible: false,
      isFloatingSessionPillVisible: true,
    });

    expect(offset).toBe(bottomInset + TOAST_FLOATING_PILL_BOTTOM_OFFSET);
    expect(offset).toBe(34 + 138);
    expect(offset - (bottomInset + 124)).toBeGreaterThanOrEqual(12);
  });

  it('uses standard tab bar clearance when neither timer dock nor floating pill is visible', () => {
    expect(
      resolveToastBottomOffset({
        bottomInset: 34,
        minBottomPadding: 12,
        isSessionTimerDockVisible: false,
        isFloatingSessionPillVisible: false,
      }),
    ).toBe(34 + TOAST_STANDARD_BOTTOM_OFFSET);

    expect(
      resolveToastBottomOffset({
        bottomInset: 0,
        minBottomPadding: 12,
        isSessionTimerDockVisible: false,
        isFloatingSessionPillVisible: false,
      }),
    ).toBe(12 + TOAST_STANDARD_BOTTOM_OFFSET);
  });

  it('lifts toast above the software keyboard whenever keyboard is visible', () => {
    expect(
      resolveToastBottomOffset({
        bottomInset: 34,
        minBottomPadding: 12,
        isSessionTimerDockVisible: true,
        isFloatingSessionPillVisible: false,
        isKeyboardVisible: true,
        keyboardHeight: 302,
      }),
    ).toBe(302 + TOAST_KEYBOARD_BOTTOM_OFFSET);

    // If keyboardVisible is true but keyboardHeight is 0, falls back cleanly to layout state
    expect(
      resolveToastBottomOffset({
        bottomInset: 34,
        minBottomPadding: 12,
        isSessionTimerDockVisible: false,
        isFloatingSessionPillVisible: false,
        isKeyboardVisible: true,
        keyboardHeight: 0,
      }),
    ).toBe(34 + TOAST_STANDARD_BOTTOM_OFFSET);
  });

  it('prioritizes timer dock over floating pill if both flags are true simultaneously', () => {
    const offset = resolveToastBottomOffset({
      bottomInset: 20,
      minBottomPadding: 12,
      isSessionTimerDockVisible: true,
      isFloatingSessionPillVisible: true,
    });

    expect(offset).toBe(20 + TOAST_TIMER_DOCK_BOTTOM_OFFSET);
  });

  it('sanitizes negative and NaN numeric inputs safely', () => {
    expect(
      resolveToastBottomOffset({
        bottomInset: Number.NaN,
        minBottomPadding: -5,
        isSessionTimerDockVisible: false,
        isFloatingSessionPillVisible: false,
        isKeyboardVisible: true,
        keyboardHeight: Number.NaN,
      }),
    ).toBe(12 + TOAST_STANDARD_BOTTOM_OFFSET);
  });
});
