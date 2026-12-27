import type {
  MuscleVolumeTokens,
  MuscleVolumeZoneColorTokens,
  ThemeTokens,
} from '@/theme/tokens';
import {
  CANONICAL_MUSCLE_KEYS,
  normalizeMuscleKey,
  type MuscleKey,
} from '@/types/domain';

import {
  classifyMuscleVolumeZone,
  getMuscleVolumePeriodBounds,
  getMuscleVolumeTarget,
  type MuscleVolumePeriod,
  type MuscleVolumeTarget,
  type MuscleVolumeZone,
} from './profileStats';
import { roundClean } from './units';

export type HeatmapZoneLevel = 'none' | 'below_mev' | 'productive' | 'above_mav';

export type MuscleVolumeTokenKey = keyof MuscleVolumeTokens;

export interface HeatmapZoneVisualSpec {
  readonly level: HeatmapZoneLevel;
  readonly tokenKey: MuscleVolumeTokenKey;
  readonly fill: string;
  readonly gradientCenter: string;
  readonly gradientEdge: string;
  readonly fillOpacity: number;
  readonly stroke: string;
  readonly strokeOpacity: number;
  readonly strokeWidth: number;
}

export type HeatmapMuscleKey = Exclude<MuscleKey, 'full_body'>;

export interface MuscleVolumeRowInput {
  readonly muscleKey: string;
  readonly workingSets: number;
  readonly weeklyEquivalentSets?: number;
  readonly target?: MuscleVolumeTarget;
}

export type MuscleBalanceRatioId =
  | 'push_pull'
  | 'quads_posterior'
  | 'upper_lower';

export type MuscleBalanceStatus =
  | 'no_data'
  | 'balanced'
  | 'skew_left'
  | 'skew_right';

export interface MuscleBalanceRatioItem {
  readonly id: MuscleBalanceRatioId;
  readonly title: string;
  readonly leftLabel: string;
  readonly rightLabel: string;
  readonly leftSets: number;
  readonly rightSets: number;
  readonly leftPct: number;
  readonly rightPct: number;
  readonly ratioText: string;
  readonly status: MuscleBalanceStatus;
  readonly statusLabel: string;
}

interface BalancePairDefinition {
  readonly id: MuscleBalanceRatioId;
  readonly title: string;
  readonly leftLabel: string;
  readonly rightLabel: string;
  readonly leftMuscles: readonly HeatmapMuscleKey[];
  readonly rightMuscles: readonly HeatmapMuscleKey[];
  readonly skewLeftLabel: string;
  readonly skewRightLabel: string;
}

/**
 * Maximum ratio factor (larger / smaller) considered structurally balanced.
 * Values <= 1.35 correspond to ~42.5%–57.5% split (e.g. 1 : 1 up to 1,3 : 1).
 */
export const MUSCLE_BALANCE_TOLERANCE = 1.35;

/**
 * Structural balance pairs built strictly from canonical `MuscleKey` groups
 * tracked by the domain (no fabricated sub-muscles).
 */
export const MUSCLE_BALANCE_DEFINITIONS: readonly BalancePairDefinition[] = [
  {
    id: 'push_pull',
    title: 'Spinta vs Tirata',
    leftLabel: 'Spinta',
    rightLabel: 'Tirata',
    leftMuscles: ['chest', 'shoulders', 'triceps'],
    rightMuscles: [
      'back_lats',
      'back_upper',
      'lower_back',
      'biceps',
      'forearms',
    ],
    skewLeftLabel: 'Prevalenza Spinta',
    skewRightLabel: 'Prevalenza Tirata',
  },
  {
    id: 'quads_posterior',
    title: 'Quadricipiti vs Femorali/Glutei',
    leftLabel: 'Quadricipiti',
    rightLabel: 'Femorali/Glutei',
    leftMuscles: ['quads'],
    rightMuscles: ['hamstrings', 'glutes'],
    skewLeftLabel: 'Prevalenza Quadricipiti',
    skewRightLabel: 'Prevalenza Posteriore',
  },
  {
    id: 'upper_lower',
    title: 'Parte Alta vs Parte Bassa',
    leftLabel: 'Parte Alta',
    rightLabel: 'Parte Bassa',
    leftMuscles: [
      'chest',
      'shoulders',
      'triceps',
      'back_lats',
      'back_upper',
      'lower_back',
      'biceps',
      'forearms',
      'neck',
    ],
    rightMuscles: [
      'quads',
      'hamstrings',
      'glutes',
      'calves',
      'adductors',
      'abductors',
    ],
    skewLeftLabel: 'Prevalenza Parte Alta',
    skewRightLabel: 'Prevalenza Parte Bassa',
  },
] as const;

