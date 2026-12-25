import { describe, expect, it } from 'vitest';

import {
  validateBodyMeasurementInput,
  type BodyMeasurement,
} from '@/domain/bodyMeasurements';
import {
  CM_PER_INCH,
  clampMeasurementDateToToday,
  cmToInches,
  computeAdaptiveBodyMetrics,
  computeBodyWeightChartSeries,
  convertCircumferenceFromCm,
  convertCircumferenceToCm,
  formatCircumference,
  formatSignedCircumferenceDelta,
  hasValidBodyMeasurementDraft,
  inchesToCm,
  isSameLocalCalendarDay,
  resolveLatestBodyweightKg,
  resolveLengthUnit,
  shiftMeasurementDateByDays,
  shouldSyncBodyweightToSettings,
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

describe('cm <-> in length unit conversion linked to km <-> mi', () => {
  it('maps distance unit km -> cm and mi -> in accurately', () => {
    expect(CM_PER_INCH).toBe(2.54);
    expect(resolveLengthUnit('km')).toBe('cm');
    expect(resolveLengthUnit('mi')).toBe('in');
  });

  it('converts cm <-> in with clean 1-decimal rounding and round-trip stability', () => {
    expect(cmToInches(86.9)).toBe(34.2);
    expect(inchesToCm(34.2)).toBe(86.9);
    expect(cmToInches(100)).toBe(39.4);
    expect(inchesToCm(10)).toBe(25.4);
    expect(cmToInches(0)).toBe(0);
    expect(inchesToCm(0)).toBe(0);
    expect(cmToInches(Number.NaN)).toBe(0);
    expect(inchesToCm(Number.POSITIVE_INFINITY)).toBe(0);

    expect(convertCircumferenceFromCm(80, 'cm')).toBe(80);
    expect(convertCircumferenceFromCm(80, 'in')).toBe(31.5);
    expect(convertCircumferenceToCm(80, 'cm')).toBe(80);
    expect(convertCircumferenceToCm(31.5, 'in')).toBe(80);
  });

  it('formats circumferences and signed deltas in Italian locale for cm and in', () => {
    expect(formatCircumference(86.9, 'in')).toBe('34,2 in');
    expect(formatCircumference(80.5, 'cm')).toBe('80,5 cm');
    expect(formatCircumference(0, 'in')).toBe('0 in');
    expect(formatCircumference(null, 'in')).toBe('—');
    expect(formatCircumference(undefined, 'cm')).toBe('—');

    expect(formatSignedCircumferenceDelta(1.27, 'in')).toBe('+0,5 in');
    expect(formatSignedCircumferenceDelta(-1.27, 'in')).toBe('-0,5 in');
    expect(formatSignedCircumferenceDelta(0, 'in')).toBe('0 in');
    expect(formatSignedCircumferenceDelta(-0.01, 'in')).toBe('0 in');
    expect(formatSignedCircumferenceDelta(1.2, 'cm')).toBe('+1,2 cm');
    expect(formatSignedCircumferenceDelta(-0.8, 'cm')).toBe('-0,8 cm');
    expect(formatSignedCircumferenceDelta(null, 'cm')).toBe('—');
  });

  it('converts adaptive body metrics circumferences to inches while keeping body fat in %', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({
        id: 'm2',
        recordedAtMs: localTs(2026, 6, 15),
        bodyFatPct: 14.0,
        waistCm: 80.0, // 31.5 in
        armCm: 38.1, // 15.0 in
      }),
      makeMeasurement({
        id: 'm1',
        recordedAtMs: localTs(2026, 6, 1),
        bodyFatPct: 14.5,
        waistCm: 81.3, // 32.0 in
        armCm: 36.8, // 14.5 in
      }),
    ];

    const metricsIn = computeAdaptiveBodyMetrics(entries, 'in');
    const fat = metricsIn.find((m) => m.key === 'bodyFatPct');
    expect(fat?.unit).toBe('%');
    expect(fat?.latestValue).toBe(14);
    expect(fat?.delta).toBe(-0.5);

    const waist = metricsIn.find((m) => m.key === 'waistCm');
    expect(waist?.unit).toBe('in');
    expect(waist?.latestValue).toBe(31.5);
    expect(waist?.previousValue).toBe(32);
    expect(waist?.delta).toBe(-0.5);

    const arm = metricsIn.find((m) => m.key === 'armCm');
    expect(arm?.unit).toBe('in');
    expect(arm?.latestValue).toBe(15);
    expect(arm?.previousValue).toBe(14.5);
    expect(arm?.delta).toBe(0.5);
  });

  it('validates circumference inputs in inches and stores canonical centimeters', () => {
    const valid = validateBodyMeasurementInput({
      weightUnit: 'lb',
      lengthUnit: 'in',
      waistCmInput: '31,5',
      armCmInput: '15',
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.waistCm).toBe(80);
      expect(valid.value.armCm).toBe(38.1);
    }

    const tooSmall = validateBodyMeasurementInput({
      weightUnit: 'lb',
      lengthUnit: 'in',
      waistCmInput: '5,0',
    });
    expect(tooSmall.ok).toBe(false);
    if (!tooSmall.ok) {
      expect(tooSmall.field).toBe('waist');
      expect(tooSmall.error).toContain('in');
    }

    const tooLarge = validateBodyMeasurementInput({
      weightUnit: 'lb',
      lengthUnit: 'in',
      chestCmInput: '80',
    });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) {
      expect(tooLarge.field).toBe('chest');
      expect(tooLarge.error).toContain('in');
    }
  });
});

