import { describe, expect, it } from 'vitest';

import type { BodyCheckInEntry } from '@/domain/bodyCheckIn';
import {
  buildShareCardFileName,
  findPreviousCheckInWeightKg,
  formatCheckInShareCard,
  formatPhotoCompareShareCard,
  formatWorkoutShareCard,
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
    expect(result.photoPoseLabel).toBe('Fronte');
    expect(result.weightLabel).toBe('78,4 kg');
    expect(result.weightDeltaLabel).toBe('-0,8 kg');
    expect(result.weightDeltaDirection).toBe('down');
    expect(result.metrics).toEqual([
      { key: 'bodyFatPct', label: 'Massa grassa', value: '13,5%' },
      { key: 'waistCm', label: 'Vita', value: '79 cm' },
      { key: 'chestCm', label: 'Petto', value: '104,5 cm' },
      { key: 'armCm', label: 'Braccio', value: '38,2 cm' },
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
      { key: 'waistCm', label: 'Vita', value: '32 in' },
      { key: 'shouldersCm', label: 'Spalle', value: '48 in' },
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

    expect(result.poseLabel).toBe('Fronte');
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

    expect(invalid.poseLabel).toBe('Confronto');
    expect(invalid.daysElapsed).toBeNull();
    expect(invalid.elapsedLabel).toBeNull();
    expect(invalid.weightDeltaLabel).toBeNull();
    assertNoInvalidTokens(sameDay);
    assertNoInvalidTokens(invalid);
  });
});
