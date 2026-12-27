import { describe, expect, it } from 'vitest';

import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  validateBackupPayload,
} from '@/domain/backup';
import {
  computeBodyWeightSevenDayTrend,
  estimateLeanMassKg,
  SEVEN_DAYS_MS,
  validateBodyMeasurementInput,
  type BodyMeasurement,
} from '@/domain/bodyMeasurements';

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE_TS = Date.UTC(2026, 5, 15, 8, 0, 0);

function makeMeasurement(
  overrides: Partial<BodyMeasurement> & { id: string; weightKg: number },
): BodyMeasurement {
  return {
    recordedAtMs: BASE_TS,
    waistCm: null,
    chestCm: null,
    armCm: null,
    thighCm: null,
    note: null,
    createdAtMs: overrides.recordedAtMs ?? BASE_TS,
    ...overrides,
  };
}

function makeBaseBackupRaw(
  bodyMeasurements?: unknown,
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    app_settings: [],
    custom_exercises: [],
    workout_templates: [],
    template_days: [],
    template_exercises: [],
    workout_sessions: [],
    session_exercises: [],
    session_sets: [],
  };
  if (bodyMeasurements !== undefined) {
    data.body_measurements = bodyMeasurements;
  }
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-06-15T08:00:00.000Z',
    appVersion: '1.0.0',
    data,
  };
}