describe('shouldSyncBodyweightToSettings & resolveLatestBodyweightKg', () => {
  it('returns true for the very first check-in with valid weight', () => {
    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: 78.5,
        existingMeasurements: [],
      }),
    ).toBe(true);
  });

  it('returns true when check-in date is newer than the latest weighted measurement', () => {
    const existing: BodyMeasurement[] = [
      makeMeasurement({
        id: 'm1',
        recordedAtMs: localTs(2026, 12, 20),
        weightKg: 78.0,
      }),
    ];

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: 79.2,
        existingMeasurements: existing,
      }),
    ).toBe(true);
  });

  it('returns true when check-in date matches the latest weighted measurement date', () => {
    const existing: BodyMeasurement[] = [
      makeMeasurement({
        id: 'm1',
        recordedAtMs: localTs(2026, 12, 25, 7, 30),
        weightKg: 78.0,
      }),
    ];

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: 78.4,
        existingMeasurements: existing,
      }),
    ).toBe(true);
  });

  it('returns false for a retroactive check-in strictly older than the latest weighted check-in', () => {
    const existing: BodyMeasurement[] = [
      makeMeasurement({
        id: 'm1',
        recordedAtMs: localTs(2026, 12, 10),
        weightKg: 77.5,
      }),
      makeMeasurement({
        id: 'm2',
        recordedAtMs: localTs(2026, 12, 25),
        weightKg: 79.0,
      }),
    ];

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-20',
        entryWeightKg: 77.8,
        existingMeasurements: existing,
      }),
    ).toBe(false);
  });

  it('returns false when check-in has no valid weight (null, undefined, 0, negative, NaN)', () => {
    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: null,
        existingMeasurements: [],
      }),
    ).toBe(false);

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: undefined,
        existingMeasurements: [],
      }),
    ).toBe(false);

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: 0,
        existingMeasurements: [],
      }),
    ).toBe(false);

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-25',
        entryWeightKg: Number.NaN,
        existingMeasurements: [],
      }),
    ).toBe(false);
  });

  it('returns true for a retroactive check-in when the only newer record has no weight (e.g. photo/circumference only)', () => {
    const existing: BodyMeasurement[] = [
      makeMeasurement({
        id: 'circ-only-latest',
        recordedAtMs: localTs(2026, 12, 25),
        weightKg: null,
        waistCm: 80.0,
      }),
    ];

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-20',
        entryWeightKg: 77.2,
        existingMeasurements: existing,
      }),
    ).toBe(true);
  });

  it('supports editing the latest measurement even when shifting its date slightly back', () => {
    const existing: BodyMeasurement[] = [
      makeMeasurement({
        id: 'm1',
        recordedAtMs: localTs(2026, 12, 15),
        weightKg: 78.0,
      }),
      makeMeasurement({
        id: 'm2',
        recordedAtMs: localTs(2026, 12, 25),
        weightKg: 79.0,
      }),
    ];

    expect(
      shouldSyncBodyweightToSettings({
        entryDate: '2026-12-23',
        entryWeightKg: 78.8,
        existingMeasurements: existing,
        excludeMeasurementId: 'm2',
      }),
    ).toBe(true);
  });

  it('resolves latest bodyweight kg ignoring weightless records', () => {
    expect(resolveLatestBodyweightKg([])).toBeNull();
    expect(
      resolveLatestBodyweightKg([
        makeMeasurement({
          id: 'no-w',
          recordedAtMs: localTs(2026, 12, 25),
          weightKg: null,
          waistCm: 81,
        }),
      ]),
    ).toBeNull();

    expect(
      resolveLatestBodyweightKg([
        makeMeasurement({
          id: 'm1',
          recordedAtMs: localTs(2026, 12, 10),
          weightKg: 77.4,
        }),
        makeMeasurement({
          id: 'm2',
          recordedAtMs: localTs(2026, 12, 20),
          weightKg: 78.6,
        }),
        makeMeasurement({
          id: 'm3',
          recordedAtMs: localTs(2026, 12, 25),
          weightKg: null,
          waistCm: 80,
        }),
      ]),
    ).toBe(78.6);
  });
});
