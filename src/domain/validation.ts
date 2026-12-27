/**
 * Motore di validazione realistica centralizzato (logica pura, senza UI né DB).
 *
 * Tutti i validatori accettano `number | string | null | undefined` (testo grezzo
 * dei campi di input, con virgola o punto decimale) e restituiscono un risultato
 * discriminato: mai `NaN`, mai valori impossibili, mai segno `-` fuori dai
 * carichi `bodyweight`/`timed`.
 */
import type {
  EquipmentKey,
  MuscleKey,
  SetType,
  TrackingMode,
} from '@/types/domain';

export type NumericInput = number | string | null | undefined;

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

export const LIMITS = {
  bodyWeightKg: { min: 25, max: 300 },
  leanMassKg: { min: 15, max: 200 },
  bodyFatPct: { min: 3, max: 60 },
  circumferenceCm: { min: 15, max: 200 },
  loadKg: { min: 0, max: 1000 },
  bodyweightAddedKg: { max: 300 },
  bodyweightAssistFallbackKg: 150,
  reps: { min: 1, max: 500 },
  durationSec: { min: 1, max: 86_400 },
  distanceM: { min: 1, max: 500_000 },
  intensity: { min: 0, max: 1000 },
  restSec: { min: 0, max: 1800 },
  myoRepRestSec: { min: 5, max: 60 },
  rir: { min: 0, max: 10 },
  exerciseName: { min: 2, max: 80 },
  exerciseNotes: { maxCount: 5, maxLength: 120 },
} as const;

export const MAX_EXERCISE_NOTES = LIMITS.exerciseNotes.maxCount;
export const MAX_EXERCISE_NOTE_LENGTH = LIMITS.exerciseNotes.maxLength;

const KG_PER_LB = 0.45359237;
const CM_PER_INCH = 2.54;

function fail<T>(error: string): ValidationResult<T> {
  return { ok: false, error };
}

function succeed<T>(value: T): ValidationResult<T> {
  return { ok: true, value };
}

/**
 * Converte l'input grezzo in numero finito, oppure `null` se non è un numero
 * ben formato. Accetta la virgola decimale italiana; rifiuta notazione
 * scientifica, separatori multipli, spazi interni e testo spurio.
 */
export function parseNumericInput(raw: NumericInput): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const normalized = raw.trim().replace(',', '.');
  if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
    return null;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Vero se l'input testuale contiene una virgola/punto decimale. */
function hasDecimalSeparator(raw: NumericInput): boolean {
  if (typeof raw === 'string') {
    return /[.,]/.test(raw);
  }
  return typeof raw === 'number' && !Number.isInteger(raw);
}