describe('validateBodyMeasurementInput', () => {
  it('accepts valid kg weight and optional circumferences with Italian decimal comma', () => {
    const result = validateBodyMeasurementInput({
      weightInput: '78,4',
      weightUnit: 'kg',
      waistCmInput: '81,5',
      chestCmInput: '102',
      armCmInput: '37,2',
      thighCmInput: '59,0',
      note: '  Mattino a digiuno  ',
      recordedAtMs: BASE_TS,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.weightKg).toBe(78.4);
      expect(result.value.waistCm).toBe(81.5);
      expect(result.value.chestCm).toBe(102);
      expect(result.value.armCm).toBe(37.2);
      expect(result.value.thighCm).toBe(59);
      expect(result.value.note).toBe('Mattino a digiuno');
      expect(result.value.recordedAtMs).toBe(BASE_TS);
    }
  });

  it('converts valid lb body weight cleanly to kg and allows empty circumferences', () => {
    const result = validateBodyMeasurementInput({
      weightInput: '176.4',
      weightUnit: 'lb',
      waistCmInput: '',
      chestCmInput: null,
      armCmInput: undefined,
      thighCmInput: '',
      note: '   ',
      recordedAtMs: BASE_TS,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.weightKg).toBeCloseTo(80.01, 1);
      expect(result.value.waistCm).toBeNull();
      expect(result.value.chestCm).toBeNull();
      expect(result.value.armCm).toBeNull();
      expect(result.value.thighCm).toBeNull();
      expect(result.value.note).toBeNull();
    }
  });

  it('rejects missing or out-of-range body weight (25–300 kg / lb equivalent)', () => {
    const empty = validateBodyMeasurementInput({
      weightInput: '',
      weightUnit: 'kg',
    });
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.field).toBe('weight');
    }

    const tooLowKg = validateBodyMeasurementInput({
      weightInput: '24.9',
      weightUnit: 'kg',
    });
    expect(tooLowKg.ok).toBe(false);

    const tooHighKg = validateBodyMeasurementInput({
      weightInput: '301',
      weightUnit: 'kg',
    });
    expect(tooHighKg.ok).toBe(false);

    const tooLowLb = validateBodyMeasurementInput({
      weightInput: '50',
      weightUnit: 'lb',
    });
    expect(tooLowLb.ok).toBe(false);
  });

  it('rejects out-of-range circumferences outside 15–200 cm', () => {
    const tooSmallWaist = validateBodyMeasurementInput({
      weightInput: '75',
      weightUnit: 'kg',
      waistCmInput: '14.5',
    });
    expect(tooSmallWaist.ok).toBe(false);
    if (!tooSmallWaist.ok) {
      expect(tooSmallWaist.field).toBe('waist');
    }

    const tooLargeChest = validateBodyMeasurementInput({
      weightInput: '75',
      weightUnit: 'kg',
      chestCmInput: '205',
    });
    expect(tooLargeChest.ok).toBe(false);
    if (!tooLargeChest.ok) {
      expect(tooLargeChest.field).toBe('chest');
    }

    const negativeArm = validateBodyMeasurementInput({
      weightInput: '75',
      weightUnit: 'kg',
      armCmInput: '-35',
    });
    expect(negativeArm.ok).toBe(false);
    if (!negativeArm.ok) {
      expect(negativeArm.field).toBe('arm');
    }
  });

  it('estimates lean mass cleanly from weight and body fat percentage', () => {
    expect(estimateLeanMassKg(80, 15)).toBe(68);
    expect(estimateLeanMassKg(78.4, 13.5)).toBe(67.8);
    expect(estimateLeanMassKg(null, 15)).toBeNull();
    expect(estimateLeanMassKg(80, null)).toBeNull();
    expect(estimateLeanMassKg(0, 15)).toBeNull();
    expect(estimateLeanMassKg(80, 0)).toBeNull();
    expect(estimateLeanMassKg(80, 100)).toBeNull();
    expect(estimateLeanMassKg(Number.NaN, 15)).toBeNull();
  });

  it('validates leanMassKg (15–200 kg, <= weightKg) and the 4 new circumferences (neck, forearm, glutes, calf)', () => {
    const valid = validateBodyMeasurementInput({
      weightInput: '80,0',
      weightUnit: 'kg',
      bodyFatPctInput: '15,0',
      leanMassInput: '68,0',
      neckCmInput: '39,5',
      forearmCmInput: '30,2',
      glutesCmInput: '98,5',
      calfCmInput: '38,8',
      recordedAtMs: BASE_TS,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.leanMassKg).toBe(68);
      expect(valid.value.neckCm).toBe(39.5);
      expect(valid.value.forearmCm).toBe(30.2);
      expect(valid.value.glutesCm).toBe(98.5);
      expect(valid.value.calfCm).toBe(38.8);
    }

    // Allows leanMassKg equal to weightKg and standalone leanMassKg without weight
    const equalToWeight = validateBodyMeasurementInput({
      weightInput: '75',
      weightUnit: 'kg',
      leanMassInput: '75',
    });
    expect(equalToWeight.ok).toBe(true);

    const leanOnlyLb = validateBodyMeasurementInput({
      weightUnit: 'lb',
      leanMassInput: '150',
    });
    expect(leanOnlyLb.ok).toBe(true);
    if (leanOnlyLb.ok) {
      expect(leanOnlyLb.value.leanMassKg).toBeCloseTo(68.04, 1);
    }

    // Rejects leanMassKg > weightKg
    const exceedsWeight = validateBodyMeasurementInput({
      weightInput: '75',
      weightUnit: 'kg',
      leanMassInput: '76',
    });
    expect(exceedsWeight.ok).toBe(false);
    if (!exceedsWeight.ok) {
      expect(exceedsWeight.field).toBe('leanMass');
    }

    // Rejects leanMassKg outside 15–200 kg
    const leanTooLow = validateBodyMeasurementInput({
      weightUnit: 'kg',
      leanMassInput: '14,9',
    });
    expect(leanTooLow.ok).toBe(false);
    if (!leanTooLow.ok) {
      expect(leanTooLow.field).toBe('leanMass');
    }

    const leanTooHigh = validateBodyMeasurementInput({
      weightUnit: 'kg',
      leanMassInput: '201',
    });
    expect(leanTooHigh.ok).toBe(false);
    if (!leanTooHigh.ok) {
      expect(leanTooHigh.field).toBe('leanMass');
    }

    // Rejects out-of-range neck, forearm, glutes, calf
    const badNeck = validateBodyMeasurementInput({
      weightUnit: 'kg',
      neckCmInput: '12',
    });
    expect(badNeck.ok).toBe(false);
    if (!badNeck.ok) expect(badNeck.field).toBe('neck');

    const badForearm = validateBodyMeasurementInput({
      weightUnit: 'kg',
      forearmCmInput: '210',
    });
    expect(badForearm.ok).toBe(false);
    if (!badForearm.ok) expect(badForearm.field).toBe('forearm');

    const badGlutes = validateBodyMeasurementInput({
      weightUnit: 'kg',
      glutesCmInput: '-95',
    });
    expect(badGlutes.ok).toBe(false);
    if (!badGlutes.ok) expect(badGlutes.field).toBe('glutes');

    const badCalf = validateBodyMeasurementInput({
      weightUnit: 'kg',
      calfCmInput: '10',
    });
    expect(badCalf.ok).toBe(false);
    if (!badCalf.ok) expect(badCalf.field).toBe('calf');
  });
});

