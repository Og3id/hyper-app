import { describe, expect, it } from 'vitest';

import {
  PR_COMPARISON_EPSILON,
  estimateE1RM,
  evaluateSetPRs,
  type HistoricalBest,
} from '../prs';
import { kgToLb, lbToKg } from '../units';

describe('prs & 1RM Epley', () => {
  it('calculates Epley 1RM for 1, 10, and 15 reps and returns null for 16+ reps or invalid inputs', () => {
    expect(estimateE1RM(100, 1)).toBe(100);
    expect(estimateE1RM(100, 10)).toBe(133.33);
    expect(estimateE1RM(100, 15)).toBe(150);

    expect(estimateE1RM(100, 16)).toBeNull();
    expect(estimateE1RM(100, 20)).toBeNull();
    expect(estimateE1RM(100, 0)).toBeNull();
    expect(estimateE1RM(0, 8)).toBeNull();
    expect(estimateE1RM(-20, 8)).toBeNull();
    expect(estimateE1RM(Number.NaN, 8)).toBeNull();
  });

  it('does not trigger false PRs on first-ever performance by default, unless treatFirstAsPR is true', () => {
    const noHistory: HistoricalBest = {
      hasHistory: false,
      maxEffectiveLoadKg: null,
      maxE1rmKg: null,
      maxSetVolumeKg: null,
    };

    const firstDefault = evaluateSetPRs(
      { setType: 'N', weightKg: 80, reps: 8, isCompleted: true },
      { trackingMode: 'strength' },
      noHistory,
    );

    expect(firstDefault.isPrWeight).toBe(false);
    expect(firstDefault.isPrE1rm).toBe(false);
    expect(firstDefault.isPrSetVolume).toBe(false);
    expect(firstDefault.effectiveLoadKg).toBe(80);
    expect(firstDefault.e1rmKg).toBe(101.33);
    expect(firstDefault.setVolumeKg).toBe(640);

    const firstOptIn = evaluateSetPRs(
      { setType: 'N', weightKg: 80, reps: 8, isCompleted: true },
      { trackingMode: 'strength' },
      noHistory,
      null,
      { treatFirstAsPR: true },
    );

    expect(firstOptIn.isPrWeight).toBe(true);
    expect(firstOptIn.isPrE1rm).toBe(true);
    expect(firstOptIn.isPrSetVolume).toBe(true);
  });

  it('detects weight, e1RM, and single-set volume PRs accurately and ignores sub-epsilon float jitter', () => {
    const history: HistoricalBest = {
      hasHistory: true,
      maxEffectiveLoadKg: 100,
      maxE1rmKg: 120,
      maxSetVolumeKg: 800,
    };

    // 105 kg x 6 -> e1RM = 126 (> 120), volume = 630 (< 800)
    const heavyLowRep = evaluateSetPRs(
      { setType: 'N', weightKg: 105, reps: 6, isCompleted: true },
      { trackingMode: 'strength' },
      history,
    );
    expect(heavyLowRep.isPrWeight).toBe(true);
    expect(heavyLowRep.isPrE1rm).toBe(true);
    expect(heavyLowRep.isPrSetVolume).toBe(false);

    // 60 kg x 16 -> >15 reps: e1RM is null (no e1RM PR), volume = 960 (> 800 -> volume PR!)
    const highRepSet = evaluateSetPRs(
      { setType: 'N', weightKg: 60, reps: 16, isCompleted: true },
      { trackingMode: 'strength' },
      history,
    );
    expect(highRepSet.e1rmKg).toBeNull();
    expect(highRepSet.isPrWeight).toBe(false);
    expect(highRepSet.isPrE1rm).toBe(false);
    expect(highRepSet.isPrSetVolume).toBe(true);

    // Floating-point conversion jitter within PR_COMPARISON_EPSILON does NOT trigger a false PR
    const roundTripped = lbToKg(kgToLb(100, 6), 6);
    const jittered = evaluateSetPRs(
      {
        setType: 'N',
        weightKg: Math.max(roundTripped, 100 + PR_COMPARISON_EPSILON / 2),
        reps: 6,
        isCompleted: true,
      },
      { trackingMode: 'strength' },
      history,
    );
    expect(jittered.isPrWeight).toBe(false);
    expect(jittered.isPrE1rm).toBe(false);
    expect(jittered.isPrSetVolume).toBe(false);
  });

  it('evaluates dumbbell per_hand and bodyweight assisted negative loads accurately', () => {
    // Dumbbell per_hand: 22 kg/hand -> 44 kg effective (> 40 kg historical effective load)
    const dbEval = evaluateSetPRs(
      { setType: 'N', weightKg: 22, reps: 10, isCompleted: true },
      { trackingMode: 'dumbbell', dumbbellWeightMode: 'per_hand' },
      {
        hasHistory: true,
        maxEffectiveLoadKg: 40,
        maxE1rmKg: 53.33,
        maxSetVolumeKg: 400,
      },
    );
    expect(dbEval.effectiveLoadKg).toBe(44);
    expect(dbEval.isPrWeight).toBe(true);
    expect(dbEval.isPrE1rm).toBe(true);
    expect(dbEval.isPrSetVolume).toBe(true);

    // Bodyweight assisted: 80 kg user with -15 kg (effective 65 kg) beats -20 kg (effective 60 kg)
    const bwAssisted = evaluateSetPRs(
      { setType: 'N', weightKg: -15, reps: 10, isCompleted: true },
      { trackingMode: 'bodyweight' },
      {
        hasHistory: true,
        maxEffectiveLoadKg: 60,
        maxE1rmKg: 80,
        maxSetVolumeKg: 600,
      },
      80,
    );
    expect(bwAssisted.effectiveLoadKg).toBe(65);
    expect(bwAssisted.isPrWeight).toBe(true);
    expect(bwAssisted.isPrE1rm).toBe(true);
    expect(bwAssisted.isPrSetVolume).toBe(true);

    // Assisted without bodyWeightKg -> effective load 0 -> never triggers PR
    const bwNoBodyWeight = evaluateSetPRs(
      { setType: 'N', weightKg: -20, reps: 10, isCompleted: true },
      { trackingMode: 'bodyweight' },
      {
        hasHistory: true,
        maxEffectiveLoadKg: null,
        maxE1rmKg: null,
        maxSetVolumeKg: null,
      },
    );
    expect(bwNoBodyWeight.effectiveLoadKg).toBe(0);
    expect(bwNoBodyWeight.isPrWeight).toBe(false);
    expect(bwNoBodyWeight.isPrE1rm).toBe(false);
    expect(bwNoBodyWeight.isPrSetVolume).toBe(false);
  });

  it('excludes warmup (W), incomplete (isCompleted: false), timed, and cardio sets from PR evaluation', () => {
    const history: HistoricalBest = {
      hasHistory: true,
      maxEffectiveLoadKg: 50,
      maxE1rmKg: 60,
      maxSetVolumeKg: 400,
    };

    const warmup = evaluateSetPRs(
      { setType: 'W', weightKg: 100, reps: 10, isCompleted: true },
      { trackingMode: 'strength' },
      history,
    );
    expect(warmup.isPrWeight).toBe(false);
    expect(warmup.isPrE1rm).toBe(false);
    expect(warmup.isPrSetVolume).toBe(false);

    const incomplete = evaluateSetPRs(
      { setType: 'N', weightKg: 120, reps: 8, isCompleted: false },
      { trackingMode: 'strength' },
      history,
    );
    expect(incomplete.isPrWeight).toBe(false);
    expect(incomplete.isPrE1rm).toBe(false);
    expect(incomplete.isPrSetVolume).toBe(false);

    const timed = evaluateSetPRs(
      { setType: 'N', weightKg: 100, reps: 1, isCompleted: true },
      { trackingMode: 'timed' },
      history,
    );
    expect(timed.isPrWeight).toBe(false);
    expect(timed.isPrE1rm).toBe(false);
    expect(timed.isPrSetVolume).toBe(false);

    const cardio = evaluateSetPRs(
      { setType: 'N', weightKg: 100, reps: 10, isCompleted: true },
      { trackingMode: 'cardio' },
      history,
    );
    expect(cardio.isPrWeight).toBe(false);
    expect(cardio.isPrE1rm).toBe(false);
    expect(cardio.isPrSetVolume).toBe(false);
  });
});
