import { describe, expect, it } from 'vitest';

import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  ensurePlateSettingsInBackupRows,
  ensureTrainingGoalSettingsInBackupRows,
  escapeCsvField,
  generateHistoryCsv,
  validateBackupPayload,
  type HyperBackupPayload,
} from '../backup';
import {
  DEFAULT_AVAILABLE_PLATES_KG,
  DEFAULT_AVAILABLE_PLATES_LB,
  DEFAULT_BARBELL_TARE_KG,
  DEFAULT_BARBELL_TARE_LB,
} from '../plates';
import { lbToKg } from '../units';

function createValidBackupPayload(): HyperBackupPayload {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-12-17T10:30:00.000Z',
    appVersion: '1.0.0',
    data: {
      app_settings: [
        {
          key: 'weight_unit',
          value_json: '"kg"',
          updated_at_ms: 1700000000000,
        },
        {
          key: 'user_bodyweight_kg',
          value_json: '78.5',
          updated_at_ms: 1700000000000,
        },
      ],
      custom_exercises: [
        {
          id: 'custom-ex-1',
          name: 'Panca Piana Custom',
          discipline: 'free_weights',
          tracking_mode: 'strength',
          dumbbell_weight_mode: null,
          is_unilateral: 0,
          primary_muscle: 'chest',
          secondary_muscles_json: '["triceps"]',
          equipment: 'barbell',
          instructions_json: '["Scendi controllato"]',
          tips_json: '[]',
          default_rest_sec: 150,
          default_warmup_rest_sec: 60,
          media_poster_key: null,
          media_video_url: null,
          is_custom: 1,
          created_at_ms: 1700000000000,
          updated_at_ms: 1700000000000,
        },
      ],
      workout_templates: [
        {
          id: 'folder-1',
          name: 'Upper / Lower',
          description: 'Split 4 giorni',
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
          template_id: 'folder-1',
          name: 'Upper A',
          sort_order: 0,
          last_completed_at_ms: 1700005000000,
          created_at_ms: 1700000000000,
          updated_at_ms: 1700005000000,
        },
      ],
      template_exercises: [
        {
          id: 'te-1',
          template_day_id: 'day-1',
          exercise_id: 'custom-ex-1',
          sort_order: 0,
          superset_group_id: null,
          rest_sec: 150,
          warmup_rest_sec: 60,
          myo_rest_sec: 15,
          weight_unit_override: null,
          recurring_notes: 'Fermo al petto',
          target_sets_json: '[]',
        },
      ],
      workout_sessions: [
        {
          id: 'sess-1',
          template_id: 'folder-1',
          template_day_id: 'day-1',
          title: 'Upper A',
          status: 'completed',
          started_at_ms: 1700001000000,
          ended_at_ms: 1700004600000,
          manual_duration_sec: null,
          total_volume_kg: 1200,
          working_sets_count: 2,
          notes: 'Ottime sensazioni',
          updated_at_ms: 1700004600000,
        },
      ],
      session_exercises: [
        {
          id: 'se-1',
          session_id: 'sess-1',
          exercise_id: 'custom-ex-1',
          sort_order: 0,
          superset_group_id: null,
          rest_sec: 150,
          warmup_rest_sec: 60,
          myo_rest_sec: 15,
          weight_unit_override: null,
          notes: null,
          is_skipped: 0,
        },
      ],
      session_sets: [
        {
          id: 'set-root-1',
          session_exercise_id: 'se-1',
          parent_set_id: null,
          set_order: 0,
          set_type: 'N',
          side: 'both',
          weight_kg: 100,
          reps: 8,
          rir: 2,
          duration_sec: null,
          distance_m: null,
          intensity_value: null,
          is_completed: 1,
          completed_at_ms: 1700002000000,
          is_pr_weight: 1,
          is_pr_e1rm: 1,
          is_pr_set_volume: 0,
        },
        {
          id: 'set-drop-1',
          session_exercise_id: 'se-1',
          parent_set_id: 'set-root-1',
          set_order: 1,
          set_type: 'D',
          side: 'both',
          weight_kg: 80,
          reps: 5,
          rir: 0,
          duration_sec: null,
          distance_m: null,
          intensity_value: null,
          is_completed: 1,
          completed_at_ms: 1700002050000,
          is_pr_weight: 0,
          is_pr_e1rm: 0,
          is_pr_set_volume: 0,
        },
      ],
      body_measurements: [
        {
          id: 'bm-1',
          recorded_at_ms: 1700000000000,
          body_weight_kg: 78.5,
          chest_cm: null,
          waist_cm: null,
          hips_cm: null,
          arm_left_cm: null,
          arm_right_cm: null,
          thigh_left_cm: null,
          thigh_right_cm: null,
          notes: null,
        },
      ],
    },
  };
}

