import { describe, expect, it } from 'vitest';

import type { BodyCheckInEntry } from '@/domain/bodyCheckIn';
import {
  buildShareCardFileName,
  clampPhotoOffset,
  clampPhotoOffsetRatio,
  clampPhotoScale,
  COMPARE_DEFAULT_PHOTO_SCALE,
  COMPARE_MAX_PHOTO_SCALE,
  createDefaultCompareFramingState,
  DEFAULT_PHOTO_COMPARE_LAYOUT,
  DEFAULT_PHOTO_FRAME_SCALE,
  findPreviousCheckInWeightKg,
  formatCheckInShareCard,
  formatPhotoCompareShareCard,
  formatPhotoZoomLabel,
  formatWorkoutShareCard,
  getPopulatedCheckInMeasurementOptions,
  hasCheckInBodyFat,
  hasCheckInLeanMass,
  isCompareSlotFramingModified,
  isPhotoFramingModified,
  isPhotoOffsetMoved,
  MAX_PHOTO_FRAME_SCALE,
  MIN_PHOTO_FRAME_SCALE,
  photoOffsetRatioToPixels,
  photoPixelsToOffsetRatio,
  resetCompareSlotFraming,
  resolvePhotoCompareLayout,
  SHARE_CARD_FORMAT_OPTIONS,
} from '@/domain/shareCardFormat';

function assertNoInvalidTokens(value: unknown): void {
  const serialized = JSON.stringify(value);
  expect(serialized).not.toContain('undefined');
  expect(serialized).not.toContain('NaN');
}

describe('shareCardFormat — shared helpers & metadata', () => {
  it('exposes Post 4:5 and Storia 9:16 format options', () => {
    expect(SHARE_CARD_FORMAT_OPTIONS.map((o) => o.value)).toEqual([
      '4:5',
      '9:16',
    ]);
    expect(SHARE_CARD_FORMAT_OPTIONS.map((o) => o.label)).toEqual([
      'Post 4:5',
      'Storia 9:16',
    ]);
  });

  it('builds clean .png filenames for each share card kind', () => {
    expect(buildShareCardFileName('workout', 1735305600000)).toBe(
      'hyper-workout-1735305600000.png',
    );
    expect(buildShareCardFileName('checkin', 1735305600000)).toBe(
      'hyper-checkin-1735305600000.png',
    );
    expect(buildShareCardFileName('compare', 1735305600000)).toBe(
      'hyper-compare-1735305600000.png',
    );
    expect(buildShareCardFileName('workout', Number.NaN)).toBe(
      'hyper-workout-0.png',
    );
  });
});

