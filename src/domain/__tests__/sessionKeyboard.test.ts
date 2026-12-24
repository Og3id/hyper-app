import { describe, expect, it } from 'vitest';

import {
  SESSION_KEYBOARD_BAR_GAP,
  SESSION_KEYBOARD_BAR_HEIGHT,
  SESSION_KEYBOARD_BAR_HORIZONTAL_MARGIN,
  SESSION_KEYBOARD_DOCK_CLEARANCE,
  applyBlurTransition,
  applyDraftChangeTransition,
  applyFocusTransition,
  resolveSessionKeyboardBarLayout,
  resolveSessionKeyboardControls,
  resolveSessionScrollBottomPadding,
} from '@/domain/sessionKeyboard';

describe('sessionKeyboard — contextual toolbar resolution (KG vs RIP)', () => {
  it('shows [-2.5, +2.5, Dischi] and hides RIR when weight field is focused in kg', () => {
    const controls = resolveSessionKeyboardControls({
      field: 'weight',
      weightUnit: 'kg',
      trackingMode: 'strength',
    });

    expect(controls.showWeightTools).toBe(true);
    expect(controls.showStepButtons).toBe(true);
    expect(controls.minusLabel).toBe('-2.5');
    expect(controls.plusLabel).toBe('+2.5');
    expect(controls.stepDelta).toBe(2.5);
    expect(controls.stepOptions.map((o) => o.label)).toEqual([
      '-5',
      '-2.5',
      '+2.5',
      '+5',
    ]);
    expect(controls.showPlatesButton).toBe(true);
    expect(controls.showRir).toBe(false);
  });

  it('shows [-5, +5, Dischi] and hides RIR when weight field is focused in lb', () => {
    const controls = resolveSessionKeyboardControls({
      field: 'weight',
      weightUnit: 'lb',
      trackingMode: 'dumbbell',
    });

    expect(controls.showWeightTools).toBe(true);
    expect(controls.minusLabel).toBe('-5');
    expect(controls.plusLabel).toBe('+5');
    expect(controls.stepDelta).toBe(5);
    expect(controls.stepOptions.map((o) => o.label)).toEqual([
      '-10',
      '-5',
      '+5',
      '+10',
    ]);
    expect(controls.showPlatesButton).toBe(true);
    expect(controls.showRir).toBe(false);
  });

  it('shows RIR and hides all weight/plate tools when reps field is focused', () => {
    const controls = resolveSessionKeyboardControls({
      field: 'reps',
      weightUnit: 'kg',
      trackingMode: 'strength',
    });

    expect(controls.showRir).toBe(true);
    expect(controls.showWeightTools).toBe(false);
    expect(controls.showPlatesButton).toBe(false);
    expect(controls.minusLabel).toBe('-1');
    expect(controls.plusLabel).toBe('+1');
    expect(controls.stepOptions.map((o) => o.label)).toEqual([
      '-2',
      '-1',
      '+1',
      '+2',
    ]);
  });

  it('hides weight/plate tools and RIR for cardio/timed non-load fields', () => {
    const duration = resolveSessionKeyboardControls({
      field: 'duration',
      weightUnit: 'kg',
      trackingMode: 'timed',
    });
    expect(duration.showWeightTools).toBe(false);
    expect(duration.showPlatesButton).toBe(false);
    expect(duration.showRir).toBe(false);
    expect(duration.minusLabel).toBe('-5s');
    expect(duration.plusLabel).toBe('+5s');

    const distance = resolveSessionKeyboardControls({
      field: 'distance',
      weightUnit: 'kg',
      trackingMode: 'cardio',
    });
    expect(distance.showWeightTools).toBe(false);
    expect(distance.showPlatesButton).toBe(false);
    expect(distance.showRir).toBe(false);
  });
});

