import { describe, expect, it } from 'vitest';

import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  validateBackupPayload,
} from '@/domain/backup';
import {
  DEFAULT_EXERCISE_NOTE_SCOPE,
  MAX_EXERCISE_NOTES,
  MAX_EXERCISE_NOTE_LENGTH,
  addScopedNote,
  buildScopedExerciseNotes,
  canAddScopedNote,
  changeScopedNoteType,
  extractPreviousSessionNotes,
  formatLastTimeNotesPreview,
  parseRawNotesList,
  removeScopedNote,
  serializeNotesList,
  splitScopedNotesForStorage,
  updateScopedNoteText,
} from '@/domain/exerciseNotes';

describe('exerciseNotes — backward-compatible parsing & serialization', () => {
  it('maps legacy plain string and JSON string array cleanly to session notes', () => {
    const fromPlain = buildScopedExerciseNotes({
      sessionNotes: 'Presa leggermente più stretta delle spalle',
    });
    expect(fromPlain).toHaveLength(1);
    expect(fromPlain[0]).toMatchObject({
      scope: 'session',
      text: 'Presa leggermente più stretta delle spalle',
    });

    const fromJsonArray = buildScopedExerciseNotes({
      sessionNotes: JSON.stringify(['Fermo 1s al petto', 'Gomiti a 45°']),
    });
    expect(fromJsonArray).toHaveLength(2);
    expect(fromJsonArray.map((n) => n.scope)).toEqual(['session', 'session']);
    expect(fromJsonArray.map((n) => n.text)).toEqual([
      'Fermo 1s al petto',
      'Gomiti a 45°',
    ]);
  });

  it('handles null, empty strings, malformed bracket strings, and round-trips bracket-prefixed notes', () => {
    expect(parseRawNotesList(null)).toEqual([]);
    expect(parseRawNotesList('   ')).toEqual([]);
    expect(parseRawNotesList('[non-json-note')).toEqual(['[non-json-note']);

    const serializedBracket = serializeNotesList(['[RIR 1] pausa in buca']);
    expect(serializedBracket).toBe(JSON.stringify(['[RIR 1] pausa in buca']));
    expect(parseRawNotesList(serializedBracket)).toEqual([
      '[RIR 1] pausa in buca',
    ]);
  });
});

describe('exerciseNotes — max 5 notes, default Nota fissa & maxLength limits', () => {
  it('enforces a global cap of 5 editable notes across pinned + template + session', () => {
    expect(MAX_EXERCISE_NOTES).toBe(5);

    const combined = buildScopedExerciseNotes({
      pinnedNotes: JSON.stringify(['P1', 'P2']),
      templateNotes: JSON.stringify(['T1', 'T2']),
      sessionNotes: JSON.stringify(['S1', 'S2']),
      allowTemplateScope: true,
    });

    expect(combined).toHaveLength(5);
    expect(combined.map((n) => `${n.scope}:${n.text}`)).toEqual([
      'pinned:P1',
      'pinned:P2',
      'template:T1',
      'template:T2',
      'session:S1',
    ]);
    expect(canAddScopedNote(combined)).toBe(false);

    const addAttempt = addScopedNote(combined, {
      id: 'extra',
      text: 'S3',
    });
    expect(addAttempt.added).toBe(false);
    expect(addAttempt.reason).toBe('limit_reached');
    expect(addAttempt.notes).toHaveLength(5);
  });

  it('defaults newly created notes to pinned (Nota fissa) and allows up to 5 notes', () => {
    expect(DEFAULT_EXERCISE_NOTE_SCOPE).toBe('pinned');

    let notes = buildScopedExerciseNotes({});
    for (let i = 1; i <= 5; i += 1) {
      expect(canAddScopedNote(notes)).toBe(true);
      const res = addScopedNote(notes, { id: `n-${i}`, text: `Nota ${i}` });
      expect(res.added).toBe(true);
      notes = res.notes;
    }
    expect(notes).toHaveLength(5);
    expect(notes.every((n) => n.scope === 'pinned')).toBe(true);
    expect(canAddScopedNote(notes)).toBe(false);

    const sixth = addScopedNote(notes, { id: 'n-6', text: 'Nota 6' });
    expect(sixth.added).toBe(false);
    expect(sixth.reason).toBe('limit_reached');
  });

  it('clamps note length to MAX_EXERCISE_NOTE_LENGTH on add, edit, and storage split', () => {
    const overlong = 'A'.repeat(160);
    const created = addScopedNote([], { id: 'n1', text: overlong });
    expect(created.added).toBe(true);
    expect(created.notes[0].scope).toBe('pinned');
    expect(created.notes[0].text).toHaveLength(MAX_EXERCISE_NOTE_LENGTH);

    const updated = updateScopedNoteText(created.notes, 'n1', 'B'.repeat(180));
    expect(updated[0].text).toHaveLength(MAX_EXERCISE_NOTE_LENGTH);

    const split = splitScopedNotesForStorage(updated, {
      allowTemplateScope: true,
    });
    expect(split.pinnedNotes).toHaveLength(MAX_EXERCISE_NOTE_LENGTH);
    expect(split.sessionNotes).toBeNull();
    expect(split.templateNotes).toBeNull();
  });
});