describe('formatWorkoutShareCard', () => {
  it('formats a workout with PRs, exercises, and kg unit', () => {
    const result = formatWorkoutShareCard({
      title: 'Upper Body A',
      dateMs: new Date(2026, 11, 27, 14, 0, 0).getTime(),
      durationSec: 3900, // 1h 05m
      totalVolumeKg: 12450,
      workingSetsCount: 18,
      prCount: 2,
      weightUnit: 'kg',
      exercises: [
        {
          exerciseName: 'Panca Piana',
          primaryMuscleLabel: 'Petto',
          workingSetsCount: 4,
          topWeightKg: 90,
          topReps: 8,
        },
        {
          exerciseName: 'Rematore Bilanciere',
          primaryMuscleLabel: 'Dorso',
          workingSetsCount: 4,
          topWeightKg: 80,
          topReps: 10,
        },
      ],
      prExerciseNames: ['Panca Piana'],
    });

    expect(result.title).toBe('Upper Body A');
    expect(result.dateLabel).toBe('27 dic 2026');
    expect(result.durationLabel).toBe('1h 05m');
    expect(result.volumeLabel).toBe('12.450 kg');
    expect(result.setsLabel).toBe('18');
    expect(result.hasPr).toBe(true);
    expect(result.prCount).toBe(2);
    expect(result.kpis.map((k) => k.key)).toEqual([
      'duration',
      'volume',
      'sets',
      'pr',
    ]);
    expect(result.exercises).toHaveLength(2);
    expect(result.exercises[0]).toEqual({
      name: 'Panca Piana',
      muscleLabel: 'Petto',
      setsLabel: '4 serie',
      topSetLabel: '90 kg × 8',
      hasPr: true,
    });
    expect(result.exercises[1]?.hasPr).toBe(false);
    expect(result.remainingExercisesCount).toBe(0);
    expect(result.remainingExercisesLabel).toBeNull();
    assertNoInvalidTokens(result);
  });

  it('omits the PR KPI when prCount is 0 and formats lb units accurately', () => {
    const result = formatWorkoutShareCard({
      title: 'Leg Day',
      dateMs: new Date(2026, 5, 10, 9, 30, 0).getTime(),
      durationSec: 2730, // 45:30
      totalVolumeKg: 10000,
      workingSetsCount: 14,
      prCount: 0,
      weightUnit: 'lb',
      exercises: [
        {
          exerciseName: 'Back Squat',
          workingSetsCount: 1,
          topWeightKg: 100,
          topReps: 5,
        },
      ],
    });

    expect(result.durationLabel).toBe('45:30');
    expect(result.volumeLabel).toBe('22.046 lb');
    expect(result.hasPr).toBe(false);
    expect(result.kpis.map((k) => k.key)).toEqual([
      'duration',
      'volume',
      'sets',
    ]);
    expect(result.exercises).toHaveLength(1);
    expect(result.exercises[0]?.setsLabel).toBe('1 serie');
    expect(result.exercises[0]?.topSetLabel).toBe('220,5 lb × 5');
    expect(result.remainingExercisesLabel).toBeNull();
    assertNoInvalidTokens(result);
  });

  it('truncates 10 exercises cleanly with +N altri esercizi', () => {
    const tenExercises = Array.from({ length: 10 }, (_, i) => ({
      exerciseName: `Esercizio ${i + 1}`,
      workingSetsCount: 3,
      topWeightKg: 50 + i * 5,
      topReps: 10,
    }));

    const postResult = formatWorkoutShareCard({
      title: 'Full Body',
      dateMs: new Date(2026, 0, 15).getTime(),
      durationSec: 4200,
      totalVolumeKg: 15000,
      workingSetsCount: 30,
      prCount: 1,
      weightUnit: 'kg',
      exercises: tenExercises,
      maxVisibleExercises: 4,
    });

    expect(postResult.exercises).toHaveLength(4);
    expect(postResult.totalExercisesCount).toBe(10);
    expect(postResult.remainingExercisesCount).toBe(6);
    expect(postResult.remainingExercisesLabel).toBe('+6 altri esercizi');

    const storyResult = formatWorkoutShareCard({
      title: 'Full Body',
      dateMs: new Date(2026, 0, 15).getTime(),
      durationSec: 4200,
      totalVolumeKg: 15000,
      workingSetsCount: 30,
      prCount: 1,
      weightUnit: 'kg',
      exercises: tenExercises,
      maxVisibleExercises: 5,
    });

    expect(storyResult.exercises).toHaveLength(5);
    expect(storyResult.remainingExercisesCount).toBe(5);
    expect(storyResult.remainingExercisesLabel).toBe('+5 altri esercizi');
    assertNoInvalidTokens(postResult);
    assertNoInvalidTokens(storyResult);
  });

  it('handles missing or NaN numeric inputs without emitting undefined or NaN', () => {
    const result = formatWorkoutShareCard({
      title: '   ',
      dateMs: Number.NaN,
      durationSec: -10,
      totalVolumeKg: Number.NaN,
      workingSetsCount: undefined,
      prCount: Number.NaN,
      weightUnit: 'kg',
    });

    expect(result.title).toBe('Allenamento');
    expect(result.dateLabel).toBe('');
    expect(result.durationLabel).toBe('00:00');
    expect(result.volumeLabel).toBe('0 kg');
    expect(result.setsLabel).toBe('0');
    expect(result.hasPr).toBe(false);
    assertNoInvalidTokens(result);
  });
});

