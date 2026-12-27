import { describe, expect, it } from 'vitest';

import type { BodyMeasurement } from '@/domain/bodyMeasurements';
import {
  buildComparisonPair,
  filterAndSortProgressPhotos,
  matchClosestWeightForDate,
  resolveInitialComparisonIds,
  validateProgressPhotoInput,
  type ProgressPhoto,
} from '@/domain/progressPhotos';

function makePhoto(overrides: Partial<ProgressPhoto> = {}): ProgressPhoto {
  return {
    id: overrides.id ?? 'pp_1',
    taken_date: overrides.taken_date ?? '2026-03-10',
    pose: overrides.pose ?? 'front',
    file_uri: overrides.file_uri ?? 'file:///documents/progress-photos/pp_1.jpg',
    weight_kg: overrides.weight_kg !== undefined ? overrides.weight_kg : 78.2,
    notes: overrides.notes !== undefined ? overrides.notes : null,
    created_at: overrides.created_at ?? 1_700_000_000_000,
  };
}

function makeMeasurement(
  year: number,
  month: number,
  day: number,
  weightKg: number | null,
  hour = 8,
  id = `bm_${year}_${month}_${day}_${hour}`,
): BodyMeasurement {
  const recordedAtMs = new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
  return {
    id,
    recordedAtMs,
    weightKg,
    bodyFatPct: null,
    waistCm: null,
    chestCm: null,
    shouldersCm: null,
    hipsCm: null,
    armCm: null,
    thighCm: null,
    note: null,
    createdAtMs: recordedAtMs,
  };
}

describe('filterAndSortProgressPhotos', () => {
  const samplePhotos: ProgressPhoto[] = [
    makePhoto({
      id: 'p_old_front',
      taken_date: '2026-01-10',
      pose: 'front',
      created_at: 100,
    }),
    makePhoto({
      id: 'p_new_side',
      taken_date: '2026-03-01',
      pose: 'side',
      created_at: 200,
    }),
    makePhoto({
      id: 'p_same_day_early',
      taken_date: '2026-03-01',
      pose: 'front',
      created_at: 150,
    }),
    makePhoto({
      id: 'p_same_day_late',
      taken_date: '2026-03-01',
      pose: 'front',
      created_at: 300,
    }),
    makePhoto({
      id: 'p_mid_back',
      taken_date: '2026-02-15',
      pose: 'back',
      created_at: 120,
    }),
  ];

  it('returns all photos sorted by taken_date DESC then created_at DESC without mutating input', () => {
    const snapshot = [...samplePhotos];
    const result = filterAndSortProgressPhotos(samplePhotos, 'all');

    expect(result.map((p) => p.id)).toEqual([
      'p_same_day_late',
      'p_new_side',
      'p_same_day_early',
      'p_mid_back',
      'p_old_front',
    ]);
    expect(samplePhotos).toEqual(snapshot);
  });

  it('filters strictly by a single pose while keeping descending order', () => {
    const frontOnly = filterAndSortProgressPhotos(samplePhotos, 'front');
    expect(frontOnly.map((p) => p.id)).toEqual([
      'p_same_day_late',
      'p_same_day_early',
      'p_old_front',
    ]);

    const sideOnly = filterAndSortProgressPhotos(samplePhotos, 'side');
    expect(sideOnly.map((p) => p.id)).toEqual(['p_new_side']);

    const backOnly = filterAndSortProgressPhotos(samplePhotos, 'back');
    expect(backOnly.map((p) => p.id)).toEqual(['p_mid_back']);
  });
});

describe('matchClosestWeightForDate', () => {
  it('returns the same-day weight when present (choosing latest weigh-in of that day)', () => {
    const measurements: BodyMeasurement[] = [
      makeMeasurement(2026, 3, 10, 77.8, 7),
      makeMeasurement(2026, 3, 10, 78.4, 20),
      makeMeasurement(2026, 3, 11, 79.0, 8),
    ];

    expect(matchClosestWeightForDate('2026-03-10', measurements)).toBe(78.4);
  });

  it('returns the closest weight within ±3 local calendar days including across DST boundaries', () => {
    // Late March covers European/US DST transition weeks
    const measurements: BodyMeasurement[] = [
      makeMeasurement(2026, 3, 25, 76.5, 8), // -4 days from Mar 29
      makeMeasurement(2026, 3, 27, 77.2, 8), // -2 days from Mar 29
      makeMeasurement(2026, 4, 1, 78.1, 8), // +3 days from Mar 29
    ];

    expect(matchClosestWeightForDate('2026-03-29', measurements, 3)).toBe(77.2);
    expect(matchClosestWeightForDate('2026-04-04', measurements, 3)).toBe(78.1);
  });

  it('returns null when every measurement is outside the ±3 day window', () => {
    const measurements: BodyMeasurement[] = [
      makeMeasurement(2026, 3, 1, 75.0, 8),
      makeMeasurement(2026, 3, 20, 76.0, 8),
    ];

    expect(matchClosestWeightForDate('2026-03-10', measurements, 3)).toBeNull();
  });

  it('returns null for empty measurements, weightless entries, or invalid dates', () => {
    expect(matchClosestWeightForDate('2026-03-10', [])).toBeNull();
    expect(
      matchClosestWeightForDate('2026-03-10', [
        makeMeasurement(2026, 3, 10, null, 8),
      ]),
    ).toBeNull();
    expect(
      matchClosestWeightForDate('2026-02-31', [
        makeMeasurement(2026, 3, 1, 77.0, 8),
      ]),
    ).toBeNull();
  });
});

