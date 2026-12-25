import anatomyGeometry from '../../../assets/anatomy/anatomy_geometry.json';

import type { HeatmapMuscleKey, HeatmapZoneLevel } from '@/domain/muscleBalance';
import type { MuscleKey } from '@/types/domain';

export const ANATOMY_IMAGE_WIDTH = anatomyGeometry.canvasWidth;
export const ANATOMY_IMAGE_HEIGHT = anatomyGeometry.canvasHeight;
export const ANATOMY_ASPECT_RATIO = ANATOMY_IMAGE_WIDTH / ANATOMY_IMAGE_HEIGHT;
export const ANATOMY_VIEWBOX = anatomyGeometry.viewBox;
export const ANATOMY_CENTER_X = anatomyGeometry.centerX;

export const FRONT_BODY_CLIP_PATH = anatomyGeometry.silhouetteClipPathFront;
export const BACK_BODY_CLIP_PATH = anatomyGeometry.silhouetteClipPathBack;
export const ANATOMICAL_BANDS_Y = anatomyGeometry.anatomicalBandsY;

export interface AnatomyRegionSeed {
  readonly id: string;
  readonly muscleKey: HeatmapMuscleKey;
  readonly d: string;
  readonly mirror?: boolean;
}

export interface AnatomyOverlayPath {
  readonly id: string;
  readonly muscleKey: HeatmapMuscleKey;
  readonly d: string;
}

export function mirrorSvgPathX(pathData: string, axisX: number): string {
  const tokens = pathData.match(/[MLCZ]|-?\d+(?:\.\d+)?/g);
  if (!tokens) {
    return pathData;
  }

  const out: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    const cmd = tokens[i++];
    out.push(cmd);

    const pairCount = cmd === 'M' || cmd === 'L' ? 1 : cmd === 'C' ? 3 : 0;
    for (let pair = 0; pair < pairCount; pair++) {
      const rawX = Number(tokens[i++]);
      const rawY = Number(tokens[i++]);
      const mirroredX = Math.round((2 * axisX - rawX) * 10) / 10;
      out.push(String(mirroredX), String(rawY));
    }
  }

  return out.join(' ');
}

export function expandSymmetricRegions(
  seeds: readonly AnatomyRegionSeed[],
  axisX: number,
): readonly AnatomyOverlayPath[] {
  const result: AnatomyOverlayPath[] = [];

  for (const seed of seeds) {
    if (seed.mirror) {
      result.push({
        id: `${seed.id}-l`,
        muscleKey: seed.muscleKey,
        d: seed.d,
      });
      result.push({
        id: `${seed.id}-r`,
        muscleKey: seed.muscleKey,
        d: mirrorSvgPathX(seed.d, axisX),
      });
    } else {
      result.push({
        id: seed.id,
        muscleKey: seed.muscleKey,
        d: seed.d,
      });
    }
  }

  return result;
}

/**
 * Organic Bézier regions calibrated to `assets/anatomy/body_front.png` (`600x1100`, `centerX = 300`).
 * Peripheral edges extend slightly past the body contour so `FRONT_BODY_CLIP_PATH` clips them cleanly
 * to the exact pixel silhouette with zero uncolored rim.
 */