describe('exerciseNotes — atomic scope switching without duplicates', () => {
  it('moves a note cleanly between session, pinned, and template without duplicating text', () => {
    const initial = buildScopedExerciseNotes({
      pinnedNotes: 'Panca foro 3',
      templateNotes: null,
      sessionNotes: 'Controllo eccentrica 3s',
      allowTemplateScope: true,
      idPrefix: 't-',
    });
    const sessionNote = initial.find((n) => n.scope === 'session')!;

    // Switch session -> pinned
    const toPinned = changeScopedNoteType(initial, sessionNote.id, 'pinned', {
      allowTemplateScope: true,
    });
    expect(toPinned.changed).toBe(true);
    const storageAfterPinned = splitScopedNotesForStorage(toPinned.notes, {
      allowTemplateScope: true,
    });
    expect(parseRawNotesList(storageAfterPinned.pinnedNotes)).toEqual([
      'Panca foro 3',
      'Controllo eccentrica 3s',
    ]);
    expect(storageAfterPinned.templateNotes).toBeNull();
    expect(storageAfterPinned.sessionNotes).toBeNull();

    // Switch same note pinned -> template
    const toTemplate = changeScopedNoteType(
      toPinned.notes,
      sessionNote.id,
      'template',
      { allowTemplateScope: true },
    );
    expect(toTemplate.changed).toBe(true);
    const storageAfterTemplate = splitScopedNotesForStorage(toTemplate.notes, {
      allowTemplateScope: true,
    });
    expect(parseRawNotesList(storageAfterTemplate.pinnedNotes)).toEqual([
      'Panca foro 3',
    ]);
    expect(parseRawNotesList(storageAfterTemplate.templateNotes)).toEqual([
      'Controllo eccentrica 3s',
    ]);
    expect(storageAfterTemplate.sessionNotes).toBeNull();

    // Remove note from its scope
    const afterRemove = removeScopedNote(toTemplate.notes, sessionNote.id);
    const storageAfterRemove = splitScopedNotesForStorage(afterRemove, {
      allowTemplateScope: true,
    });
    expect(storageAfterRemove.pinnedNotes).toBe('Panca foro 3');
    expect(storageAfterRemove.templateNotes).toBeNull();
    expect(storageAfterRemove.sessionNotes).toBeNull();
  });

  it('blocks template scope creation and switching in free sessions (without routine template)', () => {
    const freeAddTemplate = addScopedNote([], {
      id: 'n-tpl',
      text: 'Solo da scheda',
      scope: 'template',
      allowTemplateScope: false,
    });
    expect(freeAddTemplate.added).toBe(false);
    expect(freeAddTemplate.reason).toBe('template_unavailable');

    const freeInitial = buildScopedExerciseNotes({
      pinnedNotes: 'Maniglia neutra',
      templateNotes: 'Non deve apparire in sessione libera',
      sessionNotes: 'Oggi energia alta',
      allowTemplateScope: false,
    });
    expect(freeInitial.map((n) => n.scope)).toEqual(['pinned', 'session']);

    const switchAttempt = changeScopedNoteType(
      freeInitial,
      freeInitial[1].id,
      'template',
      { allowTemplateScope: false },
    );
    expect(switchAttempt.changed).toBe(false);
    expect(switchAttempt.reason).toBe('template_unavailable');
    expect(switchAttempt.notes[1].scope).toBe('session');
  });
});

