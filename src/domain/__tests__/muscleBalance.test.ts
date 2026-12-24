import { describe, expect, it } from 'vitest';

import {
  computeMuscleBalanceRatios,
  resolveHeatmapZoneLevels,
  type MuscleVolumeRowInput,
} from '../muscleBalance';
import { CANONICAL_MUSCLE_KEYS } from '@/types/domain';

describe('resolveHeatmapZoneLevels', () => {
  it('maps every canonical muscle to none when no volume rows are provided', () => {
    const levels = resolveHeatmapZoneLevels([], 'week');

    for (const key of CANONICAL_MUSCLE_KEYS) {
      expect(levels[key]).toBe('none');
    }
  });

  it('classifies none, below_mev, productive (inclusive MEV/MAV bounds), and above_mav on week and 7d', () => {
    const rows: MuscleVolumeRowInput[] = [
      // chest target: MEV 8, MAV 18
      { muscleKey: 'chest', workingSets: 8 }, // exact MEV -> productive
      // shoulders target: MEV 8, MAV 18
      { muscleKey: 'shoulders', workingSets: 18 }, // exact MAV -> productive
      // biceps target: MEV 6, MAV 16
      { muscleKey: 'biceps', workingSets: 5.5 }, // < MEV -> below_mev
      // quads target: MEV 8, MAV 18
      { muscleKey: 'quads', workingSets: 19 }, // > MAV -> above_mav
      // calves target: MEV 6, MAV 16 (invalid / zero sets -> none)
      { muscleKey: 'calves', workingSets: 0 },
      { muscleKey: 'glutes', workingSets: -4 },
      { muscleKey: 'abs', workingSets: Number.NaN },
    ];

    const weekLevels = resolveHeatmapZoneLevels(rows, 'week');
    expect(weekLevels.chest).toBe('productive');
    expect(weekLevels.shoulders).toBe('productive');
    expect(weekLevels.biceps).toBe('below_mev');
    expect(weekLevels.quads).toBe('above_mav');
    expect(weekLevels.calves).toBe('none');
    expect(weekLevels.glutes).toBe('none');
    expect(weekLevels.abs).toBe('none');
    expect(weekLevels.back_lats).toBe('none');

    const rolling7dLevels = resolveHeatmapZoneLevels(rows, '7d');
    expect(rolling7dLevels).toEqual(weekLevels);
  });

  it('normalizes 30d totals to weekly averages (30/7) matching profileStats MEV/MAV thresholds', () => {
    const rows: MuscleVolumeRowInput[] = [
      // chest (MEV 8, MAV 18): 43 sets in 30d -> 10.0/sett. -> productive
      { muscleKey: 'chest', workingSets: 43 },
      // quads (MEV 8, MAV 18): 90 sets in 30d -> 21.0/sett. -> above_mav
      { muscleKey: 'quads', workingSets: 90 },
      // biceps (MEV 6, MAV 16): 12 sets in 30d -> 2.8/sett. -> below_mev
      { muscleKey: 'biceps', workingSets: 12 },
      // back_lats (MEV 8, MAV 18): 18 sets in 30d -> 4.2/sett. -> below_mev (would be productive on week!)
      { muscleKey: 'back_lats', workingSets: 18 },
    ];

    const levels30d = resolveHeatmapZoneLevels(rows, '30d');
    expect(levels30d.chest).toBe('productive');
    expect(levels30d.quads).toBe('above_mav');
    expect(levels30d.biceps).toBe('below_mev');
    expect(levels30d.back_lats).toBe('below_mev');
    expect(levels30d.hamstrings).toBe('none');
  });

  it('normalizes legacy aliases and aggregates duplicate rows for the same muscle', () => {
    const rows: MuscleVolumeRowInput[] = [
      { muscleKey: 'chest', workingSets: 5 },
      { muscleKey: 'petto', workingSets: 5 }, // total 10 -> productive for chest (MEV 8)
    ];

    const levels = resolveHeatmapZoneLevels(rows, 'week');
    expect(levels.chest).toBe('productive');
  });
});

