import { describe, expect, it } from 'vitest';

import {
  MAX_EXERCISE_NOTES,
  MAX_EXERCISE_NOTE_LENGTH,
  isIncompleteWeightDraft,
  normalizeExerciseNotesForStorage,
  parseExerciseNotes,
  selectWeightCascadeTargetSetIds,
  serializeExerciseNotes,
  type WeightCascadeCandidateSet,
} from '@/domain/validation';

describe('Blocco R7A/R13 — Note multiple esercizio (max 5)', () => {
  it('restituisce array vuoto per valori null, undefined o vuoti', () => {
    expect(parseExerciseNotes(null)).toEqual([]);
    expect(parseExerciseNotes(undefined)).toEqual([]);
    expect(parseExerciseNotes('')).toEqual([]);
    expect(parseExerciseNotes('   ')).toEqual([]);
    expect(serializeExerciseNotes([])).toBeNull();
    expect(serializeExerciseNotes(['', '   '])).toBeNull();
  });

  it('converte retrocompatibilmente una vecchia nota stringa singola in array', () => {
    expect(parseExerciseNotes('Panca foro 3, gomiti stretti')).toEqual([
      'Panca foro 3, gomiti stretti',
    ]);
    expect(parseExerciseNotes('[attenzione] non bloccare i gomiti')).toEqual([
      '[attenzione] non bloccare i gomiti',
    ]);
  });

  it('serializza e deserializza correttamente fino a 5 note in JSON array', () => {
    const notes = [
      'Foro panca 3',
      'Fermo 1s al petto',
      'Presa media',
      'Scapole addotte',
      'Piedi stabili',
    ];
    const serialized = serializeExerciseNotes(notes);
    expect(serialized).toBe(JSON.stringify(notes));
    expect(parseExerciseNotes(serialized)).toEqual(notes);
  });

  it('applica il limite rigido di massimo 5 note in parse, serialize e normalize', () => {
    expect(MAX_EXERCISE_NOTES).toBe(5);

    const sevenNotes = [
      'Nota 1',
      'Nota 2',
      'Nota 3',
      'Nota 4',
      'Nota 5',
      'Nota 6',
      'Nota 7',
    ];
    const expectedFive = ['Nota 1', 'Nota 2', 'Nota 3', 'Nota 4', 'Nota 5'];
    const serialized = serializeExerciseNotes(sevenNotes);
    expect(parseExerciseNotes(serialized)).toEqual(expectedFive);

    const rawSevenJson = JSON.stringify(sevenNotes);
    expect(parseExerciseNotes(rawSevenJson)).toEqual(expectedFive);
    expect(
      parseExerciseNotes(normalizeExerciseNotesForStorage(sevenNotes)),
    ).toEqual(expectedFive);
  });

  it('tronca le singole note oltre il limite di 120 caratteri e filtra voci vuote', () => {
    expect(MAX_EXERCISE_NOTE_LENGTH).toBe(120);

    const longNote = 'A'.repeat(180);
    const serialized = serializeExerciseNotes(['  ', longNote, 'Nota corta']);
    const parsed = parseExerciseNotes(serialized);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toHaveLength(120);
    expect(parsed[1]).toBe('Nota corta');
  });

  it('normalizza input misti (legacy string, array, null) per la colonna SQLite notes', () => {
    expect(normalizeExerciseNotesForStorage(null)).toBeNull();
    expect(normalizeExerciseNotesForStorage('   ')).toBeNull();
    expect(normalizeExerciseNotesForStorage('Vecchia nota')).toBe(
      JSON.stringify(['Vecchia nota']),
    );
    expect(normalizeExerciseNotesForStorage(['Uno', 'Due'])).toBe(
      JSON.stringify(['Uno', 'Due']),
    );
  });
});

describe('Blocco R7A — Copia peso live & stati intermedi di digitazione', () => {
  it('riconosce correttamente gli stati intermedi con virgola/punto finale o segno isolato', () => {
    expect(isIncompleteWeightDraft('60,')).toBe(true);
    expect(isIncompleteWeightDraft('60.')).toBe(true);
    expect(isIncompleteWeightDraft('-')).toBe(true);
    expect(isIncompleteWeightDraft('+')).toBe(true);
    expect(isIncompleteWeightDraft(',')).toBe(true);
    expect(isIncompleteWeightDraft('.')).toBe(true);
    expect(isIncompleteWeightDraft('-,')).toBe(true);

    expect(isIncompleteWeightDraft('')).toBe(false);
    expect(isIncompleteWeightDraft('60')).toBe(false);
    expect(isIncompleteWeightDraft('60,5')).toBe(false);
    expect(isIncompleteWeightDraft('60.25')).toBe(false);
    expect(isIncompleteWeightDraft('-15')).toBe(false);
    expect(isIncompleteWeightDraft('+10')).toBe(false);
  });

  it('propaga il peso alle serie di lavoro sottostanti non completate saltando W, D e completate', () => {
    const sets: WeightCascadeCandidateSet[] = [
      { id: 'w1', setOrder: 0, setType: 'W', isCompleted: false },
      { id: 's1', setOrder: 1, setType: 'N', isCompleted: false },
      { id: 's2', setOrder: 2, setType: 'N', isCompleted: false },
      { id: 'd1', setOrder: 3, setType: 'D', isCompleted: false },
      { id: 's3', setOrder: 4, setType: 'F', isCompleted: true },
      { id: 's4', setOrder: 5, setType: 'M', isCompleted: false },
    ];

    expect(selectWeightCascadeTargetSetIds(sets, 's1')).toEqual(['s2', 's4']);
    expect(selectWeightCascadeTargetSetIds(sets, 'w1')).toEqual([]);
    expect(selectWeightCascadeTargetSetIds(sets, 'd1')).toEqual([]);
  });

  it('non sovrascrive le serie sottostanti già personalizzate manualmente', () => {
    const sets: WeightCascadeCandidateSet[] = [
      { id: 's1', setOrder: 0, setType: 'N', isCompleted: false },
      { id: 's2', setOrder: 1, setType: 'N', isCompleted: false },
      { id: 's3', setOrder: 2, setType: 'N', isCompleted: false },
      { id: 's4', setOrder: 3, setType: 'N', isCompleted: false },
    ];

    // Utente personalizza manualmente s3 -> modifica live su s1 aggiorna s2 e s4 ma preserva s3
    expect(
      selectWeightCascadeTargetSetIds(sets, 's1', {
        manuallyEditedSetIds: new Set(['s1', 's3']),
      }),
    ).toEqual(['s2', 's4']);

    // Supporta anche array di ID personalizzati
    expect(
      selectWeightCascadeTargetSetIds(sets, 's1', {
        manuallyEditedSetIds: ['s1', 's2', 's3'],
      }),
    ).toEqual(['s4']);
  });
});