describe('validateBackupPayload', () => {
  it('accepts a valid v1 backup payload and reports summary counts', () => {
    const result = validateBackupPayload(createValidBackupPayload());
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.summary).toEqual({
      customExercisesCount: 1,
      routinesCount: 1,
      sessionsCount: 1,
      setsCount: 2,
    });
    expect(result.payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
  });

  it('rejects non-object inputs and unknown formats', () => {
    expect(validateBackupPayload(null).ok).toBe(false);
    expect(validateBackupPayload([]).ok).toBe(false);
    expect(
      validateBackupPayload({ ...createValidBackupPayload(), format: 'other' })
        .ok,
    ).toBe(false);
  });

  it('rejects unsupported schemaVersion values', () => {
    const res = validateBackupPayload({
      ...createValidBackupPayload(),
      schemaVersion: 99,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('v99');
    }
  });

  it('rejects malformed value_json in app_settings', () => {
    const payload = createValidBackupPayload();
    const res = validateBackupPayload({
      ...payload,
      data: {
        ...payload.data,
        app_settings: [
          {
            key: 'weight_unit',
            value_json: '{broken-json',
            updated_at_ms: 1700000000000,
          },
        ],
      },
    });
    expect(res.ok).toBe(false);
  });

  it('rejects workout_sessions that are not completed', () => {
    const payload = createValidBackupPayload();
    const res = validateBackupPayload({
      ...payload,
      data: {
        ...payload.data,
        workout_sessions: [
          {
            ...payload.data.workout_sessions[0],
            status: 'in_progress',
          },
        ],
      },
    });
    expect(res.ok).toBe(false);
  });

  it('rejects broken internal foreign keys (orphan template_day, session_exercise, parent_set_id)', () => {
    const base = createValidBackupPayload();

    const orphanDay = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        template_days: [
          { ...base.data.template_days[0], template_id: 'missing-folder' },
        ],
      },
    });
    expect(orphanDay.ok).toBe(false);

    const orphanSessionEx = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        session_exercises: [
          { ...base.data.session_exercises[0], session_id: 'missing-session' },
        ],
      },
    });
    expect(orphanSessionEx.ok).toBe(false);

    const orphanParentSet = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        session_sets: [
          {
            ...base.data.session_sets[1],
            parent_set_id: 'missing-parent-set',
          },
        ],
      },
    });
    expect(orphanParentSet.ok).toBe(false);
  });

  it('clears deleted template references on sessions without failing validation', () => {
    const base = createValidBackupPayload();
    const res = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        workout_sessions: [
          {
            ...base.data.workout_sessions[0],
            template_id: 'deleted-folder',
            template_day_id: 'deleted-day',
          },
        ],
      },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.data.workout_sessions[0].template_id).toBeNull();
      expect(res.payload.data.workout_sessions[0].template_day_id).toBeNull();
    }
  });

  it('exports and restores both kg and lb plate inventories & barbell tares without data loss', () => {
    const exportedRows = ensurePlateSettingsInBackupRows(
      [
        {
          key: 'weight_unit',
          value_json: '"kg"',
          updated_at_ms: 1700000000000,
        },
        {
          key: 'available_plates_kg',
          value_json: JSON.stringify([20, 15, 10, 5, 2.5]),
          updated_at_ms: 1700000000000,
        },
        {
          key: 'available_plates_lb',
          value_json: JSON.stringify([45, 25, 10, 5]),
          updated_at_ms: 1700000000000,
        },
        {
          key: 'barbell_tare_kg',
          value_json: '15',
          updated_at_ms: 1700000000000,
        },
        {
          key: 'barbell_tare_lb',
          value_json: '35',
          updated_at_ms: 1700000000000,
        },
      ],
      1700000000000,
    );

    const base = createValidBackupPayload();
    const res = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        app_settings: exportedRows,
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }

    const byKey = new Map(
      res.payload.data.app_settings.map((row) => [row.key, JSON.parse(row.value_json)]),
    );
    expect(byKey.get('available_plates_kg')).toEqual([20, 15, 10, 5, 2.5]);
    expect(byKey.get('available_plates_lb')).toEqual([45, 25, 10, 5]);
    expect(byKey.get('barbell_tare_kg')).toBe(15);
    expect(byKey.get('barbell_tare_lb')).toBe(35);
  });

  it('fills default plate keys on export when absent and migrates legacy lb/kg backups backward-compatibly on import', () => {
    const exportedWithDefaults = ensurePlateSettingsInBackupRows(
      [
        {
          key: 'weight_unit',
          value_json: '"kg"',
          updated_at_ms: 1700000000000,
        },
      ],
      1700000000123,
    );
    const exportedMap = new Map(
      exportedWithDefaults.map((row) => [row.key, JSON.parse(row.value_json)]),
    );
    expect(exportedMap.get('available_plates_kg')).toEqual([
      ...DEFAULT_AVAILABLE_PLATES_KG,
    ]);
    expect(exportedMap.get('available_plates_lb')).toEqual([
      ...DEFAULT_AVAILABLE_PLATES_LB,
    ]);
    expect(exportedMap.get('barbell_tare_kg')).toBe(DEFAULT_BARBELL_TARE_KG);
    expect(exportedMap.get('barbell_tare_lb')).toBe(DEFAULT_BARBELL_TARE_LB);

    // Legacy backup saved while user was in lb mode (plates stored as kg equivalents, no _lb keys)
    const base = createValidBackupPayload();
    const legacyLbImport = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        app_settings: [
          {
            key: 'weight_unit',
            value_json: '"lb"',
            updated_at_ms: 1700000000000,
          },
          {
            key: 'available_plates_kg',
            value_json: JSON.stringify([45, 25, 10].map((lb) => lbToKg(lb, 2))),
            updated_at_ms: 1700000000000,
          },
          {
            key: 'barbell_tare_kg',
            value_json: JSON.stringify(lbToKg(35, 2)),
            updated_at_ms: 1700000000000,
          },
        ],
      },
    });

    expect(legacyLbImport.ok).toBe(true);
    if (!legacyLbImport.ok) {
      return;
    }
    const importedMap = new Map(
      legacyLbImport.payload.data.app_settings.map((row) => [
        row.key,
        JSON.parse(row.value_json),
      ]),
    );
    expect(importedMap.get('available_plates_lb')).toEqual([45, 25, 10]);
    expect(importedMap.get('barbell_tare_lb')).toBe(35);
    expect(importedMap.get('available_plates_kg')).toEqual([
      ...DEFAULT_AVAILABLE_PLATES_KG,
    ]);
    expect(importedMap.get('barbell_tare_kg')).toBe(DEFAULT_BARBELL_TARE_KG);
  });

  it('exports, restores, and backward-compatibly sanitizes weekly_workout_goal and training_focus', () => {
    const exportedDefaults = ensureTrainingGoalSettingsInBackupRows(
      [
        {
          key: 'weight_unit',
          value_json: '"kg"',
          updated_at_ms: 1700000000000,
        },
      ],
      1700000000999,
    );
    const defaultsMap = new Map(
      exportedDefaults.map((row) => [row.key, JSON.parse(row.value_json)]),
    );
    expect(defaultsMap.get('weekly_workout_goal')).toBe(4);
    expect(defaultsMap.get('training_focus')).toBe('hypertrophy');

    const exportedCustom = ensureTrainingGoalSettingsInBackupRows(
      [
        {
          key: 'weekly_workout_goal',
          value_json: '5',
          updated_at_ms: 1700000000000,
        },
        {
          key: 'training_focus',
          value_json: '"strength"',
          updated_at_ms: 1700000000000,
        },
      ],
      1700000000999,
    );
    const base = createValidBackupPayload();

    const validImport = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        app_settings: exportedCustom,
      },
    });
    expect(validImport.ok).toBe(true);
    if (validImport.ok) {
      const importedMap = new Map(
        validImport.payload.data.app_settings.map((row) => [
          row.key,
          JSON.parse(row.value_json),
        ]),
      );
      expect(importedMap.get('weekly_workout_goal')).toBe(5);
      expect(importedMap.get('training_focus')).toBe('strength');
    }

    // Legacy backup without weekly_workout_goal / training_focus remains valid
    const legacyImport = validateBackupPayload(base);
    expect(legacyImport.ok).toBe(true);

    // Corrupted / out-of-range goal & unknown focus are sanitized back to safe defaults
    const outOfRangeImport = validateBackupPayload({
      ...base,
      data: {
        ...base.data,
        app_settings: [
          {
            key: 'weekly_workout_goal',
            value_json: '12',
            updated_at_ms: 1700000000000,
          },
          {
            key: 'training_focus',
            value_json: '"unknown_focus"',
            updated_at_ms: 1700000000000,
          },
        ],
      },
    });
    expect(outOfRangeImport.ok).toBe(true);
    if (outOfRangeImport.ok) {
      const sanitizedMap = new Map(
        outOfRangeImport.payload.data.app_settings.map((row) => [
          row.key,
          JSON.parse(row.value_json),
        ]),
      );
      expect(sanitizedMap.get('weekly_workout_goal')).toBe(4);
      expect(sanitizedMap.get('training_focus')).toBe('hypertrophy');
    }
  });

  it('validates and preserves mesocycles on export/import and stays backward-compatible with legacy backups lacking mesocycles', () => {
    // 1. Legacy backup without `mesocycles` key stays 100% valid
    const legacyPayload = createValidBackupPayload();
    const legacyResult = validateBackupPayload(legacyPayload);
    expect(legacyResult.ok).toBe(true);
    if (legacyResult.ok) {
      expect(legacyResult.payload.data.mesocycles).toEqual([]);
    }

    // 2. Modern backup with active + completed mesocycles passes intact
    const withMesocycles = validateBackupPayload({
      ...legacyPayload,
      data: {
        ...legacyPayload.data,
        mesocycles: [
          {
            id: 'meso-old',
            name: 'Forza — Blocco 1',
            start_date: '2026-10-01',
            planned_weeks: 4,
            include_deload: 1,
            starting_rir: 3,
            ending_rir: 1,
            status: 'completed',
            notes: 'Ottima progressione',
            created_at: 1700000000000,
            completed_at: 1702419200000,
          },
          {
            id: 'meso-active',
            name: 'Ipertrofia — Blocco 2',
            start_date: '2026-12-01',
            planned_weeks: 5,
            include_deload: 1,
            starting_rir: 3,
            ending_rir: 0,
            status: 'active',
            notes: null,
            created_at: 1703000000000,
            completed_at: null,
          },
        ],
      },
    });
    expect(withMesocycles.ok).toBe(true);
    if (withMesocycles.ok) {
      expect(withMesocycles.payload.data.mesocycles).toHaveLength(2);
      expect(withMesocycles.payload.data.mesocycles?.[1].status).toBe('active');
    }

    // 3. Multiple active mesocycles in backup are normalized to single active (newest kept)
    const multiActive = validateBackupPayload({
      ...legacyPayload,
      data: {
        ...legacyPayload.data,
        mesocycles: [
          {
            id: 'meso-a1',
            name: 'Blocco A',
            start_date: '2026-11-01',
            planned_weeks: 5,
            include_deload: 1,
            starting_rir: 3,
            ending_rir: 0,
            status: 'active',
            notes: null,
            created_at: 1700000000000,
            completed_at: null,
          },
          {
            id: 'meso-a2',
            name: 'Blocco B',
            start_date: '2026-12-01',
            planned_weeks: 6,
            include_deload: 1,
            starting_rir: 2,
            ending_rir: 0,
            status: 'active',
            notes: null,
            created_at: 1705000000000,
            completed_at: null,
          },
        ],
      },
    });
    expect(multiActive.ok).toBe(true);
    if (multiActive.ok) {
      const activeRows =
        multiActive.payload.data.mesocycles?.filter(
          (m) => m.status === 'active',
        ) ?? [];
      expect(activeRows).toHaveLength(1);
      expect(activeRows[0].id).toBe('meso-a2');
    }

    // 4. Rejects malformed mesocycle rows (invalid RIR order / out-of-range weeks / invalid date)
    const invalidWeeks = validateBackupPayload({
      ...legacyPayload,
      data: {
        ...legacyPayload.data,
        mesocycles: [
          {
            id: 'meso-bad',
            name: 'Bad',
            start_date: '2026-12-01',
            planned_weeks: 10,
            include_deload: 1,
            starting_rir: 3,
            ending_rir: 0,
            status: 'active',
            notes: null,
            created_at: 1700000000000,
            completed_at: null,
          },
        ],
      },
    });
    expect(invalidWeeks.ok).toBe(false);

    const invalidRir = validateBackupPayload({
      ...legacyPayload,
      data: {
        ...legacyPayload.data,
        mesocycles: [
          {
            id: 'meso-bad-rir',
            name: 'Bad RIR',
            start_date: '2026-12-01',
            planned_weeks: 5,
            include_deload: 1,
            starting_rir: 1,
            ending_rir: 3,
            status: 'active',
            notes: null,
            created_at: 1700000000000,
            completed_at: null,
          },
        ],
      },
    });
    expect(invalidRir.ok).toBe(false);
  });

  it('preserves workout_sessions photo_uri, gym_name, and visibility and falls back cleanly on legacy backups', () => {
    const legacy = createValidBackupPayload();
    const legacyRes = validateBackupPayload(legacy);
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.payload.data.workout_sessions[0]?.photo_uri).toBeNull();
      expect(legacyRes.payload.data.workout_sessions[0]?.gym_name).toBeNull();
      expect(legacyRes.payload.data.workout_sessions[0]?.visibility).toBe(
        'private',
      );
    }

    const withMeta = createValidBackupPayload();
    const firstSession = withMeta.data.workout_sessions[0]!;
    const metaRes = validateBackupPayload({
      ...withMeta,
      data: {
        ...withMeta.data,
        workout_sessions: [
          {
            ...firstSession,
            photo_uri: 'file:///docs/workout_photos/session_1.jpg',
            gym_name: '  Gold Gym  ',
            visibility: 'friends',
          },
        ],
      },
    });
    expect(metaRes.ok).toBe(true);
    if (metaRes.ok) {
      expect(metaRes.payload.data.workout_sessions[0]?.photo_uri).toBe(
        'file:///docs/workout_photos/session_1.jpg',
      );
      expect(metaRes.payload.data.workout_sessions[0]?.gym_name).toBe(
        'Gold Gym',
      );
      expect(metaRes.payload.data.workout_sessions[0]?.visibility).toBe(
        'friends',
      );
    }
  });

  it('preserves v12 body_measurements (lean_mass_kg, neck, forearm, glutes, calf) and stays backward-compatible with v11 backups', () => {
    const v11Base = createValidBackupPayload();
    const v11Res = validateBackupPayload(v11Base);
    expect(v11Res.ok).toBe(true);
    if (v11Res.ok) {
      const bm = v11Res.payload.data.body_measurements[0];
      expect(bm?.lean_mass_kg).toBeUndefined();
      expect(bm?.neck_cm).toBeUndefined();
      expect(bm?.forearm_cm).toBeUndefined();
      expect(bm?.glutes_cm).toBeUndefined();
      expect(bm?.calf_cm).toBeUndefined();
    }

    const v12Res = validateBackupPayload({
      ...v11Base,
      data: {
        ...v11Base.data,
        body_measurements: [
          {
            ...v11Base.data.body_measurements[0],
            body_fat_pct: 14.5,
            lean_mass_kg: 67.1,
            neck_cm: 39.2,
            shoulders_cm: 120.0,
            forearm_cm: 30.5,
            glutes_cm: 99.0,
            calf_cm: 38.4,
          },
        ],
      },
    });
    expect(v12Res.ok).toBe(true);
    if (v12Res.ok) {
      const bm = v12Res.payload.data.body_measurements[0];
      expect(bm?.lean_mass_kg).toBe(67.1);
      expect(bm?.neck_cm).toBe(39.2);
      expect(bm?.forearm_cm).toBe(30.5);
      expect(bm?.glutes_cm).toBe(99.0);
      expect(bm?.calf_cm).toBe(38.4);
    }

    const badV12 = validateBackupPayload({
      ...v11Base,
      data: {
        ...v11Base.data,
        body_measurements: [
          {
            ...v11Base.data.body_measurements[0],
            lean_mass_kg: 'not-a-number',
          },
        ],
      },
    });
    expect(badV12.ok).toBe(false);
  });
});