describe('exerciseNotes — "Ultima volta" previous session notes extraction', () => {
  it('extracts and formats previous session notes without affecting editable slots cap', () => {
    const single = extractPreviousSessionNotes('Spalla ok, aumentare +2.5 kg');
    expect(single).toEqual(['Spalla ok, aumentare +2.5 kg']);
    expect(formatLastTimeNotesPreview(single)).toBe(
      'Spalla ok, aumentare +2.5 kg',
    );

    const multi = extractPreviousSessionNotes(
      JSON.stringify(['Buon pump', 'Prossima volta 85 kg']),
    );
    expect(multi).toEqual(['Buon pump', 'Prossima volta 85 kg']);
    expect(formatLastTimeNotesPreview(multi)).toBe(
      'Buon pump · Prossima volta 85 kg',
    );

    expect(formatLastTimeNotesPreview(extractPreviousSessionNotes(null))).toBeNull();
  });
});

describe('exerciseNotes — routine editor scope rules (pinned + template only, no session)', () => {
  it('initializes pinned + template notes without session notes, adds template by default, and switches cleanly between template and pinned', () => {
    const initial = buildScopedExerciseNotes({
      pinnedNotes: 'Panca inclinata 30°',
      templateNotes: 'Progressione 3x8-10 RIR 1',
      sessionNotes: null,
      allowTemplateScope: true,
      idPrefix: 'routine-',
    });

    expect(initial.map((n) => `${n.scope}:${n.text}`)).toEqual([
      'pinned:Panca inclinata 30°',
      'template:Progressione 3x8-10 RIR 1',
    ]);
    expect(initial.some((n) => n.scope === 'session')).toBe(false);

    // New note added in routine editor defaults to 'template'
    const addedRes = addScopedNote(initial, {
      id: 'routine-new-1',
      text: 'Fermo 1s in buca',
      scope: 'template',
      allowTemplateScope: true,
    });
    expect(addedRes.added).toBe(true);
    expect(addedRes.notes).toHaveLength(3);
    expect(addedRes.notes[2]).toEqual({
      id: 'routine-new-1',
      scope: 'template',
      text: 'Fermo 1s in buca',
    });

    // User switches the new template note to pinned (Nota fissa)
    const switched = changeScopedNoteType(
      addedRes.notes,
      'routine-new-1',
      'pinned',
      { allowTemplateScope: true },
    );
    expect(switched.changed).toBe(true);

    const serialized = splitScopedNotesForStorage(switched.notes, {
      allowTemplateScope: true,
    });
    expect(parseRawNotesList(serialized.pinnedNotes)).toEqual([
      'Panca inclinata 30°',
      'Fermo 1s in buca',
    ]);
    expect(parseRawNotesList(serialized.templateNotes)).toEqual([
      'Progressione 3x8-10 RIR 1',
    ]);
    expect(serialized.sessionNotes).toBeNull();
  });

  it('enforces the max 5 notes limit across pinned + template in routine editor', () => {
    const initial = buildScopedExerciseNotes({
      pinnedNotes: JSON.stringify(['P1', 'P2']),
      templateNotes: JSON.stringify(['T1', 'T2', 'T3']),
      sessionNotes: null,
      allowTemplateScope: true,
    });

    expect(initial).toHaveLength(MAX_EXERCISE_NOTES);
    expect(canAddScopedNote(initial)).toBe(false);

    const blocked = addScopedNote(initial, {
      id: 'routine-extra',
      text: 'T4',
      scope: 'template',
      allowTemplateScope: true,
    });
    expect(blocked.added).toBe(false);
    expect(blocked.reason).toBe('limit_reached');

    const afterDelete = removeScopedNote(initial, initial[2].id);
    expect(afterDelete).toHaveLength(4);
    expect(canAddScopedNote(afterDelete)).toBe(true);
  });
});

