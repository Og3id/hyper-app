import { describe, expect, it } from 'vitest';

import {
  ANATOMY_ASPECT_RATIO,
  ANATOMY_CENTER_X,
  ANATOMY_FILL_RULE,
  ANATOMY_GEOMETRY_MUSCLE_MAP,
  ANATOMY_GEOMETRY_VERSION,
  ANATOMY_IMAGE_HEIGHT,
  ANATOMY_IMAGE_WIDTH,
  ANATOMY_VIEWBOX,
  BACK_ANATOMY_PATHS,
  BACK_BODY_CLIP_PATH,
  BACK_GEOMETRY_MUSCLE_MAP,
  FRONT_ANATOMY_PATHS,
  FRONT_BODY_CLIP_PATH,
  FRONT_GEOMETRY_MUSCLE_MAP,
  buildActiveMusclesClipPath,
} from '@/components/profile/bodyHeatmapPaths';
import anatomyGeometry from '../../../assets/anatomy/anatomy_geometry.json';
import {
  computeMuscleBalanceRatios,
  getMuscleVolumeTokenKey,
  getMuscleVolumeZoneColors,
  resolveHeatmapZoneLevels,
  resolveHeatmapZoneOverlayVisual,
  type HeatmapMuscleKey,
  type MuscleVolumeRowInput,
} from '../muscleBalance';
import { cobaltTheme, highContrastTheme, obsidianTheme } from '@/theme/tokens';
import { CANONICAL_MUSCLE_KEYS } from '@/types/domain';

describe('resolveHeatmapZoneLevels', () => {
  it('maps every canonical muscle to none when no volume rows are provided', () => {
    const levels = resolveHeatmapZoneLevels([], 'week');

    for (const key of CANONICAL_MUSCLE_KEYS) {
      expect(levels[key]).toBe('none');
    }
  });

  it('classifies none, below_mev, productive (inclusive MEV/MAV bounds), and above_mav on week', () => {
    const rows: MuscleVolumeRowInput[] = [
      // chest target: MEV 8, MAV 18
      { muscleKey: 'chest', workingSets: 8 }, // exact MEV -> productive
      // shoulders target: MEV 8, MAV 18
      { muscleKey: 'shoulders', workingSets: 18 }, // exact MAV -> productive
      // biceps target: MEV 6, MAV 16
      { muscleKey: 'biceps', workingSets: 5.5 }, // < MEV -> below_mev
      // quads target: MEV 8, MAV 18
      { muscleKey: 'quads', workingSets: 19 }, // > MAV -> above_mav
      // calves target: MEV 6, MAV 16 (invalid / zero sets -> none)
      { muscleKey: 'calves', workingSets: 0 },
      { muscleKey: 'glutes', workingSets: -4 },
      { muscleKey: 'abs', workingSets: Number.NaN },
    ];

    const weekLevels = resolveHeatmapZoneLevels(rows, 'week');
    expect(weekLevels.chest).toBe('productive');
    expect(weekLevels.shoulders).toBe('productive');
    expect(weekLevels.biceps).toBe('below_mev');
    expect(weekLevels.quads).toBe('above_mav');
    expect(weekLevels.calves).toBe('none');
    expect(weekLevels.glutes).toBe('none');
    expect(weekLevels.abs).toBe('none');
    expect(weekLevels.back_lats).toBe('none');
  });

  it('normalizes 30d totals to weekly averages (30/7) matching profileStats MEV/MAV thresholds', () => {
    const rows: MuscleVolumeRowInput[] = [
      // chest (MEV 8, MAV 18): 43 sets in 30d -> 10.0/sett. -> productive
      { muscleKey: 'chest', workingSets: 43 },
      // quads (MEV 8, MAV 18): 90 sets in 30d -> 21.0/sett. -> above_mav
      { muscleKey: 'quads', workingSets: 90 },
      // biceps (MEV 6, MAV 16): 12 sets in 30d -> 2.8/sett. -> below_mev
      { muscleKey: 'biceps', workingSets: 12 },
      // back_lats (MEV 8, MAV 18): 18 sets in 30d -> 4.2/sett. -> below_mev (would be productive on week!)
      { muscleKey: 'back_lats', workingSets: 18 },
    ];

    const levels30d = resolveHeatmapZoneLevels(rows, '30d');
    expect(levels30d.chest).toBe('productive');
    expect(levels30d.quads).toBe('above_mav');
    expect(levels30d.biceps).toBe('below_mev');
    expect(levels30d.back_lats).toBe('below_mev');
    expect(levels30d.hamstrings).toBe('none');
  });

  it('normalizes legacy aliases and aggregates duplicate rows for the same muscle', () => {
    const rows: MuscleVolumeRowInput[] = [
      { muscleKey: 'chest', workingSets: 5 },
      { muscleKey: 'petto', workingSets: 5 }, // total 10 -> productive for chest (MEV 8)
    ];

    const levels = resolveHeatmapZoneLevels(rows, 'week');
    expect(levels.chest).toBe('productive');
  });
});

