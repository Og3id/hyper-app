import { describe, expect, it } from 'vitest';

import {
  buildCheckInCalendarGrid,
  buildUnifiedBodyTimeline,
  canNavigateToNextDay,
  canNavigateToNextMonth,
  CHECKIN_CALENDAR_WEEKDAY_LABELS,
  collectCheckInDates,
  formatItalianCheckInDate,
  formatItalianMonthYear,
  hasUnsavedBodyCheckInChanges,
  isFutureIsoDate,
  parseIsoDateParts,
  resolveMeasurementTimestampForIsoDate,
  selectCheckInCalendarDate,
  shiftCheckInCalendarMonth,
  shiftDateByDays,
  validateUnifiedCheckInInput,
  type BodyCheckInDraftSnapshot,
} from '@/domain/bodyCheckIn';
import type { BodyMeasurement } from '@/domain/bodyMeasurements';
import { getLocalIsoDate, type ProgressPhoto } from '@/domain/progressPhotos';

function makeMeasurement(
  year: number,
  month: number,
  day: number,
  overrides: Partial<BodyMeasurement> = {},
  hour = 8,
): BodyMeasurement {
  const recordedAtMs =
    overrides.recordedAtMs ??
    new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
  return {
    id: overrides.id ?? `bm_${year}_${month}_${day}_${hour}`,
    recordedAtMs,
    weightKg: overrides.weightKg !== undefined ? overrides.weightKg : 78.0,
    bodyFatPct: overrides.bodyFatPct !== undefined ? overrides.bodyFatPct : null,
    waistCm: overrides.waistCm !== undefined ? overrides.waistCm : null,
    chestCm: overrides.chestCm !== undefined ? overrides.chestCm : null,
    shouldersCm:
      overrides.shouldersCm !== undefined ? overrides.shouldersCm : null,
    hipsCm: overrides.hipsCm !== undefined ? overrides.hipsCm : null,
    armCm: overrides.armCm !== undefined ? overrides.armCm : null,
    thighCm: overrides.thighCm !== undefined ? overrides.thighCm : null,
    note: overrides.note !== undefined ? overrides.note : null,
    createdAtMs: overrides.createdAtMs ?? recordedAtMs,
  };
}

function makePhoto(overrides: Partial<ProgressPhoto> = {}): ProgressPhoto {
  return {
    id: overrides.id ?? 'pp_1',
    taken_date: overrides.taken_date ?? '2026-04-10',
    pose: overrides.pose ?? 'front',
    file_uri: overrides.file_uri ?? 'file:///documents/progress-photos/pp_1.jpg',
    weight_kg: overrides.weight_kg !== undefined ? overrides.weight_kg : 78.0,
    notes: overrides.notes !== undefined ? overrides.notes : null,
    created_at: overrides.created_at ?? 1_700_000_000_000,
  };
}