describe('backup validation — backward compatibility with pinned_notes and template_notes', () => {
  const basePayload = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-12-19T12:00:00.000Z',
    appVersion: '1.0.0',
    data: {
      app_settings: [],
      custom_exercises: [
        {
          id: 'custom-1',
          name: 'Curl Zottman Custom',
          discipline: 'free_weights',
          tracking_mode: 'dumbbell',
          dumbbell_weight_mode: 'per_hand',
          is_unilateral: 0,
          primary_muscle: 'biceps',
          secondary_muscles_json: '[]',
          equipment: 'dumbbell',
          instructions_json: '[]',
          tips_json: '[]',
          default_rest_sec: 90,
          default_warmup_rest_sec: 45,
          media_poster_key: null,
          media_video_url: null,
          is_custom: 1,
          created_at_ms: 1700000000000,
          updated_at_ms: 1700000000000,
        },
      ],
      workout_templates: [
        {
          id: 'tpl-1',
          name: 'Upper',
          description: null,
          category: 'strength',
          is_active: 1,
          is_preset: 0,
          archived_at_ms: null,
          created_at_ms: 1700000000000,
          updated_at_ms: 1700000000000,
        },
      ],
      template_days: [
        {
          id: 'day-1',
          template_id: 'tpl-1',
          name: 'Upper A',
          sort_order: 0,
          last_completed_at_ms: null,
          created_at_ms: 1700000000000,
          updated_at_ms: 1700000000000,
        },
      ],
      template_exercises: [
        {
          id: 'te-1',
          template_day_id: 'day-1',
          exercise_id: 'custom-1',
          sort_order: 0,
          superset_group_id: null,
          rest_sec: 90,
          warmup_rest_sec: 45,
          myo_rest_sec: 15,
          weight_unit_override: null,
          recurring_notes: 'Legacy template note',
          target_sets_json: '[]',
        },
      ],
      workout_sessions: [],
      session_exercises: [],
      session_sets: [],
      body_measurements: [],
    },
  };

  it('accepts legacy backups without pinned_notes, template_notes, or exercise_pinned_notes', () => {
    const res = validateBackupPayload(basePayload);
    expect(res.ok).toBe(true);
  });

  it('preserves pinned_notes, template_notes, and exercise_pinned_notes in new backups', () => {
    const r10Payload = {
      ...basePayload,
      data: {
        ...basePayload.data,
        custom_exercises: [
          {
            ...basePayload.data.custom_exercises[0],
            pinned_notes: 'Polsi neutri in discesa',
          },
        ],
        exercise_pinned_notes: [
          {
            exercise_id: 'ex-barbell-bench-press',
            pinned_notes: 'Foro rack 5 · presa indice su anello',
          },
        ],
        template_exercises: [
          {
            ...basePayload.data.template_exercises[0],
            template_notes: 'Progressione 3x10-12 RIR 1',
          },
        ],
      },
    };

    const res = validateBackupPayload(r10Payload);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.data.custom_exercises[0].pinned_notes).toBe(
        'Polsi neutri in discesa',
      );
      expect(res.payload.data.exercise_pinned_notes).toEqual([
        {
          exercise_id: 'ex-barbell-bench-press',
          pinned_notes: 'Foro rack 5 · presa indice su anello',
        },
      ]);
      expect(res.payload.data.template_exercises[0].template_notes).toBe(
        'Progressione 3x10-12 RIR 1',
      );
    }
  });
});
