export type MesocycleStatus = 'active' | 'completed' | 'archived';

export interface Mesocycle {
  readonly id: string;
  readonly name: string;
  readonly start_date: string; // YYYY-MM-DD (local calendar date)
  readonly planned_weeks: number; // integer 4..8
  readonly include_deload: boolean;
  readonly starting_rir: number; // integer 1..4
  readonly ending_rir: number; // integer 0..3, always <= starting_rir
  readonly status: MesocycleStatus;
  readonly notes: string | null;
  readonly created_at: number;
  readonly completed_at: number | null;
}

export interface MesocycleWeekPlan {
  readonly weekNumber: number;
  readonly isDeload: boolean;
  readonly targetRir: number | null;
  readonly loadModifier: number;
  readonly setDelta: number;
}

export interface MesocycleWeekState {
  readonly currentWeek: number;
  readonly plannedWeeks: number;
  readonly isOverdue: boolean;
  readonly isDeloadWeek: boolean;
  readonly targetRir: number | null;
  readonly loadModifier: number;
  readonly setDelta: number;
  readonly progressRatio: number;
  readonly daysRemainingInWeek: number;
  readonly daysRemainingTotal: number;
  readonly elapsedDays: number;
  readonly currentPlan: MesocycleWeekPlan;
  readonly schedule: readonly MesocycleWeekPlan[];
}

export interface MesocycleInput {
  readonly name: string;
  readonly start_date: string;
  readonly planned_weeks: number;
  readonly include_deload?: boolean;
  readonly starting_rir?: number;
  readonly ending_rir?: number;
  readonly notes?: string | null;
}

export interface ValidatedMesocycleInput {
  readonly name: string;
  readonly start_date: string;
  readonly planned_weeks: number;
  readonly include_deload: boolean;
  readonly starting_rir: number;
  readonly ending_rir: number;
  readonly notes: string | null;
}

export type MesocycleValidationField =
  | 'name'
  | 'start_date'
  | 'planned_weeks'
  | 'rir';

export type MesocycleValidationResult =
  | {
      readonly ok: true;
      readonly value: ValidatedMesocycleInput;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly field: MesocycleValidationField;
    };

export interface MesocycleRirCurvePreset {
  readonly id: string;
  readonly label: string;
  readonly startingRir: number;
  readonly endingRir: number;
}

export const MESOCYCLE_MIN_WEEKS = 4;
export const MESOCYCLE_MAX_WEEKS = 8;
export const MESOCYCLE_DURATION_OPTIONS = [4, 5, 6, 7, 8] as const;

export const MESOCYCLE_MIN_STARTING_RIR = 1;
export const MESOCYCLE_MAX_STARTING_RIR = 4;
export const MESOCYCLE_MIN_ENDING_RIR = 0;
export const MESOCYCLE_MAX_ENDING_RIR = 3;

export const MESOCYCLE_DEFAULT_PLANNED_WEEKS = 5;
export const MESOCYCLE_DEFAULT_INCLUDE_DELOAD = true;
export const MESOCYCLE_DEFAULT_STARTING_RIR = 3;
export const MESOCYCLE_DEFAULT_ENDING_RIR = 0;

export const MESOCYCLE_DELOAD_LOAD_MODIFIER = 0.85;
export const MESOCYCLE_ACCUMULATION_LOAD_MODIFIER = 1.0;
export const MESOCYCLE_DELOAD_SET_DELTA = -1;
export const MESOCYCLE_ACCUMULATION_SET_DELTA = 0;

export const MESOCYCLE_MAX_NAME_LENGTH = 80;
export const MESOCYCLE_MAX_NOTES_LENGTH = 300;

