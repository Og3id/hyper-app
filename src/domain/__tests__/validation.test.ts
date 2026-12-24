import { describe, expect, it } from 'vitest';

import {
  getCompatibleEquipment,
  getCompatibleTrackingModes,
  isTrackingEquipmentCompatible,
  parseNumericInput,
  propagateWeightToFollowingSets,
  sanitizeDecimalInput,
  sanitizeIntegerInput,
  sanitizeNumericText,
  sanitizeSecondaryMuscles,
  selectWeightCascadeTargetSetIds,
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

describe('sanitizeIntegerInput', () => {
  it('mantiene solo cifre e rimuove zeri iniziali non validi', () => {
    expect(sanitizeIntegerInput('')).toBe('');
    expect(sanitizeIntegerInput('0')).toBe('0');
    expect(sanitizeIntegerInput('00')).toBe('0');
    expect(sanitizeIntegerInput('000')).toBe('0');
    expect(sanitizeIntegerInput('050')).toBe('50');
    expect(sanitizeIntegerInput('012')).toBe('12');
    expect(sanitizeIntegerInput('007')).toBe('7');
    expect(sanitizeIntegerInput('105')).toBe('105');
    expect(sanitizeIntegerInput('-05')).toBe('5');
    expect(sanitizeIntegerInput('1,2a3')).toBe('123');
  });
});

describe('sanitizeDecimalInput', () => {
  it('rimuove zeri iniziali superflui preservando gli zeri prima della virgola o del punto', () => {
    expect(sanitizeDecimalInput('050')).toBe('50');
    expect(sanitizeDecimalInput('005,5')).toBe('5,5');
    expect(sanitizeDecimalInput('00,5')).toBe('0,5');
    expect(sanitizeDecimalInput('0,5')).toBe('0,5');
    expect(sanitizeDecimalInput('0.25')).toBe('0.25');
    expect(sanitizeDecimalInput('00')).toBe('0');
    expect(sanitizeDecimalInput('0')).toBe('0');
    expect(sanitizeDecimalInput('000.75')).toBe('0.75');
  });

  it('gestisce segno negativo solo quando allowNegative è true e blocca doppi segni', () => {
    expect(sanitizeDecimalInput('-050', { allowNegative: true })).toBe('-50');
    expect(sanitizeDecimalInput('-0,5', { allowNegative: true })).toBe('-0,5');
    expect(sanitizeDecimalInput('-00,5', { allowNegative: true })).toBe('-0,5');
    expect(sanitizeDecimalInput('--050', { allowNegative: true })).toBe('-50');
    expect(sanitizeDecimalInput('-', { allowNegative: true })).toBe('-');
    expect(sanitizeDecimalInput('2-0', { allowNegative: true })).toBe('20');
    expect(sanitizeDecimalInput('-050')).toBe('50');
    expect(sanitizeDecimalInput('-0,5')).toBe('0,5');
  });

  it('blocca doppi separatori, caratteri non numerici e applica maxDecimals', () => {
    expect(sanitizeDecimalInput('12,5,3')).toBe('12,53');
    expect(sanitizeDecimalInput('12.5,3')).toBe('12.53');
    expect(sanitizeDecimalInput('012,5abc')).toBe('12,5');
    expect(sanitizeDecimalInput('12,345', { maxDecimals: 2 })).toBe('12,34');
    expect(sanitizeDecimalInput('007.899', { maxDecimals: 1 })).toBe('7.8');
  });
});

describe('sanitizeNumericText', () => {
  it('rimuove caratteri non ammessi, virgole nei campi interi e zeri iniziali superflui', () => {
    expect(sanitizeNumericText('1,2a3', { decimal: false })).toBe('123');
    expect(sanitizeNumericText('-5', { decimal: false })).toBe('5');
    expect(sanitizeNumericText('050', { decimal: false })).toBe('50');
    expect(sanitizeNumericText('00', { decimal: false })).toBe('0');
  });

  it('mantiene un solo separatore decimale e rimuove zeri iniziali superflui', () => {
    expect(sanitizeNumericText('12,5,3', { decimal: true })).toBe('12,53');
    expect(sanitizeNumericText('-12', { decimal: true })).toBe('12');
    expect(sanitizeNumericText('005,5', { decimal: true })).toBe('5,5');
    expect(sanitizeNumericText('00,5', { decimal: true })).toBe('0,5');
  });

  it('consente il segno meno solo se richiesto', () => {
    expect(
      sanitizeNumericText('-20,5', { decimal: true, allowNegative: true }),
    ).toBe('-20,5');
    expect(
      sanitizeNumericText('-050', { decimal: true, allowNegative: true }),
    ).toBe('-50');
    expect(
      sanitizeNumericText('2-0', { decimal: true, allowNegative: true }),
    ).toBe('20');
  });
});

describe('selectWeightCascadeTargetSetIds', () => {
  const sampleSets = [
    { id: 'w1', setOrder: 0, setType: 'W' as const, isCompleted: false },
    { id: 'n1', setOrder: 1, setType: 'N' as const, isCompleted: true },
    { id: 'n2', setOrder: 2, setType: 'N' as const, isCompleted: false },
    { id: 'd1', setOrder: 3, setType: 'D' as const, isCompleted: false },
    { id: 'n3', setOrder: 4, setType: 'N' as const, isCompleted: true },
    { id: 'm1', setOrder: 5, setType: 'M' as const, isCompleted: false },
    { id: 'w2', setOrder: 6, setType: 'W' as const, isCompleted: false },
    { id: 'f1', setOrder: 7, setType: 'F' as const, isCompleted: false },
  ];

  it('propaga da serie di lavoro (N/M/F) solo alle serie sottostanti N/M/F non completate, saltando W, D e completate', () => {
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'n2')).toEqual([
      'm1',
      'f1',
    ]);
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'n1')).toEqual([
      'n2',
      'm1',
      'f1',
    ]);
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'm1')).toEqual(['f1']);
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'f1')).toEqual([]);
  });

  it('non propaga mai se la serie modificata è riscaldamento (W) o drop-set (D)', () => {
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'w1')).toEqual([]);
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'd1')).toEqual([]);
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'w2')).toEqual([]);
  });

  it('restituisce lista vuota per serie inesistente', () => {
    expect(selectWeightCascadeTargetSetIds(sampleSets, 'missing')).toEqual([]);
  });
});