export const FRONT_REGION_SEEDS: readonly AnatomyRegionSeed[] = [
  {
    id: 'f-neck',
    muscleKey: 'neck',
    d: 'M 261 154 C 274 176 326 176 339 154 C 341 172 344 186 346 198 C 334 214 318 224 300 226 C 282 224 266 214 254 198 C 256 186 259 172 261 154 Z',
  },
  {
    id: 'f-traps',
    muscleKey: 'back_upper',
    mirror: true,
    d: 'M 258 170 C 238 182 212 195 190 212 C 212 214 236 216 254 216 C 253 202 254 185 258 170 Z',
  },
  {
    id: 'f-shoulders',
    muscleKey: 'shoulders',
    mirror: true,
    d: 'M 206 210 C 174 212 146 226 138 252 C 130 274 128 298 130 318 C 146 310 164 296 176 278 C 190 256 208 234 224 220 C 218 214 212 210 206 210 Z',
  },
  {
    id: 'f-chest',
    muscleKey: 'chest',
    mirror: true,
    d: 'M 298 227 C 276 220 248 218 224 223 C 206 239 190 258 178 279 C 184 288 190 302 200 315 C 214 332 246 338 274 331 C 287 328 296 320 298 308 C 299 286 299 256 298 227 Z',
  },
  {
    id: 'f-biceps',
    muscleKey: 'biceps',
    mirror: true,
    d: 'M 186 286 C 174 288 156 302 132 319 C 114 338 98 366 86 396 C 108 405 138 410 156 406 C 168 388 180 364 190 336 C 195 318 195 298 189 288 C 188 286 187 286 186 286 Z',
  },
  {
    id: 'f-forearms',
    muscleKey: 'forearms',
    mirror: true,
    d: 'M 86 398 C 72 422 60 454 50 488 C 46 502 44 510 44 518 C 58 522 76 523 88 520 C 106 496 126 468 144 438 C 151 425 156 414 159 407 C 138 412 108 408 86 398 Z',
  },
  {
    id: 'f-abs-rectus',
    muscleKey: 'abs',
    d: 'M 251 336 C 268 335 286 326 300 321 C 314 326 332 335 349 336 C 351 378 350 422 346 462 C 341 500 326 534 300 546 C 274 534 259 500 254 462 C 250 422 249 378 251 336 Z',
  },
  {
    id: 'f-abs-oblique',
    muscleKey: 'abs',
    mirror: true,
    d: 'M 192 322 C 209 333 230 338 249 338 C 247 380 248 424 252 464 C 256 494 264 518 274 535 C 251 524 228 504 206 480 C 204 456 211 426 206 398 C 198 372 188 346 192 322 Z',
  },
  {
    id: 'f-abductors',
    muscleKey: 'abductors',
    mirror: true,
    d: 'M 209 486 C 199 510 191 548 187 586 C 187 596 190 604 196 609 C 208 592 221 564 225 530 C 226 512 220 496 209 486 Z',
  },
  {
    id: 'f-quads',
    muscleKey: 'quads',
    mirror: true,
    d: 'M 227 516 C 222 550 211 588 196 611 C 184 638 184 678 194 718 C 200 740 207 756 215 762 C 227 750 244 748 256 758 C 271 760 282 746 286 724 C 288 704 283 686 277 668 C 267 630 255 584 242 544 C 238 529 233 520 227 516 Z',
  },
  {
    id: 'f-adductors',
    muscleKey: 'adductors',
    mirror: true,
    d: 'M 244 548 C 256 588 268 634 278 674 C 282 690 286 704 288 712 C 294 692 299 664 300 632 C 300 608 298 592 292 584 C 278 572 260 558 244 548 Z',
  },
  {
    id: 'f-calves',
    muscleKey: 'calves',
    mirror: true,
    d: 'M 204 802 C 192 824 186 854 188 886 C 192 918 200 946 208 968 C 220 978 238 978 252 966 C 258 944 266 916 275 892 C 279 874 278 844 268 812 C 252 820 224 820 204 802 Z',
  },
];

/**
 * Organic Bézier regions calibrated to `assets/anatomy/body_back.png` (`600x1100`, `centerX = 300`).
 * Peripheral edges extend slightly past the body contour so `BACK_BODY_CLIP_PATH` clips them cleanly
 * to the exact pixel silhouette with zero uncolored rim.
 */