describe('computeBodyWeightSevenDayTrend', () => {
  it('handles 0 measurements gracefully', () => {
    const trend = computeBodyWeightSevenDayTrend([]);
    expect(trend.latestWeightKg).toBeNull();
    expect(trend.rolling7dAvgKg).toBeNull();
    expect(trend.previous7dAvgKg).toBeNull();
    expect(trend.deltaKg).toBeNull();
    expect(trend.currentWindowCount).toBe(0);
    expect(trend.previousWindowCount).toBe(0);
  });

  it('handles 1 measurement cleanly with no previous-window delta', () => {
    const m1 = makeMeasurement({
      id: 'm1',
      recordedAtMs: BASE_TS,
      weightKg: 76.2,
      waistCm: 80.5,
    });

    const trend = computeBodyWeightSevenDayTrend([m1]);
    expect(trend.latestWeightKg).toBe(76.2);
    expect(trend.rolling7dAvgKg).toBe(76.2);
    expect(trend.currentWindowCount).toBe(1);
    expect(trend.previous7dAvgKg).toBeNull();
    expect(trend.deltaKg).toBeNull();
    expect(trend.latestCircumferences.waistCm).toBe(80.5);
  });

  it('computes 7-day rolling average and delta against the preceding 7-day window', () => {
    const entries: BodyMeasurement[] = [
      // Current 7d window: (BASE_TS - 7d, BASE_TS] -> avg = (79.0 + 78.6 + 78.2) / 3 = 78.6
      makeMeasurement({
        id: 'c3',
        recordedAtMs: BASE_TS,
        weightKg: 78.2,
      }),
      makeMeasurement({
        id: 'c2',
        recordedAtMs: BASE_TS - 2 * DAY_MS,
        weightKg: 78.6,
        waistCm: 79.5,
      }),
      makeMeasurement({
        id: 'c1',
        recordedAtMs: BASE_TS - 5 * DAY_MS,
        weightKg: 79.0,
      }),
      // Previous 7d window: (BASE_TS - 14d, BASE_TS - 7d] -> avg = (80.0 + 79.6) / 2 = 79.8
      makeMeasurement({
        id: 'p2',
        recordedAtMs: BASE_TS - SEVEN_DAYS_MS,
        weightKg: 79.6,
        chestCm: 101.0,
      }),
      makeMeasurement({
        id: 'p1',
        recordedAtMs: BASE_TS - 11 * DAY_MS,
        weightKg: 80.0,
        armCm: 38.0,
      }),
      // Older than 14 days: excluded from both 7d averages, still provides latest thigh if newer lacked it
      makeMeasurement({
        id: 'old',
        recordedAtMs: BASE_TS - 20 * DAY_MS,
        weightKg: 82.0,
        thighCm: 60.5,
      }),
    ];

    const trend = computeBodyWeightSevenDayTrend(entries);

    expect(trend.latestWeightKg).toBe(78.2);
    expect(trend.rolling7dAvgKg).toBe(78.6);
    expect(trend.currentWindowCount).toBe(3);
    expect(trend.previous7dAvgKg).toBe(79.8);
    expect(trend.previousWindowCount).toBe(2);
    expect(trend.deltaKg).toBe(-1.2);
    expect(trend.latestCircumferences).toEqual({
      waistCm: 79.5,
      chestCm: 101,
      armCm: 38,
      thighCm: 60.5,
    });
  });

  it('returns null delta when measurements exist only in the current 7-day window', () => {
    const entries: BodyMeasurement[] = [
      makeMeasurement({ id: 'a', recordedAtMs: BASE_TS, weightKg: 75.0 }),
      makeMeasurement({
        id: 'b',
        recordedAtMs: BASE_TS - 3 * DAY_MS,
        weightKg: 75.5,
      }),
    ];

    const trend = computeBodyWeightSevenDayTrend(entries);
    expect(trend.rolling7dAvgKg).toBe(75.25);
    expect(trend.previous7dAvgKg).toBeNull();
    expect(trend.deltaKg).toBeNull();
  });
});

describe('backup compatibility for body_measurements', () => {
  it('accepts legacy backups that omit the body_measurements key entirely', () => {
    const legacyRaw = makeBaseBackupRaw(undefined);
    const result = validateBackupPayload(legacyRaw);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.data.body_measurements).toEqual([]);
    }
  });

  it('accepts v1 body_measurements rows without arm_cm/thigh_cm/created_at_ms', () => {
    const v1Row = {
      id: 'bm_v1',
      recorded_at_ms: BASE_TS,
      body_weight_kg: 77.5,
      chest_cm: 100,
      waist_cm: 81,
      hips_cm: null,
      arm_left_cm: 36,
      arm_right_cm: 36.5,
      thigh_left_cm: 58,
      thigh_right_cm: 58.5,
      notes: 'Legacy entry',
    };

    const result = validateBackupPayload(makeBaseBackupRaw([v1Row]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.data.body_measurements).toEqual([v1Row]);
    }
  });

  it('accepts v2 body_measurements rows including arm_cm, thigh_cm, and created_at_ms', () => {
    const v2Row = {
      id: 'bm_v2',
      recorded_at_ms: BASE_TS,
      body_weight_kg: 76.8,
      chest_cm: 101.5,
      waist_cm: 79.5,
      hips_cm: null,
      arm_left_cm: null,
      arm_right_cm: null,
      thigh_left_cm: null,
      thigh_right_cm: null,
      arm_cm: 37.2,
      thigh_cm: 59.0,
      notes: 'V2 entry',
      created_at_ms: BASE_TS + 1000,
    };

    const result = validateBackupPayload(makeBaseBackupRaw([v2Row]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.data.body_measurements).toEqual([v2Row]);
    }
  });

  it('rejects corrupted body_measurements entries', () => {
    const badRow = {
      id: 'bm_bad',
      recorded_at_ms: BASE_TS,
      body_weight_kg: 'not-a-number',
      notes: null,
    };

    const result = validateBackupPayload(makeBaseBackupRaw([badRow]));
    expect(result.ok).toBe(false);
  });
});