describe('propagateWeightToFollowingSets (R20B — inserimento e cancellamento kg)', () => {
  it('sessione attiva: propaga sia inserimento sia cancellamento (null) verso il basso rispettando serie completate, W, D e personalizzate', () => {
    const activeSets = [
      { id: 'w1', setOrder: 0, setType: 'W' as const, weightKg: 40, isCompleted: false },
      { id: 's1', setOrder: 1, setType: 'N' as const, weightKg: 80, isCompleted: false },
      { id: 's2', setOrder: 2, setType: 'N' as const, weightKg: 80, isCompleted: true },
      { id: 's3', setOrder: 3, setType: 'N' as const, weightKg: 80, isCompleted: false },
      { id: 'd1', setOrder: 4, setType: 'D' as const, weightKg: 60, isCompleted: false },
      { id: 's4', setOrder: 5, setType: 'M' as const, weightKg: 80, isCompleted: false },
      { id: 's5', setOrder: 6, setType: 'F' as const, weightKg: 95, isCompleted: false },
    ];

    // Inserimento 85 kg su s1 -> propaga a s3 e s4 (salta w1 sopra, s2 completata, d1 drop, s5 personalizzata)
    const afterInsert = propagateWeightToFollowingSets(activeSets, 's1', 85, {
      manuallyEditedSetIds: ['s5'],
    });
    expect(afterInsert.cascadedSetIds).toEqual(['s3', 's4']);
    expect(afterInsert.sets.map((s) => [s.id, s.weightKg])).toEqual([
      ['w1', 40],
      ['s1', 85],
      ['s2', 80],
      ['s3', 85],
      ['d1', 60],
      ['s4', 85],
      ['s5', 95],
    ]);

    // Cancellamento (null) su s1 -> svuota s1, s3 e s4 preservando s2 completata, d1 drop e s5 personalizzata
    const afterClear = propagateWeightToFollowingSets(
      afterInsert.sets,
      's1',
      null,
      { manuallyEditedSetIds: ['s5'] },
    );
    expect(afterClear.cascadedSetIds).toEqual(['s3', 's4']);
    expect(afterClear.sets.map((s) => [s.id, s.weightKg])).toEqual([
      ['w1', 40],
      ['s1', null],
      ['s2', 80],
      ['s3', null],
      ['d1', 60],
      ['s4', null],
      ['s5', 95],
    ]);
  });

  it('nuova seduta / editor scheda: propaga inserimento e cancellamento kg a tutte le serie di lavoro sottostanti senza lasciare valori orfani', () => {
    const routineSets = [
      { id: 'r1', setOrder: 0, setType: 'N' as const, weightKg: null, isCompleted: false },
      { id: 'r2', setOrder: 1, setType: 'N' as const, weightKg: null, isCompleted: false },
      { id: 'r3', setOrder: 2, setType: 'N' as const, weightKg: null, isCompleted: false },
      { id: 'r4', setOrder: 3, setType: 'F' as const, weightKg: null, isCompleted: false },
    ];

    const inserted = propagateWeightToFollowingSets(routineSets, 'r1', 60);
    expect(inserted.cascadedSetIds).toEqual(['r2', 'r3', 'r4']);
    expect(inserted.sets.map((s) => s.weightKg)).toEqual([60, 60, 60, 60]);

    // Modifica serie intermedia r2 -> aggiorna r2, r3, r4 lasciando intatta r1
    const midEdited = propagateWeightToFollowingSets(inserted.sets, 'r2', 70);
    expect(midEdited.sets.map((s) => s.weightKg)).toEqual([60, 70, 70, 70]);

    // Cancellamento su r2 -> svuota r2, r3, r4 lasciando intatta r1
    const midCleared = propagateWeightToFollowingSets(midEdited.sets, 'r2', null);
    expect(midCleared.cascadedSetIds).toEqual(['r3', 'r4']);
    expect(midCleared.sets.map((s) => s.weightKg)).toEqual([60, null, null, null]);

    // Cancellamento su r1 -> svuota tutte le serie sottostanti
    const allCleared = propagateWeightToFollowingSets(inserted.sets, 'r1', null);
    expect(allCleared.cascadedSetIds).toEqual(['r2', 'r3', 'r4']);
    expect(allCleared.sets.map((s) => s.weightKg)).toEqual([null, null, null, null]);
  });

  it('non muta l’array originale e gestisce serie sorgente inesistente o W/D', () => {
    const sets = [
      { id: 'w1', setOrder: 0, setType: 'W' as const, weightKg: 40, isCompleted: false },
      { id: 'n1', setOrder: 1, setType: 'N' as const, weightKg: 80, isCompleted: false },
    ];

    const fromWarmup = propagateWeightToFollowingSets(sets, 'w1', null);
    expect(fromWarmup.cascadedSetIds).toEqual([]);
    expect(fromWarmup.sets.map((s) => s.weightKg)).toEqual([null, 80]);
    expect(sets[0].weightKg).toBe(40); // immutabile

    const missing = propagateWeightToFollowingSets(sets, 'unknown', 100);
    expect(missing.cascadedSetIds).toEqual([]);
    expect(missing.sets).toEqual(sets);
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
      sanitizeSecondaryMuscles('chest', ['chest', 'triceps', 'triceps', 'shoulders']),
    ).toEqual(['triceps', 'shoulders']);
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
