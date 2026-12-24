import type { SetType, Side, TrackingMode } from '@/types/domain';

import {
  diffCalendarDays,
  formatLocalDateIso,
  MESOCYCLE_DELOAD_LOAD_MODIFIER,
  MESOCYCLE_DELOAD_SET_DELTA,
  type Mesocycle,
  type MesocycleWeekState,
} from './mesocycle';
import { estimateE1RM } from './prs';
import {
  kgToLb,
  lbToKg,
  resolveExerciseWeightUnit,
  roundClean,
  type WeightUnit,
} from './units';
import {
  getEffectiveLoadKg,
  type DomainDumbbellWeightMode,
  type DomainTrackingMode,
} from './volume';

export type ProgressionHintTone = 'positive' | 'brand' | 'warning' | 'neutral';

export type ProgressionHintAction =
  | 'deload'
  | 'increase_load'
  | 'increase_reps'
  | 'consolidate'
  | 'target_only';

export interface TargetRepRange {
  readonly min: number;
  readonly max: number;
}

export interface ProgressionPreviousSet {
  readonly setType: SetType;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly side?: Side;
  readonly parentSetId?: string | null;
}

export type ProgressionWeekContext = Pick<
  MesocycleWeekState,
  'targetRir' | 'isDeloadWeek' | 'loadModifier'
> & {
  readonly setDelta?: number;
};

export interface ComputeExerciseProgressionHintInput {
  readonly weekState: ProgressionWeekContext;
  readonly unit: WeightUnit;
  readonly targetRepRange?: TargetRepRange | null;
  readonly previousSets: readonly ProgressionPreviousSet[];
  readonly trackingMode?: TrackingMode;
}

export interface ExerciseProgressionHint {
  readonly action: ProgressionHintAction;
  readonly tone: ProgressionHintTone;
  readonly label: string;
  readonly shortLabel: string;
  readonly suggestedWeightKg: number | null;
  readonly suggestedWeightDisplay: string | null;
  readonly targetRir: number | null;
}

export interface MesocycleReportSetInput {
  readonly setType: SetType;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly isCompleted: boolean;
  readonly side?: Side;
  readonly parentSetId?: string | null;
}

export interface MesocycleReportSessionExercise {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly trackingMode: DomainTrackingMode;
  readonly dumbbellWeightMode?: DomainDumbbellWeightMode;
  readonly primaryMuscle?: string;
  readonly weightUnitOverride?: WeightUnit | null;
  readonly isSkipped?: boolean;
  readonly sets: readonly MesocycleReportSetInput[];
}

export interface MesocycleReportSessionInput {
  readonly id: string;
  readonly status?: 'in_progress' | 'completed' | 'discarded';
  readonly startedAtMs: number;
  readonly endedAtMs?: number | null;
  readonly durationSec: number;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly prCount?: number;
  readonly exercises?: readonly MesocycleReportSessionExercise[];
}

export interface MesocycleReportPrEvent {
  readonly id?: string;
  readonly sessionId?: string;
  readonly achievedAtMs: number;
}

export type MesocycleProgressionMetric = 'e1rm' | 'max_load';

export interface MesocycleTopProgression {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly metric: MesocycleProgressionMetric;
  readonly appearancesCount: number;
  readonly unit: WeightUnit;
  readonly startValue: number;
  readonly endValue: number;
  readonly deltaValue: number;
  readonly deltaPct: number;
}

export interface MesocycleReport {
  readonly mesocycleId: string;
  readonly mesocycleName: string;
  readonly status: Mesocycle['status'];
  readonly startDateIso: string;
  readonly endDateIso: string;
  readonly dateRangeLabel: string;
  readonly unit: WeightUnit;
  readonly sessionsCompleted: number;
  readonly expectedSessions: number;
  readonly adherencePct: number;
  readonly workingSetsTotal: number;
  readonly totalVolumeKg: number;
  readonly prCount: number;
  readonly avgDurationMin: number;
  readonly topProgressions: readonly MesocycleTopProgression[];
}

export interface BuildMesocycleReportOptions {
  readonly weeklyWorkoutGoal?: number;
  readonly userBodyWeightKg?: number | null;
  readonly referenceDateMs?: number;
  readonly maxTopProgressions?: number;
}

