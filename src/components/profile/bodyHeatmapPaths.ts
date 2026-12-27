import anatomyGeometry from '../../../assets/anatomy/anatomy_geometry.json';

import type { HeatmapMuscleKey, HeatmapZoneLevel } from '@/domain/muscleBalance';
import type { MuscleKey } from '@/types/domain';

export const ANATOMY_GEOMETRY_VERSION = anatomyGeometry.version;
export const ANATOMY_IMAGE_WIDTH = anatomyGeometry.canvasWidth;
export const ANATOMY_IMAGE_HEIGHT = anatomyGeometry.canvasHeight;
export const ANATOMY_ASPECT_RATIO = ANATOMY_IMAGE_WIDTH / ANATOMY_IMAGE_HEIGHT;
export const ANATOMY_VIEWBOX = anatomyGeometry.viewBox;
export const ANATOMY_CENTER_X = anatomyGeometry.centerX;

/**
 * Exact pixel-snapped body silhouette clip paths from `assets/anatomy/anatomy_geometry.json` (v3).
 * Clipping fills and shading inside these paths guarantees zero indigo bleed or halo outside the body.
 */
export const FRONT_BODY_CLIP_PATH = anatomyGeometry.silhouetteClipPathFront;
export const BACK_BODY_CLIP_PATH = anatomyGeometry.silhouetteClipPathBack;

export type FrontGeometryMuscleKey = keyof typeof anatomyGeometry.musclePaths.front;
export type BackGeometryMuscleKey = keyof typeof anatomyGeometry.musclePaths.back;

export interface AnatomyOverlayPath {
  readonly id: string;
  readonly muscleKey: HeatmapMuscleKey;
  readonly geometryKey: string;
  readonly d: string;
}

/**
 * Exhaustive compile-time mapping from `anatomy_geometry.json` (`musclePaths.front`)
 * to canonical HYPER `HeatmapMuscleKey` domain IDs.
 * - `front_delts` & `side_delts` -> `shoulders`
 * - `traps_front` -> `back_upper` (collar continuity with back trapezius)
 * - `obliques` -> `abs` (domain consolidates obliques under `abs`; stays strictly above groin)
 */
export const FRONT_GEOMETRY_MUSCLE_MAP: Readonly<
  Record<FrontGeometryMuscleKey, HeatmapMuscleKey>
> = {
  traps_front: 'back_upper',
  front_delts: 'shoulders',
  side_delts: 'shoulders',
  chest: 'chest',
  biceps: 'biceps',
  forearms: 'forearms',
  obliques: 'abs',
  abs: 'abs',
  adductors: 'adductors',
  quads: 'quads',
  calves: 'calves',
};

/**
 * Exhaustive compile-time mapping from `anatomy_geometry.json` (`musclePaths.back`)
 * to canonical HYPER `HeatmapMuscleKey` domain IDs.
 * - `upper_back` (trapezius diamond + infraspinatus/teres) -> `back_upper`
 * - `rear_delts` -> `shoulders`
 * - `lats` -> `back_lats`
 */
export const BACK_GEOMETRY_MUSCLE_MAP: Readonly<
  Record<BackGeometryMuscleKey, HeatmapMuscleKey>
> = {
  upper_back: 'back_upper',
  rear_delts: 'shoulders',
  lats: 'back_lats',
  lower_back: 'lower_back',
  triceps: 'triceps',
  forearms: 'forearms',
  glutes: 'glutes',
  hamstrings: 'hamstrings',
  calves: 'calves',
};

const FRONT_RENDER_ORDER: readonly FrontGeometryMuscleKey[] = [
  'traps_front',
  'chest',
  'front_delts',
  'side_delts',
  'biceps',
  'forearms',
  'obliques',
  'abs',
  'adductors',
  'quads',
  'calves',
] as const;

const BACK_RENDER_ORDER: readonly BackGeometryMuscleKey[] = [
  'upper_back',
  'rear_delts',
  'lats',
  'lower_back',
  'triceps',
  'forearms',
  'glutes',
  'hamstrings',
  'calves',
] as const;

function buildGeometrySidePaths<TKey extends string>(
  sidePrefix: 'f' | 'b',
  order: readonly TKey[],
  pathsRecord: Readonly<Record<TKey, readonly string[]>>,
  muscleMap: Readonly<Record<TKey, HeatmapMuscleKey>>,
): AnatomyOverlayPath[] {
  const result: AnatomyOverlayPath[] = [];

  for (const geometryKey of order) {
    const muscleKey = muscleMap[geometryKey];
    const rawPaths = pathsRecord[geometryKey];
    rawPaths.forEach((d, index) => {
      result.push({
        id: `${sidePrefix}-${geometryKey}-${index}`,
        muscleKey,
        geometryKey,
        d,
      });
    });
  }

  return result;
}

export const FRONT_ANATOMY_PATHS: readonly AnatomyOverlayPath[] =
  buildGeometrySidePaths(
    'f',
    FRONT_RENDER_ORDER,
    anatomyGeometry.musclePaths.front,
    FRONT_GEOMETRY_MUSCLE_MAP,
  );

export const BACK_ANATOMY_PATHS: readonly AnatomyOverlayPath[] =
  buildGeometrySidePaths(
    'b',
    BACK_RENDER_ORDER,
    anatomyGeometry.musclePaths.back,
    BACK_GEOMETRY_MUSCLE_MAP,
  );

export interface ActiveMusclesClipSpec {
  readonly pathD: string;
  readonly signature: string;
  readonly activeCount: number;
}

/**
 * Builds a single combined SVG path string containing ONLY the active muscles (`level !== 'none'`)
 * on a body side, plus a deterministic signature string used to key the `<ClipPath>` id so
 * `react-native-svg` cleanly updates clipped shading overlays when the active set changes.
 */
export function buildActiveMusclesClipPath(
  paths: readonly AnatomyOverlayPath[],
  zoneLevels: Readonly<Record<MuscleKey, HeatmapZoneLevel>>,
): ActiveMusclesClipSpec {
  const activeDs: string[] = [];
  const activeIds: string[] = [];

  for (const region of paths) {
    const level = zoneLevels[region.muscleKey] ?? 'none';
    if (level === 'none') {
      continue;
    }
    activeDs.push(region.d);
    activeIds.push(region.id);
  }

  return {
    pathD: activeDs.join(' '),
    signature: activeIds.join('_'),
    activeCount: activeDs.length,
  };
}