export const MESOCYCLE_RIR_CURVE_PRESETS: readonly MesocycleRirCurvePreset[] = [
  { id: '3-0', label: '3 → 0', startingRir: 3, endingRir: 0 },
  { id: '2-0', label: '2 → 0', startingRir: 2, endingRir: 0 },
  { id: '3-1', label: '3 → 1', startingRir: 3, endingRir: 1 },
  { id: '2-1', label: '2 → 1', startingRir: 2, endingRir: 1 },
] as const;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function parseIsoDateParts(
  value: string,
): { readonly year: number; readonly month: number; readonly day: number } | null {
  const match = ISO_DATE_PATTERN.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Validates that a string is a real YYYY-MM-DD calendar date.
 */
export function isValidIsoDateString(value: string): boolean {
  return parseIsoDateParts(value) !== null;
}

/**
 * Formats a Date into a local YYYY-MM-DD string.
 */
export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a YYYY-MM-DD calendar date by `deltaDays` without DST drift.
 */
export function shiftIsoDateByDays(isoDate: string, deltaDays: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return isoDate;
  }
  const utcMs =
    Date.UTC(parts.year, parts.month - 1, parts.day) +
    Math.trunc(deltaDays) * MS_PER_DAY;
  const shifted = new Date(utcMs);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes exact local calendar days elapsed from `startIsoDate` to `referenceDate`.
 * Immune to Daylight Saving Time transitions.
 */
export function diffCalendarDays(
  startIsoDate: string,
  referenceDate: Date | string = new Date(),
): number {
  const startParts = parseIsoDateParts(startIsoDate);
  if (!startParts) {
    return 0;
  }

  let refYear: number;
  let refMonth: number;
  let refDay: number;

  if (typeof referenceDate === 'string') {
    const refParts = parseIsoDateParts(referenceDate);
    if (!refParts) {
      return 0;
    }
    refYear = refParts.year;
    refMonth = refParts.month;
    refDay = refParts.day;
  } else {
    refYear = referenceDate.getFullYear();
    refMonth = referenceDate.getMonth() + 1;
    refDay = referenceDate.getDate();
  }

  const startUtc = Date.UTC(
    startParts.year,
    startParts.month - 1,
    startParts.day,
  );
  const refUtc = Date.UTC(refYear, refMonth - 1, refDay);
  return Math.round((refUtc - startUtc) / MS_PER_DAY);
}

/**
 * Formats YYYY-MM-DD as compact DD/MM/YY for UI display.
 */
export function formatIsoDateShort(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return isoDate;
  }
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month).padStart(2, '0');
  const yy = String(parts.year).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export type MesocycleScheduleSource = Pick<
  Mesocycle,
  'planned_weeks' | 'include_deload' | 'starting_rir' | 'ending_rir'
>;

/**
 * Generates the ordered week-by-week schedule (1..planned_weeks) with linear
 * rounded RIR progression across accumulation weeks and an optional final deload week.
 */
export function buildMesocycleSchedule(
  mesocycle: MesocycleScheduleSource,
): MesocycleWeekPlan[] {
  const plannedWeeks = Math.max(
    1,
    Math.min(MESOCYCLE_MAX_WEEKS, Math.round(mesocycle.planned_weeks)),
  );
  const includeDeload = Boolean(mesocycle.include_deload);
  const startingRir = Math.round(mesocycle.starting_rir);
  const endingRir = Math.min(startingRir, Math.round(mesocycle.ending_rir));

  const accumulationWeeks = includeDeload
    ? Math.max(0, plannedWeeks - 1)
    : plannedWeeks;

  const schedule: MesocycleWeekPlan[] = [];

  for (let weekNumber = 1; weekNumber <= plannedWeeks; weekNumber += 1) {
    const isDeload = includeDeload && weekNumber === plannedWeeks;

    if (isDeload) {
      schedule.push({
        weekNumber,
        isDeload: true,
        targetRir: null,
        loadModifier: MESOCYCLE_DELOAD_LOAD_MODIFIER,
        setDelta: MESOCYCLE_DELOAD_SET_DELTA,
      });
      continue;
    }

    let targetRir: number;
    if (accumulationWeeks <= 1) {
      targetRir = startingRir;
    } else {
      const progress = (weekNumber - 1) / (accumulationWeeks - 1);
      targetRir = Math.round(
        startingRir - (startingRir - endingRir) * progress,
      );
    }

    schedule.push({
      weekNumber,
      isDeload: false,
      targetRir,
      loadModifier: MESOCYCLE_ACCUMULATION_LOAD_MODIFIER,
      setDelta: MESOCYCLE_ACCUMULATION_SET_DELTA,
    });
  }

  return schedule;
}