describe('buildUnifiedBodyTimeline', () => {
  it('merges same-day measurement and multiple photos, ordering poses front -> side -> back and then by created_at', () => {
    const measurements: BodyMeasurement[] = [
      makeMeasurement(
        2026,
        4,
        10,
        {
          id: 'bm_morning',
          weightKg: 77.6,
          waistCm: 80.5,
          chestCm: 102.0,
          bodyFatPct: 13.8,
        },
        8,
      ),
      makeMeasurement(
        2026,
        4,
        10,
        {
          id: 'bm_evening',
          weightKg: 78.3,
          waistCm: 81.0,
          chestCm: 102.5,
          armCm: 37.5,
        },
        20,
      ),
    ];

    const photos: ProgressPhoto[] = [
      makePhoto({
        id: 'p_back',
        taken_date: '2026-04-10',
        pose: 'back',
        weight_kg: 77.0,
        created_at: 100,
      }),
      makePhoto({
        id: 'p_front_late',
        taken_date: '2026-04-10',
        pose: 'front',
        weight_kg: 77.0,
        created_at: 300,
      }),
      makePhoto({
        id: 'p_side',
        taken_date: '2026-04-10',
        pose: 'side',
        weight_kg: 77.0,
        created_at: 200,
      }),
      makePhoto({
        id: 'p_front_early',
        taken_date: '2026-04-10',
        pose: 'front',
        weight_kg: 77.0,
        created_at: 150,
      }),
    ];

    const timeline = buildUnifiedBodyTimeline(measurements, photos, 'all');

    expect(timeline).toHaveLength(1);
    const entry = timeline[0];
    expect(entry.date).toBe('2026-04-10');
    // Most recent measurement on that day is primary; full day list preserved newest-first
    expect(entry.measurement?.id).toBe('bm_evening');
    expect(entry.measurements.map((m) => m.id)).toEqual([
      'bm_evening',
      'bm_morning',
    ]);
    // Photos ordered front -> side -> back, then created_at ascending
    expect(entry.photos.map((p) => p.id)).toEqual([
      'p_front_early',
      'p_front_late',
      'p_side',
      'p_back',
    ]);
    // Weight prioritizes measurement over photo weight
    expect(entry.displayWeightKg).toBe(78.3);
    expect(entry.circumferencesCount).toBe(3);
    expect(entry.hasMeasurement).toBe(true);
    expect(entry.hasPhotos).toBe(true);
  });

  it('handles measurement-only dates, photo-only dates, date DESC ordering, and filters', () => {
    const measurements: BodyMeasurement[] = [
      makeMeasurement(2026, 4, 1, {
        id: 'bm_only',
        weightKg: 79.2,
        waistCm: 82.0,
      }),
      makeMeasurement(2026, 4, 12, {
        id: 'bm_both',
        weightKg: 78.4,
        chestCm: 101.0,
        thighCm: 59.0,
      }),
    ];

    const photos: ProgressPhoto[] = [
      makePhoto({
        id: 'p_only_1',
        taken_date: '2026-04-06',
        pose: 'side',
        weight_kg: 78.9,
        created_at: 500,
      }),
      makePhoto({
        id: 'p_both',
        taken_date: '2026-04-12',
        pose: 'front',
        weight_kg: 78.0,
        created_at: 600,
      }),
    ];

    const allEntries = buildUnifiedBodyTimeline(measurements, photos, 'all');
    expect(allEntries.map((e) => e.date)).toEqual([
      '2026-04-12',
      '2026-04-06',
      '2026-04-01',
    ]);

    // Check-in with both measurement and photo
    expect(allEntries[0]).toMatchObject({
      date: '2026-04-12',
      displayWeightKg: 78.4,
      circumferencesCount: 2,
      hasMeasurement: true,
      hasPhotos: true,
    });

    // Photo-only date falls back to photo weight_kg
    expect(allEntries[1]).toMatchObject({
      date: '2026-04-06',
      measurement: null,
      displayWeightKg: 78.9,
      circumferencesCount: 0,
      hasMeasurement: false,
      hasPhotos: true,
    });

    // Measurement-only date
    expect(allEntries[2]).toMatchObject({
      date: '2026-04-01',
      displayWeightKg: 79.2,
      circumferencesCount: 1,
      hasMeasurement: true,
      hasPhotos: false,
    });
    expect(allEntries[2].photos).toEqual([]);

    // Filter: with_photos
    const withPhotos = buildUnifiedBodyTimeline(
      measurements,
      photos,
      'with_photos',
    );
    expect(withPhotos.map((e) => e.date)).toEqual(['2026-04-12', '2026-04-06']);

    // Filter: measurements
    const onlyMeasurements = buildUnifiedBodyTimeline(
      measurements,
      photos,
      'measurements',
    );
    expect(onlyMeasurements.map((e) => e.date)).toEqual([
      '2026-04-12',
      '2026-04-01',
    ]);
  });

  it('does not mutate input arrays and handles empty inputs cleanly', () => {
    expect(buildUnifiedBodyTimeline([], [], 'all')).toEqual([]);

    const measurements = [makeMeasurement(2026, 4, 5, { id: 'bm_1' })];
    const photos = [makePhoto({ id: 'p_1', taken_date: '2026-04-05' })];
    const mSnapshot = [...measurements];
    const pSnapshot = [...photos];

    buildUnifiedBodyTimeline(measurements, photos, 'all');
    expect(measurements).toEqual(mSnapshot);
    expect(photos).toEqual(pSnapshot);
  });
});

