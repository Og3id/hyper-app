import { cmToInches, type LengthUnit } from '@/domain/bodyMetrics';
import { roundClean, type WeightUnit } from '@/domain/units';

export const UTF8_BOM = '\uFEFF';

export interface WorkoutCsvRow {
  readonly date: string;
  readonly sessionTitle: string;
  readonly durationMin: number | null;
  readonly exerciseName: string;
  readonly setNumber: number;
  readonly setType: string;
  readonly load: number | null;
  readonly unit: WeightUnit;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly volume: number | null;
  readonly notes: string | null;
}

export interface BodyMeasurementCsvRow {
  readonly date: string;
  readonly weight: number | null;
  readonly weightUnit: WeightUnit;
  readonly bodyFatPct: number | null;
  readonly leanMass?: number | null;
  readonly neckCm?: number | null;
  readonly shouldersCm: number | null;
  readonly chestCm: number | null;
  readonly armCm: number | null;
  readonly forearmCm?: number | null;
  readonly waistCm: number | null;
  readonly hipsCm: number | null;
  readonly glutesCm?: number | null;
  readonly thighCm: number | null;
  readonly calfCm?: number | null;
  readonly notes: string | null;
}

export const WORKOUTS_CSV_HEADERS = [
  'data',
  'sessione',
  'durata_min',
  'esercizio',
  'serie',
  'tipo_serie',
  'carico',
  'unita',
  'ripetizioni',
  'rir',
  'volume',
  'note',
] as const;

export const BODY_MEASUREMENTS_CSV_HEADERS = [
  'data',
  'peso',
  'unita_peso',
  'massa_grassa_pct',
  'massa_magra',
  'collo_cm',
  'spalle_cm',
  'petto_cm',
  'braccio_cm',
  'avambraccio_cm',
  'vita_cm',
  'fianchi_cm',
  'glutei_cm',
  'coscia_cm',
  'polpaccio_cm',
  'note',
] as const;

export const BODY_MEASUREMENTS_CSV_HEADERS_IN = [
  'data',
  'peso',
  'unita_peso',
  'massa_grassa_pct',
  'massa_magra',
  'collo_in',
  'spalle_in',
  'petto_in',
  'braccio_in',
  'avambraccio_in',
  'vita_in',
  'fianchi_in',
  'glutei_in',
  'coscia_in',
  'polpaccio_in',
  'note',
] as const;

export function getBodyMeasurementsCsvHeaders(
  lengthUnit: LengthUnit = 'cm',
): readonly string[] {
  return lengthUnit === 'in'
    ? BODY_MEASUREMENTS_CSV_HEADERS_IN
    : BODY_MEASUREMENTS_CSV_HEADERS;
}

/**
 * Escapes a single CSV field according to RFC-4180:
 * - null / undefined / non-finite numbers -> empty string
 * - strings containing comma, double-quote, CR, or LF are wrapped in double quotes
 *   with internal double quotes doubled (`""`).
 */
export function escapeCsvRfc4180(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return '';
    }
    return String(roundClean(value, 2));
  }
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function serializeCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[],
): string {
  const lines: string[] = [
    headers.map((header) => escapeCsvRfc4180(header)).join(','),
  ];

  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvRfc4180(cell)).join(','));
  }

  return `${UTF8_BOM}${lines.join('\r\n')}`;
}

/**
 * Generates an RFC-4180 UTF-8 (with BOM) CSV document with one row per completed set.
 */
export function buildWorkoutsCsv(rows: readonly WorkoutCsvRow[]): string {
  return serializeCsvDocument(
    WORKOUTS_CSV_HEADERS,
    rows.map((row) => [
      row.date,
      row.sessionTitle,
      row.durationMin,
      row.exerciseName,
      row.setNumber,
      row.setType,
      row.load,
      row.unit,
      row.reps,
      row.rir,
      row.volume,
      row.notes,
    ]),
  );
}

function convertOptionalCircumferenceForCsv(
  valueCm: number | null,
  lengthUnit: LengthUnit,
): number | null {
  if (valueCm === null || !Number.isFinite(valueCm)) {
    return null;
  }
  return lengthUnit === 'in' ? cmToInches(valueCm, 1) : roundClean(valueCm, 1);
}

/**
 * Generates an RFC-4180 UTF-8 (with BOM) CSV document with one row per body measurement.
 * Canonical centimeter values are exported in `cm` or converted to `in` according to `lengthUnit`.
 */
export function buildBodyMeasurementsCsv(
  rows: readonly BodyMeasurementCsvRow[],
  lengthUnit: LengthUnit = 'cm',
): string {
  return serializeCsvDocument(
    getBodyMeasurementsCsvHeaders(lengthUnit),
    rows.map((row) => [
      row.date,
      row.weight,
      row.weight !== null || (row.leanMass !== null && row.leanMass !== undefined)
        ? row.weightUnit
        : '',
      row.bodyFatPct,
      row.leanMass ?? null,
      convertOptionalCircumferenceForCsv(row.neckCm ?? null, lengthUnit),
      convertOptionalCircumferenceForCsv(row.shouldersCm, lengthUnit),
      convertOptionalCircumferenceForCsv(row.chestCm, lengthUnit),
      convertOptionalCircumferenceForCsv(row.armCm, lengthUnit),
      convertOptionalCircumferenceForCsv(row.forearmCm ?? null, lengthUnit),
      convertOptionalCircumferenceForCsv(row.waistCm, lengthUnit),
      convertOptionalCircumferenceForCsv(row.hipsCm, lengthUnit),
      convertOptionalCircumferenceForCsv(row.glutesCm ?? null, lengthUnit),
      convertOptionalCircumferenceForCsv(row.thighCm, lengthUnit),
      convertOptionalCircumferenceForCsv(row.calfCm ?? null, lengthUnit),
      row.notes,
    ]),
  );
}