describe('escapeCsvField & generateHistoryCsv', () => {
  it('escapes commas, double quotes, and newlines per RFC 4180', () => {
    expect(escapeCsvField('Panca Piana')).toBe('Panca Piana');
    expect(escapeCsvField('Spinte, manubri')).toBe('"Spinte, manubri"');
    expect(escapeCsvField('Presa "stretta"')).toBe('"Presa ""stretta"""');
    expect(escapeCsvField('Riga 1\nRiga 2')).toBe('"Riga 1\nRiga 2"');
    expect(escapeCsvField('A, "B"\r\nC')).toBe('"A, ""B""\r\nC"');
    expect(escapeCsvField(-20)).toBe('-20');
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(undefined)).toBe('');
  });

  it('generates a complete CSV document with header and escaped rows', () => {
    const csv = generateHistoryCsv([
      {
        date: '2026-12-15 18:30',
        sessionName: 'Upper A, Forza',
        exerciseName: 'Panca "Piana" Bilanciere',
        setType: 'N',
        weight: 100,
        unit: 'kg',
        reps: 5,
        durationSec: null,
        distanceM: null,
        rir: 1.5,
        notes: 'Fermo al petto\nOttima spinta',
      },
      {
        date: '2026-12-15 18:45',
        sessionName: 'Upper A, Forza',
        exerciseName: 'Trazioni Assistite',
        setType: 'W',
        weight: -15,
        unit: 'kg',
        reps: 10,
        durationSec: null,
        distanceM: null,
        rir: null,
        notes: null,
      },
    ]);

    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'Data,Sessione,Esercizio,Tipo Serie,Peso,Unità,Ripetizioni,Durata (s),Distanza (m),RIR,Note',
    );
    expect(csv).toContain(
      '2026-12-15 18:30,"Upper A, Forza","Panca ""Piana"" Bilanciere",N,100,kg,5,,,1.5,"Fermo al petto\nOttima spinta"',
    );
    expect(csv).toContain(
      '2026-12-15 18:45,"Upper A, Forza",Trazioni Assistite,W,-15,kg,10,,,,',
    );
  });
});