describe('validateUnifiedCheckInInput', () => {
  it('accepts weight-only, circumference-only, photo-only, and combined check-ins', () => {
    // Only weight or circumference (hasValidMeasurementField = true, 0 photos)
    expect(
      validateUnifiedCheckInInput({
        date: '2026-04-10',
        hasValidMeasurementField: true,
        pendingPhotosCount: 0,
      }),
    ).toEqual({ ok: true });

    // Only 1 photo (no measurement field)
    expect(
      validateUnifiedCheckInInput({
        date: '2026-04-10',
        hasValidMeasurementField: false,
        pendingPhotosCount: 1,
      }),
    ).toEqual({ ok: true });

    // Combined measurement + multiple photos
    expect(
      validateUnifiedCheckInInput({
        date: '2026-04-10',
        hasValidMeasurementField: true,
        pendingPhotosCount: 3,
      }),
    ).toEqual({ ok: true });
  });

  it('rejects completely empty check-ins, invalid dates, and measurement errors', () => {
    const emptyRes = validateUnifiedCheckInInput({
      date: '2026-04-10',
      hasValidMeasurementField: false,
      pendingPhotosCount: 0,
    });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.field).toBe('content');
    }

    const badDateRes = validateUnifiedCheckInInput({
      date: '2026-02-30',
      hasValidMeasurementField: true,
      pendingPhotosCount: 1,
    });
    expect(badDateRes.ok).toBe(false);
    if (!badDateRes.ok) {
      expect(badDateRes.field).toBe('date');
    }

    const malformedDateRes = validateUnifiedCheckInInput({
      date: '10/04/2026',
      hasValidMeasurementField: false,
      pendingPhotosCount: 1,
    });
    expect(malformedDateRes.ok).toBe(false);
    if (!malformedDateRes.ok) {
      expect(malformedDateRes.field).toBe('date');
    }

    const measurementErrRes = validateUnifiedCheckInInput({
      date: '2026-04-10',
      hasValidMeasurementField: false,
      pendingPhotosCount: 1,
      measurementError: 'Peso corporeo non valido.',
    });
    expect(measurementErrRes.ok).toBe(false);
    if (!measurementErrRes.ok) {
      expect(measurementErrRes.field).toBe('measurement');
    }
  });
});

describe('resolveMeasurementTimestampForIsoDate', () => {
  it('preserves existing timestamp on same local date and produces matching local date for retroactive dates', () => {
    const existingMs = new Date(2026, 3, 10, 7, 30, 0, 0).getTime();
    const nowMs = new Date(2026, 3, 15, 18, 0, 0, 0).getTime();

    expect(
      resolveMeasurementTimestampForIsoDate('2026-04-10', existingMs, nowMs),
    ).toBe(existingMs);

    expect(
      resolveMeasurementTimestampForIsoDate('2026-04-15', null, nowMs),
    ).toBe(nowMs);

    const retroactiveMs = resolveMeasurementTimestampForIsoDate(
      '2026-03-29',
      null,
      nowMs,
    );
    expect(getLocalIsoDate(retroactiveMs)).toBe('2026-03-29');
  });
});

