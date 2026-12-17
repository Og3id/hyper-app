import { describe, expect, it } from 'vitest';

import {
  getCompatibleEquipment,
  getCompatibleTrackingModes,
  isTrackingEquipmentCompatible,
  parseNumericInput,
  sanitizeNumericText,
  sanitizeSecondaryMuscles,
  validateBodyWeightKg,
  validateCustomExercise,
  validateDistanceM,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
  validateRestSec,
  validateRir,
} from '../validation';

function okValue<T>(result: { ok: boolean; value?: T }): T | undefined {
  return result.ok ? result.value : undefined;
}

describe('parseNumericInput', () => {
  it('accetta virgola e punto decimale', () => {
    expect(parseNumericInput('76,5')).toBe(76.5);
    expect(parseNumericInput(' 76.5 ')).toBe(76.5);
    expect(parseNumericInput(80)).toBe(80);
  });

  it('rifiuta NaN, Infinity, testo e notazione scientifica', () => {
    expect(parseNumericInput(NaN)).toBeNull();
    expect(parseNumericInput(Infinity)).toBeNull();
    expect(parseNumericInput('abc')).toBeNull();
    expect(parseNumericInput('1e3')).toBeNull();
    expect(parseNumericInput('1,2,3')).toBeNull();
    expect(parseNumericInput('')).toBeNull();
    expect(parseNumericInput(null)).toBeNull();
    expect(parseNumericInput(undefined)).toBeNull();
  });
});

describe('validateBodyWeightKg', () => {
  it('accetta 25-300 kg inclusi', () => {
    expect(okValue(validateBodyWeightKg('25'))).toBe(25);
    expect(okValue(validateBodyWeightKg('300'))).toBe(300);
    expect(okValue(validateBodyWeightKg('76,5'))).toBe(76.5);
  });

  it('rifiuta valori fuori range, negativi e non numerici', () => {
    expect(validateBodyWeightKg('24.9').ok).toBe(false);
    expect(validateBodyWeightKg('300.1').ok).toBe(false);
    expect(validateBodyWeightKg('0').ok).toBe(false);
    expect(validateBodyWeightKg('-70').ok).toBe(false);
    expect(validateBodyWeightKg('').ok).toBe(false);
    expect(validateBodyWeightKg('abc').ok).toBe(false);
    expect(validateBodyWeightKg(NaN).ok).toBe(false);
  });

  it('converte lb in kg applicando gli stessi limiti', () => {
    const result = validateBodyWeightKg('165,5', 'lb');
    expect(result.ok).toBe(true);
    expect(okValue(result)).toBeCloseTo(75.07, 1);
    expect(validateBodyWeightKg('50', 'lb').ok).toBe(false);
    expect(validateBodyWeightKg('700', 'lb').ok).toBe(false);
  });
});

describe('validateLoadKg', () => {
  it('strength / dumbbell: 0-1000 kg', () => {
    for (const trackingMode of ['strength', 'dumbbell'] as const) {
      expect(okValue(validateLoadKg('0', { trackingMode }))).toBe(0);
      expect(okValue(validateLoadKg('1000', { trackingMode }))).toBe(1000);
      expect(okValue(validateLoadKg('62,5', { trackingMode }))).toBe(62.5);
      expect(validateLoadKg('1000.5', { trackingMode }).ok).toBe(false);
      expect(validateLoadKg('-5', { trackingMode }).ok).toBe(false);
      expect(validateLoadKg('abc', { trackingMode }).ok).toBe(false);
      expect(validateLoadKg(NaN, { trackingMode }).ok).toBe(false);
    }
  });

  it('bodyweight: zavorra fino a 300 kg', () => {
    const ctx = { trackingMode: 'bodyweight' as const, userBodyWeightKg: 80 };
    expect(okValue(validateLoadKg('300', ctx))).toBe(300);
    expect(validateLoadKg('300.5', ctx).ok).toBe(false);
    expect(okValue(validateLoadKg('0', ctx))).toBe(0);
  });

  it('bodyweight: assistenza che renderebbe il peso effettivo negativo è impossibile', () => {
    const ctx = { trackingMode: 'bodyweight' as const, userBodyWeightKg: 80 };
    expect(okValue(validateLoadKg('-20', ctx))).toBe(-20);
    expect(okValue(validateLoadKg('-80', ctx))).toBe(-80);
    expect(validateLoadKg('-80.5', ctx).ok).toBe(false);
    expect(validateLoadKg('-150', ctx).ok).toBe(false);
  });

  it('bodyweight senza peso registrato: assistenza max 150 kg', () => {
    const ctx = { trackingMode: 'bodyweight' as const, userBodyWeightKg: null };
    expect(okValue(validateLoadKg('-150', ctx))).toBe(-150);
    expect(validateLoadKg('-151', ctx).ok).toBe(false);
  });

  it('bodyweight: peso corporeo alto estende il limite di assistenza', () => {
    const ctx = { trackingMode: 'bodyweight' as const, userBodyWeightKg: 200 };
    expect(okValue(validateLoadKg('-200', ctx))).toBe(-200);
    expect(validateLoadKg('-201', ctx).ok).toBe(false);
  });

  it('bodyweight: segno meno malformato o testo spurio rifiutati', () => {
    const ctx = { trackingMode: 'bodyweight' as const, userBodyWeightKg: 80 };
    expect(validateLoadKg('--5', ctx).ok).toBe(false);
    expect(validateLoadKg('5-', ctx).ok).toBe(false);
    expect(validateLoadKg('-', ctx).ok).toBe(false);
  });

  it('cardio: il carico non è applicabile', () => {
    expect(validateLoadKg('10', { trackingMode: 'cardio' }).ok).toBe(false);
  });
});