function isEmpty(raw: NumericInput): boolean {
  return (
    raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')
  );
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

interface RangeOptions {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly unit?: string;
  readonly integer: boolean;
  readonly allowNegative?: boolean;
}

function validateRange(
  raw: NumericInput,
  options: RangeOptions,
): ValidationResult<number> {
  const { label, min, max, unit = '', integer, allowNegative = false } = options;
  const suffix = unit ? ` ${unit}` : '';

  if (isEmpty(raw)) {
    return fail(`${label}: inserisci un valore.`);
  }

  const parsed = parseNumericInput(raw);
  if (parsed === null) {
    return fail(`${label}: valore non valido.`);
  }

  if (!allowNegative && (parsed < 0 || (typeof raw === 'string' && raw.trim().startsWith('-')))) {
    return fail(`${label}: il valore non può essere negativo.`);
  }

  if (integer && hasDecimalSeparator(raw)) {
    return fail(`${label}: inserisci un numero intero.`);
  }

  if (parsed < min || parsed > max) {
    return fail(`${label}: inserisci un valore tra ${min} e ${max}${suffix}.`);
  }

  return succeed(integer ? parsed : roundTo(parsed, 3));
}

/** Peso corporeo utente: 25–300 kg (input espresso in `unit`, output in kg). */
export function validateBodyWeightKg(
  raw: NumericInput,
  unit: 'kg' | 'lb' = 'kg',
): ValidationResult<number> {
  if (isEmpty(raw)) {
    return fail('Peso corporeo: inserisci un valore.');
  }
  const parsed = parseNumericInput(raw);
  if (parsed === null) {
    return fail('Peso corporeo: valore non valido.');
  }
  if (parsed <= 0 || (typeof raw === 'string' && raw.trim().startsWith('-'))) {
    return fail('Peso corporeo: il valore deve essere positivo.');
  }
  const kg = roundTo(unit === 'lb' ? parsed * KG_PER_LB : parsed, 2);
  const { min, max } = LIMITS.bodyWeightKg;
  if (kg < min || kg > max) {
    return fail(
      unit === 'lb'
        ? `Peso corporeo: inserisci un valore tra ${roundTo(min / KG_PER_LB, 0)} e ${roundTo(max / KG_PER_LB, 0)} lb.`
        : `Peso corporeo: inserisci un valore tra ${min} e ${max} kg.`,
    );
  }
  return succeed(kg);
}

/** Massa magra opzionale: vuoto -> null, altrimenti 15–200 kg (input in `unit`, output in kg canonici) e <= weightKg se presente. */
export function validateOptionalLeanMassKg(
  raw: NumericInput,
  unit: 'kg' | 'lb' = 'kg',
  weightKg?: number | null,
): ValidationResult<number | null> {
  if (isEmpty(raw)) {
    return succeed(null);
  }
  const parsed = parseNumericInput(raw);
  if (parsed === null) {
    return fail('Massa magra: valore non valido.');
  }
  if (parsed <= 0 || (typeof raw === 'string' && raw.trim().startsWith('-'))) {
    return fail('Massa magra: il valore deve essere positivo.');
  }
  const kg = roundTo(unit === 'lb' ? parsed * KG_PER_LB : parsed, 2);
  const { min, max } = LIMITS.leanMassKg;
  if (kg < min || kg > max) {
    return fail(
      unit === 'lb'
        ? `Massa magra: inserisci un valore tra ${roundTo(min / KG_PER_LB, 0)} e ${roundTo(max / KG_PER_LB, 0)} lb.`
        : `Massa magra: inserisci un valore tra ${min} e ${max} kg.`,
    );
  }
  if (
    weightKg !== null &&
    weightKg !== undefined &&
    Number.isFinite(weightKg) &&
    kg > weightKg
  ) {
    return fail('Massa magra: non può superare il peso corporeo.');
  }
  return succeed(kg);
}

/** Percentuale massa grassa (3–60 %). */
export function validateBodyFatPct(
  raw: NumericInput,
  label = 'Massa grassa',
): ValidationResult<number> {
  return validateRange(raw, {
    label,
    ...LIMITS.bodyFatPct,
    unit: '%',
    integer: false,
  });
}

/** Percentuale massa grassa opzionale (vuoto -> null, altrimenti 3–60 %). */
export function validateOptionalBodyFatPct(
  raw: NumericInput,
  label = 'Massa grassa',
): ValidationResult<number | null> {
  if (isEmpty(raw)) {
    return succeed(null);
  }
  const result = validateBodyFatPct(raw, label);
  if (!result.ok) {
    return result;
  }
  return succeed(roundTo(result.value, 1));
}

/** Circonferenza corporea (15–200 cm, input in `unit`, output in cm canonici). */
export function validateCircumferenceCm(
  raw: NumericInput,
  label = 'Circonferenza',
  unit: 'cm' | 'in' = 'cm',
): ValidationResult<number> {
  if (unit === 'cm') {
    return validateRange(raw, {
      label,
      ...LIMITS.circumferenceCm,
      unit: 'cm',
      integer: false,
    });
  }

  if (isEmpty(raw)) {
    return fail(`${label}: inserisci un valore.`);
  }
  const parsed = parseNumericInput(raw);
  if (parsed === null) {
    return fail(`${label}: valore non valido.`);
  }
  if (parsed < 0 || (typeof raw === 'string' && raw.trim().startsWith('-'))) {
    return fail(`${label}: il valore non può essere negativo.`);
  }
  const cm = roundTo(parsed * CM_PER_INCH, 1);
  const { min, max } = LIMITS.circumferenceCm;
  if (cm < min || cm > max) {
    const minIn = String(roundTo(min / CM_PER_INCH, 1)).replace('.', ',');
    const maxIn = String(roundTo(max / CM_PER_INCH, 1)).replace('.', ',');
    return fail(`${label}: inserisci un valore tra ${minIn} e ${maxIn} in.`);
  }
  return succeed(cm);
}

/** Circonferenza corporea opzionale (vuoto -> null, altrimenti 15–200 cm canonici). */
export function validateOptionalCircumferenceCm(
  raw: NumericInput,
  label = 'Circonferenza',
  unit: 'cm' | 'in' = 'cm',
): ValidationResult<number | null> {
  if (isEmpty(raw)) {
    return succeed(null);
  }
  const result = validateCircumferenceCm(raw, label, unit);
  if (!result.ok) {
    return result;
  }
  return succeed(roundTo(result.value, 1));
}

export interface LoadValidationContext {
  readonly trackingMode: TrackingMode;
  /** Peso corporeo utente (kg), se registrato. */
  readonly userBodyWeightKg?: number | null;
}

/**
 * Carico in kg.
 * - strength / dumbbell: 0–1000 kg.
 * - bodyweight / timed: zavorra max 300 kg; assistenza non oltre
 *   `-(peso corporeo)` (o -150 kg se non registrato), così il peso effettivo
 *   non diventa mai negativo.
 * - cardio: il carico non si applica (usa `validateIntensity`).
 */
export function validateLoadKg(
  raw: NumericInput,
  context: LoadValidationContext,
): ValidationResult<number> {
  const { trackingMode, userBodyWeightKg } = context;

  if (trackingMode === 'cardio') {
    return fail('Carico: non applicabile agli esercizi cardio.');
  }

  if (trackingMode === 'strength' || trackingMode === 'dumbbell') {
    return validateRange(raw, {
      label: 'Carico',
      min: LIMITS.loadKg.min,
      max: LIMITS.loadKg.max,
      unit: 'kg',
      integer: false,
    });
  }

  const bodyWeight =
    typeof userBodyWeightKg === 'number' &&
    Number.isFinite(userBodyWeightKg) &&
    userBodyWeightKg > 0
      ? userBodyWeightKg
      : null;
  const maxAssistKg = bodyWeight ?? LIMITS.bodyweightAssistFallbackKg;

  const result = validateRange(raw, {
    label: 'Carico aggiunto',
    min: -maxAssistKg,
    max: LIMITS.bodyweightAddedKg.max,
    unit: 'kg',
    integer: false,
    allowNegative: true,
  });
  if (!result.ok) {
    if (/tra -?[\d.]+ e/.test(result.error)) {
      return fail(
        `Carico: assistenza massima ${roundTo(maxAssistKg, 1)} kg (peso effettivo non negativo), zavorra massima ${LIMITS.bodyweightAddedKg.max} kg.`,
      );
    }
    return result;
  }
  return result;
}

export function validateReps(raw: NumericInput): ValidationResult<number> {
  return validateRange(raw, {
    label: 'Ripetizioni',
    ...LIMITS.reps,
    integer: true,
  });
}

export function validateDurationSec(raw: NumericInput): ValidationResult<number> {
  return validateRange(raw, {
    label: 'Durata',
    ...LIMITS.durationSec,
    unit: 's',
    integer: true,
  });
}

export function validateDistanceM(raw: NumericInput): ValidationResult<number> {
  return validateRange(raw, {
    label: 'Distanza',
    ...LIMITS.distanceM,
    unit: 'm',
    integer: false,
  });
}

export function validateIntensity(raw: NumericInput): ValidationResult<number> {
  return validateRange(raw, {
    label: 'Intensità',
    ...LIMITS.intensity,
    integer: false,
  });
}

export function validateRestSec(raw: NumericInput): ValidationResult<number> {
  return validateRange(raw, {
    label: 'Recupero',
    ...LIMITS.restSec,
    unit: 's',
    integer: true,
  });
}

export function validateMyoRepRestSec(
  raw: NumericInput,
): ValidationResult<number> {
  return validateRange(raw, {
    label: 'Micro-recupero Myo-reps',
    ...LIMITS.myoRepRestSec,
    unit: 's',
    integer: true,
  });
}

export function validateRir(raw: NumericInput): ValidationResult<number> {
  return validateRange(raw, {
    label: 'RIR',
    ...LIMITS.rir,
    integer: true,
  });
}

export interface SanitizeDecimalOptions {
  readonly allowNegative?: boolean;
  readonly maxDecimals?: number;
}

/**
 * Sanifica un input intero mantenendo solo cifre e rimuovendo gli zeri
 * iniziali superflui (`"050"` -> `"50"`, `"00"` -> `"0"`, `"012"` -> `"12"`).
 */
export function sanitizeIntegerInput(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length === 0) {
    return '';
  }
  return digits.replace(/^0+(?=\d)/, '');
}