export type MesocycleStateSource = Pick<
  Mesocycle,
  | 'start_date'
  | 'planned_weeks'
  | 'include_deload'
  | 'starting_rir'
  | 'ending_rir'
>;

/**
 * Resolves the active week state for a mesocycle on a given local reference date.
 */
export function resolveMesocycleWeekState(
  mesocycle: MesocycleStateSource,
  referenceDate: Date | string = new Date(),
): MesocycleWeekState {
  const schedule = buildMesocycleSchedule(mesocycle);
  const plannedWeeks = schedule.length;
  const totalDays = plannedWeeks * 7;
  const elapsedDays = diffCalendarDays(mesocycle.start_date, referenceDate);

  const isOverdue = elapsedDays >= totalDays;
  const clampedElapsed = Math.max(0, Math.min(elapsedDays, totalDays));

  let currentWeek: number;
  if (elapsedDays < 0) {
    currentWeek = 1;
  } else if (isOverdue) {
    currentWeek = plannedWeeks;
  } else {
    currentWeek = Math.floor(elapsedDays / 7) + 1;
  }

  const currentPlan = schedule[currentWeek - 1] ?? schedule[0];
  const daysRemainingTotal = isOverdue
    ? 0
    : elapsedDays < 0
      ? totalDays
      : Math.max(0, totalDays - elapsedDays);

  const daysRemainingInWeek = isOverdue
    ? 0
    : elapsedDays < 0
      ? 7
      : 7 - (elapsedDays % 7);

  const progressRatio =
    totalDays > 0
      ? Math.max(0, Math.min(1, clampedElapsed / totalDays))
      : 0;

  return {
    currentWeek,
    plannedWeeks,
    isOverdue,
    isDeloadWeek: currentPlan.isDeload,
    targetRir: currentPlan.targetRir,
    loadModifier: currentPlan.loadModifier,
    setDelta: currentPlan.setDelta,
    progressRatio,
    daysRemainingInWeek,
    daysRemainingTotal,
    elapsedDays,
    currentPlan,
    schedule,
  };
}

/**
 * Validates user input for creating or updating a mesocycle.
 */
