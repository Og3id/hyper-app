import {
  DEFAULT_AVAILABLE_PLATES_KG,
  calculateBarbellPlates,
} from './plates';
import { roundClean } from './units';
import {
  LIMITS,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
  validateRestSec,
} from './validation';
import type { DomainTrackingMode } from './volume';

export type DomainEquipment =
  | 'bodyweight'
  | 'barbell'
  | 'ez_special_bar'
  | 'dumbbell'
  | 'cable'
  | 'machine'
  | 'smith_machine'
  | 'kettlebell'
  | 'resistance_band'
  | 'suspension'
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
  readonly targetDurationSec?: number | null;
  readonly targetDistanceM?: number | null;
  readonly targetIntensityValue?: number | null;
  readonly userBodyWeightKg?: number | null;
  readonly workingRestSec?: number;
  readonly baseWarmupRestSec?: number;
}

export interface WarmupSetPrescription {
  readonly setType: 'W';
  readonly weightKg: number;
  readonly reps: number;
  readonly durationSec?: number | null;
  readonly distanceM?: number | null;
  readonly intensityValue?: number | null;
  readonly percentageOfTarget: number;
  readonly restSec: number;
}

export interface WarmupPlanResult {
  readonly sets: readonly WarmupSetPrescription[];
  readonly reason?: string;
}

const DEFAULT_WORKING_REST_SEC = 120;

function snapToStep(value: number, step: number): number {
  if (step <= 0) {
    return roundClean(value, 2);
  }
  return roundClean(Math.floor((value + 1e-6) / step) * step, 2);
}

function roundToNearestStep(value: number, step: number): number {
  if (step <= 0) {
    return Math.round(value);
  }
  return Math.round(value / step) * step;
}

function roundToFiveSec(sec: number): number {
  return Math.round(sec / 5) * 5;
}

/**
 * Computes a progressive rest duration (in seconds, rounded to multiples of 5s)
 * for warmup set `stepIndex` out of `totalWarmupSets`, scaling cleanly relative to
 * `workingRestSec` without ever exceeding it.
 *
 * Examples (workingRestSec = 120s):
 * - 3 warmup sets: 30s -> 45s -> 75s
 * - 4 warmup sets: 25s -> 40s -> 60s -> 80s
 */
export function computeProgressiveWarmupRestSec(
  stepIndex: number,
  totalWarmupSets: number,
  workingRestSec: number,
  baseWarmupRestSec?: number,
): number {
  if (!Number.isFinite(workingRestSec) || workingRestSec <= 0) {
    return 0;
  }
  if (
    baseWarmupRestSec !== undefined &&
    (!Number.isFinite(baseWarmupRestSec) || baseWarmupRestSec <= 0)
  ) {
    return 0;
  }

  const clampedWorking = Math.min(
    LIMITS.restSec.max,
    Math.max(0, Math.round(workingRestSec)),
  );
  const workingCheck = validateRestSec(clampedWorking);
  if (!workingCheck.ok || workingCheck.value <= 0) {
    return 0;
  }

  const safeWorking = workingCheck.value;
  const maxMultipleOf5 = Math.floor(safeWorking / 5) * 5;
  if (maxMultipleOf5 <= 0) {
    return safeWorking;
  }

  const safeTotal = Math.max(
    1,
    Number.isFinite(totalWarmupSets) ? Math.floor(totalWarmupSets) : 1,
  );
  const safeIndex = Math.max(
    0,
    Math.min(
      safeTotal - 1,
      Number.isFinite(stepIndex) ? Math.floor(stepIndex) : 0,
    ),
  );

  const safeBase =
    baseWarmupRestSec !== undefined
      ? Math.min(
          maxMultipleOf5,
          Math.max(
            5,
            roundToFiveSec(Math.min(LIMITS.restSec.max, baseWarmupRestSec)),
          ),
        )
      : undefined;

  if (safeTotal === 1) {
    const defaultSingle = roundToFiveSec(safeWorking * 0.55);
    const candidate =
      safeBase !== undefined
        ? Math.min(maxMultipleOf5, Math.max(defaultSingle, safeBase))
        : defaultSingle;
    const clamped = Math.max(5, Math.min(maxMultipleOf5, candidate));
    const check = validateRestSec(clamped);
    return check.ok ? Math.min(safeWorking, check.value) : Math.min(safeWorking, clamped);
  }

  const startRatio = safeTotal >= 4 ? 0.21 : 0.25;
  const endRatio = safeTotal >= 4 ? 0.67 : 0.625;
  const exponent = safeTotal >= 4 ? 1.25 : 1.45;

  let startSec = Math.max(5, roundToFiveSec(safeWorking * startRatio));
  let endSec = Math.max(5, roundToFiveSec(safeWorking * endRatio));

  if (safeBase !== undefined) {
    startSec = Math.min(startSec, safeBase);
    if (safeBase > endSec) {
      endSec = Math.min(maxMultipleOf5, safeBase);
    }
  }

  endSec = Math.min(maxMultipleOf5, endSec);
  startSec = Math.min(startSec, endSec);

  const sequence: number[] = [];
  for (let i = 0; i < safeTotal; i += 1) {
    const t = i / (safeTotal - 1);
    const curved = startSec + (endSec - startSec) * t ** exponent;
    let snapped = Math.max(5, Math.min(maxMultipleOf5, roundToFiveSec(curved)));
    if (
      i > 0 &&
      snapped <= sequence[i - 1] &&
      sequence[i - 1] + 5 <= maxMultipleOf5
    ) {
      snapped = sequence[i - 1] + 5;
    }
    sequence.push(snapped);
  }

  const chosen = sequence[safeIndex];
  const validated = validateRestSec(chosen);
  return validated.ok
    ? Math.min(safeWorking, validated.value)
    : Math.min(safeWorking, chosen);
}