describe('validatori interi', () => {
  it('validateReps: 1-500, solo interi', () => {
    expect(okValue(validateReps('1'))).toBe(1);
    expect(okValue(validateReps('500'))).toBe(500);
    expect(validateReps('0').ok).toBe(false);
    expect(validateReps('501').ok).toBe(false);
    expect(validateReps('8,5').ok).toBe(false);
    expect(validateReps('8.0').ok).toBe(false);
    expect(validateReps('-3').ok).toBe(false);
    expect(validateReps('').ok).toBe(false);
    expect(validateReps(NaN).ok).toBe(false);
  });

  it('validateDurationSec: 1-86400', () => {
    expect(okValue(validateDurationSec('1'))).toBe(1);
    expect(okValue(validateDurationSec('86400'))).toBe(86400);
    expect(validateDurationSec('0').ok).toBe(false);
    expect(validateDurationSec('86401').ok).toBe(false);
    expect(validateDurationSec('30,5').ok).toBe(false);
    expect(validateDurationSec('-1').ok).toBe(false);
  });

  it('validateRestSec: 0-1800', () => {
    expect(okValue(validateRestSec('0'))).toBe(0);
    expect(okValue(validateRestSec('1800'))).toBe(1800);
    expect(validateRestSec('1801').ok).toBe(false);
    expect(validateRestSec('-1').ok).toBe(false);
    expect(validateRestSec('90,5').ok).toBe(false);
  });

  it('validateRir: 0-10', () => {
    expect(okValue(validateRir('0'))).toBe(0);
    expect(okValue(validateRir('10'))).toBe(10);
    expect(validateRir('11').ok).toBe(false);
    expect(validateRir('-1').ok).toBe(false);
    expect(validateRir('1,5').ok).toBe(false);
  });
});

describe('validatori decimali', () => {
  it('validateDistanceM: 1-500000', () => {
    expect(okValue(validateDistanceM('1'))).toBe(1);
    expect(okValue(validateDistanceM('500000'))).toBe(500000);
    expect(okValue(validateDistanceM('1500,5'))).toBe(1500.5);
    expect(validateDistanceM('0,5').ok).toBe(false);
    expect(validateDistanceM('500001').ok).toBe(false);
    expect(validateDistanceM('-10').ok).toBe(false);
  });

  it('validateIntensity: 0-1000, mai negativa', () => {
    expect(okValue(validateIntensity('0'))).toBe(0);
    expect(okValue(validateIntensity('1000'))).toBe(1000);
    expect(okValue(validateIntensity('12,5'))).toBe(12.5);
    expect(validateIntensity('1000.1').ok).toBe(false);
    expect(validateIntensity('-1').ok).toBe(false);
    expect(validateIntensity('x').ok).toBe(false);
  });
});

describe('sanitizeNumericText', () => {
  it('rimuove caratteri non ammessi e virgole nei campi interi', () => {
    expect(sanitizeNumericText('1,2a3', { decimal: false })).toBe('123');
    expect(sanitizeNumericText('-5', { decimal: false })).toBe('5');
  });

  it('mantiene un solo separatore decimale', () => {
    expect(sanitizeNumericText('12,5,3', { decimal: true })).toBe('12,53');
    expect(sanitizeNumericText('-12', { decimal: true })).toBe('12');
  });

  it('consente il segno meno solo se richiesto', () => {
    expect(
      sanitizeNumericText('-20,5', { decimal: true, allowNegative: true }),
    ).toBe('-20,5');
    expect(
      sanitizeNumericText('2-0', { decimal: true, allowNegative: true }),
    ).toBe('20');
  });
});