export function validateMesocycleInput(
  input: MesocycleInput,
): MesocycleValidationResult {
  const trimmedName = typeof input.name === 'string' ? input.name.trim() : '';
  if (trimmedName.length === 0) {
    return {
      ok: false,
      field: 'name',
      error: 'Inserisci un nome per il mesociclo.',
    };
  }
  if (trimmedName.length > MESOCYCLE_MAX_NAME_LENGTH) {
    return {
      ok: false,
      field: 'name',
      error: `Il nome può contenere al massimo ${MESOCYCLE_MAX_NAME_LENGTH} caratteri.`,
    };
  }

  const trimmedDate =
    typeof input.start_date === 'string' ? input.start_date.trim() : '';
  if (!isValidIsoDateString(trimmedDate)) {
    return {
      ok: false,
      field: 'start_date',
      error: 'Inserisci una data di inizio valida (YYYY-MM-DD).',
    };
  }

  const plannedWeeks = input.planned_weeks;
  if (
    typeof plannedWeeks !== 'number' ||
    !Number.isInteger(plannedWeeks) ||
    plannedWeeks < MESOCYCLE_MIN_WEEKS ||
    plannedWeeks > MESOCYCLE_MAX_WEEKS
  ) {
    return {
      ok: false,
      field: 'planned_weeks',
      error: `La durata deve essere compresa tra ${MESOCYCLE_MIN_WEEKS} e ${MESOCYCLE_MAX_WEEKS} settimane.`,
    };
  }

  const includeDeload =
    input.include_deload ?? MESOCYCLE_DEFAULT_INCLUDE_DELOAD;
  const startingRir = input.starting_rir ?? MESOCYCLE_DEFAULT_STARTING_RIR;
  const endingRir = input.ending_rir ?? MESOCYCLE_DEFAULT_ENDING_RIR;

  if (
    typeof startingRir !== 'number' ||
    !Number.isInteger(startingRir) ||
    startingRir < MESOCYCLE_MIN_STARTING_RIR ||
    startingRir > MESOCYCLE_MAX_STARTING_RIR
  ) {
    return {
      ok: false,
      field: 'rir',
      error: `Il RIR iniziale deve essere un intero tra ${MESOCYCLE_MIN_STARTING_RIR} e ${MESOCYCLE_MAX_STARTING_RIR}.`,
    };
  }

  if (
    typeof endingRir !== 'number' ||
    !Number.isInteger(endingRir) ||
    endingRir < MESOCYCLE_MIN_ENDING_RIR ||
    endingRir > MESOCYCLE_MAX_ENDING_RIR
  ) {
    return {
      ok: false,
      field: 'rir',
      error: `Il RIR finale deve essere un intero tra ${MESOCYCLE_MIN_ENDING_RIR} e ${MESOCYCLE_MAX_ENDING_RIR}.`,
    };
  }

  if (startingRir < endingRir) {
    return {
      ok: false,
      field: 'rir',
      error: 'Il RIR iniziale deve essere maggiore o uguale al RIR finale.',
    };
  }

  const normalizedNotes =
    typeof input.notes === 'string' && input.notes.trim().length > 0
      ? input.notes.trim().slice(0, MESOCYCLE_MAX_NOTES_LENGTH)
      : null;

  return {
    ok: true,
    value: {
      name: trimmedName,
      start_date: trimmedDate,
      planned_weeks: plannedWeeks,
      include_deload: Boolean(includeDeload),
      starting_rir: startingRir,
      ending_rir: endingRir,
      notes: normalizedNotes,
    },
  };
}

export interface EarlyDeloadPatch {
  readonly start_date: string;
  readonly planned_weeks: number;
  readonly include_deload: boolean;
}

/**
 * Pure helper computing the schedule update to enter deload early (on the current
 * week) or extend a finished non-deload mesocycle with a final deload week while
 * keeping `planned_weeks` inside the valid 4..8 range.
 */
export function computeEarlyDeloadUpdate(
  mesocycle: MesocycleStateSource,
  referenceDate: Date | string = new Date(),
): EarlyDeloadPatch {
  const state = resolveMesocycleWeekState(mesocycle, referenceDate);

  // Already in a live deload week -> no change needed
  if (state.isDeloadWeek && !state.isOverdue) {
    return {
      start_date: mesocycle.start_date,
      planned_weeks: mesocycle.planned_weeks,
      include_deload: true,
    };
  }

  // Completed non-deload block -> extend with 1 deload week if within 8w cap
  if (
    state.isOverdue &&
    !mesocycle.include_deload &&
    mesocycle.planned_weeks < MESOCYCLE_MAX_WEEKS
  ) {
    return {
      start_date: mesocycle.start_date,
      planned_weeks: mesocycle.planned_weeks + 1,
      include_deload: true,
    };
  }

  // Week 4..8: shorten/mark the current week directly as the final deload week
  if (state.currentWeek >= MESOCYCLE_MIN_WEEKS) {
    return {
      start_date: mesocycle.start_date,
      planned_weeks: Math.min(MESOCYCLE_MAX_WEEKS, state.currentWeek),
      include_deload: true,
    };
  }

  // Week 1..3: keep planned_weeks = 4 (valid 4..8 range) and shift start_date
  // earlier by whole weeks so today lands immediately inside the deload week
  const weeksToShift = MESOCYCLE_MIN_WEEKS - state.currentWeek;
  return {
    start_date: shiftIsoDateByDays(mesocycle.start_date, -weeksToShift * 7),
    planned_weeks: MESOCYCLE_MIN_WEEKS,
    include_deload: true,
  };
}