function attachProgressiveRest(
  sets: readonly Omit<WarmupSetPrescription, 'restSec'>[],
  workingRestSec: number,
  baseWarmupRestSec?: number,
): WarmupSetPrescription[] {
  return sets.map((s, idx) => ({
    ...s,
    restSec: computeProgressiveWarmupRestSec(
      idx,
      sets.length,
      workingRestSec,
      baseWarmupRestSec,
    ),
  }));
}

function generateBodyweightWarmup(
  targetWorkingWeightKg: number,
  targetReps: number,
  userBodyWeightKg: number | null | undefined,
  workingRestSec: number,
  baseWarmupRestSec?: number,
): WarmupPlanResult {
  const repsCheck = validateReps(targetReps);
  if (!repsCheck.ok) {
    return {
      sets: [],
      reason: 'Inserisci un numero di ripetizioni target valido.',
    };
  }
  const safeTargetReps = repsCheck.value;

  const safeLoad = Number.isFinite(targetWorkingWeightKg)
    ? roundClean(targetWorkingWeightKg, 2)
    : 0;

  if (safeLoad !== 0) {
    const loadCheck = validateLoadKg(safeLoad, {
      trackingMode: 'bodyweight',
      userBodyWeightKg,
    });
    if (!loadCheck.ok) {
      return {
        sets: [],
        reason: loadCheck.error,
      };
    }
  }

  // Pure bodyweight (0 kg): progressive reps ramp (~35% -> ~55% -> ~75%, min 2 reps)
  const buildRepRampSets = (
    fixedWeightKg: number,
  ): Omit<WarmupSetPrescription, 'restSec'>[] => {
    if (safeTargetReps < 3) {
      return [];
    }
    const ratios = [0.35, 0.55, 0.75];
    const result: Omit<WarmupSetPrescription, 'restSec'>[] = [];
    let lastReps = 0;

    for (const ratio of ratios) {
      const candidate = Math.max(2, Math.round(safeTargetReps * ratio));
      if (candidate >= safeTargetReps || candidate <= lastReps) {
        continue;
      }
      const check = validateReps(candidate);
      if (!check.ok) {
        continue;
      }
      lastReps = check.value;
      result.push({
        setType: 'W',
        weightKg: fixedWeightKg,
        reps: check.value,
        percentageOfTarget: roundClean((check.value / safeTargetReps) * 100, 0),
      });
    }
    return result;
  };

  if (safeLoad === 0) {
    const repSets = buildRepRampSets(0);
    if (repSets.length === 0) {
      return {
        sets: [],
        reason:
          'Inserisci almeno 3 ripetizioni target per generare il riscaldamento a corpo libero.',
      };
    }
    return {
      sets: attachProgressiveRest(repSets, workingRestSec, baseWarmupRestSec),
    };
  }

  // Weighted bodyweight (+kg): start at pure BW (0 kg), then ramp added weight
  if (safeLoad > 0) {
    const step = safeLoad < 10 ? 1.25 : 2.5;
    const rawStages = [
      {
        weight: 0,
        reps: Math.max(2, Math.min(8, Math.round(safeTargetReps * 0.65))),
      },
      {
        weight: snapToStep(safeLoad * 0.45, step),
        reps: Math.max(2, Math.min(5, Math.round(safeTargetReps * 0.5))),
      },
      {
        weight: snapToStep(safeLoad * 0.75, step),
        reps: Math.max(2, Math.min(3, Math.round(safeTargetReps * 0.35))),
      },
    ];

    const sets: Omit<WarmupSetPrescription, 'restSec'>[] = [];
    let lastWeight = -1;
    for (const stage of rawStages) {
      if (stage.weight >= safeLoad || stage.weight <= lastWeight) {
        continue;
      }
      const loadCheck = validateLoadKg(stage.weight, {
        trackingMode: 'bodyweight',
        userBodyWeightKg,
      });
      const rCheck = validateReps(stage.reps);
      if (!loadCheck.ok || !rCheck.ok) {
        continue;
      }
      lastWeight = loadCheck.value;
      const pct =
        stage.weight === 0
          ? 0
          : roundClean((loadCheck.value / safeLoad) * 100, 0);
      sets.push({
        setType: 'W',
        weightKg: roundClean(loadCheck.value, 2),
        reps: rCheck.value,
        percentageOfTarget: pct,
      });
    }

    if (sets.length > 0) {
      return {
        sets: attachProgressiveRest(sets, workingRestSec, baseWarmupRestSec),
      };
    }

    const fallback = buildRepRampSets(safeLoad);
    if (fallback.length === 0) {
      return {
        sets: [],
        reason: 'Target troppo basso per serie di avvicinamento distinte.',
      };
    }
    return {
      sets: attachProgressiveRest(fallback, workingRestSec, baseWarmupRestSec),
    };
  }

  // Assisted bodyweight (< 0 kg): more negative = more assistance (easier), ramping toward target
  const assistAbs = Math.abs(safeLoad);
  const step = assistAbs < 10 ? 1.25 : 2.5;
  const candidateAssists = [
    {
      raw: -(Math.ceil((assistAbs * 1.6) / step) * step),
      reps: Math.max(2, Math.min(8, Math.round(safeTargetReps * 0.65))),
    },
    {
      raw: -(Math.ceil((assistAbs * 1.3) / step) * step),
      reps: Math.max(2, Math.min(5, Math.round(safeTargetReps * 0.5))),
    },
  ];

  const assistSets: Omit<WarmupSetPrescription, 'restSec'>[] = [];
  let lastAssist = -Infinity;

  for (const stage of candidateAssists) {
    const candidateLoad = roundClean(stage.raw, 2);
    // Must be strictly easier (more negative) than target, and progressively less assisted
    if (candidateLoad >= safeLoad || candidateLoad <= lastAssist) {
      continue;
    }
    const loadCheck = validateLoadKg(candidateLoad, {
      trackingMode: 'bodyweight',
      userBodyWeightKg,
    });
    const rCheck = validateReps(stage.reps);
    if (!loadCheck.ok || !rCheck.ok) {
      continue;
    }
    lastAssist = loadCheck.value;
    const pct =
      userBodyWeightKg && userBodyWeightKg > assistAbs
        ? roundClean(
            (Math.max(0, userBodyWeightKg + loadCheck.value) /
              Math.max(1, userBodyWeightKg + safeLoad)) *
              100,
            0,
          )
        : roundClean((assistAbs / Math.abs(loadCheck.value)) * 100, 0);

    assistSets.push({
      setType: 'W',
      weightKg: roundClean(loadCheck.value, 2),
      reps: rCheck.value,
      percentageOfTarget: Math.max(10, Math.min(95, pct)),
    });
  }

  if (assistSets.length >= 2) {
    return {
      sets: attachProgressiveRest(assistSets, workingRestSec, baseWarmupRestSec),
    };
  }

  // Fallback when close to max assistance: ramp reps at the assisted load
  const fallbackReps = buildRepRampSets(safeLoad);
  if (fallbackReps.length > 0) {
    return {
      sets: attachProgressiveRest(
        fallbackReps,
        workingRestSec,
        baseWarmupRestSec,
      ),
    };
  }

  return {
    sets: [],
    reason: 'Impossibile generare serie di avvicinamento valide per questo target.',
  };
}