describe('compatibilità trackingMode + equipment', () => {
  it('cardio non consente barbell né dumbbell', () => {
    expect(isTrackingEquipmentCompatible('cardio', 'barbell')).toBe(false);
    expect(isTrackingEquipmentCompatible('cardio', 'dumbbell')).toBe(false);
    expect(isTrackingEquipmentCompatible('cardio', 'machine')).toBe(true);
    expect(isTrackingEquipmentCompatible('cardio', 'bodyweight')).toBe(true);
    expect(isTrackingEquipmentCompatible('cardio', 'other')).toBe(true);
  });

  it('dumbbell richiede dumbbell o kettlebell', () => {
    expect(getCompatibleEquipment('dumbbell')).toEqual(['dumbbell', 'kettlebell']);
    expect(isTrackingEquipmentCompatible('dumbbell', 'barbell')).toBe(false);
    expect(isTrackingEquipmentCompatible('dumbbell', 'machine')).toBe(false);
  });

  it('bodyweight non consente barbell', () => {
    expect(isTrackingEquipmentCompatible('bodyweight', 'barbell')).toBe(false);
    expect(isTrackingEquipmentCompatible('bodyweight', 'bodyweight')).toBe(true);
  });

  it('strength non consente manubri o attrezzi cardio', () => {
    expect(isTrackingEquipmentCompatible('strength', 'barbell')).toBe(true);
    expect(isTrackingEquipmentCompatible('strength', 'dumbbell')).toBe(false);
    expect(isTrackingEquipmentCompatible('strength', 'cardio_machine')).toBe(false);
  });

  it('getCompatibleTrackingModes è coerente con la tabella', () => {
    expect(getCompatibleTrackingModes('barbell')).toEqual(['strength']);
    expect(getCompatibleTrackingModes('dumbbell')).toEqual(['dumbbell']);
    expect(getCompatibleTrackingModes('cardio_machine')).toEqual(['cardio']);
  });
});

describe('sanitizeSecondaryMuscles', () => {
  it('rimuove il primario e i duplicati', () => {
    expect(
      sanitizeSecondaryMuscles('chest', ['chest', 'triceps', 'triceps', 'shoulders_front']),
    ).toEqual(['triceps', 'shoulders_front']);
  });
});

describe('validateCustomExercise', () => {
  const base = {
    name: 'Spinte inclinate',
    trackingMode: 'dumbbell' as const,
    equipment: 'dumbbell' as const,
    primaryMuscles: ['chest' as const],
    secondaryMuscles: ['triceps' as const],
  };

  it('accetta un esercizio coerente e normalizza il nome', () => {
    const result = validateCustomExercise({ ...base, name: '  Spinte   inclinate \n' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe('Spinte inclinate');
    }
  });

  it('rifiuta nome vuoto, troppo corto o troppo lungo', () => {
    expect(validateCustomExercise({ ...base, name: '   ' }).ok).toBe(false);
    expect(validateCustomExercise({ ...base, name: 'A' }).ok).toBe(false);
    expect(validateCustomExercise({ ...base, name: 'x'.repeat(81) }).ok).toBe(false);
    expect(validateCustomExercise({ ...base, name: 'x'.repeat(80) }).ok).toBe(true);
  });

  it('richiede almeno un muscolo primario', () => {
    const result = validateCustomExercise({ ...base, primaryMuscles: [] });
    expect(result.ok).toBe(false);
  });

  it('rifiuta lo stesso muscolo in primari e secondari', () => {
    const result = validateCustomExercise({
      ...base,
      secondaryMuscles: ['triceps', 'chest'],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toContain('primario sia secondario');
    }
  });

  it('rifiuta combinazioni trackingMode + equipment irrealistiche', () => {
    expect(
      validateCustomExercise({ ...base, trackingMode: 'cardio', equipment: 'barbell' }).ok,
    ).toBe(false);
    expect(
      validateCustomExercise({ ...base, trackingMode: 'cardio', equipment: 'dumbbell' }).ok,
    ).toBe(false);
    expect(
      validateCustomExercise({ ...base, trackingMode: 'dumbbell', equipment: 'barbell' }).ok,
    ).toBe(false);
    expect(
      validateCustomExercise({ ...base, trackingMode: 'bodyweight', equipment: 'barbell' }).ok,
    ).toBe(false);
    expect(
      validateCustomExercise({ ...base, trackingMode: 'cardio', equipment: 'machine' }).ok,
    ).toBe(true);
  });

  it('accumula tutti gli errori', () => {
    const result = validateCustomExercise({
      name: '',
      trackingMode: 'cardio',
      equipment: 'barbell',
      primaryMuscles: [],
      secondaryMuscles: [],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBe(3);
    }
  });
});