function sanitizePositiveSets(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

function formatItalianNumber(value: number): string {
  const rounded = roundClean(Math.max(0, value), 1);
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return rounded.toFixed(1).replace('.', ',');
}

function aggregateSetsByCanonicalMuscle(
  muscleVolumeRows: readonly MuscleVolumeRowInput[],
): Map<MuscleKey, number> {
  const totals = new Map<MuscleKey, number>();

  for (const row of muscleVolumeRows) {
    const sets = sanitizePositiveSets(row.workingSets);
    if (sets <= 0) {
      continue;
    }
    const key = normalizeMuscleKey(row.muscleKey);
    totals.set(key, (totals.get(key) ?? 0) + sets);
  }

  return totals;
}

/**
 * Maps every canonical muscle group to one of the 4 heatmap intensity levels
 * (`none`, `below_mev`, `productive`, `above_mav`) using the exact same MEV/MAV
 * targets and 30-day weekly-average normalization (`30 / 7`) as `profileStats.ts`.
 */
export function resolveHeatmapZoneLevels(
  muscleVolumeRows: readonly MuscleVolumeRowInput[],
  period: MuscleVolumePeriod,
): Record<MuscleKey, HeatmapZoneLevel> {
  const { weeksDivisor } = getMuscleVolumePeriodBounds(period);
  const isWeeklyAverage = period === '30d';
  const setsByMuscle = aggregateSetsByCanonicalMuscle(muscleVolumeRows);

  const levels = {} as Record<MuscleKey, HeatmapZoneLevel>;

  for (const muscleKey of CANONICAL_MUSCLE_KEYS) {
    const totalSets = setsByMuscle.get(muscleKey) ?? 0;
    if (totalSets <= 0) {
      levels[muscleKey] = 'none';
      continue;
    }

    const weeklyEquivalentSets = isWeeklyAverage
      ? roundClean(totalSets / weeksDivisor, 1)
      : roundClean(totalSets, 1);

    const target = getMuscleVolumeTarget(muscleKey);
    const zone = classifyMuscleVolumeZone(weeklyEquivalentSets, target);
    levels[muscleKey] = zone === 'zero' ? 'none' : zone;
  }

  return levels;
}

/**
 * Maps a domain muscle volume zone (`HeatmapZoneLevel` or `MuscleVolumeZone`)
 * to its corresponding monochrome 3-tone Electric Indigo token key on `theme.muscleVolume`.
 */
export function getMuscleVolumeTokenKey(
  level: HeatmapZoneLevel | MuscleVolumeZone,
): MuscleVolumeTokenKey {
  switch (level) {
    case 'below_mev':
      return 'belowMev';
    case 'productive':
      return 'productive';
    case 'above_mav':
      return 'aboveMav';
    case 'none':
    case 'zero':
      return 'none';
  }
}

/**
 * Returns the reusable theme color tokens for a muscle volume zone across
 * the 2D/3D body heatmap, volume analysis bars, legends, and drill-down sheets.
 */
export function getMuscleVolumeZoneColors(
  level: HeatmapZoneLevel | MuscleVolumeZone,
  theme: ThemeTokens,
): MuscleVolumeZoneColorTokens {
  return theme.muscleVolume[getMuscleVolumeTokenKey(level)];
}

/**
 * Resolves calibrated SVG/3D overlay gradient stops and fill opacity for the
 * 3-layer anatomical rendering stack (base clay -> saturated 3-tone indigo
 * RadialGradient fills -> 3D muscle fiber shading PNG on top):
 * - `none`: neutral transparent (untouched base clay anatomy)
 * - `below_mev`: luminous lavender / light indigo (`fillOpacity` 0.76)
 * - `productive`: brand Electric Indigo (`theme.brand.primary`, `fillOpacity` 0.80)
 * - `above_mav`: deep saturated dark indigo (`fillOpacity` 0.84) that reads
 *   clearly darker than primary without appearing grey or black on OLED dark surfaces
 * - Zero contour stroke on unselected muscles so the inset body silhouette stays
 *   razor-clean on pure black OLED (`obsidian`) with zero jagged border artifacts.
 */
export function resolveHeatmapZoneOverlayVisual(
  level: HeatmapZoneLevel,
  isSelected: boolean,
  theme: ThemeTokens,
): HeatmapZoneVisualSpec {
  const tokenKey = getMuscleVolumeTokenKey(level);
  const colors = theme.muscleVolume[tokenKey];

  const selectionStroke = isSelected ? theme.text.primary : 'transparent';
  const selectionStrokeOpacity = isSelected ? 0.9 : 0;
  const selectionStrokeWidth = isSelected ? 2 : 0;

  switch (level) {
    case 'below_mev':
      return {
        level,
        tokenKey,
        fill: colors.fill,
        gradientCenter: colors.gradientCenter,
        gradientEdge: colors.gradientEdge,
        fillOpacity: 0.76,
        stroke: selectionStroke,
        strokeOpacity: selectionStrokeOpacity,
        strokeWidth: selectionStrokeWidth,
      };
    case 'productive':
      return {
        level,
        tokenKey,
        fill: colors.fill,
        gradientCenter: colors.gradientCenter,
        gradientEdge: colors.gradientEdge,
        fillOpacity: 0.8,
        stroke: selectionStroke,
        strokeOpacity: selectionStrokeOpacity,
        strokeWidth: selectionStrokeWidth,
      };
    case 'above_mav':
      return {
        level,
        tokenKey,
        fill: colors.fill,
        gradientCenter: colors.gradientCenter,
        gradientEdge: colors.gradientEdge,
        fillOpacity: 0.84,
        stroke: selectionStroke,
        strokeOpacity: selectionStrokeOpacity,
        strokeWidth: selectionStrokeWidth,
      };
    case 'none':
      return {
        level,
        tokenKey,
        fill: colors.fill,
        gradientCenter: colors.gradientCenter,
        gradientEdge: colors.gradientEdge,
        fillOpacity: 0,
        stroke: selectionStroke,
        strokeOpacity: selectionStrokeOpacity,
        strokeWidth: selectionStrokeWidth,
      };
  }
}

/**
 * Computes the 3 structural muscle balance ratios (Push vs Pull, Quads vs Hamstrings/Glutes,
 * Upper vs Lower) strictly from real canonical muscle groups.
 * Handles 0-set cases cleanly without `NaN` or `Infinity`.
 */
export function computeMuscleBalanceRatios(
  muscleVolumeRows: readonly MuscleVolumeRowInput[],
): MuscleBalanceRatioItem[] {
  const setsByMuscle = aggregateSetsByCanonicalMuscle(muscleVolumeRows);

  const sumGroup = (muscles: readonly HeatmapMuscleKey[]): number => {
    let sum = 0;
    for (const key of muscles) {
      sum += setsByMuscle.get(key) ?? 0;
    }
    return roundClean(sum, 1);
  };

  return MUSCLE_BALANCE_DEFINITIONS.map((def) => {
    const leftSets = sumGroup(def.leftMuscles);
    const rightSets = sumGroup(def.rightMuscles);
    const total = leftSets + rightSets;

    if (total <= 0) {
      return {
        id: def.id,
        title: def.title,
        leftLabel: def.leftLabel,
        rightLabel: def.rightLabel,
        leftSets: 0,
        rightSets: 0,
        leftPct: 0,
        rightPct: 0,
        ratioText: '—',
        status: 'no_data',
        statusLabel: 'Dati insufficienti',
      };
    }

    if (leftSets > 0 && rightSets <= 0) {
      return {
        id: def.id,
        title: def.title,
        leftLabel: def.leftLabel,
        rightLabel: def.rightLabel,
        leftSets,
        rightSets: 0,
        leftPct: 100,
        rightPct: 0,
        ratioText: `${formatItalianNumber(leftSets)} : 0`,
        status: 'skew_left',
        statusLabel: def.skewLeftLabel,
      };
    }

    if (leftSets <= 0 && rightSets > 0) {
      return {
        id: def.id,
        title: def.title,
        leftLabel: def.leftLabel,
        rightLabel: def.rightLabel,
        leftSets: 0,
        rightSets,
        leftPct: 0,
        rightPct: 100,
        ratioText: `0 : ${formatItalianNumber(rightSets)}`,
        status: 'skew_right',
        statusLabel: def.skewRightLabel,
      };
    }

    const leftPct = roundClean((leftSets / total) * 100, 1);
    const rightPct = roundClean(100 - leftPct, 1);

    const isLeftDominant = leftSets >= rightSets;
    const dominantRatio = isLeftDominant
      ? leftSets / rightSets
      : rightSets / leftSets;
    const formattedRatio = formatItalianNumber(dominantRatio);
    const ratioText = isLeftDominant
      ? `${formattedRatio} : 1`
      : `1 : ${formattedRatio}`;

    let status: MuscleBalanceStatus;
    let statusLabel: string;

    if (dominantRatio <= MUSCLE_BALANCE_TOLERANCE) {
      status = 'balanced';
      statusLabel = 'Equilibrato';
    } else if (isLeftDominant) {
      status = 'skew_left';
      statusLabel = def.skewLeftLabel;
    } else {
      status = 'skew_right';
      statusLabel = def.skewRightLabel;
    }

    return {
      id: def.id,
      title: def.title,
      leftLabel: def.leftLabel,
      rightLabel: def.rightLabel,
      leftSets,
      rightSets,
      leftPct,
      rightPct,
      ratioText,
      status,
      statusLabel,
    };
  });
}