describe('computeMuscleBalanceRatios', () => {
  it('returns no_data with safe placeholder ratio when there are 0 total sets', () => {
    const ratios = computeMuscleBalanceRatios([]);

    expect(ratios).toHaveLength(3);
    expect(ratios.map((r) => r.id)).toEqual([
      'push_pull',
      'quads_posterior',
      'upper_lower',
    ]);

    for (const ratio of ratios) {
      expect(ratio.leftSets).toBe(0);
      expect(ratio.rightSets).toBe(0);
      expect(ratio.leftPct).toBe(0);
      expect(ratio.rightPct).toBe(0);
      expect(ratio.ratioText).toBe('—');
      expect(ratio.status).toBe('no_data');
      expect(ratio.statusLabel).toBe('Dati insufficienti');
    }
  });

  it('handles zero on right side or zero on left side without NaN or Infinity', () => {
    const onlyLeftRows: MuscleVolumeRowInput[] = [
      { muscleKey: 'chest', workingSets: 8 },
      { muscleKey: 'shoulders', workingSets: 4 }, // Push = 12, Pull = 0
      { muscleKey: 'quads', workingSets: 10.5 }, // Quads = 10.5, Ham/Glutes = 0
    ];

    const leftOnly = computeMuscleBalanceRatios(onlyLeftRows);
    const pushPull = leftOnly.find((r) => r.id === 'push_pull')!;
    expect(pushPull.leftSets).toBe(12);
    expect(pushPull.rightSets).toBe(0);
    expect(pushPull.leftPct).toBe(100);
    expect(pushPull.rightPct).toBe(0);
    expect(pushPull.ratioText).toBe('12 : 0');
    expect(pushPull.ratioText).not.toContain('NaN');
    expect(pushPull.ratioText).not.toContain('Infinity');
    expect(pushPull.status).toBe('skew_left');
    expect(pushPull.statusLabel).toBe('Prevalenza Spinta');

    const quadsPost = leftOnly.find((r) => r.id === 'quads_posterior')!;
    expect(quadsPost.leftSets).toBe(10.5);
    expect(quadsPost.rightSets).toBe(0);
    expect(quadsPost.ratioText).toBe('10,5 : 0');
    expect(quadsPost.status).toBe('skew_left');
    expect(quadsPost.statusLabel).toBe('Prevalenza Quadricipiti');

    const onlyRightRows: MuscleVolumeRowInput[] = [
      { muscleKey: 'back_lats', workingSets: 6 },
      { muscleKey: 'biceps', workingSets: 4 }, // Push = 0, Pull = 10
      { muscleKey: 'hamstrings', workingSets: 6 },
      { muscleKey: 'glutes', workingSets: 4 }, // Quads = 0, Post = 10
    ];

    const rightOnly = computeMuscleBalanceRatios(onlyRightRows);
    const pullOnly = rightOnly.find((r) => r.id === 'push_pull')!;
    expect(pullOnly.leftSets).toBe(0);
    expect(pullOnly.rightSets).toBe(10);
    expect(pullOnly.leftPct).toBe(0);
    expect(pullOnly.rightPct).toBe(100);
    expect(pullOnly.ratioText).toBe('0 : 10');
    expect(pullOnly.status).toBe('skew_right');
    expect(pullOnly.statusLabel).toBe('Prevalenza Tirata');

    const postOnly = rightOnly.find((r) => r.id === 'quads_posterior')!;
    expect(postOnly.leftSets).toBe(0);
    expect(postOnly.rightSets).toBe(10);
    expect(postOnly.ratioText).toBe('0 : 10');
    expect(postOnly.status).toBe('skew_right');
    expect(postOnly.statusLabel).toBe('Prevalenza Posteriore');
  });

  it('classifies balanced ratios with Italian decimal formatting and clean percentages summing to 100', () => {
    const rows: MuscleVolumeRowInput[] = [
      // Push = 14 (chest 8 + shoulders 4 + triceps 2), Pull = 12 (lats 6 + upper 4 + biceps 2) -> 1,2 : 1
      { muscleKey: 'chest', workingSets: 8 },
      { muscleKey: 'shoulders', workingSets: 4 },
      { muscleKey: 'triceps', workingSets: 2 },
      { muscleKey: 'back_lats', workingSets: 6 },
      { muscleKey: 'back_upper', workingSets: 4 },
      { muscleKey: 'biceps', workingSets: 2 },
      // Quads = 12, Hamstrings+Glutes = 12 -> 1 : 1
      { muscleKey: 'quads', workingSets: 12 },
      { muscleKey: 'hamstrings', workingSets: 6 },
      { muscleKey: 'glutes', workingSets: 6 },
      // Calves = 4 -> Lower total = 28, Upper total = 26 -> 1 : 1,1
      { muscleKey: 'calves', workingSets: 4 },
    ];

    const ratios = computeMuscleBalanceRatios(rows);

    const pushPull = ratios.find((r) => r.id === 'push_pull')!;
    expect(pushPull.leftSets).toBe(14);
    expect(pushPull.rightSets).toBe(12);
    expect(pushPull.leftPct + pushPull.rightPct).toBe(100);
    expect(pushPull.ratioText).toBe('1,2 : 1');
    expect(pushPull.status).toBe('balanced');
    expect(pushPull.statusLabel).toBe('Equilibrato');

    const quadsPost = ratios.find((r) => r.id === 'quads_posterior')!;
    expect(quadsPost.leftSets).toBe(12);
    expect(quadsPost.rightSets).toBe(12);
    expect(quadsPost.leftPct).toBe(50);
    expect(quadsPost.rightPct).toBe(50);
    expect(quadsPost.ratioText).toBe('1 : 1');
    expect(quadsPost.status).toBe('balanced');

    const upperLower = ratios.find((r) => r.id === 'upper_lower')!;
    expect(upperLower.leftSets).toBe(26);
    expect(upperLower.rightSets).toBe(28);
    expect(upperLower.leftPct + upperLower.rightPct).toBe(100);
    expect(upperLower.ratioText).toBe('1 : 1,1');
    expect(upperLower.status).toBe('balanced');
  });

  it('detects skew_left and skew_right when ratio exceeds tolerance and ignores invalid/non-canonical values', () => {
    const rows: MuscleVolumeRowInput[] = [
      // Push = 20, Pull = 10 -> 2 : 1 -> skew_left
      { muscleKey: 'chest', workingSets: 12 },
      { muscleKey: 'shoulders', workingSets: 8 },
      { muscleKey: 'back_lats', workingSets: 6 },
      { muscleKey: 'biceps', workingSets: 4 },
      // Quads = 6, Hamstrings+Glutes = 15 -> 1 : 2,5 -> skew_right
      { muscleKey: 'quads', workingSets: 6 },
      { muscleKey: 'hamstrings', workingSets: 9 },
      { muscleKey: 'glutes', workingSets: 6 },
      // Invalid sets ignored
      { muscleKey: 'triceps', workingSets: -5 },
      { muscleKey: 'forearms', workingSets: Number.NaN },
      // Upper total = 30, Lower total = 21 -> 1,4 : 1 -> skew_left
    ];

    const ratios = computeMuscleBalanceRatios(rows);

    const pushPull = ratios.find((r) => r.id === 'push_pull')!;
    expect(pushPull.ratioText).toBe('2 : 1');
    expect(pushPull.status).toBe('skew_left');
    expect(pushPull.statusLabel).toBe('Prevalenza Spinta');

    const quadsPost = ratios.find((r) => r.id === 'quads_posterior')!;
    expect(quadsPost.ratioText).toBe('1 : 2,5');
    expect(quadsPost.status).toBe('skew_right');
    expect(quadsPost.statusLabel).toBe('Prevalenza Posteriore');

    const upperLower = ratios.find((r) => r.id === 'upper_lower')!;
    expect(upperLower.leftSets).toBe(30);
    expect(upperLower.rightSets).toBe(21);
    expect(upperLower.ratioText).toBe('1,4 : 1');
    expect(upperLower.status).toBe('skew_left');
    expect(upperLower.statusLabel).toBe('Prevalenza Parte Alta');
  });
});