describe('buildCheckInCalendarGrid & calendar helpers', () => {
  it('uses Italian Monday-Sunday weekday headers and aligns a month starting on Sunday (March 2026)', () => {
    expect(CHECKIN_CALENDAR_WEEKDAY_LABELS).toEqual([
      'L',
      'M',
      'M',
      'G',
      'V',
      'S',
      'D',
    ]);

    // 2026-03-01 is a Sunday -> 6 leading padding cells (Mon..Sat), 31 days -> 42 total cells (6 rows)
    const cells = buildCheckInCalendarGrid({
      year: 2026,
      month: 3,
      todayIso: '2026-03-29',
      selectedDate: '2026-03-15',
      checkInDates: new Set(['2026-03-01', '2026-03-15', '2026-03-29']),
    });

    expect(cells).toHaveLength(42);
    expect(cells.length % 7).toBe(0);

    // Leading 6 cells are from February 2026
    for (let i = 0; i < 6; i += 1) {
      expect(cells[i].inCurrentMonth).toBe(false);
    }

    // Index 6 (Sunday column) is March 1, 2026
    expect(cells[6]).toMatchObject({
      date: '2026-03-01',
      dayOfMonth: 1,
      inCurrentMonth: true,
      isToday: false,
      isSelected: false,
      isFuture: false,
      hasCheckIn: true,
    });

    const inMonthCells = cells.filter((c) => c.inCurrentMonth);
    expect(inMonthCells).toHaveLength(31);
    expect(inMonthCells[0].date).toBe('2026-03-01');
    expect(inMonthCells[30].date).toBe('2026-03-31');

    // DST transition day (2026-03-29) is today (not future); 30 and 31 are future
    const march29 = inMonthCells.find((c) => c.date === '2026-03-29');
    const march30 = inMonthCells.find((c) => c.date === '2026-03-30');
    const march31 = inMonthCells.find((c) => c.date === '2026-03-31');
    const march15 = inMonthCells.find((c) => c.date === '2026-03-15');

    expect(march29).toMatchObject({
      isToday: true,
      isFuture: false,
      hasCheckIn: true,
    });
    expect(march30?.isFuture).toBe(true);
    expect(march31?.isFuture).toBe(true);
    expect(march15).toMatchObject({
      isSelected: true,
      isFuture: false,
      hasCheckIn: true,
    });
  });

  it('handles leap-year February (2024 -> 29 days) and non-leap February (2026 -> 28 days)', () => {
    // Feb 2024 starts on Thursday (offset 3) and has 29 days
    const feb2024 = buildCheckInCalendarGrid({
      year: 2024,
      month: 2,
      todayIso: '2024-03-10',
      selectedDate: '2024-02-29',
    });

    expect(feb2024).toHaveLength(35);
    expect(feb2024[0].inCurrentMonth).toBe(false);
    expect(feb2024[2].inCurrentMonth).toBe(false);
    expect(feb2024[3]).toMatchObject({
      date: '2024-02-01',
      dayOfMonth: 1,
      inCurrentMonth: true,
    });

    const feb2024InMonth = feb2024.filter((c) => c.inCurrentMonth);
    expect(feb2024InMonth).toHaveLength(29);
    expect(feb2024InMonth[28]).toMatchObject({
      date: '2024-02-29',
      dayOfMonth: 29,
      isSelected: true,
      isFuture: false,
    });

    // Feb 2026 starts on Sunday (offset 6) and has 28 days
    const feb2026 = buildCheckInCalendarGrid({
      year: 2026,
      month: 2,
      todayIso: '2026-02-20',
    });
    const feb2026InMonth = feb2026.filter((c) => c.inCurrentMonth);
    expect(feb2026InMonth).toHaveLength(28);
    expect(feb2026InMonth[27].date).toBe('2026-02-28');
    expect(feb2026InMonth[27].isFuture).toBe(true);
  });

  it('handles a month starting on Monday (June 2026 -> zero leading padding cells)', () => {
    const june2026 = buildCheckInCalendarGrid({
      year: 2026,
      month: 6,
      todayIso: '2026-06-15',
    });
    expect(june2026[0]).toMatchObject({
      date: '2026-06-01',
      dayOfMonth: 1,
      inCurrentMonth: true,
    });
    expect(june2026.filter((c) => c.inCurrentMonth)).toHaveLength(30);
  });

  it('blocks future dates relative to today and allows selecting past dates and today', () => {
    const todayIso = '2026-12-24';

    expect(isFutureIsoDate('2026-12-25', todayIso)).toBe(true);
    expect(isFutureIsoDate('2027-01-01', todayIso)).toBe(true);
    expect(isFutureIsoDate('2026-12-24', todayIso)).toBe(false);
    expect(isFutureIsoDate('2026-12-23', todayIso)).toBe(false);
    expect(isFutureIsoDate('2026-02-29', todayIso)).toBe(false);

    // Selecting a past date succeeds
    expect(selectCheckInCalendarDate('2026-12-10', '2026-12-24', todayIso)).toBe(
      '2026-12-10',
    );
    // Selecting today succeeds
    expect(selectCheckInCalendarDate('2026-12-24', '2026-12-10', todayIso)).toBe(
      '2026-12-24',
    );
    // Selecting a future date is blocked and preserves currentDate
    expect(selectCheckInCalendarDate('2026-12-25', '2026-12-10', todayIso)).toBe(
      '2026-12-10',
    );
    // Selecting an invalid calendar date is blocked
    expect(selectCheckInCalendarDate('2026-02-29', '2026-12-10', todayIso)).toBe(
      '2026-12-10',
    );
  });

  it('disables next-month navigation beyond current month and shifts cleanly across year boundaries', () => {
    const todayIso = '2026-12-24';
    expect(canNavigateToNextMonth(2026, 12, todayIso)).toBe(false);
    expect(canNavigateToNextMonth(2027, 1, todayIso)).toBe(false);
    expect(canNavigateToNextMonth(2026, 11, todayIso)).toBe(true);
    expect(canNavigateToNextMonth(2025, 12, todayIso)).toBe(true);

    expect(shiftCheckInCalendarMonth(2026, 1, -1, todayIso)).toEqual({
      year: 2025,
      month: 12,
    });
    expect(shiftCheckInCalendarMonth(2025, 12, 1, todayIso)).toEqual({
      year: 2026,
      month: 1,
    });
    // Clamped at current month
    expect(shiftCheckInCalendarMonth(2026, 12, 1, todayIso)).toEqual({
      year: 2026,
      month: 12,
    });
  });

  it('formats Italian date & month headers and collects in-memory check-in dates', () => {
    expect(parseIsoDateParts('2026-12-24')).toEqual({
      year: 2026,
      month: 12,
      day: 24,
    });
    expect(parseIsoDateParts('2026-02-29')).toBeNull();
    expect(formatItalianCheckInDate('2026-12-24')).toBe('24 dic 2026');
    expect(formatItalianCheckInDate('2026-04-05')).toBe('5 apr 2026');
    expect(formatItalianMonthYear(2026, 12)).toBe('Dicembre 2026');
    expect(formatItalianMonthYear(2024, 2)).toBe('Febbraio 2024');

    const dates = collectCheckInDates(
      [makeMeasurement(2026, 12, 20)],
      [makePhoto({ taken_date: '2026-12-22' })],
    );
    expect(dates.has('2026-12-20')).toBe(true);
    expect(dates.has('2026-12-22')).toBe(true);
    expect(dates.has('2026-12-24')).toBe(false);
  });

  it('shifts dates by days (< / >) across month, year, leap-year, and DST boundaries with clamp on today', () => {
    const todayIso = '2026-12-25';

    // Previous day (<) and next day (>)
    expect(shiftDateByDays('2026-12-25', -1, todayIso)).toBe('2026-12-24');
    expect(shiftDateByDays('2026-12-24', 1, todayIso)).toBe('2026-12-25');

    // Clamp at today (no future dates)
    expect(shiftDateByDays('2026-12-25', 1, todayIso)).toBe('2026-12-25');
    expect(shiftDateByDays('2026-12-24', 5, todayIso)).toBe('2026-12-25');
    expect(canNavigateToNextDay('2026-12-25', todayIso)).toBe(false);
    expect(canNavigateToNextDay('2026-12-24', todayIso)).toBe(true);

    // Month, leap-year, and year boundaries
    expect(shiftDateByDays('2026-03-01', -1, todayIso)).toBe('2026-02-28');
    expect(shiftDateByDays('2024-03-01', -1, todayIso)).toBe('2024-02-29');
    expect(shiftDateByDays('2024-02-29', 1, todayIso)).toBe('2024-03-01');
    expect(shiftDateByDays('2026-01-01', -1, todayIso)).toBe('2025-12-31');
    expect(shiftDateByDays('2025-12-31', 1, todayIso)).toBe('2026-01-01');

    // DST transition days (Europe/Rome spring forward 2026-03-29 & fall back 2026-10-25)
    expect(shiftDateByDays('2026-03-29', -1, todayIso)).toBe('2026-03-28');
    expect(shiftDateByDays('2026-03-29', 1, todayIso)).toBe('2026-03-30');
    expect(shiftDateByDays('2026-03-28', 1, todayIso)).toBe('2026-03-29');
    expect(shiftDateByDays('2026-10-25', -1, todayIso)).toBe('2026-10-24');
    expect(shiftDateByDays('2026-10-25', 1, todayIso)).toBe('2026-10-26');
    expect(shiftDateByDays('2026-10-24', 1, todayIso)).toBe('2026-10-25');

    // Invalid date returns unchanged
    expect(shiftDateByDays('2026-02-30', -1, todayIso)).toBe('2026-02-30');
    expect(canNavigateToNextDay('2026-02-30', todayIso)).toBe(false);
  });
});

