import * as Haptics from 'expo-haptics';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  type HeatmapMuscleKey,
  type HeatmapZoneLevel,
} from '@/domain/muscleBalance';
import type { MuscleVolumePeriod } from '@/domain/profileStats';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
  type ThemeTokens,
} from '@/theme/tokens';
import { getMuscleLabel, type MuscleKey } from '@/types/domain';

const ANATOMY_IMAGE_WIDTH = 480;
const ANATOMY_IMAGE_HEIGHT = 960;
const ANATOMY_ASPECT_RATIO = ANATOMY_IMAGE_WIDTH / ANATOMY_IMAGE_HEIGHT;
const ANATOMY_VIEWBOX = `0 0 ${ANATOMY_IMAGE_WIDTH} ${ANATOMY_IMAGE_HEIGHT}`;
const FRONT_SYMMETRY_AXIS_X = 241;
const BACK_SYMMETRY_AXIS_X = 240;

// Exact alpha-silhouette ClipPaths extracted from assets/images/body-anatomy-{front,back}.png (480x960)
const FRONT_BODY_CLIP_PATH =
  'M 235 18 L 252 19 L 266 25 L 274 32 L 281 45 L 283 54 L 282 80 L 284 81 L 286 78 L 289 79 L 289 90 L 284 108 L 282 110 L 277 110 L 276 123 L 273 129 L 273 152 L 279 158 L 291 165 L 310 172 L 324 180 L 332 181 L 350 189 L 360 198 L 365 206 L 374 234 L 372 267 L 380 287 L 384 319 L 405 368 L 414 425 L 425 466 L 440 480 L 445 482 L 449 491 L 461 504 L 459 507 L 454 507 L 448 504 L 445 499 L 442 500 L 450 548 L 449 550 L 444 549 L 440 531 L 434 519 L 433 527 L 436 551 L 436 558 L 434 561 L 431 561 L 429 558 L 428 541 L 423 523 L 421 524 L 422 557 L 420 559 L 416 557 L 414 530 L 411 521 L 408 525 L 406 547 L 402 547 L 401 517 L 396 501 L 397 478 L 395 470 L 378 433 L 368 418 L 359 399 L 349 365 L 348 346 L 338 322 L 334 304 L 332 299 L 329 298 L 325 316 L 315 344 L 314 370 L 319 392 L 318 415 L 324 433 L 327 468 L 335 507 L 337 527 L 337 574 L 332 617 L 322 656 L 322 695 L 330 735 L 330 765 L 317 836 L 314 865 L 317 878 L 317 894 L 327 912 L 339 923 L 342 928 L 342 935 L 339 935 L 338 938 L 327 940 L 324 943 L 318 942 L 317 939 L 313 943 L 300 943 L 296 937 L 292 936 L 291 920 L 283 918 L 280 912 L 283 895 L 281 872 L 285 861 L 285 842 L 280 817 L 278 792 L 270 768 L 270 745 L 275 708 L 268 691 L 264 671 L 259 615 L 248 556 L 248 515 L 245 509 L 237 509 L 235 513 L 236 537 L 234 565 L 224 613 L 218 678 L 208 709 L 214 759 L 210 782 L 205 790 L 198 843 L 198 862 L 202 873 L 202 884 L 200 886 L 202 914 L 198 919 L 192 920 L 191 935 L 186 937 L 182 943 L 169 943 L 167 939 L 163 943 L 158 943 L 156 940 L 150 941 L 149 939 L 145 939 L 140 934 L 141 927 L 158 909 L 167 892 L 166 877 L 168 872 L 168 849 L 152 757 L 153 734 L 161 696 L 161 658 L 159 643 L 152 621 L 147 588 L 146 523 L 149 495 L 156 466 L 158 439 L 165 414 L 164 392 L 170 362 L 168 344 L 153 300 L 150 303 L 147 319 L 134 349 L 133 367 L 123 400 L 113 421 L 100 441 L 87 469 L 85 477 L 87 497 L 82 518 L 82 546 L 80 548 L 77 546 L 75 526 L 72 522 L 69 530 L 67 557 L 65 559 L 61 558 L 62 524 L 60 523 L 55 540 L 54 558 L 52 561 L 49 561 L 47 556 L 48 533 L 50 528 L 49 519 L 46 521 L 39 549 L 37 551 L 33 549 L 34 531 L 39 513 L 40 500 L 38 499 L 34 504 L 28 507 L 20 506 L 34 490 L 37 482 L 42 480 L 57 465 L 69 422 L 79 363 L 96 326 L 101 307 L 103 285 L 111 267 L 108 243 L 109 232 L 115 212 L 124 197 L 132 190 L 188 167 L 204 158 L 210 152 L 210 128 L 207 122 L 206 110 L 199 108 L 195 97 L 194 79 L 201 79 L 200 54 L 205 37 L 217 25 Z';

