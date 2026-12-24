import { describe, expect, it } from 'vitest';

import {
  validateBodyMeasurementInput,
  type BodyMeasurement,
} from '@/domain/bodyMeasurements';
import {
  clampMeasurementDateToToday,
  computeAdaptiveBodyMetrics,
  computeBodyWeightChartSeries,
  hasValidBodyMeasurementDraft,
  isSameLocalCalendarDay,
  shiftMeasurementDateByDays,
} from '@/domain/bodyMetrics';

function localTs(
  year: number,
  month1Based: number,
  day: number,
  hour = 8,
  minute = 0,
): number {
  return new Date(year, month1Based - 1, day, hour, minute, 0, 0).getTime();
}

function makeMeasurement(
  overrides: Partial<BodyMeasurement> & { id: string; recordedAtMs: number },
): BodyMeasurement {
  return {
    weightKg: null,
    bodyFatPct: null,
    waistCm: null,
    chestCm: null,
    shouldersCm: null,
    hipsCm: null,
    armCm: null,
    thighCm: null,
    note: null,
    createdAtMs: overrides.recordedAtMs,
    ...overrides,
  };
}

describe('computeBodyWeightChartSeries (7-day calendar rolling average)', () => {
  it('handles 0 measurements cleanly', () => {
    const series = computeBodyWeightChartSeries({
      measurements: [],
      period: '3m',
      weightUnit: 'kg',
      nowMs: localTs(2026, 6, 20),
    });

    expect(series.points).toHaveLength(0);
    expect(series.totalWeightDaysCount).toBe(0);
    expect(series.latestWeightKg).toBeNull();
    expect(series.currentRolling7dKg).toBeNull();
    expect(series.periodDeltaKg).toBeNull();
  });

  it('handles 1 weight measurement and ignores weightless circumference-only entries', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'w1',
        recordedAtMs: localTs(2026, 6, 18),
        weightKg: 78.4,
      }),
      makeMeasurement({
        id: 'circ-only',
        recordedAtMs: localTs(2026, 6, 19),
        weightKg: null,
        waistCm: 80.5,
      }),
    ];

    const series = computeBodyWeightChartSeries({
      measurements: entries,
      period: '1m',
      weightUnit: 'kg',
      nowMs: localTs(2026, 6, 20),
    });

    expect(series.points).toHaveLength(1);
    expect(series.totalWeightDaysCount).toBe(1);
    expect(series.points[0].rawWeightKg).toBe(78.4);
    expect(series.points[0].rolling7dKg).toBe(78.4);
    expect(series.latestWeightKg).toBe(78.4);
    expect(series.currentRolling7dKg).toBe(78.4);
    expect(series.periodDeltaKg).toBeNull();
  });

  it('computes rolling average on real 7-calendar-day windows [D-6, D] with skipped days', () => {
    // Weigh-ins on June 1 (80), June 3 (79), June 6 (78), June 10 (77)
    // Window [D-6, D]:
    // - June 1: [May 26..Jun 1] -> {80} -> 80.0
    // - June 3: [May 28..Jun 3] -> {80, 79} -> 79.5
    // - June 6: [May 31..Jun 6] -> {80, 79, 78} -> 79.0
    // - June 10: [Jun 4..Jun 10] -> {78, 77} (Jun 1 & Jun 3 drop out!) -> 77.5
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'd10',
        recordedAtMs: localTs(2026, 6, 10),
        weightKg: 77,
      }),
      makeMeasurement({
        id: 'd1',
        recordedAtMs: localTs(2026, 6, 1),
        weightKg: 80,
      }),
      makeMeasurement({
        id: 'd6',
        recordedAtMs: localTs(2026, 6, 6),
        weightKg: 78,
      }),
      makeMeasurement({
        id: 'd3',
        recordedAtMs: localTs(2026, 6, 3),
        weightKg: 79,
      }),
    ];

    const series = computeBodyWeightChartSeries({
      measurements: entries,
      period: '1m',
      weightUnit: 'kg',
      nowMs: localTs(2026, 6, 12),
    });

    expect(series.points.map((p) => p.rawWeightKg)).toEqual([80, 79, 78, 77]);
    expect(series.points.map((p) => p.rolling7dKg)).toEqual([
      80, 79.5, 79, 77.5,
    ]);
    expect(series.points.map((p) => p.windowDayCount)).toEqual([1, 2, 3, 2]);
    expect(series.latestWeightKg).toBe(77);
    expect(series.currentRolling7dKg).toBe(77.5);
    expect(series.periodDeltaKg).toBe(-3);
    expect(series.periodRollingDeltaKg).toBe(-2.5);
  });

  it('deterministically aggregates multiple weigh-ins on the same calendar day', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'd1-morning',
        recordedAtMs: localTs(2026, 6, 1, 7, 30),
        weightKg: 79.0,
      }),
      makeMeasurement({
        id: 'd1-evening',
        recordedAtMs: localTs(2026, 6, 1, 20, 0),
        weightKg: 81.0,
      }),
      makeMeasurement({
        id: 'd2-morning',
        recordedAtMs: localTs(2026, 6, 2, 7, 30),
        weightKg: 78.0,
      }),
    ];

    const series = computeBodyWeightChartSeries({
      measurements: entries,
      period: '1m',
      weightUnit: 'kg',
      nowMs: localTs(2026, 6, 3),
    });

    // Day 1 daily average = (79 + 81) / 2 = 80.0 (sampleCount = 2)
    // Day 2 rolling 7d = (80.0 + 78.0) / 2 = 79.0 (NOT skewed by 2 samples on Day 1)
    expect(series.points).toHaveLength(2);
    expect(series.points[0].rawWeightKg).toBe(80);
    expect(series.points[0].sampleCount).toBe(2);
    expect(series.points[0].id).toBe('d1-evening');
    expect(series.points[1].rawWeightKg).toBe(78);
    expect(series.points[1].rolling7dKg).toBe(79);
  });

  it('converts display points and KPIs accurately when switching kg to lb', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'a',
        recordedAtMs: localTs(2026, 6, 1),
        weightKg: 80,
      }),
      makeMeasurement({
        id: 'b',
        recordedAtMs: localTs(2026, 6, 5),
        weightKg: 78,
      }),
    ];

    const seriesLb = computeBodyWeightChartSeries({
      measurements: entries,
      period: '1m',
      weightUnit: 'lb',
      nowMs: localTs(2026, 6, 6),
    });

    expect(seriesLb.weightUnit).toBe('lb');
    expect(seriesLb.points[0].rawDisplay).toBeCloseTo(176.4, 1);
    expect(seriesLb.points[1].rawDisplay).toBeCloseTo(172.0, 1);
    // Rolling 7d at day 5 = 79 kg -> 174.2 lb
    expect(seriesLb.currentRolling7dDisplay).toBeCloseTo(174.2, 1);
    // Delta = -2 kg -> -4.4 lb
    expect(seriesLb.periodDeltaDisplay).toBeCloseTo(-4.4, 1);
  });

  it('filters periods (1m/3m/all) while preserving pre-window rolling average continuity', () => {
    const nowMs = localTs(2026, 6, 30);
    const entries: BodyMeasurement[] = [
      // Outside 1m (60 days ago)
      makeMeasurement({
        id: 'old',
        recordedAtMs: localTs(2026, 5, 1),
        weightKg: 85,
      }),
      // Just before 1m cutoff (May 29 = 32 days ago) -> influences June 1 rolling 7d!
      makeMeasurement({
        id: 'pre-boundary',
        recordedAtMs: localTs(2026, 5, 29),
        weightKg: 82,
      }),
      // Inside 1m (June 1 = 29 days ago)
      makeMeasurement({
        id: 'in-1m-1',
        recordedAtMs: localTs(2026, 6, 1),
        weightKg: 80,
      }),
      makeMeasurement({
        id: 'in-1m-2',
        recordedAtMs: localTs(2026, 6, 25),
        weightKg: 78,
      }),
    ];

    const series1m = computeBodyWeightChartSeries({
      measurements: entries,
      period: '1m',
      weightUnit: 'kg',
      nowMs,
    });
    expect(series1m.points.map((p) => p.id)).toEqual(['in-1m-1', 'in-1m-2']);
    // June 1 rolling 7d includes May 29 (82) + June 1 (80) = 81.0
    expect(series1m.points[0].rolling7dKg).toBe(81);
    expect(series1m.totalWeightDaysCount).toBe(4);

    const seriesAll = computeBodyWeightChartSeries({
      measurements: entries,
      period: 'all',
      weightUnit: 'kg',
      nowMs,
    });
    expect(seriesAll.points).toHaveLength(4);
  });
});