const KG_INCREMENT_STEP = 2.5;
const LB_INCREMENT_STEP = 5;
const DEFAULT_WEEKLY_WORKOUT_GOAL = 3;
const DEFAULT_MAX_TOP_PROGRESSIONS = 5;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatItalianNumber(value: number, maxDecimals = 1): string {
  const safe = Number.isFinite(value) ? roundClean(value, maxDecimals) : 0;
  return String(safe).replace('.', ',');
}

function roundToUnitStep(
  rawWeightKg: number,
  unit: WeightUnit,
): { readonly displayValue: number; readonly weightKg: number } {
  if (!Number.isFinite(rawWeightKg) || rawWeightKg <= 0) {
    return { displayValue: 0, weightKg: 0 };
  }

  if (unit === 'lb') {
    const rawLb = kgToLb(rawWeightKg, 4);
    const roundedLb = Math.max(
      LB_INCREMENT_STEP,
      Math.round(rawLb / LB_INCREMENT_STEP) * LB_INCREMENT_STEP,
    );
    return {
      displayValue: roundedLb,
      weightKg: lbToKg(roundedLb, 2),
    };
  }

  const roundedKg = Math.max(
    KG_INCREMENT_STEP,
    roundClean(
      Math.round(rawWeightKg / KG_INCREMENT_STEP) * KG_INCREMENT_STEP,
      2,
    ),
  );
  return {
    displayValue: roundedKg,
    weightKg: roundedKg,
  };
}

function formatDayMonthFromIso(isoDate: string): string {
  const match = ISO_DATE_PATTERN.exec(isoDate.trim());
  if (!match) {
    return isoDate;
  }
  return `${match[3]}/${match[2]}`;
}

