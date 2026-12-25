import { describe, expect, it } from 'vitest';

import {
  computeAnimationProgress,
  easeOutCubic,
  interpolateMetricValue,
  VOLUME_COUNTER_DURATION_MS,
} from '@/domain/metricAnimation';

describe('metricAnimation (smooth session volume counter)', () => {
  it('uses a responsive 320-420ms duration window', () => {
    expect(VOLUME_COUNTER_DURATION_MS).toBeGreaterThanOrEqual(320);
    expect(VOLUME_COUNTER_DURATION_MS).toBeLessThanOrEqual(420);
  });

  it('evaluates ease-out cubic curve accurately at t=0, t=0.5, t=1', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-0.25)).toBe(0);
    expect(easeOutCubic(1.5)).toBe(1);
    expect(easeOutCubic(Number.NaN)).toBe(1);
  });

  it('interpolates increases accurately at t=0, t=0.5, and t=1', () => {
    expect(interpolateMetricValue(0, 1000, 0)).toBe(0);
    expect(interpolateMetricValue(0, 1000, 0.5)).toBeCloseTo(875, 6);
    expect(interpolateMetricValue(0, 1000, 1)).toBe(1000);

    expect(interpolateMetricValue(400, 1200, 0)).toBe(400);
    expect(interpolateMetricValue(400, 1200, 0.5)).toBeCloseTo(1100, 6);
    expect(interpolateMetricValue(400, 1200, 1)).toBe(1200);
  });

  it('interpolates decreases smoothly (e.g. unchecking a set or lowering load)', () => {
    expect(interpolateMetricValue(1200, 400, 0)).toBe(1200);
    expect(interpolateMetricValue(1200, 400, 0.5)).toBeCloseTo(500, 6);
    expect(interpolateMetricValue(1200, 400, 1)).toBe(400);

    expect(interpolateMetricValue(600, 0, 0.5)).toBeCloseTo(75, 6);
    expect(interpolateMetricValue(600, 0, 1)).toBe(0);
  });

  it('restarts smoothly from an intermediate value on rapid consecutive updates', () => {
    // First set checked: 0 -> 800 kg, interrupted at t = 0.25
    const midAfterFirst = interpolateMetricValue(0, 800, 0.25);
    expect(midAfterFirst).toBeCloseTo(462.5, 6);

    // Second set checked immediately: restarts from 462.5 -> 1600 kg
    expect(interpolateMetricValue(midAfterFirst, 1600, 0)).toBeCloseTo(
      462.5,
      6,
    );
    const midAfterSecond = interpolateMetricValue(midAfterFirst, 1600, 0.5);
    expect(midAfterSecond).toBeGreaterThan(midAfterFirst);
    expect(midAfterSecond).toBeLessThan(1600);
    expect(interpolateMetricValue(midAfterFirst, 1600, 1)).toBe(1600);

    // User immediately unchecks a set mid-flight: restarts downward from intermediate value
    expect(interpolateMetricValue(midAfterSecond, 800, 0)).toBeCloseTo(
      midAfterSecond,
      6,
    );
    expect(interpolateMetricValue(midAfterSecond, 800, 1)).toBe(800);
  });

  it('never produces NaN or -0 for invalid or extreme inputs', () => {
    const cases: [number, number, number][] = [
      [Number.NaN, 500, 0.5],
      [500, Number.NaN, 0.5],
      [0, 500, Number.NaN],
      [Number.POSITIVE_INFINITY, 500, 0.5],
      [0, Number.NEGATIVE_INFINITY, 0.5],
      [-0, 0, 0],
      [0, -0, 1],
      [100, 200, -10],
      [100, 200, 10],
    ];

    for (const [start, end, progress] of cases) {
      const result = interpolateMetricValue(start, end, progress);
      expect(Number.isFinite(result)).toBe(true);
      expect(Number.isNaN(result)).toBe(false);
      expect(Object.is(result, -0)).toBe(false);
    }
  });

  it('computes clamped animation progress safely', () => {
    expect(computeAnimationProgress(0, 380)).toBe(0);
    expect(computeAnimationProgress(-50, 380)).toBe(0);
    expect(computeAnimationProgress(190, 380)).toBeCloseTo(0.5, 6);
    expect(computeAnimationProgress(380, 380)).toBe(1);
    expect(computeAnimationProgress(999, 380)).toBe(1);
    expect(computeAnimationProgress(100, 0)).toBe(1);
    expect(computeAnimationProgress(Number.NaN, 380)).toBe(0);
    expect(computeAnimationProgress(100, Number.NaN)).toBe(1);
  });
});