const BACK_BODY_CLIP_PATH =
  'M 235 18 L 252 19 L 266 25 L 274 32 L 281 44 L 283 53 L 282 77 L 289 77 L 290 86 L 282 109 L 276 111 L 275 125 L 272 129 L 273 149 L 281 156 L 320 176 L 328 180 L 336 181 L 354 190 L 363 200 L 368 210 L 375 235 L 373 266 L 381 286 L 386 321 L 403 361 L 410 397 L 413 425 L 424 465 L 428 471 L 445 484 L 454 500 L 460 504 L 458 507 L 454 507 L 449 505 L 442 497 L 440 498 L 444 521 L 447 527 L 449 541 L 448 550 L 445 550 L 442 546 L 439 528 L 434 519 L 432 520 L 435 542 L 434 560 L 429 558 L 426 531 L 423 523 L 420 524 L 421 558 L 417 558 L 415 553 L 413 526 L 411 522 L 407 523 L 406 545 L 402 547 L 401 520 L 396 503 L 397 476 L 395 468 L 386 448 L 367 417 L 359 400 L 350 368 L 350 353 L 338 320 L 332 294 L 332 284 L 330 283 L 328 285 L 326 310 L 318 331 L 314 356 L 314 372 L 319 393 L 319 408 L 317 415 L 319 417 L 325 444 L 336 530 L 334 598 L 322 657 L 322 705 L 331 744 L 331 769 L 316 860 L 315 889 L 317 893 L 316 899 L 320 905 L 328 911 L 333 911 L 334 914 L 339 914 L 341 920 L 336 927 L 317 933 L 313 938 L 305 941 L 286 940 L 281 933 L 283 901 L 280 888 L 285 871 L 285 851 L 279 822 L 278 802 L 269 769 L 270 746 L 275 715 L 267 690 L 261 658 L 259 615 L 247 556 L 248 516 L 243 512 L 236 513 L 234 516 L 234 562 L 223 613 L 222 643 L 216 684 L 206 715 L 212 755 L 212 772 L 209 787 L 204 798 L 202 821 L 196 848 L 196 871 L 201 888 L 198 898 L 199 936 L 191 941 L 171 940 L 163 933 L 145 927 L 140 920 L 141 914 L 154 911 L 165 900 L 164 893 L 167 881 L 165 857 L 150 768 L 151 738 L 159 705 L 159 654 L 150 615 L 145 574 L 147 506 L 155 467 L 157 442 L 163 416 L 165 414 L 163 409 L 163 391 L 168 366 L 165 338 L 157 315 L 154 300 L 154 287 L 152 284 L 150 285 L 149 301 L 144 320 L 132 352 L 132 367 L 121 404 L 98 444 L 84 478 L 86 500 L 80 519 L 79 547 L 75 545 L 74 522 L 72 521 L 68 529 L 66 555 L 64 558 L 60 557 L 60 534 L 62 524 L 59 523 L 56 528 L 52 558 L 51 560 L 47 560 L 48 520 L 43 527 L 38 549 L 33 549 L 34 528 L 37 522 L 41 499 L 38 498 L 28 507 L 23 507 L 21 505 L 27 500 L 28 495 L 33 492 L 36 484 L 56 468 L 61 454 L 63 441 L 70 420 L 73 387 L 78 362 L 96 320 L 100 290 L 109 265 L 107 233 L 115 207 L 120 198 L 128 190 L 146 181 L 153 180 L 189 162 L 208 150 L 209 132 L 205 120 L 205 111 L 199 109 L 194 99 L 192 78 L 199 77 L 198 55 L 205 35 L 214 26 Z';