describe('hasUnsavedBodyCheckInChanges', () => {
  const emptySnapshot: BodyCheckInDraftSnapshot = {
    date: '2026-12-25',
    weightText: '',
    bodyFatText: '',
    waistText: '',
    chestText: '',
    shouldersText: '',
    hipsText: '',
    armText: '',
    thighText: '',
    noteText: '',
  };

  it('returns false when nothing has been entered or modified', () => {
    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot },
        pendingPhotosCount: 0,
      }),
    ).toBe(false);

    // Whitespace-only input does not count as unsaved data
    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, noteText: '   ', weightText: ' ' },
        pendingPhotosCount: 0,
      }),
    ).toBe(false);
  });

  it('returns true when weight, body fat, circumference, note, or pending photo changes', () => {
    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, weightText: '78,5' },
        pendingPhotosCount: 0,
      }),
    ).toBe(true);

    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, waistText: '80' },
        pendingPhotosCount: 0,
      }),
    ).toBe(true);

    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, bodyFatText: '13,5' },
        pendingPhotosCount: 0,
      }),
    ).toBe(true);

    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, noteText: 'A digiuno' },
        pendingPhotosCount: 0,
      }),
    ).toBe(true);

    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot },
        pendingPhotosCount: 1,
      }),
    ).toBe(true);
  });

  it('treats date change as unsaved only when data or saved photos are present', () => {
    // Blank check-in with only date changed -> false
    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, date: '2026-12-24' },
        pendingPhotosCount: 0,
        existingSavedPhotosCount: 0,
      }),
    ).toBe(false);

    // Existing measurement with weight present and date shifted -> true
    const filledInitial: BodyCheckInDraftSnapshot = {
      ...emptySnapshot,
      weightText: '78,5',
    };
    expect(
      hasUnsavedBodyCheckInChanges({
        initial: filledInitial,
        current: { ...filledInitial, date: '2026-12-24' },
        pendingPhotosCount: 0,
      }),
    ).toBe(true);

    // Existing photo-only check-in with date shifted -> true
    expect(
      hasUnsavedBodyCheckInChanges({
        initial: emptySnapshot,
        current: { ...emptySnapshot, date: '2026-12-24' },
        pendingPhotosCount: 0,
        existingSavedPhotosCount: 1,
      }),
    ).toBe(true);
  });
});