describe('buildComparisonPair', () => {
  const timelinePhotos: ProgressPhoto[] = [
    makePhoto({
      id: 'f1',
      taken_date: '2026-01-01',
      pose: 'front',
      weight_kg: 76.0,
      created_at: 100,
    }),
    makePhoto({
      id: 'f2',
      taken_date: '2026-01-13',
      pose: 'front',
      weight_kg: 76.4,
      created_at: 200,
    }),
    makePhoto({
      id: 'f3',
      taken_date: '2026-02-12',
      pose: 'front',
      weight_kg: 77.1,
      created_at: 300,
    }),
    makePhoto({
      id: 's1',
      taken_date: '2026-01-05',
      pose: 'side',
      weight_kg: 76.2,
      created_at: 150,
    }),
  ];

  it('defaults to oldest (Prima) vs most recent (Dopo) for the pose and formats weeks + kg delta', () => {
    const pair = buildComparisonPair(
      timelinePhotos,
      'front',
      undefined,
      undefined,
      'kg',
    );

    expect(pair).not.toBeNull();
    expect(pair?.left.id).toBe('f1');
    expect(pair?.right.id).toBe('f3');
    expect(pair?.daysElapsed).toBe(42);
    expect(pair?.elapsedLabel).toBe('6 settimane');
    expect(pair?.weightDeltaKg).toBe(1.1);
    expect(pair?.weightDelta).toBe('+1,1 kg');
    expect(pair?.summaryLabel).toBe('6 settimane · +1,1 kg');
  });

  it('respects explicit leftId / rightId overrides and formats days + lb delta', () => {
    const pair = buildComparisonPair(
      timelinePhotos,
      'front',
      'f1',
      'f2',
      'lb',
    );

    expect(pair).not.toBeNull();
    expect(pair?.left.id).toBe('f1');
    expect(pair?.right.id).toBe('f2');
    expect(pair?.daysElapsed).toBe(12);
    expect(pair?.elapsedLabel).toBe('12 giorni');
    expect(pair?.weightDeltaKg).toBe(0.4);
    expect(pair?.weightDelta).toBe('+0,9 lb');
    expect(pair?.summaryLabel).toBe('12 giorni · +0,9 lb');
  });

  it('returns null when fewer than 2 photos exist for the selected pose', () => {
    expect(
      buildComparisonPair(timelinePhotos, 'side', undefined, undefined, 'kg'),
    ).toBeNull();
    expect(
      buildComparisonPair(timelinePhotos, 'back', undefined, undefined, 'kg'),
    ).toBeNull();
    expect(buildComparisonPair([], 'front', undefined, undefined, 'kg')).toBeNull();
  });

  it('returns null weightDelta (never NaN) when at least one photo lacks weight', () => {
    const weightlessPair = buildComparisonPair(
      [
        makePhoto({
          id: 'b1',
          taken_date: '2026-02-01',
          pose: 'back',
          weight_kg: null,
        }),
        makePhoto({
          id: 'b2',
          taken_date: '2026-02-02',
          pose: 'back',
          weight_kg: 79.5,
        }),
      ],
      'back',
      undefined,
      undefined,
      'kg',
    );

    expect(weightlessPair).not.toBeNull();
    expect(weightlessPair?.daysElapsed).toBe(1);
    expect(weightlessPair?.elapsedLabel).toBe('1 giorno');
    expect(weightlessPair?.weightDeltaKg).toBeNull();
    expect(weightlessPair?.weightDelta).toBeNull();
    expect(weightlessPair?.summaryLabel).toBe('1 giorno');
  });
});