// Static requires for Metro / Expo Go asset bundling
const FRONT_ANATOMY_IMAGE: ImageSourcePropType = require('../../../assets/images/body-anatomy-front.png');
const BACK_ANATOMY_IMAGE: ImageSourcePropType = require('../../../assets/images/body-anatomy-back.png');

const VOLUME_PERIOD_OPTIONS: readonly {
  readonly value: MuscleVolumePeriod;
  readonly label: string;
}[] = [
  { value: 'week', label: 'Questa sett.' },
  { value: '7d', label: '7G' },
  { value: '30d', label: '30G' },
] as const;

interface AnatomyRegionSeed {
  readonly id: string;
  readonly muscleKey: HeatmapMuscleKey;
  readonly d: string;
  readonly mirror?: boolean;
}

interface AnatomyOverlayPath {
  readonly id: string;
  readonly muscleKey: HeatmapMuscleKey;
  readonly d: string;
}

function mirrorSvgPathX(pathData: string, axisX: number): string {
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

function expandSymmetricRegions(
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

// Organic Bézier paths calibrated to assets/images/body-anatomy-front.png (480x960, cx=241)
const FRONT_REGION_SEEDS: readonly AnatomyRegionSeed[] = [
  {
    id: 'f-neck',
    muscleKey: 'neck',
    d: 'M 212 138 C 224 148 258 148 270 138 C 272 152 282 164 302 172 C 312 176 322 178 326 181 C 306 185 278 188 241 193 C 204 188 176 185 156 181 C 160 178 170 176 180 172 C 200 164 210 152 212 138 Z',
  },
  {
    id: 'f-shoulders',
    muscleKey: 'shoulders',
    mirror: true,
    d: 'M 164 183 C 141 184 122 195 113 214 C 107 229 107 248 111 267 C 113 272 116 271 120 266 C 130 254 141 238 151 219 C 159 205 166 193 170 187 C 169 184 167 183 164 183 Z',
  },
  {
    id: 'f-chest',
    muscleKey: 'chest',
    mirror: true,
    d: 'M 237 200 C 219 194 196 190 175 192 C 164 205 152 224 140 244 C 147 251 154 264 164 277 C 175 289 197 291 216 285 C 228 281 235 273 237 262 C 238 244 238 220 237 200 Z',
  },
  {
    id: 'f-biceps',
    muscleKey: 'biceps',
    mirror: true,
    d: 'M 146 254 C 136 256 125 266 111 275 C 102 292 97 316 92 340 C 102 348 116 355 128 352 C 134 349 138 340 143 324 C 149 304 152 278 148 258 C 148 255 147 254 146 254 Z',
  },
  {
    id: 'f-forearms',
    muscleKey: 'forearms',
    mirror: true,
    d: 'M 91 344 C 80 356 74 378 70 406 C 66 426 60 443 56 456 C 67 460 78 463 88 464 C 98 446 111 420 122 394 C 129 378 134 364 134 354 C 125 359 112 361 100 353 C 96 349 93 346 91 344 Z',
  },
  {
    id: 'f-abs-rectus',
    muscleKey: 'abs',
    d: 'M 202 293 C 216 289 231 282 241 282 C 251 282 266 289 280 293 C 283 325 282 364 277 398 C 271 434 257 468 241 486 C 225 468 211 434 205 398 C 200 364 199 325 202 293 Z',
  },
  {
    id: 'f-abs-oblique',
    muscleKey: 'abs',
    mirror: true,
    d: 'M 154 278 C 167 288 183 293 197 294 C 195 330 196 370 202 404 C 205 424 210 442 214 454 C 197 444 179 428 163 412 C 166 390 168 366 166 344 C 161 320 155 298 154 278 Z',
  },
  {
    id: 'f-abductors',
    muscleKey: 'abductors',
    mirror: true,
    d: 'M 162 416 C 156 436 151 464 148 494 C 151 497 156 496 161 489 C 167 476 173 458 176 440 C 175 432 170 424 162 416 Z',
  },
  {
    id: 'f-quads',
    muscleKey: 'quads',
    mirror: true,
    d: 'M 180 444 C 175 466 165 488 150 502 C 145 528 144 566 148 604 C 151 628 157 648 165 658 C 175 650 193 649 205 660 C 215 660 222 648 225 630 C 228 612 229 596 227 583 C 217 550 205 512 194 475 C 190 459 185 449 180 444 Z',
  },
  {
    id: 'f-adductors',
    muscleKey: 'adductors',
    mirror: true,
    d: 'M 197 473 C 207 507 218 543 228 577 C 232 577 235 564 236 544 C 236 524 235 508 232 499 C 222 488 209 479 197 473 Z',
  },
];

// Organic Bézier paths calibrated to assets/images/body-anatomy-back.png (480x960, cx=240)
const BACK_REGION_SEEDS: readonly AnatomyRegionSeed[] = [
  {
    id: 'b-neck',
    muscleKey: 'neck',
    d: 'M 207 109 C 223 115 257 115 273 109 C 274 122 273 134 272 141 C 261 135 251 128 240 128 C 229 128 219 135 208 141 C 207 134 206 122 207 109 Z',
  },
  {
    id: 'b-upper',
    muscleKey: 'back_upper',
    d: 'M 240 132 C 228 132 217 139 207 146 C 194 158 175 170 147 182 C 157 187 167 194 174 202 C 165 214 156 225 148 236 C 149 248 150 257 152 265 C 164 271 178 273 192 269 C 208 293 224 316 240 338 C 256 316 272 293 288 269 C 302 273 316 271 328 265 C 330 257 331 248 332 236 C 324 225 315 214 306 202 C 313 194 323 187 333 182 C 305 170 286 158 273 146 C 263 139 252 132 240 132 Z',
  },
  {
    id: 'b-shoulders',
    muscleKey: 'shoulders',
    mirror: true,
    d: 'M 145 184 C 125 190 111 208 106 232 C 105 243 107 252 111 256 C 127 246 147 229 170 203 C 168 197 158 189 145 184 Z',
  },
  {
    id: 'b-lats',
    muscleKey: 'back_lats',
    mirror: true,
    d: 'M 152 270 C 154 304 161 340 165 372 C 165 385 163 394 164 402 C 174 408 185 408 194 404 C 197 386 202 365 214 352 C 221 345 228 342 234 340 C 220 318 205 296 190 274 C 176 277 163 275 152 270 Z',
  },
  {
    id: 'b-lower-back',
    muscleKey: 'lower_back',
    mirror: true,
    d: 'M 224 350 C 213 352 204 366 200 388 C 198 398 198 407 204 414 C 213 422 224 432 233 442 C 236 443 237 438 237 428 C 237 404 237 378 236 358 C 235 352 230 349 224 350 Z',
  },
  {
    id: 'b-triceps',
    muscleKey: 'triceps',
    mirror: true,
    d: 'M 146 246 C 134 248 122 254 108 260 C 102 286 95 314 89 341 C 99 338 109 336 118 338 C 125 339 131 341 135 342 C 143 322 149 294 150 264 C 150 254 148 248 146 246 Z',
  },
  {
    id: 'b-forearms',
    muscleKey: 'forearms',
    mirror: true,
    d: 'M 83 353 C 76 376 70 406 64 432 C 61 444 59 452 57 456 C 67 460 77 462 87 464 C 98 444 112 418 122 390 C 128 375 131 364 131 356 C 122 363 111 367 101 364 C 93 361 87 356 83 353 Z',
  },
  {
    id: 'b-glutes',
    muscleKey: 'glutes',
    mirror: true,
    d: 'M 159 420 C 153 448 148 480 146 512 C 161 524 188 529 216 525 C 229 521 236 511 237 492 C 237 472 234 456 225 444 C 210 429 187 418 159 420 Z',
  },
  {
    id: 'b-hamstrings',
    muscleKey: 'hamstrings',
    mirror: true,
    d: 'M 146 518 C 143 558 146 604 156 654 C 158 664 159 670 161 673 C 170 662 179 655 186 654 C 194 654 205 662 215 671 C 221 640 228 602 233 564 C 235 544 235 530 233 522 C 210 532 172 532 146 518 Z',
  },
  {
    id: 'b-calves',
    muscleKey: 'calves',
    mirror: true,
    d: 'M 185 681 C 176 682 167 689 160 701 C 153 720 149 744 150 767 C 151 783 157 793 166 795 C 173 796 178 801 182 805 C 187 805 196 802 203 793 C 211 782 214 758 211 730 C 209 712 206 699 201 691 C 196 685 191 681 185 681 Z',
  },
];

const FRONT_ANATOMY_PATHS = expandSymmetricRegions(
  FRONT_REGION_SEEDS,
  FRONT_SYMMETRY_AXIS_X,
);
const BACK_ANATOMY_PATHS = expandSymmetricRegions(
  BACK_REGION_SEEDS,
  BACK_SYMMETRY_AXIS_X,
);

export interface BodyHeatmapCardProps {
  readonly zoneLevels: Readonly<Record<MuscleKey, HeatmapZoneLevel>>;
  readonly period: MuscleVolumePeriod;
  readonly activeMusclesCount: number;
  readonly selectedMuscleKey: string | null;
  readonly hapticsEnabled: boolean;
  readonly onSelectPeriod: (period: MuscleVolumePeriod) => void;
  readonly onSelectMuscle: (muscleKey: HeatmapMuscleKey) => void;
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function getHeatmapPeriodSubtitle(period: MuscleVolumePeriod): string {
  switch (period) {
    case 'week':
      return 'MAPPA VOLUMI · LUN–DOM';
    case '7d':
      return 'MAPPA VOLUMI · ULTIMI 7 GIORNI';
    case '30d':
      return 'MAPPA VOLUMI · MEDIA/SETT. (30G)';
  }
}

interface ZoneOverlayStyle {
  readonly fill: string;
  readonly fillOpacity: number;
  readonly stroke: string;
  readonly strokeOpacity: number;
  readonly strokeWidth: number;
}

function getZoneOverlayStyle(
  level: HeatmapZoneLevel,
  isSelected: boolean,
  theme: ThemeTokens,
): ZoneOverlayStyle {
  const activeFillOpacity = theme.isDark ? 0.46 : 0.5;

  switch (level) {
    case 'productive':
      return {
        fill: theme.accent.positive,
        fillOpacity: activeFillOpacity,
        stroke: isSelected ? theme.text.primary : theme.accent.positive,
        strokeOpacity: isSelected ? 0.88 : 0.22,
        strokeWidth: isSelected ? 2 : 0.8,
      };
    case 'above_mav':
      return {
        fill: theme.accent.warning,
        fillOpacity: activeFillOpacity,
        stroke: isSelected ? theme.text.primary : theme.accent.warning,
        strokeOpacity: isSelected ? 0.88 : 0.22,
        strokeWidth: isSelected ? 2 : 0.8,
      };
    case 'below_mev':
      return {
        fill: theme.brand.primary,
        fillOpacity: activeFillOpacity,
        stroke: isSelected ? theme.text.primary : theme.brand.primary,
        strokeOpacity: isSelected ? 0.88 : 0.22,
        strokeWidth: isSelected ? 2 : 0.8,
      };
    case 'none':
      return {
        fill: 'transparent',
        fillOpacity: 1,
        stroke: isSelected ? theme.text.primary : 'transparent',
        strokeOpacity: isSelected ? 0.85 : 0,
        strokeWidth: isSelected ? 2 : 0,
      };
  }
}

function getZoneLevelAccessibilityLabel(level: HeatmapZoneLevel): string {
  switch (level) {
    case 'productive':
      return 'fascia produttiva MEV–MAV';
    case 'above_mav':
      return 'sopra MAV';
    case 'below_mev':
      return 'sotto MEV';
    case 'none':
      return '0 serie';
  }
}

interface AnatomicalFigureProps {
  readonly title: 'FRONTE' | 'RETRO';
  readonly clipId: 'frontBodyClip' | 'backBodyClip';
  readonly clipPathD: string;
  readonly imageSource: ImageSourcePropType;
  readonly paths: readonly AnatomyOverlayPath[];
  readonly zoneLevels: Readonly<Record<MuscleKey, HeatmapZoneLevel>>;
  readonly selectedMuscleKey: string | null;
  readonly theme: ThemeTokens;
  readonly onPressMuscle: (muscleKey: HeatmapMuscleKey) => void;
}

function AnatomicalFigure({
  title,
  clipId,
  clipPathD,
  imageSource,
  paths,
  zoneLevels,
  selectedMuscleKey,
  theme,
  onPressMuscle,
}: AnatomicalFigureProps) {
  return (
    <View style={styles.figureColumn}>
      <Text
        style={[
          typography.micro,
          styles.figureLabel,
          { color: theme.text.secondary },
        ]}
      >
        {title}
      </Text>

      <View style={styles.figureCanvas}>
        <Image
          source={imageSource}
          resizeMode="contain"
          fadeDuration={0}
          accessibilityIgnoresInvertColors
          style={[
            StyleSheet.absoluteFill,
            styles.anatomyImage,
            !theme.isDark && styles.anatomyImageLightContrast,
          ]}
        />

        <Svg
          viewBox={ANATOMY_VIEWBOX}
          width="100%"
          height="100%"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <ClipPath id={clipId}>
              <Path d={clipPathD} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${clipId})`}>
            {paths.map((region) => {
              const level = zoneLevels[region.muscleKey] ?? 'none';
              const isSelected = selectedMuscleKey === region.muscleKey;
              const visual = getZoneOverlayStyle(level, isSelected, theme);
              const label = getMuscleLabel(region.muscleKey);

              return (
                <Path
                  key={region.id}
                  d={region.d}
                  fill={visual.fill}
                  fillOpacity={visual.fillOpacity}
                  stroke={visual.stroke}
                  strokeOpacity={visual.strokeOpacity}
                  strokeWidth={visual.strokeWidth}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  onPress={() => onPressMuscle(region.muscleKey)}
                  accessible
                  accessibilityLabel={`${label} (${title.toLowerCase()}): ${getZoneLevelAccessibilityLabel(level)}. Tocca per il dettaglio esercizi`}
                />
              );
            })}
          </G>
        </Svg>
      </View>
    </View>
  );
}

export function BodyHeatmapCard({
  zoneLevels,
  period,
  activeMusclesCount,
  selectedMuscleKey,
  hapticsEnabled,
  onSelectPeriod,
  onSelectMuscle,
}: BodyHeatmapCardProps) {
  const { theme } = useAppTheme();

  const handlePressMuscle = (muscleKey: HeatmapMuscleKey) => {
    triggerLightHaptic(hapticsEnabled);
    onSelectMuscle(muscleKey);
  };

  return (
    <SurfaceCard>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerTitleBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            {getHeatmapPeriodSubtitle(period)}
          </Text>
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Mappa Corporea
          </Text>
        </View>

        <View
          style={[
            styles.activeBadge,
            {
              backgroundColor:
                activeMusclesCount > 0
                  ? theme.brand.soft
                  : theme.surface.cardSubtle,
            },
          ]}
        >
          <MonoText
            variant="caption"
            color={
              activeMusclesCount > 0
                ? theme.brand.primary
                : theme.text.secondary
            }
            style={styles.activeBadgeText}
          >
            {activeMusclesCount}/16 attivi
          </MonoText>
        </View>
      </View>

      {/* Shared Period Selector: Questa sett. | 7G | 30G */}
      <View
        accessibilityRole="radiogroup"
        style={[
          styles.periodTrack,
          {
            backgroundColor: theme.surface.cardSubtle,
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
          },
        ]}
      >
        {VOLUME_PERIOD_OPTIONS.map((opt) => {
          const selected = period === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => {
                if (!selected) {
                  triggerSelectionHaptic(hapticsEnabled);
                  onSelectPeriod(opt.value);
                }
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`Periodo analisi ${opt.label}`}
              style={({ pressed }) => [
                styles.periodButton,
                selected && { backgroundColor: theme.brand.primary },
                { opacity: pressed && !selected ? 0.72 : 1 },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.periodLabel,
                  {
                    color: selected
                      ? theme.brand.onPrimary
                      : theme.text.secondary,
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Side-by-side Front & Back Realistic 3D Anatomy with SVG Muscle Overlays */}
      <View style={styles.figuresStage}>
        <AnatomicalFigure
          title="FRONTE"
          clipId="frontBodyClip"
          clipPathD={FRONT_BODY_CLIP_PATH}
          imageSource={FRONT_ANATOMY_IMAGE}
          paths={FRONT_ANATOMY_PATHS}
          zoneLevels={zoneLevels}
          selectedMuscleKey={selectedMuscleKey}
          theme={theme}
          onPressMuscle={handlePressMuscle}
        />

        <View
          pointerEvents="none"
          style={[
            styles.figuresDivider,
            { backgroundColor: theme.surface.divider },
          ]}
        />

        <AnatomicalFigure
          title="RETRO"
          clipId="backBodyClip"
          clipPathD={BACK_BODY_CLIP_PATH}
          imageSource={BACK_ANATOMY_IMAGE}
          paths={BACK_ANATOMY_PATHS}
          zoneLevels={zoneLevels}
          selectedMuscleKey={selectedMuscleKey}
          theme={theme}
          onPressMuscle={handlePressMuscle}
        />
      </View>

      {/* Compact Horizontal Legend: 0 | < MEV | MEV–MAV | > MAV */}
      <View
        style={[
          styles.legendBar,
          {
            borderTopColor: theme.surface.divider,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.borderHighlight,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            />
            <MonoText variant="microSubtle" color={theme.text.secondary}>
              0
            </MonoText>
          </View>

          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: theme.brand.soft,
                  borderColor: theme.brand.primary,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            />
            <Text
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              {'< MEV'}
            </Text>
          </View>

          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: theme.accent.positive,
                  borderColor: theme.accent.positive,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            />
            <Text
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              MEV–MAV
            </Text>
          </View>

          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: theme.accent.warning,
                  borderColor: theme.accent.warning,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            />
            <Text
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              {'> MAV'}
            </Text>
          </View>
        </View>

        <View style={styles.hintRow}>
          <AppSymbol
            name="hand.tap"
            size={12}
            color={theme.text.muted}
            weight="medium"
          />
          <Text style={[typography.microSubtle, { color: theme.text.muted }]}>
            Tocca un distretto per il dettaglio esercizi
          </Text>
        </View>
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  activeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  activeBadgeText: {
    fontWeight: '700',
  },
  periodTrack: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 3,
    gap: 4,
  },
  periodButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  periodLabel: {
    fontWeight: '700',
  },
  figuresStage: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  figureColumn: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
  },
  figureLabel: {
    textAlign: 'center',
  },
  figureCanvas: {
    width: '100%',
    maxWidth: 192,
    aspectRatio: ANATOMY_ASPECT_RATIO,
    position: 'relative',
  },
  anatomyImage: {
    width: '100%',
    height: '100%',
  },
  anatomyImageLightContrast: {
    shadowColor: '#09090B',
    shadowOffset: { width: 0, height: 0.5 },
    shadowOpacity: 0.22,
    shadowRadius: 2,
  },
  figuresDivider: {
    width: StyleSheet.hairlineWidth,
    marginVertical: spacing.xxl,
    opacity: 0.35,
  },
  legendBar: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
});