function parseLocalDayStartMs(isoDate: string): number | null {
  const match = ISO_DATE_PATTERN.exec(isoDate.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

function normalizeRepRange(
  range: TargetRepRange | null | undefined,
): TargetRepRange | null {
  if (!range) {
    return null;
  }
  if (
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.min <= 0 ||
    range.max < range.min
  ) {
    return null;
  }
  return {
    min: Math.round(range.min),
    max: Math.round(range.max),
  };
}

function isWorkingPreviousSet(s: ProgressionPreviousSet): boolean {
  if (s.setType === 'W' || s.setType === 'D' || s.parentSetId != null) {
    return false;
  }
  return s.reps !== null && Number.isFinite(s.reps) && s.reps > 0;
}

/**
 * Computes a deterministic, compact auto-regulation hint for an exercise inside
 * an active mesocycle session. Pure and side-effect-free (no SQLite access).
 */
export function computeExerciseProgressionHint(
  input: ComputeExerciseProgressionHintInput,
): ExerciseProgressionHint {
  const { weekState, unit, previousSets, trackingMode = 'strength' } = input;
  const repRange = normalizeRepRange(input.targetRepRange);
  const targetRir =
    weekState.targetRir !== null && Number.isFinite(weekState.targetRir)
      ? Math.max(0, Math.round(weekState.targetRir))
      : null;

  const isNonResistance = trackingMode === 'cardio' || trackingMode === 'timed';
  const workingSets = isNonResistance
    ? []
    : previousSets.filter(isWorkingPreviousSet);

  const positiveWeightsKg = workingSets
    .map((s) => s.weightKg)
    .filter((w): w is number => w !== null && Number.isFinite(w) && w > 0);
  const topWeightKg =
    positiveWeightsKg.length > 0 ? Math.max(...positiveWeightsKg) : null;

  // 1) Deload Week
  if (weekState.isDeloadWeek) {
    const loadModifier =
      Number.isFinite(weekState.loadModifier) &&
      weekState.loadModifier > 0 &&
      weekState.loadModifier < 1
        ? weekState.loadModifier
        : MESOCYCLE_DELOAD_LOAD_MODIFIER;
    const setDelta =
      weekState.setDelta !== undefined && Number.isFinite(weekState.setDelta)
        ? Math.round(weekState.setDelta)
        : MESOCYCLE_DELOAD_SET_DELTA;
    const setDeltaText = setDelta < 0 ? `${setDelta} serie` : '-1 serie';
    const reductionPct = Math.round((1 - loadModifier) * 100);

    if (topWeightKg !== null) {
      const scaled = roundToUnitStep(topWeightKg * loadModifier, unit);
      const weightDisplay = `${formatItalianNumber(scaled.displayValue, 1)} ${unit}`;
      return {
        action: 'deload',
        tone: 'warning',
        label: `Deload · ~${weightDisplay} · ${setDeltaText}`,
        shortLabel: `Deload: ~${weightDisplay} · ${setDeltaText}`,
        suggestedWeightKg: scaled.weightKg,
        suggestedWeightDisplay: weightDisplay,
        targetRir: null,
      };
    }

    return {
      action: 'deload',
      tone: 'warning',
      label: `Deload · -${reductionPct}% · ${setDeltaText}`,
      shortLabel: `Deload: -${reductionPct}% · ${setDeltaText}`,
      suggestedWeightKg: null,
      suggestedWeightDisplay: null,
      targetRir: null,
    };
  }

  const rirFull = targetRir !== null ? `Target RIR ${targetRir}` : null;
  const rirShort = targetRir !== null ? `RIR ${targetRir}` : null;

  // 2) No previous working sets (or timed/cardio) -> return target RIR only, no invented load
  if (workingSets.length === 0) {
    return {
      action: 'target_only',
      tone: 'neutral',
      label: rirFull ?? 'Accumulo',
      shortLabel: rirShort ? `Obiettivo: ${rirShort}` : 'Accumulo',
      suggestedWeightKg: null,
      suggestedWeightDisplay: null,
      targetRir,
    };
  }

  // 3) Accumulation Week with previous working history
  const setsWithRir = workingSets.filter(
    (s): s is ProgressionPreviousSet & { readonly rir: number } =>
      s.rir !== null && Number.isFinite(s.rir),
  );

  const hasBelowTargetRir =
    targetRir !== null &&
    setsWithRir.some((s) => s.rir < targetRir);
  const hasPrematureFailure =
    targetRir !== null &&
    targetRir > 0 &&
    workingSets.some((s) => s.setType === 'F');

  const stepLabel = unit === 'lb' ? '+5 lb' : '+2,5 kg';
  const stepKg = unit === 'lb' ? lbToKg(LB_INCREMENT_STEP, 2) : KG_INCREMENT_STEP;

  const makeConsolidate = (): ExerciseProgressionHint => ({
    action: 'consolidate',
    tone: 'neutral',
    label: rirFull ? `Consolida carico · ${rirFull}` : 'Consolida carico',
    shortLabel: rirShort ? `Consolida carico · ${rirShort}` : 'Consolida carico',
    suggestedWeightKg: topWeightKg,
    suggestedWeightDisplay:
      topWeightKg !== null
        ? `${formatItalianNumber(unit === 'lb' ? kgToLb(topWeightKg, 1) : topWeightKg, 1)} ${unit}`
        : null,
    targetRir,
  });

  const makeIncreaseLoad = (): ExerciseProgressionHint => {
    const nextWeightKg =
      topWeightKg !== null ? roundClean(topWeightKg + stepKg, 2) : null;
    const nextDisplay =
      nextWeightKg !== null
        ? `${formatItalianNumber(unit === 'lb' ? kgToLb(nextWeightKg, 1) : nextWeightKg, 1)} ${unit}`
        : null;
    return {
      action: 'increase_load',
      tone: 'positive',
      label: rirFull
        ? `Aumenta ${stepLabel} · ${rirFull}`
        : `Aumenta ${stepLabel}`,
      shortLabel: rirShort
        ? `Obiettivo: ${stepLabel} · ${rirShort}`
        : `Obiettivo: ${stepLabel}`,
      suggestedWeightKg: nextWeightKg,
      suggestedWeightDisplay: nextDisplay,
      targetRir,
    };
  };

  const makeIncreaseReps = (): ExerciseProgressionHint => ({
    action: 'increase_reps',
    tone: 'brand',
    label: rirFull ? `Punta a +1 rip · ${rirFull}` : 'Punta a +1 rip',
    shortLabel: rirShort
      ? `Obiettivo: +1 rip · ${rirShort}`
      : 'Obiettivo: +1 rip',
    suggestedWeightKg: topWeightKg,
    suggestedWeightDisplay:
      topWeightKg !== null
        ? `${formatItalianNumber(unit === 'lb' ? kgToLb(topWeightKg, 1) : topWeightKg, 1)} ${unit}`
        : null,
    targetRir,
  });

  if (hasBelowTargetRir || hasPrematureFailure) {
    return makeConsolidate();
  }

  if (repRange) {
    const anyBelowMin = workingSets.some((s) => (s.reps ?? 0) < repRange.min);
    if (anyBelowMin) {
      return makeConsolidate();
    }

    const allAtOrAboveMax = workingSets.every(
      (s) => (s.reps ?? 0) >= repRange.max,
    );
    if (allAtOrAboveMax) {
      return makeIncreaseLoad();
    }

    return makeIncreaseReps();
  }

  // Without an explicit rep range: if RIR was logged with clear surplus (>= targetRir + 1),
  // suggest a load increase; otherwise push for +1 rep within target RIR.
  if (
    targetRir !== null &&
    setsWithRir.length > 0 &&
    setsWithRir.every((s) => s.rir >= targetRir + 1)
  ) {
    return makeIncreaseLoad();
  }

  return makeIncreaseReps();
}

// ---------------------------------------------------------------------------
// Active Session 1-Tap Deload Adjustment Planner (Pure)
// ---------------------------------------------------------------------------

export interface DeloadPlannerSet {
  readonly id: string;
  readonly setType: SetType;
  readonly parentSetId: string | null;
  readonly weightKg: number | null;
  readonly isCompleted: boolean;
}

export interface DeloadPlannerExercise {
  readonly id: string;
  readonly isSkipped: boolean;
  readonly weightUnitOverride: WeightUnit | null;
  readonly trackingMode: TrackingMode;
  readonly sets: readonly DeloadPlannerSet[];
  readonly previousSets: readonly ProgressionPreviousSet[];
}

export interface SessionDeloadPlan {
  readonly weightUpdates: readonly {
    readonly sessionExerciseId: string;
    readonly setId: string;
    readonly weightKg: number;
  }[];
  readonly removeSetIds: readonly {
    readonly sessionExerciseId: string;
    readonly setId: string;
  }[];
}

/**
 * Pure planner computing the exact weight reductions (-15% rounded to unit step)
 * and set removals (-1 uncompleted working set per exercise with >= 2 working sets)
 * for applying Deload to an active workout session.
 */
export function planSessionDeloadAdjustments(params: {
  readonly exercises: readonly DeloadPlannerExercise[];
  readonly globalWeightUnit: WeightUnit;
  readonly loadModifier?: number;
  readonly setDelta?: number;
}): SessionDeloadPlan {
  const { exercises, globalWeightUnit } = params;
  const loadModifier =
    params.loadModifier !== undefined &&
    Number.isFinite(params.loadModifier) &&
    params.loadModifier > 0 &&
    params.loadModifier < 1
      ? params.loadModifier
      : MESOCYCLE_DELOAD_LOAD_MODIFIER;
  const setDelta =
    params.setDelta !== undefined && Number.isFinite(params.setDelta)
      ? Math.round(params.setDelta)
      : MESOCYCLE_DELOAD_SET_DELTA;

  const weightUpdates: {
    readonly sessionExerciseId: string;
    readonly setId: string;
    readonly weightKg: number;
  }[] = [];
  const removeSetIds: {
    readonly sessionExerciseId: string;
    readonly setId: string;
  }[] = [];

  for (const ex of exercises) {
    if (
      ex.isSkipped ||
      ex.trackingMode === 'cardio' ||
      ex.trackingMode === 'timed'
    ) {
      continue;
    }

    const effectiveUnit = resolveExerciseWeightUnit(
      ex.weightUnitOverride,
      globalWeightUnit,
    );
    const workingSets = ex.sets.filter(
      (s) => s.setType !== 'W' && s.setType !== 'D' && s.parentSetId === null,
    );

    const removedIdSet = new Set<string>();
    if (setDelta < 0 && workingSets.length >= 2) {
      const targetRemovals = Math.min(
        Math.abs(setDelta),
        workingSets.length - 1,
      );
      let removedCount = 0;
      for (let i = workingSets.length - 1; i >= 0 && removedCount < targetRemovals; i -= 1) {
        const candidate = workingSets[i];
        if (!candidate.isCompleted) {
          removedIdSet.add(candidate.id);
          removeSetIds.push({
            sessionExerciseId: ex.id,
            setId: candidate.id,
          });
          removedCount += 1;
        }
      }
    }

    const prevWorkingWeights = ex.previousSets
      .filter((p) => p.setType !== 'W' && p.setType !== 'D' && p.parentSetId == null)
      .map((p) => p.weightKg);

    let workingIdx = 0;
    for (const setItem of workingSets) {
      const prevFallbackKg = prevWorkingWeights[workingIdx] ?? null;
      workingIdx += 1;

      if (setItem.isCompleted || removedIdSet.has(setItem.id)) {
        continue;
      }

      const baseWeightKg =
        setItem.weightKg !== null &&
        Number.isFinite(setItem.weightKg) &&
        setItem.weightKg > 0
          ? setItem.weightKg
          : prevFallbackKg !== null &&
              Number.isFinite(prevFallbackKg) &&
              prevFallbackKg > 0
            ? prevFallbackKg
            : null;

      if (baseWeightKg === null) {
        continue;
      }

      const scaled = roundToUnitStep(baseWeightKg * loadModifier, effectiveUnit);
      if (scaled.weightKg > 0) {
        weightUpdates.push({
          sessionExerciseId: ex.id,
          setId: setItem.id,
          weightKg: scaled.weightKg,
        });
      }
    }
  }

  return { weightUpdates, removeSetIds };
}

// ---------------------------------------------------------------------------
// End-of-Mesocycle Report Builder (Pure)
// ---------------------------------------------------------------------------

/**
 * Pure aggregator building the mesocycle summary KPIs and Top Progressions
 * strictly from completed sessions inside the mesocycle window
 * (`start_date` 00:00 local -> `completed_at` or `referenceDateMs`).
 */
export function buildMesocycleReport(
  mesocycle: Mesocycle,
  sessions: readonly MesocycleReportSessionInput[],
  prEvents: readonly MesocycleReportPrEvent[],
  unit: WeightUnit,
  options?: BuildMesocycleReportOptions,
): MesocycleReport {
  const referenceDateMs =
    options?.referenceDateMs !== undefined &&
    Number.isFinite(options.referenceDateMs)
      ? options.referenceDateMs
      : Date.now();
  const weeklyWorkoutGoal =
    options?.weeklyWorkoutGoal !== undefined &&
    Number.isFinite(options.weeklyWorkoutGoal)
      ? Math.max(1, Math.min(7, Math.round(options.weeklyWorkoutGoal)))
      : DEFAULT_WEEKLY_WORKOUT_GOAL;
  const maxTopProgressions =
    options?.maxTopProgressions !== undefined &&
    Number.isFinite(options.maxTopProgressions)
      ? Math.max(0, Math.floor(options.maxTopProgressions))
      : DEFAULT_MAX_TOP_PROGRESSIONS;
  const userBodyWeightKg = options?.userBodyWeightKg ?? null;

  const windowStartMs =
    parseLocalDayStartMs(mesocycle.start_date) ?? mesocycle.created_at;
  const windowEndMs =
    mesocycle.completed_at !== null && Number.isFinite(mesocycle.completed_at)
      ? Math.max(windowStartMs, mesocycle.completed_at)
      : Math.max(windowStartMs, referenceDateMs);

  const endDateIso = formatLocalDateIso(new Date(windowEndMs));
  const dateRangeLabel = `${formatDayMonthFromIso(mesocycle.start_date)} → ${formatDayMonthFromIso(endDateIso)}`;

  const inWindowSessions = sessions
    .filter((s) => {
      if (s.status !== undefined && s.status !== 'completed') {
        return false;
      }
      if (!Number.isFinite(s.startedAtMs)) {
        return false;
      }
      return s.startedAtMs >= windowStartMs && s.startedAtMs <= windowEndMs;
    })
    .sort((a, b) => {
      if (a.startedAtMs !== b.startedAtMs) {
        return a.startedAtMs - b.startedAtMs;
      }
      return a.id.localeCompare(b.id);
    });

  const inWindowSessionIds = new Set(inWindowSessions.map((s) => s.id));
  const sessionsCompleted = inWindowSessions.length;

  const elapsedDays = Math.max(
    0,
    diffCalendarDays(mesocycle.start_date, endDateIso),
  );
  const effectiveWeeks = Math.max(
    1,
    Math.min(mesocycle.planned_weeks, Math.floor(elapsedDays / 7) + 1),
  );
  const expectedSessions = effectiveWeeks * weeklyWorkoutGoal;
  const adherencePct =
    expectedSessions > 0
      ? Math.min(
          100,
          Math.max(0, Math.round((sessionsCompleted / expectedSessions) * 100)),
        )
      : 0;

  let workingSetsRaw = 0;
  let totalVolumeRaw = 0;
  let totalDurationSec = 0;
  let sessionPrSum = 0;

  for (const s of inWindowSessions) {
    workingSetsRaw += Number.isFinite(s.workingSetsCount)
      ? Math.max(0, s.workingSetsCount)
      : 0;
    totalVolumeRaw += Number.isFinite(s.totalVolumeKg)
      ? Math.max(0, s.totalVolumeKg)
      : 0;
    totalDurationSec += Number.isFinite(s.durationSec)
      ? Math.max(0, s.durationSec)
      : 0;
    sessionPrSum +=
      s.prCount !== undefined && Number.isFinite(s.prCount)
        ? Math.max(0, Math.round(s.prCount))
        : 0;
  }

  let prCount: number;
  if (prEvents.length > 0) {
    prCount = prEvents.filter((ev) => {
      if (!Number.isFinite(ev.achievedAtMs)) {
        return false;
      }
      if (ev.achievedAtMs < windowStartMs || ev.achievedAtMs > windowEndMs) {
        return false;
      }
      if (ev.sessionId !== undefined && sessions.length > 0) {
        return inWindowSessionIds.has(ev.sessionId);
      }
      return true;
    }).length;
  } else {
    prCount = sessionPrSum;
  }

  const avgDurationMin =
    sessionsCompleted > 0
      ? Math.round(totalDurationSec / sessionsCompleted / 60)
      : 0;

  // Aggregate per-exercise session appearances chronologically
  interface ExerciseAppearance {
    readonly sessionId: string;
    readonly startedAtMs: number;
    readonly bestE1rmKg: number | null;
    readonly bestLoadKg: number;
  }

  const exerciseHistory = new Map<
    string,
    {
      exerciseName: string;
      appearances: ExerciseAppearance[];
    }
  >();

  for (const s of inWindowSessions) {
    if (!s.exercises || s.exercises.length === 0) {
      continue;
    }

    // Merge multiple entries of the same exercise within the same session
    const perSessionEx = new Map<
      string,
      {
        exerciseName: string;
        bestE1rmKg: number | null;
        bestLoadKg: number;
      }
    >();

    for (const ex of s.exercises) {
      if (
        ex.isSkipped ||
        ex.trackingMode === 'cardio' ||
        ex.trackingMode === 'timed'
      ) {
        continue;
      }

      const exerciseMeta = {
        trackingMode: ex.trackingMode,
        dumbbellWeightMode: ex.dumbbellWeightMode,
        primaryMuscle: ex.primaryMuscle ?? 'full_body',
      };

      let bestE1rmKg: number | null = null;
      let bestLoadKg = 0;

      for (const setItem of ex.sets) {
        if (!setItem.isCompleted || setItem.setType === 'W') {
          continue;
        }
        const reps =
          setItem.reps !== null && Number.isFinite(setItem.reps)
            ? setItem.reps
            : 0;
        if (reps <= 0) {
          continue;
        }

        const effectiveLoadKg = roundClean(
          getEffectiveLoadKg(
            { weightKg: setItem.weightKg, side: setItem.side ?? 'both' },
            exerciseMeta,
            userBodyWeightKg,
          ),
          2,
        );
        if (!Number.isFinite(effectiveLoadKg) || effectiveLoadKg <= 0) {
          continue;
        }

        if (effectiveLoadKg > bestLoadKg) {
          bestLoadKg = effectiveLoadKg;
        }

        const e1rmKg = estimateE1RM(effectiveLoadKg, reps);
        if (
          e1rmKg !== null &&
          e1rmKg > 0 &&
          (bestE1rmKg === null || e1rmKg > bestE1rmKg)
        ) {
          bestE1rmKg = e1rmKg;
        }
      }

      if (bestLoadKg <= 0 && bestE1rmKg === null) {
        continue;
      }

      const existing = perSessionEx.get(ex.exerciseId);
      if (!existing) {
        perSessionEx.set(ex.exerciseId, {
          exerciseName: ex.exerciseName,
          bestE1rmKg,
          bestLoadKg,
        });
      } else {
        existing.bestLoadKg = Math.max(existing.bestLoadKg, bestLoadKg);
        if (
          bestE1rmKg !== null &&
          (existing.bestE1rmKg === null || bestE1rmKg > existing.bestE1rmKg)
        ) {
          existing.bestE1rmKg = bestE1rmKg;
        }
      }
    }

    for (const [exerciseId, entry] of perSessionEx.entries()) {
      let bucket = exerciseHistory.get(exerciseId);
      if (!bucket) {
        bucket = {
          exerciseName: entry.exerciseName,
          appearances: [],
        };
        exerciseHistory.set(exerciseId, bucket);
      } else {
        bucket.exerciseName = entry.exerciseName;
      }
      bucket.appearances.push({
        sessionId: s.id,
        startedAtMs: s.startedAtMs,
        bestE1rmKg: entry.bestE1rmKg,
        bestLoadKg: entry.bestLoadKg,
      });
    }
  }

  const progressions: MesocycleTopProgression[] = [];

  for (const [exerciseId, bucket] of exerciseHistory.entries()) {
    if (bucket.appearances.length < 2) {
      continue;
    }
    const first = bucket.appearances[0];
    const last = bucket.appearances[bucket.appearances.length - 1];

    let metric: MesocycleProgressionMetric;
    let startKg: number;
    let endKg: number;

    if (
      first.bestE1rmKg !== null &&
      first.bestE1rmKg > 0 &&
      last.bestE1rmKg !== null &&
      last.bestE1rmKg > 0
    ) {
      metric = 'e1rm';
      startKg = first.bestE1rmKg;
      endKg = last.bestE1rmKg;
    } else if (first.bestLoadKg > 0 && last.bestLoadKg > 0) {
      metric = 'max_load';
      startKg = first.bestLoadKg;
      endKg = last.bestLoadKg;
    } else {
      continue;
    }

    const startValue =
      unit === 'lb' ? kgToLb(startKg, 1) : roundClean(startKg, 1);
    const endValue = unit === 'lb' ? kgToLb(endKg, 1) : roundClean(endKg, 1);
    const deltaValue = roundClean(endValue - startValue, 1);

    if (deltaValue <= 0) {
      continue;
    }

    const deltaPct =
      startValue > 0 ? roundClean((deltaValue / startValue) * 100, 1) : 0;

    progressions.push({
      exerciseId,
      exerciseName: bucket.exerciseName,
      metric,
      appearancesCount: bucket.appearances.length,
      unit,
      startValue,
      endValue,
      deltaValue,
      deltaPct,
    });
  }

  progressions.sort((a, b) => {
    if (b.deltaPct !== a.deltaPct) {
      return b.deltaPct - a.deltaPct;
    }
    if (b.deltaValue !== a.deltaValue) {
      return b.deltaValue - a.deltaValue;
    }
    return a.exerciseName.localeCompare(b.exerciseName, 'it');
  });

  return {
    mesocycleId: mesocycle.id,
    mesocycleName: mesocycle.name,
    status: mesocycle.status,
    startDateIso: mesocycle.start_date,
    endDateIso,
    dateRangeLabel,
    unit,
    sessionsCompleted,
    expectedSessions,
    adherencePct,
    workingSetsTotal: roundClean(workingSetsRaw, 1),
    totalVolumeKg: roundClean(totalVolumeRaw, 2),
    prCount,
    avgDurationMin,
    topProgressions: progressions.slice(0, maxTopProgressions),
  };
}
