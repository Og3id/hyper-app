import anatomyGeometry from '../../../assets/anatomy/anatomy_geometry.json';

import type { HeatmapMuscleKey, HeatmapZoneLevel } from '@/domain/muscleBalance';
import type { MuscleKey } from '@/types/domain';

export const ANATOMY_GEOMETRY_VERSION = anatomyGeometry.version;
export const ANATOMY_IMAGE_WIDTH = anatomyGeometry.canvasWidth;
export const ANATOMY_IMAGE_HEIGHT = anatomyGeometry.canvasHeight;
export const ANATOMY_ASPECT_RATIO = ANATOMY_IMAGE_WIDTH / ANATOMY_IMAGE_HEIGHT;
export const ANATOMY_VIEWBOX = anatomyGeometry.viewBox;
export const ANATOMY_CENTER_X = anatomyGeometry.centerX;
export const ANATOMY_FILL_RULE: 'evenodd' | 'nonzero' =
  anatomyGeometry.fillRule === 'nonzero' ? 'nonzero' : 'evenodd';

/**
 * Exact pixel-snapped body silhouette clip paths from `assets/anatomy/anatomy_geometry.json` (v4).
 * Clipping fills and shading inside these paths guarantees zero indigo bleed or halo outside the body.
 */
export const FRONT_BODY_CLIP_PATH = anatomyGeometry.silhouetteClipPathFront;
export const BACK_BODY_CLIP_PATH = anatomyGeometry.silhouetteClipPathBack;

export type FrontGeometryMuscleKey = keyof typeof anatomyGeometry.musclePaths.front;
export type BackGeometryMuscleKey = keyof typeof anatomyGeometry.musclePaths.back;
export type AnatomyGeometryMuscleKey =
  | FrontGeometryMuscleKey
  | BackGeometryMuscleKey;

export interface AnatomyOverlayPath {
  readonly id: string;
  readonly muscleKey: HeatmapMuscleKey;
  readonly geometryKey: AnatomyGeometryMuscleKey;
  readonly d: string;
}

/**
 * Exhaustive 1:1 compile-time bijection from all 16 `anatomy_geometry.json` (v4)
 * muscle group keys to canonical HYPER `HeatmapMuscleKey` domain IDs:
 * - `upper_back` -> `back_upper`
 * - `lats` -> `back_lats`
 * - All remaining 14 keys map identically 1:1.
 */
export const ANATOMY_GEOMETRY_MUSCLE_MAP: Readonly<
  Record<AnatomyGeometryMuscleKey, HeatmapMuscleKey>
> = {
  neck: 'neck',
  upper_back: 'back_upper',
  shoulders: 'shoulders',
  chest: 'chest',
  lats: 'back_lats',
  abs: 'abs',
  lower_back: 'lower_back',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  abductors: 'abductors',
  adductors: 'adductors',
  quads: 'quads',
  glutes: 'glutes',
  hamstrings: 'hamstrings',
  calves: 'calves',
};

/**
 * Exhaustive compile-time mapping from `anatomy_geometry.json` (`musclePaths.front`, 13 groups)
 * to canonical HYPER `HeatmapMuscleKey` domain IDs.
 */
export const FRONT_GEOMETRY_MUSCLE_MAP: Readonly<
  Record<FrontGeometryMuscleKey, HeatmapMuscleKey>
> = {
  neck: ANATOMY_GEOMETRY_MUSCLE_MAP.neck,
  upper_back: ANATOMY_GEOMETRY_MUSCLE_MAP.upper_back,
  shoulders: ANATOMY_GEOMETRY_MUSCLE_MAP.shoulders,
  chest: ANATOMY_GEOMETRY_MUSCLE_MAP.chest,
  lats: ANATOMY_GEOMETRY_MUSCLE_MAP.lats,
  abs: ANATOMY_GEOMETRY_MUSCLE_MAP.abs,
  biceps: ANATOMY_GEOMETRY_MUSCLE_MAP.biceps,
  triceps: ANATOMY_GEOMETRY_MUSCLE_MAP.triceps,
  forearms: ANATOMY_GEOMETRY_MUSCLE_MAP.forearms,
  abductors: ANATOMY_GEOMETRY_MUSCLE_MAP.abductors,
  adductors: ANATOMY_GEOMETRY_MUSCLE_MAP.adductors,
  quads: ANATOMY_GEOMETRY_MUSCLE_MAP.quads,
  calves: ANATOMY_GEOMETRY_MUSCLE_MAP.calves,
};

/**
 * Exhaustive compile-time mapping from `anatomy_geometry.json` (`musclePaths.back`, 14 groups)
 * to canonical HYPER `HeatmapMuscleKey` domain IDs.
 */
export const BACK_GEOMETRY_MUSCLE_MAP: Readonly<
  Record<BackGeometryMuscleKey, HeatmapMuscleKey>
> = {
  neck: ANATOMY_GEOMETRY_MUSCLE_MAP.neck,
  upper_back: ANATOMY_GEOMETRY_MUSCLE_MAP.upper_back,
  shoulders: ANATOMY_GEOMETRY_MUSCLE_MAP.shoulders,
  lats: ANATOMY_GEOMETRY_MUSCLE_MAP.lats,
  abs: ANATOMY_GEOMETRY_MUSCLE_MAP.abs,
  lower_back: ANATOMY_GEOMETRY_MUSCLE_MAP.lower_back,
  triceps: ANATOMY_GEOMETRY_MUSCLE_MAP.triceps,
  forearms: ANATOMY_GEOMETRY_MUSCLE_MAP.forearms,
  abductors: ANATOMY_GEOMETRY_MUSCLE_MAP.abductors,
  glutes: ANATOMY_GEOMETRY_MUSCLE_MAP.glutes,
  quads: ANATOMY_GEOMETRY_MUSCLE_MAP.quads,
  adductors: ANATOMY_GEOMETRY_MUSCLE_MAP.adductors,
  hamstrings: ANATOMY_GEOMETRY_MUSCLE_MAP.hamstrings,
  calves: ANATOMY_GEOMETRY_MUSCLE_MAP.calves,
};

const FRONT_RENDER_ORDER: readonly FrontGeometryMuscleKey[] = [
  'neck',
  'upper_back',
  'shoulders',
  'chest',
  'lats',
  'abs',
  'biceps',
  'triceps',
  'forearms',
  'abductors',
  'adductors',
  'quads',
  'calves',
] as const;

const BACK_RENDER_ORDER: readonly BackGeometryMuscleKey[] = [
  'neck',
  'upper_back',
  'shoulders',
  'lats',
  'abs',
  'lower_back',
  'triceps',
  'forearms',
  'abductors',
  'glutes',
  'quads',
  'adductors',
  'hamstrings',
  'calves',
] as const;

function buildGeometrySidePaths<TKey extends AnatomyGeometryMuscleKey>(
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