describe('computeAdaptiveBodyMetrics', () => {
  it('returns only actually recorded circumferences and body fat with signed deltas', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'm3',
        recordedAtMs: localTs(2026, 6, 15),
        weightKg: 77.5,
        waistCm: 79.3,
        bodyFatPct: 13.8,
      }),
      makeMeasurement({
        id: 'm2',
        recordedAtMs: localTs(2026, 6, 8),
        weightKg: 78.0,
        armCm: 37.5,
      }),
      makeMeasurement({
        id: 'm1',
        recordedAtMs: localTs(2026, 6, 1),
        weightKg: 78.5,
        waistCm: 80.5,
        armCm: 37.0,
        bodyFatPct: 14.5,
      }),
    ];

    const metrics = computeAdaptiveBodyMetrics(entries);

    // Only Massa Grassa, Vita, Braccio were recorded (Petto, Spalle, Fianchi, Coscia excluded!)
    expect(metrics.map((m) => m.key)).toEqual([
      'bodyFatPct',
      'waistCm',
      'armCm',
    ]);

    const fat = metrics.find((m) => m.key === 'bodyFatPct');
    expect(fat?.latestValue).toBe(13.8);
    expect(fat?.previousValue).toBe(14.5);
    expect(fat?.delta).toBe(-0.7);
    expect(fat?.unit).toBe('%');

    const waist = metrics.find((m) => m.key === 'waistCm');
    expect(waist?.latestValue).toBe(79.3);
    expect(waist?.previousValue).toBe(80.5);
    expect(waist?.delta).toBe(-1.2);

    const arm = metrics.find((m) => m.key === 'armCm');
    expect(arm?.latestValue).toBe(37.5);
    expect(arm?.previousValue).toBe(37.0);
    expect(arm?.delta).toBe(0.5);
  });

  it('returns empty array when only weights have been recorded', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'w1',
        recordedAtMs: localTs(2026, 6, 10),
        weightKg: 78,
      }),
    ];
    expect(computeAdaptiveBodyMetrics(entries)).toEqual([]);
  });

  it('returns null delta when a district has only one reading', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'c1',
        recordedAtMs: localTs(2026, 6, 10),
        shouldersCm: 118.5,
        hipsCm: 94.0,
      }),
    ];
    const metrics = computeAdaptiveBodyMetrics(entries);
    expect(metrics).toHaveLength(2);
    expect(metrics[0].delta).toBeNull();
    expect(metrics[1].delta).toBeNull();
  });
});