describe('formatCheckInShareCard & findPreviousCheckInWeightKg', () => {
  it('formats a photo check-in with negative delta and populated circumferences in kg/cm', () => {
    const result = formatCheckInShareCard({
      date: '2026-12-27',
      weightKg: 78.4,
      previousWeightKg: 79.2,
      bodyFatPct: 13.5,
      waistCm: 79,
      chestCm: 104.5,
      armCm: 38.2,
      photoUri: 'file:///photos/front.jpg',
      photoPoseLabel: 'Fronte',
      note: 'Buona definizione',
      weightUnit: 'kg',
      lengthUnit: 'cm',
    });

    expect(result.eyebrow).toBe('PROGRESSO CORPOREO');
    expect(result.dateLabel).toBe('27 dic 2026');
    expect(result.hasPhoto).toBe(true);
    expect(result.photoUri).toBe('file:///photos/front.jpg');
    expect('photoPoseLabel' in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain('Fronte');
    expect(result.weightLabel).toBe('78,4 kg');
    expect(result.weightDeltaLabel).toBe('-0,8 kg');
    expect(result.weightDeltaDirection).toBe('down');
    expect(result.metrics).toEqual([
      { key: 'bodyFatPct', label: 'Massa grassa', value: '13,5%' },
      { key: 'chestCm', label: 'Petto', value: '104,5 cm' },
      { key: 'armCm', label: 'Braccio', value: '38,2 cm' },
      { key: 'waistCm', label: 'Vita', value: '79 cm' },
    ]);
    assertNoInvalidTokens(result);
  });

  it('formats a measurements-only check-in with positive delta in lb/in', () => {
    const result = formatCheckInShareCard({
      date: '2026-11-05',
      weightKg: 82.0,
      previousWeightKg: 80.5,
      waistCm: 81.28, // 32 in
      shouldersCm: 121.92, // 48 in
      photoUri: null,
      weightUnit: 'lb',
      lengthUnit: 'in',
    });

    expect(result.hasPhoto).toBe(false);
    expect(result.photoUri).toBeNull();
    expect(result.weightLabel).toBe('180,8 lb');
    expect(result.weightDeltaLabel).toBe('+3,3 lb');
    expect(result.weightDeltaDirection).toBe('up');
    expect(result.metrics).toEqual([
      { key: 'shouldersCm', label: 'Spalle', value: '48 in' },
      { key: 'waistCm', label: 'Vita', value: '32 in' },
    ]);
    assertNoInvalidTokens(result);
  });

  it('formats a weight-only check-in without previous weight or circumferences', () => {
    const result = formatCheckInShareCard({
      date: '2026-10-01',
      weightKg: 75,
      previousWeightKg: null,
      weightUnit: 'kg',
      lengthUnit: 'cm',
    });

    expect(result.weightLabel).toBe('75 kg');
    expect(result.weightDeltaLabel).toBeNull();
    expect(result.weightDeltaDirection).toBeNull();
    expect(result.metrics).toEqual([]);
    assertNoInvalidTokens(result);
  });

  it('handles missing and NaN fields safely in check-in card', () => {
    const result = formatCheckInShareCard({
      date: 'invalid',
      weightKg: Number.NaN,
      previousWeightKg: Number.NaN,
      bodyFatPct: Number.NaN,
      waistCm: -5,
      photoUri: '   ',
      weightUnit: 'kg',
      lengthUnit: 'cm',
    });

    expect(result.dateLabel).toBe('');
    expect(result.hasPhoto).toBe(false);
    expect(result.weightLabel).toBeNull();
    expect(result.weightDeltaLabel).toBeNull();
    expect(result.metrics).toEqual([]);
    assertNoInvalidTokens(result);
  });

  it('finds the closest strictly previous check-in weight across timeline entries', () => {
    const makeEntry = (
      date: string,
      displayWeightKg: number | null,
    ): BodyCheckInEntry => ({
      date,
      measurement: null,
      measurements: [],
      photos: [],
      displayWeightKg,
      circumferencesCount: 0,
      hasMeasurement: displayWeightKg !== null,
      hasPhotos: false,
    });

    const entries: BodyCheckInEntry[] = [
      makeEntry('2026-12-27', 78.4),
      makeEntry('2026-12-20', null), // photo-only check-in without weight
      makeEntry('2026-12-12', 79.1),
      makeEntry('2026-11-28', 80.3),
    ];

    expect(findPreviousCheckInWeightKg(entries, '2026-12-27')).toBe(79.1);
    expect(findPreviousCheckInWeightKg(entries, '2026-12-12')).toBe(80.3);
    expect(findPreviousCheckInWeightKg(entries, '2026-11-28')).toBeNull();
    expect(findPreviousCheckInWeightKg(entries, 'bad-date')).toBeNull();
  });
});

describe('formatPhotoCompareShareCard', () => {
  it('computes elapsed days, weeks, and signed weight delta between Prima and Dopo', () => {
    const result = formatPhotoCompareShareCard({
      poseLabel: 'Fronte',
      beforePhotoUri: 'file:///photos/before.jpg',
      beforeDate: '2026-10-01',
      beforeWeightKg: 84.0,
      afterPhotoUri: 'file:///photos/after.jpg',
      afterDate: '2026-11-26',
      afterWeightKg: 79.5,
      weightUnit: 'kg',
    });

    expect('poseLabel' in result).toBe(false);
    expect(JSON.stringify(result)).not.toContain('Fronte');
    expect(result.layout).toBe('horizontal');
    expect(result.fallbackSummaryLabel).toBe('PRIMA / DOPO');
    expect(result.beforeDateLabel).toBe('01/10/26');
    expect(result.afterDateLabel).toBe('26/11/26');
    expect(result.beforeWeightLabel).toBe('84 kg');
    expect(result.afterWeightLabel).toBe('79,5 kg');
    expect(result.daysElapsed).toBe(56);
    expect(result.elapsedLabel).toBe('8 settimane');
    expect(result.daysCountLabel).toBe('56 giorni');
    expect(result.weightDeltaLabel).toBe('-4,5 kg');
    expect(result.weightDeltaDirection).toBe('down');
    expect(result.summaryLabel).toBe('8 settimane · -4,5 kg');
    assertNoInvalidTokens(result);
  });

  it('handles short intervals (<14 days), lb conversion, and positive delta', () => {
    const result = formatPhotoCompareShareCard({
      poseLabel: 'Lato',
      beforePhotoUri: 'file:///before.jpg',
      beforeDate: '2026-12-17',
      beforeWeightKg: 70,
      afterPhotoUri: 'file:///after.jpg',
      afterDate: '2026-12-27',
      afterWeightKg: 71.5,
      weightUnit: 'lb',
    });

    expect(result.daysElapsed).toBe(10);
    expect(result.elapsedLabel).toBe('10 giorni');
    expect(result.daysCountLabel).toBeNull();
    expect(result.weightDeltaLabel).toBe('+3,3 lb');
    expect(result.weightDeltaDirection).toBe('up');
    assertNoInvalidTokens(result);
  });

  it('omits weight delta cleanly when one or both weights are missing', () => {
    const result = formatPhotoCompareShareCard({
      poseLabel: 'Schiena',
      beforePhotoUri: 'file:///before.jpg',
      beforeDate: '2026-12-26',
      beforeWeightKg: 78.2,
      afterPhotoUri: 'file:///after.jpg',
      afterDate: '2026-12-27',
      afterWeightKg: null,
      weightUnit: 'kg',
    });

    expect(result.daysElapsed).toBe(1);
    expect(result.elapsedLabel).toBe('1 giorno');
    expect(result.beforeWeightLabel).toBe('78,2 kg');
    expect(result.afterWeightLabel).toBeNull();
    expect(result.weightDeltaLabel).toBeNull();
    expect(result.weightDeltaDirection).toBeNull();
    expect(result.summaryLabel).toBe('1 giorno');
    assertNoInvalidTokens(result);
  });

  it('handles same-day comparison and invalid dates without NaN or undefined', () => {
    const sameDay = formatPhotoCompareShareCard({
      poseLabel: 'Fronte',
      beforePhotoUri: 'file:///a.jpg',
      beforeDate: '2026-12-27',
      beforeWeightKg: 80,
      afterPhotoUri: 'file:///b.jpg',
      afterDate: '2026-12-27',
      afterWeightKg: 80,
      weightUnit: 'kg',
    });

    expect(sameDay.daysElapsed).toBe(0);
    expect(sameDay.elapsedLabel).toBe('Stesso giorno');
    expect(sameDay.weightDeltaLabel).toBe('0 kg');
    expect(sameDay.weightDeltaDirection).toBe('flat');

    const invalid = formatPhotoCompareShareCard({
      poseLabel: '',
      beforePhotoUri: 'file:///a.jpg',
      beforeDate: 'bad',
      beforeWeightKg: Number.NaN,
      afterPhotoUri: 'file:///b.jpg',
      afterDate: undefined,
      afterWeightKg: null,
      weightUnit: 'kg',
    });

    expect('poseLabel' in invalid).toBe(false);
    expect(invalid.layout).toBe('horizontal');
    expect(invalid.fallbackSummaryLabel).toBe('PRIMA / DOPO');
    expect(invalid.daysElapsed).toBeNull();
    expect(invalid.elapsedLabel).toBeNull();
    expect(invalid.weightDeltaLabel).toBeNull();
    assertNoInvalidTokens(sameDay);
    assertNoInvalidTokens(invalid);
  });
});

describe('clampPhotoOffset & isPhotoOffsetMoved', () => {
  it('preserves offsets strictly within scaled frame margins', () => {
    // 360x450 at scale 1.2 => maxX = 36, maxY = 45
    expect(
      clampPhotoOffset({
        offsetX: 20,
        offsetY: -30,
        frameWidth: 360,
        frameHeight: 450,
        scale: 1.2,
      }),
    ).toEqual({ x: 20, y: -30 });
  });

  it('clamps offsets exceeding all 4 edges without leaving empty bands', () => {
    // 200x400 at scale 1.2 => maxX = 20, maxY = 40
    expect(
      clampPhotoOffset({
        offsetX: 95,
        offsetY: 120,
        frameWidth: 200,
        frameHeight: 400,
        scale: 1.2,
      }),
    ).toEqual({ x: 20, y: 40 });

    expect(
      clampPhotoOffset({
        offsetX: -150,
        offsetY: -80,
        frameWidth: 200,
        frameHeight: 400,
        scale: 1.2,
      }),
    ).toEqual({ x: -20, y: -40 });
  });

  it('returns (0, 0) when scale <= 1 or frame dimensions are 0 / invalid', () => {
    expect(
      clampPhotoOffset({
        offsetX: 25,
        offsetY: -15,
        frameWidth: 360,
        frameHeight: 450,
        scale: 1,
      }),
    ).toEqual({ x: 0, y: 0 });

    expect(
      clampPhotoOffset({
        offsetX: 25,
        offsetY: -15,
        frameWidth: 360,
        frameHeight: 450,
        scale: 0.9,
      }),
    ).toEqual({ x: 0, y: 0 });

    expect(
      clampPhotoOffset({
        offsetX: 25,
        offsetY: -15,
        frameWidth: 0,
        frameHeight: 450,
        scale: 1.18,
      }),
    ).toEqual({ x: 0, y: 0 });

    expect(
      clampPhotoOffset({
        offsetX: 25,
        offsetY: -15,
        frameWidth: 360,
        frameHeight: 0,
        scale: 1.18,
      }),
    ).toEqual({ x: 0, y: 0 });

    expect(
      clampPhotoOffset({
        offsetX: Number.NaN,
        offsetY: Number.POSITIVE_INFINITY,
        frameWidth: 360,
        frameHeight: 450,
        scale: 1.18,
      }),
    ).toEqual({ x: 0, y: 0 });
  });

  it('detects whether a photo offset has been moved past epsilon', () => {
    expect(isPhotoOffsetMoved({ x: 0, y: 0 })).toBe(false);
    expect(isPhotoOffsetMoved({ x: 0.2, y: -0.3 })).toBe(false);
    expect(isPhotoOffsetMoved({ x: 1.5, y: 0 })).toBe(true);
    expect(isPhotoOffsetMoved({ x: 0, y: -2 })).toBe(true);
  });
});

describe('shareCardFormat — R31 visibility toggles (showDate / showWeight / showGym / showPhoto)', () => {
  it('respects all showDate x showWeight combinations on CheckInShareCard', () => {
    const base = {
      date: '2026-12-27',
      weightKg: 78.4,
      previousWeightKg: 79.2,
      waistCm: 79,
      photoUri: 'file:///photos/front.jpg',
      photoPoseLabel: 'Fronte',
      weightUnit: 'kg' as const,
      lengthUnit: 'cm' as const,
    };

    const hideDate = formatCheckInShareCard({
      ...base,
      showDate: false,
      showWeight: true,
    });
    expect(hideDate.dateLabel).toBe('');
    expect(hideDate.weightLabel).toBe('78,4 kg');
    expect(hideDate.weightDeltaLabel).toBe('-0,8 kg');
    expect(hideDate.hasPhoto).toBe(true);
    expect(hideDate.metrics).toHaveLength(1);

    const hideWeight = formatCheckInShareCard({
      ...base,
      showDate: true,
      showWeight: false,
    });
    expect(hideWeight.dateLabel).toBe('27 dic 2026');
    expect(hideWeight.weightLabel).toBeNull();
    expect(hideWeight.weightDeltaLabel).toBeNull();
    expect(hideWeight.weightDeltaDirection).toBeNull();
    expect(hideWeight.hasPhoto).toBe(true);
    expect(hideWeight.metrics).toHaveLength(1);

    const hideBoth = formatCheckInShareCard({
      ...base,
      showDate: false,
      showWeight: false,
    });
    expect(hideBoth.dateLabel).toBe('');
    expect(hideBoth.weightLabel).toBeNull();
    expect(hideBoth.weightDeltaLabel).toBeNull();
    expect(hideBoth.hasPhoto).toBe(true);
    assertNoInvalidTokens(hideBoth);
  });

  it('respects all showDate x showWeight combinations on PhotoCompareShareCard', () => {
    const base = {
      poseLabel: 'Fronte',
      beforePhotoUri: 'file:///before.jpg',
      beforeDate: '2026-10-01',
      beforeWeightKg: 84,
      afterPhotoUri: 'file:///after.jpg',
      afterDate: '2026-11-26',
      afterWeightKg: 79.5,
      weightUnit: 'kg' as const,
    };

    const hideDate = formatPhotoCompareShareCard({
      ...base,
      showDate: false,
      showWeight: true,
    });
    expect(hideDate.beforeDateLabel).toBe('');
    expect(hideDate.afterDateLabel).toBe('');
    expect(hideDate.daysElapsed).toBeNull();
    expect(hideDate.elapsedLabel).toBeNull();
    expect(hideDate.daysCountLabel).toBeNull();
    expect(hideDate.beforeWeightLabel).toBe('84 kg');
    expect(hideDate.afterWeightLabel).toBe('79,5 kg');
    expect(hideDate.weightDeltaLabel).toBe('-4,5 kg');
    expect(hideDate.summaryLabel).toBe('-4,5 kg');

    const hideWeight = formatPhotoCompareShareCard({
      ...base,
      showDate: true,
      showWeight: false,
    });
    expect(hideWeight.beforeDateLabel).toBe('01/10/26');
    expect(hideWeight.afterDateLabel).toBe('26/11/26');
    expect(hideWeight.elapsedLabel).toBe('8 settimane');
    expect(hideWeight.beforeWeightLabel).toBeNull();
    expect(hideWeight.afterWeightLabel).toBeNull();
    expect(hideWeight.weightDeltaLabel).toBeNull();
    expect(hideWeight.summaryLabel).toBe('8 settimane');

    const hideBoth = formatPhotoCompareShareCard({
      ...base,
      showDate: false,
      showWeight: false,
    });
    expect(hideBoth.beforeDateLabel).toBe('');
    expect(hideBoth.afterDateLabel).toBe('');
    expect(hideBoth.elapsedLabel).toBeNull();
    expect(hideBoth.beforeWeightLabel).toBeNull();
    expect(hideBoth.afterWeightLabel).toBeNull();
    expect(hideBoth.weightDeltaLabel).toBeNull();
    expect(hideBoth.summaryLabel).toBe('');
    assertNoInvalidTokens(hideBoth);
  });

  it('respects showDate, showGym, and showPhoto toggles on WorkoutShareCard', () => {
    const base = {
      title: 'Push Day',
      dateMs: new Date(2026, 11, 27, 17, 0, 0).getTime(),
      durationSec: 3600,
      totalVolumeKg: 9800,
      workingSetsCount: 16,
      prCount: 1,
      weightUnit: 'kg' as const,
      gymName: '  Iron Club Milano  ',
      photoUri: 'file:///docs/workout_photos/session_1.jpg',
    };

    const allOn = formatWorkoutShareCard(base);
    expect(allOn.dateLabel).toBe('27 dic 2026');
    expect(allOn.gymName).toBe('Iron Club Milano');
    expect(allOn.hasPhoto).toBe(true);
    expect(allOn.photoUri).toBe('file:///docs/workout_photos/session_1.jpg');

    const hidePhoto = formatWorkoutShareCard({ ...base, showPhoto: false });
    expect(hidePhoto.hasPhoto).toBe(false);
    expect(hidePhoto.photoUri).toBeNull();
    expect(hidePhoto.gymName).toBe('Iron Club Milano');
    expect(hidePhoto.dateLabel).toBe('27 dic 2026');

    const hideGymAndDate = formatWorkoutShareCard({
      ...base,
      showDate: false,
      showGym: false,
      showPhoto: true,
    });
    expect(hideGymAndDate.dateLabel).toBe('');
    expect(hideGymAndDate.gymName).toBeNull();
    expect(hideGymAndDate.hasPhoto).toBe(true);

    const allOff = formatWorkoutShareCard({
      ...base,
      showDate: false,
      showGym: false,
      showPhoto: false,
    });
    expect(allOff.dateLabel).toBe('');
    expect(allOff.gymName).toBeNull();
    expect(allOff.hasPhoto).toBe(false);
    expect(allOff.photoUri).toBeNull();
    assertNoInvalidTokens(allOff);
  });
});

describe('shareCardFormat — R33A dynamic zoom, normalized ratios & granular check-in toggles', () => {
  it('clamps photo scale cleanly within 1.0–2.6 with default 1.15', () => {
    expect(MIN_PHOTO_FRAME_SCALE).toBe(1.0);
    expect(MAX_PHOTO_FRAME_SCALE).toBe(2.6);
    expect(DEFAULT_PHOTO_FRAME_SCALE).toBe(1.15);

    expect(clampPhotoScale(0.5)).toBe(1.0);
    expect(clampPhotoScale(1.0)).toBe(1.0);
    expect(clampPhotoScale(1.85)).toBe(1.85);
    expect(clampPhotoScale(4.2)).toBe(2.6);
    expect(clampPhotoScale(Number.NaN)).toBe(1.15);

    expect(formatPhotoZoomLabel(1)).toBe('1.0x');
    expect(formatPhotoZoomLabel(1.15)).toBe('1.15x');
    expect(formatPhotoZoomLabel(2.6)).toBe('2.6x');
  });

  it('recalculates clampPhotoOffset dynamically across scales 1.0–2.6 without empty bands', () => {
    // At scale 2.6 on 360x450 => maxX = 360 * 1.6 / 2 = 288, maxY = 450 * 1.6 / 2 = 360
    expect(
      clampPhotoOffset({
        offsetX: 400,
        offsetY: -500,
        frameWidth: 360,
        frameHeight: 450,
        scale: 2.6,
      }),
    ).toEqual({ x: 288, y: -360 });

    // Zooming back down to 1.2 immediately tightens bounds (maxX = 36, maxY = 45)
    expect(
      clampPhotoOffset({
        offsetX: 288,
        offsetY: -360,
        frameWidth: 360,
        frameHeight: 450,
        scale: 1.2,
      }),
    ).toEqual({ x: 36, y: -45 });

    // Zooming down to 1.0 centers immediately to (0, 0)
    expect(
      clampPhotoOffset({
        offsetX: 36,
        offsetY: -45,
        frameWidth: 360,
        frameHeight: 450,
        scale: 1.0,
      }),
    ).toEqual({ x: 0, y: 0 });
  });

  it('preserves identical relative framing via normalized offsetRatio across preview and export sizes', () => {
    // User drags on scaled preview (180x225) at scale 2.0 => maxRatio = 0.5
    const ratio = photoPixelsToOffsetRatio(
      { x: 45, y: -45 },
      180,
      225,
      2.0,
    );
    expect(ratio).toEqual({ x: 0.25, y: -0.2 });

    // Replayed onto canonical 360x450 HD export frame => exact 2x pixel translation
    const exportPx = photoOffsetRatioToPixels(ratio, 360, 450, 2.0);
    expect(exportPx).toEqual({ x: 90, y: -90 });

    // Re-clamping ratio when zooming down to 1.3 (maxRatio = 0.15)
    expect(
      clampPhotoOffsetRatio({
        offsetXRatio: ratio.x,
        offsetYRatio: ratio.y,
        scale: 1.3,
      }),
    ).toEqual({ x: 0.15, y: -0.15 });

    expect(isPhotoFramingModified({ x: 0, y: 0 }, 1.15)).toBe(false);
    expect(isPhotoFramingModified({ x: 0, y: 0 }, 1.45)).toBe(true);
    expect(isPhotoFramingModified({ x: 0.05, y: 0 }, 1.15)).toBe(true);
  });

  it('filters bodyFatPct, leanMassKg, and all 10 circumferences independently via showBodyFat, showLeanMass & visibleMeasurementKeys', () => {
    const fullCheckIn = {
      date: '2026-12-27',
      weightKg: 78.4,
      previousWeightKg: 79.0,
      bodyFatPct: 12.8,
      leanMassKg: 68.4,
      neckCm: 39.5,
      shouldersCm: 122,
      chestCm: 105,
      armCm: 39,
      forearmCm: 31,
      waistCm: 78,
      hipsCm: 95,
      glutesCm: 100,
      thighCm: 58,
      calfCm: 38.5,
      photoUri: 'file:///photos/front.jpg',
      weightUnit: 'kg' as const,
      lengthUnit: 'cm' as const,
    };

    expect(hasCheckInBodyFat(fullCheckIn)).toBe(true);
    expect(hasCheckInLeanMass(fullCheckIn)).toBe(true);
    expect(hasCheckInLeanMass({ leanMassKg: null })).toBe(false);
    expect(
      getPopulatedCheckInMeasurementOptions(fullCheckIn).map((o) => o.key),
    ).toEqual([
      'neckCm',
      'shouldersCm',
      'chestCm',
      'armCm',
      'forearmCm',
      'waistCm',
      'hipsCm',
      'glutesCm',
      'thighCm',
      'calfCm',
    ]);

    const hideBodyFatOnly = formatCheckInShareCard({
      ...fullCheckIn,
      showBodyFat: false,
    });
    expect(hideBodyFatOnly.metrics.map((m) => m.key)).toEqual([
      'leanMassKg',
      'neckCm',
      'shouldersCm',
      'chestCm',
      'armCm',
      'forearmCm',
      'waistCm',
      'hipsCm',
      'glutesCm',
      'thighCm',
      'calfCm',
    ]);
    expect(hideBodyFatOnly.metrics[0]).toEqual({
      key: 'leanMassKg',
      label: 'Massa magra',
      value: '68,4 kg',
    });

    const hideLeanMassOnly = formatCheckInShareCard({
      ...fullCheckIn,
      showBodyFat: true,
      showLeanMass: false,
      visibleMeasurementKeys: ['neckCm', 'forearmCm', 'glutesCm', 'calfCm'],
    });
    expect(hideLeanMassOnly.metrics).toEqual([
      { key: 'bodyFatPct', label: 'Massa grassa', value: '12,8%' },
      { key: 'neckCm', label: 'Collo', value: '39,5 cm' },
      { key: 'forearmCm', label: 'Avambraccio', value: '31 cm' },
      { key: 'glutesCm', label: 'Glutei', value: '100 cm' },
      { key: 'calfCm', label: 'Polpaccio', value: '38,5 cm' },
    ]);

    const leanMassInLb = formatCheckInShareCard({
      ...fullCheckIn,
      weightUnit: 'lb',
      lengthUnit: 'in',
      showBodyFat: false,
      showLeanMass: true,
      visibleMeasurementKeys: ['calfCm'],
    });
    expect(leanMassInLb.metrics).toEqual([
      { key: 'leanMassKg', label: 'Massa magra', value: '150,8 lb' },
      { key: 'calfCm', label: 'Polpaccio', value: '15,2 in' },
    ]);

    const allMetricsHidden = formatCheckInShareCard({
      ...fullCheckIn,
      showBodyFat: false,
      showLeanMass: false,
      visibleMeasurementKeys: [],
    });
    expect(allMetricsHidden.metrics).toEqual([]);
    expect(allMetricsHidden.weightLabel).toBe('78,4 kg');
    assertNoInvalidTokens(allMetricsHidden);
  });
});

describe('shareCardFormat — R37A pose omission, independent before/after recenter & compare orientation', () => {
  it('never leaks Fronte / Lato / Schiena pose labels into CheckIn or PhotoCompare share cards', () => {
    for (const pose of ['Fronte', 'Lato', 'Schiena']) {
      const checkIn = formatCheckInShareCard({
        date: '2026-12-27',
        weightKg: 78,
        photoUri: 'file:///photos/check.jpg',
        photoPoseLabel: pose,
        showDate: false,
        weightUnit: 'kg',
        lengthUnit: 'cm',
      });
      expect(checkIn.dateLabel).toBe('');
      expect(JSON.stringify(checkIn)).not.toContain(pose);

      const compare = formatPhotoCompareShareCard({
        poseLabel: pose,
        beforePhotoUri: 'file:///before.jpg',
        beforeDate: '2026-10-01',
        beforeWeightKg: null,
        afterPhotoUri: 'file:///after.jpg',
        afterDate: '2026-11-01',
        afterWeightKg: null,
        showDate: false,
        showWeight: false,
        weightUnit: 'kg',
      });
      expect(compare.elapsedLabel).toBeNull();
      expect(compare.weightDeltaLabel).toBeNull();
      expect(compare.fallbackSummaryLabel).toBe('PRIMA / DOPO');
      expect(JSON.stringify(compare)).not.toContain(pose);
      assertNoInvalidTokens(checkIn);
      assertNoInvalidTokens(compare);
    }
  });

  it('resolves horizontal (default) and vertical orientation cleanly for PhotoCompareShareCard', () => {
    expect(DEFAULT_PHOTO_COMPARE_LAYOUT).toBe('horizontal');
    expect(resolvePhotoCompareLayout(undefined)).toBe('horizontal');
    expect(resolvePhotoCompareLayout(null)).toBe('horizontal');
    expect(resolvePhotoCompareLayout('horizontal')).toBe('horizontal');
    expect(resolvePhotoCompareLayout('vertical')).toBe('vertical');

    const horizontal = formatPhotoCompareShareCard({
      beforePhotoUri: 'file:///before.jpg',
      beforeDate: '2026-10-01',
      beforeWeightKg: 82,
      afterPhotoUri: 'file:///after.jpg',
      afterDate: '2026-11-01',
      afterWeightKg: 80,
      weightUnit: 'kg',
    });
    expect(horizontal.layout).toBe('horizontal');

    const vertical = formatPhotoCompareShareCard({
      beforePhotoUri: 'file:///before.jpg',
      beforeDate: '2026-10-01',
      beforeWeightKg: 82,
      afterPhotoUri: 'file:///after.jpg',
      afterDate: '2026-11-01',
      afterWeightKg: 80,
      layout: 'vertical',
      weightUnit: 'kg',
    });
    expect(vertical.layout).toBe('vertical');
    assertNoInvalidTokens(vertical);
  });

  it('supports independent before/after recenter without affecting the other slot (ShareCard 1.15x–2.6x)', () => {
    const initial = createDefaultCompareFramingState();
    expect(isCompareSlotFramingModified(initial, 'before')).toBe(false);
    expect(isCompareSlotFramingModified(initial, 'after')).toBe(false);

    const bothModified = {
      before: { offsetRatio: { x: 0.12, y: -0.08 }, scale: 1.6 },
      after: { offsetRatio: { x: -0.15, y: 0.1 }, scale: 2.0 },
    };
    expect(isCompareSlotFramingModified(bothModified, 'before')).toBe(true);
    expect(isCompareSlotFramingModified(bothModified, 'after')).toBe(true);

    // Resetting Prima leaves Dopo untouched
    const afterResetBefore = resetCompareSlotFraming(bothModified, 'before');
    expect(afterResetBefore.before).toEqual({
      offsetRatio: { x: 0, y: 0 },
      scale: DEFAULT_PHOTO_FRAME_SCALE,
    });
    expect(afterResetBefore.after).toEqual(bothModified.after);
    expect(isCompareSlotFramingModified(afterResetBefore, 'before')).toBe(false);
    expect(isCompareSlotFramingModified(afterResetBefore, 'after')).toBe(true);

    // Resetting Dopo leaves Prima untouched
    const afterResetAfter = resetCompareSlotFraming(bothModified, 'after');
    expect(afterResetAfter.after).toEqual({
      offsetRatio: { x: 0, y: 0 },
      scale: DEFAULT_PHOTO_FRAME_SCALE,
    });
    expect(afterResetAfter.before).toEqual(bothModified.before);
    expect(isCompareSlotFramingModified(afterResetAfter, 'before')).toBe(true);
    expect(isCompareSlotFramingModified(afterResetAfter, 'after')).toBe(false);
  });

  it('supports 1.0x–3.0x zoom range and independent recenter for ProgressPhotoCompareSheet', () => {
    expect(COMPARE_DEFAULT_PHOTO_SCALE).toBe(1.0);
    expect(COMPARE_MAX_PHOTO_SCALE).toBe(3.0);
    expect(clampPhotoScale(3.0, COMPARE_MAX_PHOTO_SCALE)).toBe(3.0);
    expect(clampPhotoScale(4.5, COMPARE_MAX_PHOTO_SCALE)).toBe(3.0);
    expect(formatPhotoZoomLabel(3.0, COMPARE_MAX_PHOTO_SCALE)).toBe('3.0x');
    expect(
      clampPhotoOffsetRatio({
        offsetXRatio: 0.85,
        offsetYRatio: -1.4,
        scale: 3.0,
        maxScale: COMPARE_MAX_PHOTO_SCALE,
      }),
    ).toEqual({ x: 0.85, y: -1 });

    const initialCompare = createDefaultCompareFramingState(
      COMPARE_DEFAULT_PHOTO_SCALE,
      COMPARE_MAX_PHOTO_SCALE,
    );
    expect(
      isCompareSlotFramingModified(
        initialCompare,
        'before',
        COMPARE_DEFAULT_PHOTO_SCALE,
        COMPARE_MAX_PHOTO_SCALE,
      ),
    ).toBe(false);

    const zoomedCompare = {
      before: { offsetRatio: { x: 0.25, y: 0.1 }, scale: 2.5 },
      after: { offsetRatio: { x: -0.4, y: 0.3 }, scale: 3.0 },
    };
    const resetAfterOnly = resetCompareSlotFraming(
      zoomedCompare,
      'after',
      COMPARE_DEFAULT_PHOTO_SCALE,
      COMPARE_MAX_PHOTO_SCALE,
    );
    expect(resetAfterOnly.before).toEqual(zoomedCompare.before);
    expect(resetAfterOnly.after).toEqual({
      offsetRatio: { x: 0, y: 0 },
      scale: COMPARE_DEFAULT_PHOTO_SCALE,
    });
    expect(
      isCompareSlotFramingModified(
        resetAfterOnly,
        'before',
        COMPARE_DEFAULT_PHOTO_SCALE,
        COMPARE_MAX_PHOTO_SCALE,
      ),
    ).toBe(true);
    expect(
      isCompareSlotFramingModified(
        resetAfterOnly,
        'after',
        COMPARE_DEFAULT_PHOTO_SCALE,
        COMPARE_MAX_PHOTO_SCALE,
      ),
    ).toBe(false);
  });
});