/**
 * Sanifica un input decimale mantenendo cifre, un solo separatore decimale
 * (`,` o `.`) e un solo `-` iniziale se `allowNegative` è attivo.
 * Rimuove sempre gli zeri iniziali superflui preservando gli zeri legittimi
 * prima della virgola/punto (`"0,5"`, `"0.25"`, `"-0,5"`, `"0"`).
 */
export function sanitizeDecimalInput(
  raw: string,
  options?: SanitizeDecimalOptions,
): string {
  const allowNegative = options?.allowNegative === true;
  const trimmedStart = raw.trimStart();
  const negative = allowNegative && trimmedStart.startsWith('-');
  let cleaned = raw.replace(/[^0-9.,]/g, '');

  const firstSep = cleaned.search(/[.,]/);
  if (firstSep >= 0) {
    const rawInt = cleaned.slice(0, firstSep);
    const sep = cleaned[firstSep];
    let rawFrac = cleaned.slice(firstSep + 1).replace(/[.,]/g, '');
    const normalizedInt =
      rawInt.length > 0 ? rawInt.replace(/^0+(?=\d)/, '') : '';

    if (options?.maxDecimals !== undefined) {
      const maxDecimals = Math.max(0, Math.floor(options.maxDecimals));
      if (maxDecimals === 0) {
        cleaned = normalizedInt;
      } else {
        rawFrac = rawFrac.slice(0, maxDecimals);
        cleaned = `${normalizedInt}${sep}${rawFrac}`;
      }
    } else {
      cleaned = `${normalizedInt}${sep}${rawFrac}`;
    }
  } else if (cleaned.length > 0) {
    cleaned = cleaned.replace(/^0+(?=\d)/, '');
  }

  return negative ? `-${cleaned}` : cleaned;
}