function parseHexRgb(hex: string): readonly [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) {
    throw new Error(`Expected 6-digit hex color, received: ${hex}`);
  }
  const intVal = Number.parseInt(match[1], 16);
  return [(intVal >> 16) & 255, (intVal >> 8) & 255, intVal & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928
      ? srgb / 12.92
      : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('Monochrome 3-tone brand muscle volume scale & heatmap overlay visuals', () => {
  it('maps both HeatmapZoneLevel and MuscleVolumeZone aliases to the right token keys', () => {
    expect(getMuscleVolumeTokenKey('none')).toBe('none');
    expect(getMuscleVolumeTokenKey('zero')).toBe('none');
    expect(getMuscleVolumeTokenKey('below_mev')).toBe('belowMev');
    expect(getMuscleVolumeTokenKey('productive')).toBe('productive');
    expect(getMuscleVolumeTokenKey('above_mav')).toBe('aboveMav');
  });

  it('uses a strictly progressive 3-tone brand scale with brand primary for MEV–MAV across all 3 themes', () => {
    for (const theme of [obsidianTheme, cobaltTheme, highContrastTheme]) {
      const none = getMuscleVolumeZoneColors('none', theme);
      const below = getMuscleVolumeZoneColors('below_mev', theme);
      const productive = getMuscleVolumeZoneColors('productive', theme);
      const above = getMuscleVolumeZoneColors('above_mav', theme);

      expect(none.fill).toBe('transparent');
      expect(productive.fill).toBe(theme.brand.primary);
      expect(productive.swatch).toBe(theme.brand.primary);

      // All 3 active tones are distinct hex colors
      expect(new Set([below.fill, productive.fill, above.fill]).size).toBe(3);

      // Every active tone belongs to its theme's hue family (indigo B > R > G; cobalt blue B > G > R)
      for (const zone of [below, productive, above]) {
        for (const hex of [zone.fill, zone.gradientCenter, zone.gradientEdge]) {
          const [r, g, b] = parseHexRgb(hex);
          if (theme.mode === 'cobalt') {
            expect(b).toBeGreaterThan(g);
            expect(g).toBeGreaterThan(r);
          } else {
            expect(b).toBeGreaterThan(r);
            expect(r).toBeGreaterThan(g);
          }
        }
        // Radial gradient highlight center is brighter than outer edge
        expect(relativeLuminance(zone.gradientCenter)).toBeGreaterThan(
          relativeLuminance(zone.fill),
        );
        expect(relativeLuminance(zone.fill)).toBeGreaterThan(
          relativeLuminance(zone.gradientEdge),
        );
      }

      // Strictly decreasing non-overlapping luminance: < MEV > MEV–MAV > > MAV
      expect(relativeLuminance(below.gradientEdge)).toBeGreaterThan(
        relativeLuminance(productive.gradientCenter),
      );
      expect(relativeLuminance(productive.gradientEdge)).toBeGreaterThan(
        relativeLuminance(above.gradientCenter),
      );

      // > MAV remains saturated deep blue/indigo (not near-grey/black)
      const [aboveR, aboveG, aboveB] = parseHexRgb(above.fill);
      expect(aboveB - aboveR).toBeGreaterThanOrEqual(100);
      expect(aboveB - aboveG).toBeGreaterThanOrEqual(
        theme.mode === 'cobalt' ? 75 : 120,
      );
    }
  });

  it('calibrates high-saturation 3-layer overlay fillOpacity progressively and highlights selection', () => {
    for (const theme of [obsidianTheme, cobaltTheme, highContrastTheme]) {
      const noneVisual = resolveHeatmapZoneOverlayVisual('none', false, theme);
      const belowVisual = resolveHeatmapZoneOverlayVisual(
        'below_mev',
        false,
        theme,
      );
      const productiveVisual = resolveHeatmapZoneOverlayVisual(
        'productive',
        false,
        theme,
      );
      const aboveVisual = resolveHeatmapZoneOverlayVisual(
        'above_mav',
        false,
        theme,
      );

      expect(noneVisual.fill).toBe('transparent');
      expect(noneVisual.fillOpacity).toBe(0);
      expect(noneVisual.stroke).toBe('transparent');
      expect(noneVisual.strokeWidth).toBe(0);

      expect(belowVisual.fill).toBe(theme.muscleVolume.belowMev.fill);
      expect(belowVisual.gradientCenter).toBe(
        theme.muscleVolume.belowMev.gradientCenter,
      );
      expect(belowVisual.gradientEdge).toBe(
        theme.muscleVolume.belowMev.gradientEdge,
      );
      expect(productiveVisual.fill).toBe(theme.brand.primary);
      expect(aboveVisual.fill).toBe(theme.muscleVolume.aboveMav.fill);

      // Calibrated fillOpacity (0.76–0.84) with zero stroke on unselected muscles to prevent jagged edges on obsidian
      expect(belowVisual.fillOpacity).toBeGreaterThanOrEqual(0.76);
      expect(aboveVisual.fillOpacity).toBeLessThanOrEqual(0.84);
      expect(belowVisual.fillOpacity).toBeLessThan(productiveVisual.fillOpacity);
      expect(productiveVisual.fillOpacity).toBeLessThan(
        aboveVisual.fillOpacity,
      );

      for (const visual of [belowVisual, productiveVisual, aboveVisual]) {
        expect(visual.stroke).toBe('transparent');
        expect(visual.strokeOpacity).toBe(0);
        expect(visual.strokeWidth).toBe(0);
      }

      const selectedAbove = resolveHeatmapZoneOverlayVisual(
        'above_mav',
        true,
        theme,
      );
      expect(selectedAbove.stroke).toBe(theme.text.primary);
      expect(selectedAbove.strokeWidth).toBeGreaterThan(aboveVisual.strokeWidth);
    }
  });
});

function extractSvgPathPoints(
  d: string,
): readonly (readonly [number, number])[] {
  const tokens = d.match(/[MLCZ]|-?\d+(?:\.\d+)?/g);
  if (!tokens) {
    return [];
  }
  const points: [number, number][] = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    const pairCount = cmd === 'M' || cmd === 'L' ? 1 : cmd === 'C' ? 3 : 0;
    for (let pair = 0; pair < pairCount; pair++) {
      points.push([Number(tokens[i++]), Number(tokens[i++])]);
    }
  }
  return points;
}