function generateTimedWarmup(
  targetDurationSec: number | null | undefined,
  targetWorkingWeightKg: number,
  userBodyWeightKg: number | null | undefined,
  workingRestSec: number,
  baseWarmupRestSec?: number,
): WarmupPlanResult {
  const durCheck = validateDurationSec(targetDurationSec);
  if (!durCheck.ok || durCheck.value < 10) {
    return {
      sets: [],
      reason: 'Inserisci una durata target di almeno 10 secondi.',
    };
  }
  const safeTargetSec = durCheck.value;

  const safeAddedWeight =
    Number.isFinite(targetWorkingWeightKg) && targetWorkingWeightKg > 0
      ? roundClean(targetWorkingWeightKg, 2)
      : 0;
  if (safeAddedWeight > 0) {
    const loadCheck = validateLoadKg(safeAddedWeight, {
      trackingMode: 'timed',
      userBodyWeightKg,
    });
    if (!loadCheck.ok) {
      return { sets: [], reason: loadCheck.error };
    }
  }

  const ratios =
    safeTargetSec >= 60
      ? [0.35, 0.55, 0.75]
      : safeTargetSec >= 20
        ? [0.35, 0.6]
        : [0.5];

  const sets: Omit<WarmupSetPrescription, 'restSec'>[] = [];
  let lastSec = 0;

  for (let i = 0; i < ratios.length; i += 1) {
    const rawSec = safeTargetSec * ratios[i];
    const snapped = Math.max(5, roundToNearestStep(rawSec, 5));
    if (snapped >= safeTargetSec || snapped <= lastSec) {
      continue;
    }
    const valid = validateDurationSec(snapped);
    if (!valid.ok) {
      continue;
    }
    lastSec = valid.value;

    // Optional light load progression on last activation if target is weighted
    const stageWeight =
      safeAddedWeight > 0 && i === ratios.length - 1 && ratios.length >= 2
        ? snapToStep(safeAddedWeight * 0.5, safeAddedWeight < 10 ? 1.25 : 2.5)
        : 0;

    sets.push({
      setType: 'W',
      weightKg: stageWeight,
      reps: 0,
      durationSec: valid.value,
      percentageOfTarget: roundClean((valid.value / safeTargetSec) * 100, 0),
    });
  }

  if (sets.length === 0) {
    return {
      sets: [],
      reason: 'Durata target troppo breve per generare attivazioni progressive.',
    };
  }

  return {
    sets: attachProgressiveRest(sets, workingRestSec, baseWarmupRestSec),
  };
}