/**
 * Filtra il testo digitato in un campo numerico mantenendo solo caratteri
 * ammessi (cifre, un solo separatore decimale, `-` iniziale se consentito)
 * e rimuovendo zeri iniziali non validi.
 */
export function sanitizeNumericText(
  raw: string,
  options: {
    readonly decimal: boolean;
    readonly allowNegative?: boolean;
    readonly maxDecimals?: number;
  },
): string {
  if (options.decimal) {
    return sanitizeDecimalInput(raw, {
      allowNegative: options.allowNegative,
      maxDecimals: options.maxDecimals,
    });
  }
  return sanitizeIntegerInput(raw);
}

// ---------------------------------------------------------------------------
// Propagazione istantanea KG e RIP alle serie sottostanti
// ---------------------------------------------------------------------------

export interface WeightCascadeCandidateSet {
  readonly id: string;
  readonly setOrder: number;
  readonly setType: SetType;
  readonly isCompleted?: boolean;
}

const WORKING_SET_CASCADE_TYPES: ReadonlySet<SetType> = new Set([
  'N',
  'M',
  'F',
]);

/**
 * Restituisce `true` se il draft numerico del carico rappresenta uno stato
 * intermedio di digitazione (segno isolato o separatore decimale finale,
 * es. `"-"`, `"+"`, `"60,"`, `"60."`, `","`) che non va ancora propagato o
 * considerato errore mentre l'utente sta scrivendo.
 */
export function isIncompleteWeightDraft(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (
    trimmed === '+' ||
    trimmed === '-' ||
    trimmed === '.' ||
    trimmed === ',' ||
    trimmed === '+.' ||
    trimmed === '+,' ||
    trimmed === '-.' ||
    trimmed === '-,'
  ) {
    return true;
  }
  return trimmed.endsWith(',') || trimmed.endsWith('.');
}

