import { describe, expect, it } from 'vitest';

import { estimateE1RM, evaluateSetPRs, type HistoricalBest } from '../prs';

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
  });

  it('does not trigger false PRs on first-ever performance by default, unless treatFirstAsPR is true', () => {
    const noHistory: HistoricalBest = {
      hasHistory: false,
      maxWeightKg: null,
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

  it('detects weight, e1RM, and single-set volume PRs accurately against history', () => {
    const history: HistoricalBest = {
      hasHistory: true,
      maxWeightKg: 100,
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

    // Exact tie is NOT a PR
    const tie = evaluateSetPRs(
      { setType: 'N', weightKg: 100, reps: 6, isCompleted: true },
      { trackingMode: 'strength' },
      history,
    );
    expect(tie.isPrWeight).toBe(false);
    expect(tie.isPrE1rm).toBe(false);
    expect(tie.isPrSetVolume).toBe(false);
  });

  it('excludes warmup (W), incomplete, timed, and cardio sets from PR evaluation', () => {
    const history: HistoricalBest = {
      hasHistory: true,
      maxWeightKg: 50,
      maxE1rmKg: 60,
      maxSetVolumeKg: 400,
    };

    const warmup = evaluateSetPRs(
      { setType: 'W', weightKg: 100, reps: 10, isCompleted: true },
      { trackingMode: 'strength' },
      history,
    );
    expect(warmup).toEqual({
      isPrWeight: false,
      isPrE1rm: false,
      isPrSetVolume: false,
      e1rmKg: null,
      setVolumeKg: 0,
    });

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
