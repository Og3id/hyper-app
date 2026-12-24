import { describe, expect, it } from 'vitest';

import {
  BODY_MEASUREMENTS_CSV_HEADERS,
  BODY_MEASUREMENTS_CSV_HEADERS_IN,
  buildBodyMeasurementsCsv,
  buildWorkoutsCsv,
  escapeCsvRfc4180,
  getBodyMeasurementsCsvHeaders,
  UTF8_BOM,
  WORKOUTS_CSV_HEADERS,
} from '@/domain/csvExport';

describe('escapeCsvRfc4180', () => {
  it('handles plain strings, numbers, and empty/non-finite values', () => {
    expect(escapeCsvRfc4180('Panca Piana')).toBe('Panca Piana');
    expect(escapeCsvRfc4180(82.5)).toBe('82.5');
    expect(escapeCsvRfc4180(-20)).toBe('-20');
    expect(escapeCsvRfc4180(null)).toBe('');
    expect(escapeCsvRfc4180(undefined)).toBe('');
    expect(escapeCsvRfc4180(Number.NaN)).toBe('');
    expect(escapeCsvRfc4180(Number.POSITIVE_INFINITY)).toBe('');
  });

  it('quotes and escapes commas, double quotes, LF, and CRLF per RFC-4180', () => {
    expect(escapeCsvRfc4180('Spinte, manubri')).toBe('"Spinte, manubri"');
    expect(escapeCsvRfc4180('Presa "stretta"')).toBe('"Presa ""stretta"""');
    expect(escapeCsvRfc4180('Riga 1\nRiga 2')).toBe('"Riga 1\nRiga 2"');
    expect(escapeCsvRfc4180('Nota, "importante"\r\nSeconda riga')).toBe(
      '"Nota, ""importante""\r\nSeconda riga"',
    );
  });
});

describe('buildWorkoutsCsv', () => {
  it('emits UTF-8 BOM and headers only for empty dataset', () => {
    const csv = buildWorkoutsCsv([]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.slice(1)).toBe(WORKOUTS_CSV_HEADERS.join(','));
  });

  it('generates RFC-4180 rows with UTF-8 BOM, accents, quotes, commas, and newlines', () => {
    const csv = buildWorkoutsCsv([
      {
        date: '2026-06-15 18:30',
        sessionTitle: 'Upper A, Forza',
        durationMin: 64,
        exerciseName: 'Panca Piana "Fermo"',
        setNumber: 1,
        setType: 'W',
        load: 60,
        unit: 'kg',
        reps: 8,
        rir: null,
        volume: null,
        notes: 'Riscaldamento',
      },
      {
        date: '2026-06-15 18:30',
        sessionTitle: 'Upper A, Forza',
        durationMin: 64,
        exerciseName: 'Panca Piana "Fermo"',
        setNumber: 2,
        setType: 'N',
        load: 100,
        unit: 'kg',
        reps: 5,
        rir: 2,
        volume: 500,
        notes: 'Ottima spinta,\npiù controllo in eccentrica',
      },
    ]);

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const body = csv.slice(1);
    expect(body).toContain(
      'data,sessione,durata_min,esercizio,serie,tipo_serie,carico,unita,ripetizioni,rir,volume,note\r\n',
    );
    expect(body).toContain(
      '2026-06-15 18:30,"Upper A, Forza",64,"Panca Piana ""Fermo""",1,W,60,kg,8,,,Riscaldamento\r\n',
    );
    expect(body).toContain(
      '2026-06-15 18:30,"Upper A, Forza",64,"Panca Piana ""Fermo""",2,N,100,kg,5,2,500,"Ottima spinta,\npiù controllo in eccentrica"',
    );
  });
});

describe('buildBodyMeasurementsCsv', () => {
  it('emits UTF-8 BOM and headers only for empty dataset', () => {
    const csv = buildBodyMeasurementsCsv([]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.slice(1)).toBe(BODY_MEASUREMENTS_CSV_HEADERS.join(','));
  });

  it('serializes full measurements and weightless circumference-only entries cleanly', () => {
    const csv = buildBodyMeasurementsCsv([
      {
        date: '2026-06-15',
        weight: 78.4,
        weightUnit: 'kg',
        bodyFatPct: 14.2,
        waistCm: 80.5,
        chestCm: 102,
        shouldersCm: 118.5,
        hipsCm: 95,
        armCm: 37.2,
        thighCm: 59,
        notes: 'Peso mattutino, "a digiuno"',
      },
      {
        date: '2026-06-16',
        weight: null,
        weightUnit: 'kg',
        bodyFatPct: null,
        waistCm: 80,
        chestCm: null,
        shouldersCm: null,
        hipsCm: null,
        armCm: 37.5,
        thighCm: null,
        notes: 'Solo misure\ndopo allenamento',
      },
    ]);

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const body = csv.slice(1);
    expect(body).toContain(
      'data,peso,unita_peso,massa_grassa_pct,vita_cm,petto_cm,spalle_cm,fianchi_cm,braccio_cm,coscia_cm,note\r\n',
    );
    expect(body).toContain(
      '2026-06-15,78.4,kg,14.2,80.5,102,118.5,95,37.2,59,"Peso mattutino, ""a digiuno"""\r\n',
    );
    expect(body).toContain(
      '2026-06-16,,,,80,,,,37.5,,"Solo misure\ndopo allenamento"',
    );
  });

  it('exports inch headers and converts canonical cm circumferences when lengthUnit is in', () => {
    expect(getBodyMeasurementsCsvHeaders('in')).toEqual(
      BODY_MEASUREMENTS_CSV_HEADERS_IN,
    );
    expect(getBodyMeasurementsCsvHeaders('cm')).toEqual(
      BODY_MEASUREMENTS_CSV_HEADERS,
    );

    const csv = buildBodyMeasurementsCsv(
      [
        {
          date: '2026-06-15',
          weight: 172.8,
          weightUnit: 'lb',
          bodyFatPct: 14.2,
          waistCm: 80.0, // 31.5 in
          chestCm: 101.6, // 40 in
          shouldersCm: null,
          hipsCm: 95.0, // 37.4 in
          armCm: 38.1, // 15 in
          thighCm: 58.4, // 23 in
          notes: 'Check-in imperiale',
        },
      ],
      'in',
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const body = csv.slice(1);
    expect(body).toContain(
      'data,peso,unita_peso,massa_grassa_pct,vita_in,petto_in,spalle_in,fianchi_in,braccio_in,coscia_in,note\r\n',
    );
    expect(body).toContain(
      '2026-06-15,172.8,lb,14.2,31.5,40,,37.4,15,23,Check-in imperiale',
    );
  });
});