/**
 * Restituisce `true` se il draft di un range ripetizioni nell'editor scheda
 * è in uno stato intermedio (es. `"8-"` o `"8–"` mentre l'utente sta ancora
 * digitando il limite superiore).
 */
export function isIncompleteRepsRangeDraft(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return trimmed.endsWith('-') || trimmed.endsWith('–') || trimmed.endsWith('—');
}

/**
 * Restituisce gli ID delle serie sottostanti dello stesso esercizio che devono
 * ricevere la propagazione istantanea di `KG` o `RIP` (valore o svuotamento `null`):
 * - Propaga solo se la serie sorgente è una serie di lavoro (`N`, `M`, `F`).
 * - Se la serie sorgente è `W` o `D`, non propaga nulla.
 * - Include TUTTE le serie sottostanti (`setOrder > source.setOrder`), non completate
 *   (`isCompleted !== true`) e di tipo lavoro (`N`, `M`, `F`), saltando solo `W`, `D`
 *   e le serie già spuntate/completate. Non salta mai serie già valorizzate o
 *   modificate in precedenza.
 */
export function selectWeightCascadeTargetSetIds<
  T extends WeightCascadeCandidateSet,
>(
  sets: readonly T[],
  sourceSetId: string,
): string[] {
  const source = sets.find((s) => s.id === sourceSetId);
  if (!source || !WORKING_SET_CASCADE_TYPES.has(source.setType)) {
    return [];
  }

  return sets
    .filter(
      (candidate) =>
        candidate.id !== source.id &&
        candidate.setOrder > source.setOrder &&
        candidate.isCompleted !== true &&
        WORKING_SET_CASCADE_TYPES.has(candidate.setType),
    )
    .map((candidate) => candidate.id);
}

/** Alias semantico per selezionare le serie target di propagazione KG/RIP. */
export const selectSetCascadeTargetSetIds = selectWeightCascadeTargetSetIds;

export interface WeightPropagatableSet extends WeightCascadeCandidateSet {
  readonly weightKg: number | null;
}

export interface PropagateWeightResult<T extends WeightPropagatableSet> {
  readonly sets: T[];
  readonly cascadedSetIds: string[];
}

/**
 * Propaga in modo puro e immutabile una modifica del carico (`number` oppure `null`
 * per cancellamento/svuotamento) dalla serie `sourceSetId` a tutte le serie sottostanti
 * eleggibili (`> source.setOrder`, non completate, di tipo lavoro `N`/`M`/`F`),
 * sovrascrivendo sempre eventuali valori precedenti sulle serie sottostanti.
 */
export function propagateWeightToFollowingSets<
  T extends WeightPropagatableSet,
>(
  sets: readonly T[],
  sourceSetId: string,
  nextWeightKg: number | null,
): PropagateWeightResult<T> {
  const sourceExists = sets.some((s) => s.id === sourceSetId);
  if (!sourceExists) {
    return {
      sets: [...sets],
      cascadedSetIds: [],
    };
  }

  const normalizedWeight =
    nextWeightKg !== null && Number.isFinite(nextWeightKg)
      ? nextWeightKg
      : null;

  const cascadedSetIds = selectSetCascadeTargetSetIds(sets, sourceSetId);
  const targetSetIdLookup = new Set<string>([sourceSetId, ...cascadedSetIds]);

  const nextSets = sets.map((s) =>
    targetSetIdLookup.has(s.id) ? { ...s, weightKg: normalizedWeight } : s,
  );

  return {
    sets: nextSets,
    cascadedSetIds,
  };
}

export interface RepsPropagatableSet extends WeightCascadeCandidateSet {
  readonly reps: number | null;
  readonly repsMax?: number | null;
}

export interface PropagateRepsResult<T extends RepsPropagatableSet> {
  readonly sets: T[];
  readonly cascadedSetIds: string[];
}

/**
 * Propaga in modo puro e immutabile una modifica delle ripetizioni (`reps`, e
 * opzionalmente `repsMax` per i range in editor scheda, oppure `null` per svuotamento)
 * dalla serie `sourceSetId` a tutte le serie sottostanti eleggibili
 * (`> source.setOrder`, non completate, di tipo lavoro `N`/`M`/`F`),
 * sovrascrivendo sempre eventuali valori precedenti sulle serie sottostanti.
 */