export const BACK_REGION_SEEDS: readonly AnatomyRegionSeed[] = [
  {
    id: 'b-neck',
    muscleKey: 'neck',
    d: 'M 258 130 C 278 136 322 136 342 130 C 343 148 343 162 342 172 C 328 179 314 184 300 185 C 286 184 272 179 258 172 C 257 162 257 148 258 130 Z',
  },
  {
    id: 'b-traps',
    muscleKey: 'back_upper',
    d: 'M 300 186 C 286 185 272 180 258 173 C 240 188 214 200 192 213 C 212 220 231 230 245 242 C 256 286 274 342 300 385 C 326 342 344 286 355 242 C 369 230 388 220 408 213 C 386 200 360 188 342 173 C 328 180 314 185 300 186 Z',
  },
  {
    id: 'b-upper-scap',
    muscleKey: 'back_upper',
    mirror: true,
    d: 'M 244 244 C 228 254 206 268 188 282 C 188 296 192 308 198 317 C 221 323 246 322 267 315 C 259 292 251 268 244 244 Z',
  },
  {
    id: 'b-shoulders',
    muscleKey: 'shoulders',
    mirror: true,
    d: 'M 194 212 C 162 218 140 242 132 274 C 128 288 128 298 132 304 C 160 294 186 280 214 260 C 225 251 235 244 242 240 C 228 228 212 218 194 212 Z',
  },
  {
    id: 'b-lats',
    muscleKey: 'back_lats',
    mirror: true,
    d: 'M 191 317 C 194 356 204 394 211 426 C 210 442 208 456 212 466 C 230 464 245 458 256 446 C 266 426 276 404 294 386 C 284 364 275 340 268 318 C 244 324 216 324 191 317 Z',
  },
  {
    id: 'b-lower-back',
    muscleKey: 'lower_back',
    d: 'M 300 388 C 286 402 272 426 258 450 C 253 458 252 464 256 470 C 272 484 286 500 300 516 C 314 500 328 484 344 470 C 348 464 347 458 342 450 C 328 426 314 402 300 388 Z',
  },
  {
    id: 'b-triceps',
    muscleKey: 'triceps',
    mirror: true,
    d: 'M 191 284 C 174 290 152 298 130 305 C 112 336 96 368 83 403 C 104 414 132 419 149 414 C 166 386 182 352 192 318 C 195 304 194 292 191 284 Z',
  },
  {
    id: 'b-forearms',
    muscleKey: 'forearms',
    mirror: true,
    d: 'M 82 405 C 68 434 56 466 48 498 C 45 506 44 512 44 518 C 58 522 76 523 88 520 C 107 492 130 458 148 422 C 150 418 150 416 149 415 C 130 420 104 416 82 405 Z',
  },
  {
    id: 'b-glutes',
    muscleKey: 'glutes',
    mirror: true,
    d: 'M 211 471 C 201 502 192 540 189 578 C 188 592 190 601 195 606 C 218 615 262 609 297 592 C 299 572 299 544 297 520 C 282 502 264 482 246 471 C 233 468 220 468 211 471 Z',
  },
  {
    id: 'b-hamstrings',
    muscleKey: 'hamstrings',
    mirror: true,
    d: 'M 193 608 C 184 648 188 700 204 756 C 206 764 209 770 212 774 C 223 762 232 752 240 752 C 248 752 261 762 274 772 C 285 732 294 684 299 636 C 300 616 300 602 298 595 C 266 612 222 618 193 608 Z',
  },
  {
    id: 'b-calves',
    muscleKey: 'calves',
    mirror: true,
    d: 'M 240 766 C 227 766 216 776 207 792 C 193 818 186 852 188 886 C 191 916 199 944 210 966 C 222 978 238 978 250 964 C 258 942 266 914 275 890 C 279 872 279 840 272 804 C 269 784 259 766 240 766 Z',
  },
];

export const FRONT_ANATOMY_PATHS = expandSymmetricRegions(
  FRONT_REGION_SEEDS,
  ANATOMY_CENTER_X,
);

export const BACK_ANATOMY_PATHS = expandSymmetricRegions(
  BACK_REGION_SEEDS,
  ANATOMY_CENTER_X,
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
