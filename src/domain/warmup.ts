import {
  DEFAULT_AVAILABLE_PLATES_KG,
  calculateBarbellPlates,
} from './plates';
import { roundClean } from './units';
import type { DomainTrackingMode } from './volume';

export type DomainEquipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'kettlebell'
  | 'cardio_machine'
  | 'other';

export interface WarmupPlanParams {
  readonly targetWorkingWeightKg: number;
  readonly targetReps: number;
  readonly trackingMode: DomainTrackingMode;
  readonly equipment?: DomainEquipment;
  readonly barbellTareKg?: number;
  readonly availablePlatesKg?: readonly number[];
  readonly isBarbell?: boolean;
}

export interface WarmupSetPrescription {
  readonly setType: 'W';
  readonly weightKg: number;
  readonly reps: number;
  readonly percentageOfTarget: number;
}

export interface WarmupPlanResult {
  readonly sets: readonly WarmupSetPrescription[];
  readonly reason?: string;
}

function snapToStep(value: number, step: number): number {
  if (step <= 0) {
    return roundClean(value, 2);
  }
  return roundClean(Math.floor((value + 1e-6) / step) * step, 2);
}

/**
 * Generates a realistic progressive sequence of warmup ('W') sets leading up to a working load.
 * Applies barbell tare ONLY when equipment === 'barbell' (or isBarbell === true),
 * never inferring barbell tare for machines or cables.
 */
export function generateWarmupPlan(params: WarmupPlanParams): WarmupPlanResult {
  const {
    targetWorkingWeightKg,
    targetReps,
    trackingMode,
    equipment,
    barbellTareKg = 20,
    availablePlatesKg = DEFAULT_AVAILABLE_PLATES_KG,
    isBarbell = equipment === 'barbell',
  } = params;

  if (trackingMode === 'cardio' || trackingMode === 'timed') {
    return {
      sets: [],
      reason:
        'Il riscaldamento progressivo a carico non si applica a esercizi cardio o a tempo.',
    };
  }

  if (!Number.isFinite(targetWorkingWeightKg) || targetWorkingWeightKg <= 0) {
    return {
      sets: [],
      reason: 'Inserisci un carico allenante maggiore di zero.',
    };
  }

  const safeTare =
    isBarbell && Number.isFinite(barbellTareKg) && barbellTareKg > 0
      ? barbellTareKg
      : 0;

  if (isBarbell && targetWorkingWeightKg <= safeTare) {
    return {
      sets: [],
      reason: 'Il carico target è pari o inferiore alla tara del bilanciere.',
    };
  }

  const heavyTopSetReps = targetReps > 0 && targetReps <= 5 ? 2 : 3;

  const stages: { rawWeight: number; reps: number }[] = [];

  if (isBarbell && safeTare > 0 && targetWorkingWeightKg >= safeTare * 2.5) {
    stages.push({ rawWeight: safeTare, reps: 10 });
  }

  stages.push(
    { rawWeight: targetWorkingWeightKg * 0.5, reps: 8 },
    { rawWeight: targetWorkingWeightKg * 0.7, reps: 5 },
    { rawWeight: targetWorkingWeightKg * 0.85, reps: heavyTopSetReps },
  );

  const smallestPlate = availablePlatesKg
    .filter((p) => Number.isFinite(p) && p > 0)
    .reduce((min, p) => Math.min(min, p), 2.5);

  const sets: WarmupSetPrescription[] = [];
  let lastWeightKg = -1;

  for (const stage of stages) {
    let snappedWeight: number;

    if (isBarbell) {
      snappedWeight = calculateBarbellPlates(
        stage.rawWeight,
        safeTare,
        availablePlatesKg,
      ).achievableWeightKg;
    } else {
      const increment =
        trackingMode === 'dumbbell'
          ? Math.min(smallestPlate, 2)
          : Math.min(smallestPlate, 2.5);
      snappedWeight = snapToStep(stage.rawWeight, increment);
    }

    if (
      snappedWeight <= 0 ||
      snappedWeight >= targetWorkingWeightKg ||
      snappedWeight <= lastWeightKg
    ) {
      continue;
    }

    lastWeightKg = snappedWeight;
    sets.push({
      setType: 'W',
      weightKg: roundClean(snappedWeight, 2),
      reps: stage.reps,
      percentageOfTarget: roundClean(
        (snappedWeight / targetWorkingWeightKg) * 100,
        0,
      ),
    });
  }

  if (sets.length === 0) {
    return {
      sets: [],
      reason: 'Carico target troppo basso per serie di avvicinamento distinte.',
    };
  }

  return { sets };
}