export function propagateRepsToFollowingSets<T extends RepsPropagatableSet>(
  sets: readonly T[],
  sourceSetId: string,
  nextReps: number | null,
  nextRepsMax?: number | null,
): PropagateRepsResult<T> {
  const sourceExists = sets.some((s) => s.id === sourceSetId);
  if (!sourceExists) {
    return {
      sets: [...sets],
      cascadedSetIds: [],
    };
  }

  const normalizedReps =
    nextReps !== null && Number.isFinite(nextReps) ? Math.trunc(nextReps) : null;
  const includeRepsMax = nextRepsMax !== undefined;
  const normalizedRepsMax =
    includeRepsMax && nextRepsMax !== null && Number.isFinite(nextRepsMax)
      ? Math.trunc(nextRepsMax)
      : null;

  const cascadedSetIds = selectSetCascadeTargetSetIds(sets, sourceSetId);
  const targetSetIdLookup = new Set<string>([sourceSetId, ...cascadedSetIds]);

  const nextSets = sets.map((s) => {
    if (!targetSetIdLookup.has(s.id)) {
      return s;
    }
    return includeRepsMax
      ? { ...s, reps: normalizedReps, repsMax: normalizedRepsMax }
      : { ...s, reps: normalizedReps };
  });

  return {
    sets: nextSets,
    cascadedSetIds,
  };
}

// ---------------------------------------------------------------------------
// Note multiple per esercizio (max 5 note, retrocompatibile)
// ---------------------------------------------------------------------------

function cleanSingleNoteForStorage(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, MAX_EXERCISE_NOTE_LENGTH);
}

/**
 * Converte il valore persistito nel campo `notes` di `session_exercises`
 * in un array normalizzato di al massimo `MAX_EXERCISE_NOTES` (5) stringhe.
 * Retrocompatibile con vecchie note salvate come stringa singola semplice.
 */
export function parseExerciseNotes(raw: string | null | undefined): string[] {
  if (raw === null || raw === undefined) {
    return [];
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return [];
  }

  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const result: string[] = [];
        for (const entry of parsed) {
          if (typeof entry !== 'string') {
            continue;
          }
          const cleaned = cleanSingleNoteForStorage(entry);
          if (cleaned.length > 0) {
            result.push(cleaned);
            if (result.length >= MAX_EXERCISE_NOTES) {
              break;
            }
          }
        }
        return result;
      }
    } catch {
      // Fallback: vecchia nota testuale semplice che iniziava con '['
    }
  }

  const single = cleanSingleNoteForStorage(trimmed);
  return single.length > 0 ? [single] : [];
}

/**
 * Serializza un array di note esercizio (fino a 5 stringhe non vuote)
 * in formato JSON array compatibile con la colonna `notes`.
 * Restituisce `null` se non sono presenti note valide.
 */
export function serializeExerciseNotes(
  notes: readonly string[],
): string | null {
  const cleaned: string[] = [];
  for (const entry of notes) {
    if (typeof entry !== 'string') {
      continue;
    }
    const normalized = cleanSingleNoteForStorage(entry);
    if (normalized.length > 0) {
      cleaned.push(normalized);
      if (cleaned.length >= MAX_EXERCISE_NOTES) {
        break;
      }
    }
  }
  if (cleaned.length === 0) {
    return null;
  }
  return JSON.stringify(cleaned);
}

/**
 * Normalizza qualsiasi input note (array, JSON array o stringa legacy)
 * per la persistenza sicura nella colonna `session_exercises.notes`.
 */
export function normalizeExerciseNotesForStorage(
  notes: string | readonly string[] | null | undefined,
): string | null {
  if (notes === null || notes === undefined) {
    return null;
  }
  if (Array.isArray(notes)) {
    return serializeExerciseNotes(notes);
  }
  return serializeExerciseNotes(parseExerciseNotes(notes as string));
}

// ---------------------------------------------------------------------------
// Esercizi personalizzati
// ---------------------------------------------------------------------------