describe('sessionKeyboard — onBlur race-condition guard', () => {
  it('keeps RIP focused when stale onBlur from KG fires after direct KG -> RIP switch', () => {
    const kg = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'weight', draftText: '80' },
      1,
    );
    const rip = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'reps', draftText: '8' },
      2,
    );

    expect(
      applyBlurTransition(rip, {
        sessionExerciseId: kg.sessionExerciseId,
        setId: kg.setId,
        field: kg.field,
        focusToken: kg.focusToken,
      }),
    ).toEqual(rip);
  });

  it('keeps target set focused when jumping directly between two sets', () => {
    const set1 = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'weight', draftText: '100' },
      10,
    );
    const set2 = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-2', field: 'weight', draftText: '100' },
      11,
    );

    expect(
      applyBlurTransition(set2, {
        sessionExerciseId: set1.sessionExerciseId,
        setId: set1.setId,
        field: set1.field,
        focusToken: set1.focusToken,
      }),
    ).toEqual(set2);
  });

  it('ignores stale blur token for the same field after rapid re-focus', () => {
    const first = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'weight', draftText: '60' },
      1,
    );
    const second = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'weight', draftText: '60' },
      2,
    );

    expect(
      applyBlurTransition(second, {
        sessionExerciseId: first.sessionExerciseId,
        setId: first.setId,
        field: first.field,
        focusToken: first.focusToken,
      }),
    ).toEqual(second);
  });

  it('clears focus only when active field blurs with matching identity and token', () => {
    const active = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'weight', draftText: '82.5' },
      5,
    );

    expect(
      applyBlurTransition(active, {
        sessionExerciseId: 'ex-1',
        setId: 'set-1',
        field: 'weight',
        focusToken: 5,
      }),
    ).toBeNull();
  });

  it('updates draftText only for the matching focused field', () => {
    const active = applyFocusTransition(
      { sessionExerciseId: 'ex-1', setId: 'set-1', field: 'weight', draftText: '80' },
      3,
    );
    const updated = applyDraftChangeTransition(active, {
      setId: 'set-1',
      field: 'weight',
      text: '82.5',
    });
    expect(updated?.draftText).toBe('82.5');
    expect(
      applyDraftChangeTransition(updated, { setId: 'set-1', field: 'reps', text: '10' }),
    ).toEqual(updated);
  });
});

describe('sessionKeyboard — floating Liquid Glass capsule layout & scroll padding (R20D)', () => {
  it('floats 8pt above the keyboard with fixed 48pt height and 12pt side margins on iOS when open', () => {
    const layout = resolveSessionKeyboardBarLayout({
      platform: 'ios',
      hasActiveTarget: true,
      keyboardVisible: true,
      keyboardHeight: 291.4,
    });

    expect(layout).toEqual({
      visible: true,
      bottomOffset: 291 + SESSION_KEYBOARD_BAR_GAP,
      barHeight: SESSION_KEYBOARD_BAR_HEIGHT,
      gap: SESSION_KEYBOARD_BAR_GAP,
    });
    expect(SESSION_KEYBOARD_BAR_HEIGHT).toBe(48);
    expect(SESSION_KEYBOARD_BAR_GAP).toBe(8);
    expect(SESSION_KEYBOARD_BAR_HORIZONTAL_MARGIN).toBe(12);
    expect(SESSION_KEYBOARD_DOCK_CLEARANCE).toBe(56);
  });

  it('hides immediately on iOS when keyboardHeight drops to 0 (keyboardWillHide)', () => {
    const layout = resolveSessionKeyboardBarLayout({
      platform: 'ios',
      hasActiveTarget: true,
      keyboardVisible: false,
      keyboardHeight: 0,
    });

    expect(layout.visible).toBe(false);
    expect(layout.bottomOffset).toBe(0);
    expect(layout.barHeight).toBe(48);
    expect(layout.gap).toBe(8);
  });

  it('hides when no active set input is focused even if keyboard is open (e.g. notes)', () => {
    const layout = resolveSessionKeyboardBarLayout({
      platform: 'ios',
      hasActiveTarget: false,
      keyboardVisible: true,
      keyboardHeight: 312,
    });

    expect(layout.visible).toBe(false);
  });

  it('floats 8pt above the resized window bottom on Android when keyboard is visible', () => {
    const layout = resolveSessionKeyboardBarLayout({
      platform: 'android',
      hasActiveTarget: true,
      keyboardVisible: true,
      keyboardHeight: 280,
    });

    expect(layout).toEqual({
      visible: true,
      bottomOffset: 8,
      barHeight: 48,
      gap: 8,
    });
  });

  it('adds keyboardHeight + 48 + 8 (capsule + gap) to ScrollView paddingBottom while keyboard is open', () => {
    expect(
      resolveSessionScrollBottomPadding({
        baseBottomPadding: 202,
        keyboardVisible: false,
        keyboardHeight: 291,
      }),
    ).toBe(202);

    expect(
      resolveSessionScrollBottomPadding({
        baseBottomPadding: 202,
        keyboardVisible: true,
        keyboardHeight: 291,
      }),
    ).toBe(202 + 291 + 48 + 8);
  });
});