function generateCardioWarmup(
  targetDurationSec: number | null | undefined,
  targetIntensityValue: number | null | undefined,
  workingRestSec: number,
  baseWarmupRestSec?: number,
): WarmupPlanResult {
  const durCheck =
    targetDurationSec !== undefined && targetDurationSec !== null
      ? validateDurationSec(targetDurationSec)
      : null;
  const intCheck =
    targetIntensityValue !== undefined && targetIntensityValue !== null
      ? validateIntensity(targetIntensityValue)
      : null;

  const hasValidDuration = durCheck !== null && durCheck.ok && durCheck.value >= 30;
  const hasValidIntensity = intCheck !== null && intCheck.ok && intCheck.value > 0;

  if (!hasValidDuration && !hasValidIntensity) {
    return {
      sets: [],
      reason:
        'Inserisci una durata target (almeno 30s) o un’intensità target per generare l’avviamento.',
    };
  }

  const safeDur = hasValidDuration ? durCheck.value : null;
  const safeInt = hasValidIntensity ? intCheck.value : null;

  const stageSpecs: { durationSec: number; intensityRatio: number }[] = [];

  if (safeDur !== null) {
    if (safeDur <= 90) {
      const s1 = Math.max(15, roundToNearestStep(safeDur * 0.35, 5));
      const s2 = Math.max(s1 + 5, roundToNearestStep(safeDur * 0.65, 5));
      if (s1 < safeDur) {
        stageSpecs.push({ durationSec: s1, intensityRatio: 0.6 });
      }
      if (s2 < safeDur && s2 > s1) {
        stageSpecs.push({ durationSec: s2, intensityRatio: 0.8 });
      }
    } else if (safeDur <= 300) {
      const ratios = [0.3, 0.55, 0.75];
      const intRatios = [0.55, 0.7, 0.85];
      let prev = 0;
      for (let i = 0; i < ratios.length; i += 1) {
        const d = Math.max(15, roundToNearestStep(safeDur * ratios[i], 15));
        if (d < safeDur && d > prev) {
          prev = d;
          stageSpecs.push({ durationSec: d, intensityRatio: intRatios[i] });
        }
      }
    } else {
      // Endurance cardio (> 5 min): practical capped ramp blocks (strictly increasing)
      const rawBlocks = [
        Math.min(180, Math.max(60, roundToNearestStep(safeDur * 0.1, 30))),
        Math.min(240, Math.max(90, roundToNearestStep(safeDur * 0.15, 30))),
        Math.min(300, Math.max(120, roundToNearestStep(safeDur * 0.2, 30))),
      ];
      const intRatios = [0.55, 0.7, 0.85];
      let prev = 0;
      for (let i = 0; i < rawBlocks.length; i += 1) {
        let d = rawBlocks[i];
        if (d <= prev) {
          d = prev + 30;
        }
        if (d < safeDur) {
          prev = d;
          stageSpecs.push({ durationSec: d, intensityRatio: intRatios[i] });
        }
      }
    }
  } else {
    // Intensity-only cardio ramp
    stageSpecs.push(
      { durationSec: 60, intensityRatio: 0.55 },
      { durationSec: 90, intensityRatio: 0.7 },
      { durationSec: 120, intensityRatio: 0.85 },
    );
  }

  const sets: Omit<WarmupSetPrescription, 'restSec'>[] = [];
  for (const spec of stageSpecs) {
    const validDur = validateDurationSec(spec.durationSec);
    if (!validDur.ok) {
      continue;
    }

    let stageIntensity: number | null = null;
    if (safeInt !== null) {
      const rawInt = safeInt * spec.intensityRatio;
      const step = safeInt >= 20 ? 1 : 0.5;
      const snappedInt = roundClean(Math.max(step, roundToNearestStep(rawInt / step, 1) * step), 1);
      const validInt = validateIntensity(Math.min(safeInt, snappedInt));
      stageIntensity = validInt.ok ? validInt.value : null;
    }

    const pct =
      safeInt !== null && stageIntensity !== null
        ? roundClean((stageIntensity / safeInt) * 100, 0)
        : safeDur !== null
          ? roundClean((validDur.value / safeDur) * 100, 0)
          : roundClean(spec.intensityRatio * 100, 0);

    sets.push({
      setType: 'W',
      weightKg: 0,
      reps: 0,
      durationSec: validDur.value,
      distanceM: null,
      intensityValue: stageIntensity,
      percentageOfTarget: Math.max(5, Math.min(99, pct)),
    });
  }

  if (sets.length === 0) {
    return {
      sets: [],
      reason: 'Impossibile generare step di avviamento cardio per questo target.',
    };
  }

  return {
    sets: attachProgressiveRest(sets, workingRestSec, baseWarmupRestSec),
  };
}