describe('computeMuscleBalanceRatios', () => {
  it('returns no_data with safe placeholder ratio when there are 0 total sets', () => {
    const ratios = computeMuscleBalanceRatios([]);

    expect(ratios).toHaveLength(3);
    expect(ratios.map((r) => r.id)).toEqual([
      'push_pull',
      'quads_posterior',
      'upper_lower',
    ]);

    for (const ratio of ratios) {
      expect(ratio.leftSets).toBe(0);
      expect(ratio.rightSets).toBe(0);
      expect(ratio.leftPct).toBe(0);
      expect(ratio.rightPct).toBe(0);
      expect(ratio.ratioText).toBe('—');
      expect(ratio.status).toBe('no_data');
      expect(ratio.statusLabel).toBe('Dati insufficienti');
    }
  });

  it('handles zero on right side or zero on left side without NaN or Infinity', () => {
    const onlyLeftRows: MuscleVolumeRowInput[] = [
      { muscleKey: 'chest', workingSets: 8 },
      { muscleKey: 'shoulders', workingSets: 4 }, // Push = 12, Pull = 0
      { muscleKey: 'quads', workingSets: 10.5 }, // Quads = 10.5, Ham/Glutes = 0
    ];

    const leftOnly = computeMuscleBalanceRatios(onlyLeftRows);
    const pushPull = leftOnly.find((r) => r.id === 'push_pull')!;
    expect(pushPull.leftSets).toBe(12);
    expect(pushPull.rightSets).toBe(0);
    expect(pushPull.leftPct).toBe(100);
    expect(pushPull.rightPct).toBe(0);
    expect(pushPull.ratioText).toBe('12 : 0');
    expect(pushPull.ratioText).not.toContain('NaN');
    expect(pushPull.ratioText).not.toContain('Infinity');
    expect(pushPull.status).toBe('skew_left');
    expect(pushPull.statusLabel).toBe('Prevalenza Spinta');

    const quadsPost = leftOnly.find((r) => r.id === 'quads_posterior')!;
    expect(quadsPost.leftSets).toBe(10.5);
    expect(quadsPost.rightSets).toBe(0);
    expect(quadsPost.ratioText).toBe('10,5 : 0');
    expect(quadsPost.status).toBe('skew_left');
    expect(quadsPost.statusLabel).toBe('Prevalenza Quadricipiti');

    const onlyRightRows: MuscleVolumeRowInput[] = [
      { muscleKey: 'back_lats', workingSets: 6 },
      { muscleKey: 'biceps', workingSets: 4 }, // Push = 0, Pull = 10
      { muscleKey: 'hamstrings', workingSets: 6 },
      { muscleKey: 'glutes', workingSets: 4 }, // Quads = 0, Post = 10
    ];

    const rightOnly = computeMuscleBalanceRatios(onlyRightRows);
    const pullOnly = rightOnly.find((r) => r.id === 'push_pull')!;
    expect(pullOnly.leftSets).toBe(0);
    expect(pullOnly.rightSets).toBe(10);
    expect(pullOnly.leftPct).toBe(0);
    expect(pullOnly.rightPct).toBe(100);
    expect(pullOnly.ratioText).toBe('0 : 10');
    expect(pullOnly.status).toBe('skew_right');
    expect(pullOnly.statusLabel).toBe('Prevalenza Tirata');

    const postOnly = rightOnly.find((r) => r.id === 'quads_posterior')!;
    expect(postOnly.leftSets).toBe(0);
    expect(postOnly.rightSets).toBe(10);
    expect(postOnly.ratioText).toBe('0 : 10');
    expect(postOnly.status).toBe('skew_right');
    expect(postOnly.statusLabel).toBe('Prevalenza Posteriore');
  });

  it('classifies balanced ratios with Italian decimal formatting and clean percentages summing to 100', () => {
    const rows: MuscleVolumeRowInput[] = [
      // Push = 14 (chest 8 + shoulders 4 + triceps 2), Pull = 12 (lats 6 + upper 4 + biceps 2) -> 1,2 : 1
      { muscleKey: 'chest', workingSets: 8 },
      { muscleKey: 'shoulders', workingSets: 4 },
      { muscleKey: 'triceps', workingSets: 2 },
      { muscleKey: 'back_lats', workingSets: 6 },
      { muscleKey: 'back_upper', workingSets: 4 },
      { muscleKey: 'biceps', workingSets: 2 },
      // Quads = 12, Hamstrings+Glutes = 12 -> 1 : 1
      { muscleKey: 'quads', workingSets: 12 },
      { muscleKey: 'hamstrings', workingSets: 6 },
      { muscleKey: 'glutes', workingSets: 6 },
      // Calves = 4 -> Lower total = 28, Upper total = 26 -> 1 : 1,1
      { muscleKey: 'calves', workingSets: 4 },
    ];

    const ratios = computeMuscleBalanceRatios(rows);

    const pushPull = ratios.find((r) => r.id === 'push_pull')!;
    expect(pushPull.leftSets).toBe(14);
    expect(pushPull.rightSets).toBe(12);
    expect(pushPull.leftPct + pushPull.rightPct).toBe(100);
    expect(pushPull.ratioText).toBe('1,2 : 1');
    expect(pushPull.status).toBe('balanced');
    expect(pushPull.statusLabel).toBe('Equilibrato');

    const quadsPost = ratios.find((r) => r.id === 'quads_posterior')!;
    expect(quadsPost.leftSets).toBe(12);
    expect(quadsPost.rightSets).toBe(12);
    expect(quadsPost.leftPct).toBe(50);
    expect(quadsPost.rightPct).toBe(50);
    expect(quadsPost.ratioText).toBe('1 : 1');
    expect(quadsPost.status).toBe('balanced');

    const upperLower = ratios.find((r) => r.id === 'upper_lower')!;
    expect(upperLower.leftSets).toBe(26);
    expect(upperLower.rightSets).toBe(28);
    expect(upperLower.leftPct + upperLower.rightPct).toBe(100);
    expect(upperLower.ratioText).toBe('1 : 1,1');
    expect(upperLower.status).toBe('balanced');
  });

  it('detects skew_left and skew_right when ratio exceeds tolerance and ignores invalid/non-canonical values', () => {
    const rows: MuscleVolumeRowInput[] = [
      // Push = 20, Pull = 10 -> 2 : 1 -> skew_left
      { muscleKey: 'chest', workingSets: 12 },
      { muscleKey: 'shoulders', workingSets: 8 },
      { muscleKey: 'back_lats', workingSets: 6 },
      { muscleKey: 'biceps', workingSets: 4 },
      // Quads = 6, Hamstrings+Glutes = 15 -> 1 : 2,5 -> skew_right
      { muscleKey: 'quads', workingSets: 6 },
      { muscleKey: 'hamstrings', workingSets: 9 },
      { muscleKey: 'glutes', workingSets: 6 },
      // Invalid sets ignored
      { muscleKey: 'triceps', workingSets: -5 },
      { muscleKey: 'forearms', workingSets: Number.NaN },
      // Upper total = 30, Lower total = 21 -> 1,4 : 1 -> skew_left
    ];

    const ratios = computeMuscleBalanceRatios(rows);

    const pushPull = ratios.find((r) => r.id === 'push_pull')!;
    expect(pushPull.ratioText).toBe('2 : 1');
    expect(pushPull.status).toBe('skew_left');
    expect(pushPull.statusLabel).toBe('Prevalenza Spinta');

    const quadsPost = ratios.find((r) => r.id === 'quads_posterior')!;
    expect(quadsPost.ratioText).toBe('1 : 2,5');
    expect(quadsPost.status).toBe('skew_right');
    expect(quadsPost.statusLabel).toBe('Prevalenza Posteriore');

    const upperLower = ratios.find((r) => r.id === 'upper_lower')!;
    expect(upperLower.leftSets).toBe(30);
    expect(upperLower.rightSets).toBe(21);
    expect(upperLower.ratioText).toBe('1,4 : 1');
    expect(upperLower.status).toBe('skew_left');
    expect(upperLower.statusLabel).toBe('Prevalenza Parte Alta');
  });
});