const EQUIPMENT_BY_TRACKING_MODE: Record<TrackingMode, readonly EquipmentKey[]> = {
  strength: [
    'barbell',
    'ez_special_bar',
    'machine',
    'smith_machine',
    'cable',
    'kettlebell',
    'resistance_band',
    'other',
  ],
  dumbbell: ['dumbbell', 'kettlebell'],
  bodyweight: [
    'bodyweight',
    'suspension',
    'machine',
    'cable',
    'resistance_band',
    'other',
  ],
  timed: [
    'bodyweight',
    'suspension',
    'machine',
    'cable',
    'resistance_band',
    'other',
  ],
  cardio: ['cardio_machine', 'machine', 'bodyweight', 'other'],
};

export function getCompatibleEquipment(
  trackingMode: TrackingMode,
): readonly EquipmentKey[] {
  return EQUIPMENT_BY_TRACKING_MODE[trackingMode];
}

export function isTrackingEquipmentCompatible(
  trackingMode: TrackingMode,
  equipment: EquipmentKey,
): boolean {
  return EQUIPMENT_BY_TRACKING_MODE[trackingMode].includes(equipment);
}

export function getCompatibleTrackingModes(
  equipment: EquipmentKey,
): readonly TrackingMode[] {
  return (Object.keys(EQUIPMENT_BY_TRACKING_MODE) as TrackingMode[]).filter(
    (mode) => EQUIPMENT_BY_TRACKING_MODE[mode].includes(equipment),
  );
}

/** Rimuove dai secondari il muscolo primario e i duplicati. */
export function sanitizeSecondaryMuscles(
  primary: readonly MuscleKey[] | MuscleKey | null,
  secondary: readonly MuscleKey[],
): MuscleKey[] {
  const primarySet = new Set<MuscleKey>(
    primary === null ? [] : Array.isArray(primary) ? primary : [primary as MuscleKey],
  );
  const seen = new Set<MuscleKey>();
  const result: MuscleKey[] = [];
  for (const muscle of secondary) {
    if (!primarySet.has(muscle) && !seen.has(muscle)) {
      seen.add(muscle);
      result.push(muscle);
    }
  }
  return result;
}

export interface CustomExerciseValidationInput {
  readonly name: string;
  readonly trackingMode: TrackingMode;
  readonly equipment: EquipmentKey;
  readonly primaryMuscles: readonly MuscleKey[];
  readonly secondaryMuscles: readonly MuscleKey[];
}

export type CustomExerciseValidation =
  | {
      readonly ok: true;
      readonly value: {
        readonly name: string;
        readonly primaryMuscles: readonly MuscleKey[];
        readonly secondaryMuscles: readonly MuscleKey[];
      };
    }
  | { readonly ok: false; readonly errors: readonly string[]; readonly error: string };

export function sanitizeExerciseName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function validateCustomExercise(
  input: CustomExerciseValidationInput,
): CustomExerciseValidation {
  const errors: string[] = [];
  const name = sanitizeExerciseName(input.name);

  if (name.length < LIMITS.exerciseName.min) {
    errors.push(
      `Il nome deve contenere almeno ${LIMITS.exerciseName.min} caratteri.`,
    );
  } else if (name.length > LIMITS.exerciseName.max) {
    errors.push(`Il nome può contenere al massimo ${LIMITS.exerciseName.max} caratteri.`);
  }

  if (input.primaryMuscles.length < 1) {
    errors.push('Seleziona almeno un muscolo primario.');
  }

  const primarySet = new Set(input.primaryMuscles);
  if (input.secondaryMuscles.some((muscle) => primarySet.has(muscle))) {
    errors.push('Un muscolo non può essere sia primario sia secondario.');
  }

  if (!isTrackingEquipmentCompatible(input.trackingMode, input.equipment)) {
    errors.push(
      'Attrezzatura non compatibile con il modello di tracciamento selezionato.',
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors, error: errors[0] };
  }

  return {
    ok: true,
    value: {
      name,
      primaryMuscles: Array.from(primarySet),
      secondaryMuscles: sanitizeSecondaryMuscles(
        input.primaryMuscles,
        input.secondaryMuscles,
      ),
    },
  };
}