function isPointInsidePolygon(
  x: number,
  y: number,
  polygon: readonly (readonly [number, number])[],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

describe('600x1100 anatomical heatmap geometry (v4) pixel-snapped contours', () => {
  it('uses exact v4 600x1100 geometry, evenodd fillRule, centerX, and silhouette clip paths from anatomy_geometry.json', () => {
    expect(ANATOMY_GEOMETRY_VERSION).toBe(4);
    expect(ANATOMY_FILL_RULE).toBe('evenodd');
    expect(anatomyGeometry.fillRule).toBe('evenodd');
    expect(ANATOMY_IMAGE_WIDTH).toBe(600);
    expect(ANATOMY_IMAGE_HEIGHT).toBe(1100);
    expect(ANATOMY_ASPECT_RATIO).toBeCloseTo(600 / 1100, 6);
    expect(ANATOMY_VIEWBOX).toBe('0 0 600 1100');
    expect(ANATOMY_CENTER_X).toBe(300);
    expect(anatomyGeometry.muscleGroups).toHaveLength(16);
    expect(FRONT_BODY_CLIP_PATH).toBe(anatomyGeometry.silhouetteClipPathFront);
    expect(BACK_BODY_CLIP_PATH).toBe(anatomyGeometry.silhouetteClipPathBack);
    expect(FRONT_BODY_CLIP_PATH.startsWith('M')).toBe(true);
    expect(FRONT_BODY_CLIP_PATH.endsWith('Z')).toBe(true);
    expect(BACK_BODY_CLIP_PATH.startsWith('M')).toBe(true);
    expect(BACK_BODY_CLIP_PATH.endsWith('Z')).toBe(true);
  });

  it('uses exclusively verbatim paths from anatomy_geometry.json with zero legacy hardcoded paths', () => {
    const frontExpectedKeys = Object.keys(anatomyGeometry.musclePaths.front);
    const backExpectedKeys = Object.keys(anatomyGeometry.musclePaths.back);

    expect(frontExpectedKeys).toHaveLength(13);
    expect(backExpectedKeys).toHaveLength(14);
    expect(Object.keys(FRONT_GEOMETRY_MUSCLE_MAP).sort()).toEqual(
      [...frontExpectedKeys].sort(),
    );
    expect(Object.keys(BACK_GEOMETRY_MUSCLE_MAP).sort()).toEqual(
      [...backExpectedKeys].sort(),
    );
    expect(Object.keys(ANATOMY_GEOMETRY_MUSCLE_MAP).sort()).toEqual(
      [...anatomyGeometry.muscleGroups].sort(),
    );

    const expectedFrontPaths = Object.values(
      anatomyGeometry.musclePaths.front,
    ).flat();
    const expectedBackPaths = Object.values(
      anatomyGeometry.musclePaths.back,
    ).flat();

    expect(FRONT_ANATOMY_PATHS).toHaveLength(expectedFrontPaths.length);
    expect(BACK_ANATOMY_PATHS).toHaveLength(expectedBackPaths.length);

    const frontPathSet = new Set(FRONT_ANATOMY_PATHS.map((p) => p.d));
    for (const [key, rawPaths] of Object.entries(
      anatomyGeometry.musclePaths.front,
    )) {
      for (const d of rawPaths) {
        expect(
          frontPathSet.has(d),
          `Expected verbatim front path for "${key}" from anatomy_geometry.json`,
        ).toBe(true);
      }
    }

    const backPathSet = new Set(BACK_ANATOMY_PATHS.map((p) => p.d));
    for (const [key, rawPaths] of Object.entries(
      anatomyGeometry.musclePaths.back,
    )) {
      for (const d of rawPaths) {
        expect(
          backPathSet.has(d),
          `Expected verbatim back path for "${key}" from anatomy_geometry.json`,
        ).toBe(true);
      }
    }
  });

  it('maps all 16 v4 geometry keys 1:1 to every canonical HeatmapMuscleKey with valid in-bounds coordinates', () => {
    const validHeatmapKeys = new Set(
      CANONICAL_MUSCLE_KEYS.filter(
        (key): key is HeatmapMuscleKey => key !== 'full_body',
      ),
    );
    const allPaths = [...FRONT_ANATOMY_PATHS, ...BACK_ANATOMY_PATHS];
    const coveredMuscles = new Set(allPaths.map((p) => p.muscleKey));

    expect(validHeatmapKeys.size).toBe(16);
    expect(coveredMuscles.size).toBe(16);
    expect([...coveredMuscles].sort()).toEqual([...validHeatmapKeys].sort());

    // Verify exact 1:1 domain ID mappings (including canonical renames upper_back -> back_upper & lats -> back_lats)
    expect(ANATOMY_GEOMETRY_MUSCLE_MAP).toEqual({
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
    });

    // All path IDs must be unique and every coordinate must stay inside 0..600 x 0..1100
    const seenIds = new Set<string>();
    for (const region of allPaths) {
      expect(seenIds.has(region.id)).toBe(false);
      seenIds.add(region.id);
      expect(/^M\s*-?\d/.test(region.d)).toBe(true);
      expect(region.d.endsWith('Z')).toBe(true);

      const points = extractSvgPathPoints(region.d);
      expect(points.length).toBeGreaterThanOrEqual(4);
      for (const [x, y] of points) {
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(ANATOMY_IMAGE_WIDTH);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(ANATOMY_IMAGE_HEIGHT);
      }
    }

    // Front abs stay cleanly above the groin area (y <= 550)
    const frontAbsPaths = FRONT_ANATOMY_PATHS.filter(
      (p) => p.muscleKey === 'abs',
    );
    expect(frontAbsPaths.length).toBeGreaterThanOrEqual(1);
    for (const region of frontAbsPaths) {
      const maxY = Math.max(...extractSvgPathPoints(region.d).map(([, y]) => y));
      expect(maxY).toBeLessThanOrEqual(550);
    }

    // Non-muscle landmarks (head, hands, feet, patellas, tibialis anterior, Achilles tendons, groin) stay uncolored
    const frontPolygons = FRONT_ANATOMY_PATHS.map((p) =>
      extractSvgPathPoints(p.d),
    );
    const frontExcludedLandmarks: readonly (readonly [string, number, number])[] =
      [
        ['head', 300, 90],
        ['left_hand', 52, 540],
        ['right_hand', 548, 540],
        ['left_patella', 238, 795],
        ['right_patella', 362, 795],
        ['left_tibialis_anterior', 236, 900],
        ['right_tibialis_anterior', 364, 900],
        ['left_foot', 210, 1055],
        ['right_foot', 390, 1055],
        ['groin', 300, 560],
      ];
    for (const [landmark, x, y] of frontExcludedLandmarks) {
      const hit = frontPolygons.some((poly) =>
        isPointInsidePolygon(x, y, poly),
      );
      expect(hit, `Front ${landmark} (${x},${y}) must remain uncolored`).toBe(
        false,
      );
    }

    const backPolygons = BACK_ANATOMY_PATHS.map((p) =>
      extractSvgPathPoints(p.d),
    );
    const backExcludedLandmarks: readonly (readonly [string, number, number])[] =
      [
        ['head', 300, 80],
        ['left_hand', 52, 540],
        ['right_hand', 548, 540],
        ['left_achilles', 232, 990],
        ['right_achilles', 368, 990],
        ['left_foot', 210, 1055],
        ['right_foot', 390, 1055],
      ];
    for (const [landmark, x, y] of backExcludedLandmarks) {
      const hit = backPolygons.some((poly) => isPointInsidePolygon(x, y, poly));
      expect(hit, `Back ${landmark} (${x},${y}) must remain uncolored`).toBe(
        false,
      );
    }
  });

  it('lights up all 11 dual-sided muscles coherently on both Front and Back and isolates single-sided muscles', () => {
    const dualSidedMuscles: readonly HeatmapMuscleKey[] = [
      'neck',
      'back_upper',
      'shoulders',
      'back_lats',
      'abs',
      'triceps',
      'forearms',
      'abductors',
      'adductors',
      'quads',
      'calves',
    ];
    const frontOnlyMuscles: readonly HeatmapMuscleKey[] = ['chest', 'biceps'];
    const backOnlyMuscles: readonly HeatmapMuscleKey[] = [
      'lower_back',
      'glutes',
      'hamstrings',
    ];

    for (const muscleKey of dualSidedMuscles) {
      const levels = resolveHeatmapZoneLevels(
        [{ muscleKey, workingSets: 10 }],
        'week',
      );
      const frontClip = buildActiveMusclesClipPath(FRONT_ANATOMY_PATHS, levels);
      const backClip = buildActiveMusclesClipPath(BACK_ANATOMY_PATHS, levels);
      expect(
        frontClip.activeCount,
        `Dual-sided ${muscleKey} must activate on Front`,
      ).toBeGreaterThan(0);
      expect(
        backClip.activeCount,
        `Dual-sided ${muscleKey} must activate on Back`,
      ).toBeGreaterThan(0);
    }

    for (const muscleKey of frontOnlyMuscles) {
      const levels = resolveHeatmapZoneLevels(
        [{ muscleKey, workingSets: 10 }],
        'week',
      );
      expect(
        buildActiveMusclesClipPath(FRONT_ANATOMY_PATHS, levels).activeCount,
      ).toBeGreaterThan(0);
      expect(
        buildActiveMusclesClipPath(BACK_ANATOMY_PATHS, levels).activeCount,
      ).toBe(0);
    }

    for (const muscleKey of backOnlyMuscles) {
      const levels = resolveHeatmapZoneLevels(
        [{ muscleKey, workingSets: 10 }],
        'week',
      );
      expect(
        buildActiveMusclesClipPath(FRONT_ANATOMY_PATHS, levels).activeCount,
      ).toBe(0);
      expect(
        buildActiveMusclesClipPath(BACK_ANATOMY_PATHS, levels).activeCount,
      ).toBeGreaterThan(0);
    }
  });

  it('positions paired left/right v4 pixel-snapped contours symmetrically around centerX = 300', () => {
    const pairedGroups = [
      ...Object.entries(anatomyGeometry.musclePaths.front).map(
        ([k, paths]) => [`front.${k}`, paths] as const,
      ),
      ...Object.entries(anatomyGeometry.musclePaths.back).map(
        ([k, paths]) => [`back.${k}`, paths] as const,
      ),
    ].filter(([, paths]) => paths.length === 2);

    expect(pairedGroups.length).toBeGreaterThan(0);

    for (const [key, [dA, dB]] of pairedGroups) {
      const ptsA = extractSvgPathPoints(dA);
      const ptsB = extractSvgPathPoints(dB);
      const minXA = Math.min(...ptsA.map(([x]) => x));
      const minXB = Math.min(...ptsB.map(([x]) => x));
      const [leftPts, rightPts] = minXA <= minXB ? [ptsA, ptsB] : [ptsB, ptsA];

      const leftMinX = Math.min(...leftPts.map(([x]) => x));
      const leftMaxX = Math.max(...leftPts.map(([x]) => x));
      const rightMinX = Math.min(...rightPts.map(([x]) => x));
      const rightMaxX = Math.max(...rightPts.map(([x]) => x));

      const leftMinY = Math.min(...leftPts.map(([, y]) => y));
      const leftMaxY = Math.max(...leftPts.map(([, y]) => y));
      const rightMinY = Math.min(...rightPts.map(([, y]) => y));
      const rightMaxY = Math.max(...rightPts.map(([, y]) => y));

      expect(
        leftMaxX,
        `${key} left contour should stay left of centerX`,
      ).toBeLessThan(ANATOMY_CENTER_X);
      expect(
        rightMinX,
        `${key} right contour should stay right of centerX`,
      ).toBeGreaterThan(ANATOMY_CENTER_X);
      expect(
        Math.abs(leftMinX + rightMaxX - 2 * ANATOMY_CENTER_X),
        `${key} outer X symmetry`,
      ).toBeLessThanOrEqual(2.5);
      expect(
        Math.abs(leftMaxX + rightMinX - 2 * ANATOMY_CENTER_X),
        `${key} inner X symmetry`,
      ).toBeLessThanOrEqual(3);
      expect(
        Math.abs(leftMinY - rightMinY),
        `${key} top Y symmetry`,
      ).toBeLessThanOrEqual(3);
      expect(
        Math.abs(leftMaxY - rightMaxY),
        `${key} bottom Y symmetry`,
      ).toBeLessThanOrEqual(8.5);
    }
  });

  it('builds active-muscle shading clip paths strictly for muscles with sets > 0', () => {
    const emptyLevels = resolveHeatmapZoneLevels([], 'week');
    const emptyClip = buildActiveMusclesClipPath(
      FRONT_ANATOMY_PATHS,
      emptyLevels,
    );
    expect(emptyClip.activeCount).toBe(0);
    expect(emptyClip.pathD).toBe('');
    expect(emptyClip.signature).toBe('');

    const partialLevels = resolveHeatmapZoneLevels(
      [
        { muscleKey: 'chest', workingSets: 10 },
        { muscleKey: 'quads', workingSets: 20 },
      ],
      'week',
    );
    const activeFrontClip = buildActiveMusclesClipPath(
      FRONT_ANATOMY_PATHS,
      partialLevels,
    );
    // chest (2) + quads (2) = 4 active paths on front
    expect(activeFrontClip.activeCount).toBe(4);
    expect(activeFrontClip.signature).toBe(
      'f-chest-0_f-chest-1_f-quads-0_f-quads-1',
    );
    expect(activeFrontClip.pathD.length).toBeGreaterThan(0);

    // In v4 quads also peeks on Back (2 paths), while chest is front-only
    const activeBackClip = buildActiveMusclesClipPath(
      BACK_ANATOMY_PATHS,
      partialLevels,
    );
    expect(activeBackClip.activeCount).toBe(2);
    expect(activeBackClip.signature).toBe('b-quads-0_b-quads-1');

    // Front-only muscles (chest + biceps) leave Back completely unclipped
    const frontOnlyLevels = resolveHeatmapZoneLevels(
      [
        { muscleKey: 'chest', workingSets: 10 },
        { muscleKey: 'biceps', workingSets: 8 },
      ],
      'week',
    );
    const zeroBackClip = buildActiveMusclesClipPath(
      BACK_ANATOMY_PATHS,
      frontOnlyLevels,
    );
    expect(zeroBackClip.activeCount).toBe(0);
    expect(zeroBackClip.pathD).toBe('');
  });
});