/**
 * Generates a realistic progressive sequence of warmup ('W') sets adapted to the
 * exercise's tracking mode (`strength`, `dumbbell`, `bodyweight`, `timed`, `cardio`),
 * including progressive rest times between warmup sets.
 *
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
    targetDurationSec,
    targetIntensityValue,
    userBodyWeightKg,
    workingRestSec = DEFAULT_WORKING_REST_SEC,
    baseWarmupRestSec,
  } = params;

  if (trackingMode === 'bodyweight') {
    return generateBodyweightWarmup(
      targetWorkingWeightKg,
      targetReps,
      userBodyWeightKg,
      workingRestSec,
      baseWarmupRestSec,
    );
  }

  if (trackingMode === 'timed') {
    return generateTimedWarmup(
      targetDurationSec,
      targetWorkingWeightKg,
      userBodyWeightKg,
      workingRestSec,
      baseWarmupRestSec,
    );
  }

  if (trackingMode === 'cardio') {
    return generateCardioWarmup(
      targetDurationSec,
      targetIntensityValue,
      workingRestSec,
      baseWarmupRestSec,
    );
  }

  // Strength & Dumbbell load-based progressive warmup
  if (!Number.isFinite(targetWorkingWeightKg) || targetWorkingWeightKg <= 0) {
    return {
      sets: [],
      reason: 'Inserisci un carico allenante maggiore di zero.',
    };
  }

  const loadCheck = validateLoadKg(targetWorkingWeightKg, { trackingMode });
  if (!loadCheck.ok) {
    return {
      sets: [],
      reason: loadCheck.error,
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

  const rawSets: Omit<WarmupSetPrescription, 'restSec'>[] = [];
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
    rawSets.push({
      setType: 'W',
      weightKg: roundClean(snappedWeight, 2),
      reps: stage.reps,
      percentageOfTarget: roundClean(
        (snappedWeight / targetWorkingWeightKg) * 100,
        0,
      ),
    });
  }

  if (rawSets.length === 0) {
    return {
      sets: [],
      reason: 'Carico target troppo basso per serie di avvicinamento distinte.',
    };
  }

  return {
    sets: attachProgressiveRest(rawSets, workingRestSec, baseWarmupRestSec),
  };
}