describe('resolveInitialComparisonIds', () => {
  const photos: ProgressPhoto[] = [
    makePhoto({
      id: 'f_mid',
      taken_date: '2026-02-01',
      pose: 'front',
      created_at: 200,
    }),
    makePhoto({
      id: 'f_new',
      taken_date: '2026-03-01',
      pose: 'front',
      created_at: 300,
    }),
    makePhoto({
      id: 'f_old',
      taken_date: '2026-01-01',
      pose: 'front',
      created_at: 100,
    }),
    makePhoto({
      id: 's_only',
      taken_date: '2026-02-10',
      pose: 'side',
      created_at: 250,
    }),
  ];

  it('places the oldest photo in Prima compared against the newest', () => {
    expect(resolveInitialComparisonIds(photos, 'front', 'f_old')).toEqual({
      leftId: 'f_old',
      rightId: 'f_new',
    });
  });

  it('places the newest photo in Dopo compared against the oldest', () => {
    expect(resolveInitialComparisonIds(photos, 'front', 'f_new')).toEqual({
      leftId: 'f_old',
      rightId: 'f_new',
    });
  });

  it('places an intermediate photo in Dopo compared against the oldest', () => {
    expect(resolveInitialComparisonIds(photos, 'front', 'f_mid')).toEqual({
      leftId: 'f_old',
      rightId: 'f_mid',
    });
  });

  it('falls back to default null IDs when focusPhotoId is missing, unknown, or pose has < 2 photos', () => {
    expect(resolveInitialComparisonIds(photos, 'front')).toEqual({
      leftId: null,
      rightId: null,
    });
    expect(resolveInitialComparisonIds(photos, 'front', null)).toEqual({
      leftId: null,
      rightId: null,
    });
    expect(resolveInitialComparisonIds(photos, 'front', 'unknown_id')).toEqual({
      leftId: null,
      rightId: null,
    });
    expect(resolveInitialComparisonIds(photos, 'front', 's_only')).toEqual({
      leftId: null,
      rightId: null,
    });
    expect(resolveInitialComparisonIds(photos, 'side', 's_only')).toEqual({
      leftId: null,
      rightId: null,
    });
  });
});

describe('validateProgressPhotoInput', () => {
  it('accepts valid input and normalizes optional notes and weight', () => {
    const result = validateProgressPhotoInput({
      file_uri: '  file:///documents/progress-photos/a.jpg  ',
      pose: 'side',
      taken_date: '2026-03-15',
      weight_kg: 78.25,
      notes: '  Luce   naturale  ',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        file_uri: 'file:///documents/progress-photos/a.jpg',
        pose: 'side',
        taken_date: '2026-03-15',
        weight_kg: 78.25,
        notes: 'Luce naturale',
      });
    }
  });

  it('rejects empty file_uri, invalid pose, invalid taken_date, and invalid weight/notes', () => {
    const emptyUri = validateProgressPhotoInput({
      file_uri: '   ',
      pose: 'front',
      taken_date: '2026-03-15',
    });
    expect(emptyUri.ok).toBe(false);
    if (!emptyUri.ok) {
      expect(emptyUri.field).toBe('file_uri');
    }

    const badPose = validateProgressPhotoInput({
      file_uri: 'file:///photo.jpg',
      pose: 'diagonal',
      taken_date: '2026-03-15',
    });
    expect(badPose.ok).toBe(false);
    if (!badPose.ok) {
      expect(badPose.field).toBe('pose');
    }

    const badDate = validateProgressPhotoInput({
      file_uri: 'file:///photo.jpg',
      pose: 'back',
      taken_date: '2026-02-30',
    });
    expect(badDate.ok).toBe(false);
    if (!badDate.ok) {
      expect(badDate.field).toBe('taken_date');
    }

    const badFormatDate = validateProgressPhotoInput({
      file_uri: 'file:///photo.jpg',
      pose: 'back',
      taken_date: '15/03/2026',
    });
    expect(badFormatDate.ok).toBe(false);
    if (!badFormatDate.ok) {
      expect(badFormatDate.field).toBe('taken_date');
    }

    const badWeight = validateProgressPhotoInput({
      file_uri: 'file:///photo.jpg',
      pose: 'front',
      taken_date: '2026-03-15',
      weight_kg: Number.NaN,
    });
    expect(badWeight.ok).toBe(false);
    if (!badWeight.ok) {
      expect(badWeight.field).toBe('weight_kg');
    }

    const longNotes = validateProgressPhotoInput({
      file_uri: 'file:///photo.jpg',
      pose: 'front',
      taken_date: '2026-03-15',
      notes: 'a'.repeat(161),
    });
    expect(longNotes.ok).toBe(false);
    if (!longNotes.ok) {
      expect(longNotes.field).toBe('notes');
    }
  });
});