describe('body measurement form validation (optional weight & retroactive date)', () => {
  it('accepts weight-only draft', () => {
    const draft = {
      weightInput: '76,5',
      weightUnit: 'kg' as const,
      recordedAtMs: localTs(2026, 6, 12),
    };
    expect(hasValidBodyMeasurementDraft(draft)).toBe(true);
    const res = validateBodyMeasurementInput(draft);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.weightKg).toBe(76.5);
      expect(res.value.waistCm).toBeNull();
      expect(res.value.bodyFatPct).toBeNull();
      expect(res.value.recordedAtMs).toBe(localTs(2026, 6, 12));
    }
  });

  it('accepts circumference-only draft without weight', () => {
    const draft = {
      weightInput: '',
      weightUnit: 'kg' as const,
      waistCmInput: '80,5',
      shouldersCmInput: '119',
      hipsCmInput: '95,5',
      recordedAtMs: localTs(2026, 6, 5),
    };
    expect(hasValidBodyMeasurementDraft(draft)).toBe(true);
    const res = validateBodyMeasurementInput(draft);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.weightKg).toBeNull();
      expect(res.value.waistCm).toBe(80.5);
      expect(res.value.shouldersCm).toBe(119);
      expect(res.value.hipsCm).toBe(95.5);
      expect(res.value.recordedAtMs).toBe(localTs(2026, 6, 5));
    }
  });

  it('accepts body-fat-only draft without weight', () => {
    const draft = {
      weightInput: '',
      weightUnit: 'lb' as const,
      bodyFatPctInput: '14,2',
    };
    expect(hasValidBodyMeasurementDraft(draft)).toBe(true);
    const res = validateBodyMeasurementInput(draft);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.weightKg).toBeNull();
      expect(res.value.bodyFatPct).toBe(14.2);
    }
  });

  it('rejects all-empty draft (even if note is provided)', () => {
    const draft = {
      weightInput: '',
      weightUnit: 'kg' as const,
      note: 'Solo una nota senza numeri',
    };
    expect(hasValidBodyMeasurementDraft(draft)).toBe(false);
    const res = validateBodyMeasurementInput(draft);
    expect(res.ok).toBe(false);
  });

  it('rejects out-of-range body fat percentage (< 3% or > 60%)', () => {
    const low = validateBodyMeasurementInput({
      weightUnit: 'kg',
      bodyFatPctInput: '2,5',
    });
    expect(low.ok).toBe(false);
    if (!low.ok) {
      expect(low.field).toBe('bodyFatPct');
    }

    const high = validateBodyMeasurementInput({
      weightUnit: 'kg',
      bodyFatPctInput: '65',
    });
    expect(high.ok).toBe(false);
  });

  it('shifts retroactive dates accurately and clamps future dates to today', () => {
    const todayMs = localTs(2026, 6, 20, 9, 30);
    const yesterdayMs = shiftMeasurementDateByDays(todayMs, -1, todayMs);
    expect(isSameLocalCalendarDay(yesterdayMs, localTs(2026, 6, 19))).toBe(
      true,
    );

    const futureAttempt = shiftMeasurementDateByDays(todayMs, +5, todayMs);
    expect(isSameLocalCalendarDay(futureAttempt, todayMs)).toBe(true);
    expect(futureAttempt).toBeLessThanOrEqual(todayMs);

    const clamped = clampMeasurementDateToToday(
      localTs(2026, 7, 1),
      todayMs,
    );
    expect(clamped).toBe(todayMs);
  });
});
