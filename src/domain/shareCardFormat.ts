import type { BodyCheckInEntry } from '@/domain/bodyCheckIn';
import { formatCircumference, type LengthUnit } from '@/domain/bodyMetrics';
import { parseIsoDateToDayNumber } from '@/domain/progressPhotos';
import { kgToLb, roundClean, type WeightUnit } from '@/domain/units';

export type ShareCardFormat = '4:5' | '9:16';
export type ShareCardKind = 'workout' | 'checkin' | 'compare';

export interface ShareCardFormatOption {
  readonly value: ShareCardFormat;
  readonly label: string;
  readonly accessibilityLabel: string;
}

export const SHARE_CARD_FORMAT_OPTIONS: readonly ShareCardFormatOption[] = [
  {
    value: '4:5',
    label: 'Post 4:5',
    accessibilityLabel: 'Formato Post 4:5',
  },
  {
    value: '9:16',
    label: 'Storia 9:16',
    accessibilityLabel: 'Formato Storia 9:16',
  },
] as const;

export const MIN_PHOTO_FRAME_SCALE = 1.0;
export const MAX_PHOTO_FRAME_SCALE = 2.6;
export const DEFAULT_PHOTO_FRAME_SCALE = 1.15;
export const PHOTO_ZOOM_STEP = 0.15;

export const COMPARE_DEFAULT_PHOTO_SCALE = 1.0;
export const COMPARE_MAX_PHOTO_SCALE = 3.0;
export const COMPARE_ZOOM_STEP = 0.25;

export type PhotoCompareLayout = 'horizontal' | 'vertical';
export const DEFAULT_PHOTO_COMPARE_LAYOUT: PhotoCompareLayout = 'horizontal';

export function resolvePhotoCompareLayout(
  layout?: PhotoCompareLayout | null,
): PhotoCompareLayout {
  return layout === 'vertical' ? 'vertical' : DEFAULT_PHOTO_COMPARE_LAYOUT;
}

export type ComparePhotoSlot = 'before' | 'after';

export interface PhotoFrameOffset {
  readonly x: number;
  readonly y: number;
}

export const ZERO_PHOTO_OFFSET: PhotoFrameOffset = { x: 0, y: 0 };

export interface PhotoFramingTransform {
  readonly offsetRatio: PhotoFrameOffset;
  readonly scale: number;
}

export interface ComparePhotoFramingState {
  readonly before: PhotoFramingTransform;
  readonly after: PhotoFramingTransform;
}

export function createDefaultCompareFramingState(
  defaultScale = DEFAULT_PHOTO_FRAME_SCALE,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): ComparePhotoFramingState {
  const safeScale = clampPhotoScale(defaultScale, maxScale);
  return {
    before: { offsetRatio: ZERO_PHOTO_OFFSET, scale: safeScale },
    after: { offsetRatio: ZERO_PHOTO_OFFSET, scale: safeScale },
  };
}

export function isCompareSlotFramingModified(
  state: ComparePhotoFramingState,
  slot: ComparePhotoSlot,
  defaultScale = DEFAULT_PHOTO_FRAME_SCALE,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): boolean {
  const active = slot === 'before' ? state.before : state.after;
  return isPhotoFramingModified(
    active.offsetRatio,
    active.scale,
    defaultScale,
    maxScale,
  );
}

export function resetCompareSlotFraming(
  state: ComparePhotoFramingState,
  slot: ComparePhotoSlot,
  defaultScale = DEFAULT_PHOTO_FRAME_SCALE,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): ComparePhotoFramingState {
  const safeScale = clampPhotoScale(defaultScale, maxScale);
  const resetTransform: PhotoFramingTransform = {
    offsetRatio: ZERO_PHOTO_OFFSET,
    scale: safeScale,
  };
  if (slot === 'before') {
    return {
      before: resetTransform,
      after: state.after,
    };
  }
  return {
    before: state.before,
    after: resetTransform,
  };
}

export function clampPhotoScale(
  scale: number,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): number {
  const safeMax =
    Number.isFinite(maxScale) && maxScale >= MIN_PHOTO_FRAME_SCALE
      ? maxScale
      : MAX_PHOTO_FRAME_SCALE;
  if (!Number.isFinite(scale)) {
    return Math.min(DEFAULT_PHOTO_FRAME_SCALE, safeMax);
  }
  const clamped = Math.max(
    MIN_PHOTO_FRAME_SCALE,
    Math.min(safeMax, scale),
  );
  return roundClean(clamped, 2);
}

export interface ClampPhotoOffsetParams {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly scale: number;
  readonly maxScale?: number;
}

/**
 * Pure clamp for a scaled photo inside a clipped frame so dragging the photo
 * never exposes empty bands along any of the 4 edges.
 *
 * With `transform: [{ translateX }, { translateY }, { scale }]`, the scaled
 * photo extends `(frameSize * (scale - 1)) / 2` past each side of the frame.
 */
export function clampPhotoOffset(
  params: ClampPhotoOffsetParams,
): PhotoFrameOffset {
  const {
    offsetX,
    offsetY,
    frameWidth,
    frameHeight,
    scale,
    maxScale = MAX_PHOTO_FRAME_SCALE,
  } = params;
  if (
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    !Number.isFinite(scale) ||
    frameWidth <= 0 ||
    frameHeight <= 0 ||
    scale <= 1
  ) {
    return { x: 0, y: 0 };
  }

  const effectiveScale = clampPhotoScale(scale, maxScale);
  const maxX = roundClean((frameWidth * (effectiveScale - 1)) / 2, 4);
  const maxY = roundClean((frameHeight * (effectiveScale - 1)) / 2, 4);

  const safeX = Number.isFinite(offsetX) ? offsetX : 0;
  const safeY = Number.isFinite(offsetY) ? offsetY : 0;

  const clampedX = roundClean(Math.max(-maxX, Math.min(maxX, safeX)), 4);
  const clampedY = roundClean(Math.max(-maxY, Math.min(maxY, safeY)), 4);

  return {
    x: clampedX === 0 ? 0 : clampedX,
    y: clampedY === 0 ? 0 : clampedY,
  };
}

export interface ClampPhotoOffsetRatioParams {
  readonly offsetXRatio: number;
  readonly offsetYRatio: number;
  readonly scale: number;
  readonly maxScale?: number;
}

/**
 * Resolution-independent normalized clamp where `offsetXRatio = offsetX / frameWidth`
 * and `offsetYRatio = offsetY / frameHeight`. Guarantees identical photo framing
 * across scaled live previews and full-resolution offscreen HD export nodes.
 */
export function clampPhotoOffsetRatio(
  params: ClampPhotoOffsetRatioParams,
): PhotoFrameOffset {
  const {
    offsetXRatio,
    offsetYRatio,
    scale,
    maxScale = MAX_PHOTO_FRAME_SCALE,
  } = params;
  if (!Number.isFinite(scale) || scale <= 1) {
    return { x: 0, y: 0 };
  }

  const effectiveScale = clampPhotoScale(scale, maxScale);
  const maxRatio = roundClean((effectiveScale - 1) / 2, 6);

  const safeX = Number.isFinite(offsetXRatio) ? offsetXRatio : 0;
  const safeY = Number.isFinite(offsetYRatio) ? offsetYRatio : 0;

  const clampedX = roundClean(Math.max(-maxRatio, Math.min(maxRatio, safeX)), 6);
  const clampedY = roundClean(Math.max(-maxRatio, Math.min(maxRatio, safeY)), 6);

  return {
    x: clampedX === 0 ? 0 : clampedX,
    y: clampedY === 0 ? 0 : clampedY,
  };
}

export function photoOffsetRatioToPixels(
  ratio: PhotoFrameOffset,
  frameWidth: number,
  frameHeight: number,
  scale: number,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): PhotoFrameOffset {
  if (
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return { x: 0, y: 0 };
  }
  const clampedRatio = clampPhotoOffsetRatio({
    offsetXRatio: ratio.x,
    offsetYRatio: ratio.y,
    scale,
    maxScale,
  });
  return clampPhotoOffset({
    offsetX: clampedRatio.x * frameWidth,
    offsetY: clampedRatio.y * frameHeight,
    frameWidth,
    frameHeight,
    scale,
    maxScale,
  });
}

export function photoPixelsToOffsetRatio(
  offset: PhotoFrameOffset,
  frameWidth: number,
  frameHeight: number,
  scale: number,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): PhotoFrameOffset {
  if (
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return { x: 0, y: 0 };
  }
  return clampPhotoOffsetRatio({
    offsetXRatio: (Number.isFinite(offset.x) ? offset.x : 0) / frameWidth,
    offsetYRatio: (Number.isFinite(offset.y) ? offset.y : 0) / frameHeight,
    scale,
    maxScale,
  });
}

export function isPhotoOffsetMoved(
  offset: PhotoFrameOffset,
  epsilon = 0.5,
): boolean {
  return Math.abs(offset.x) > epsilon || Math.abs(offset.y) > epsilon;
}

export function isPhotoFramingModified(
  offsetRatio: PhotoFrameOffset,
  scale: number,
  defaultScale = DEFAULT_PHOTO_FRAME_SCALE,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): boolean {
  return (
    Math.abs(offsetRatio.x) > 0.002 ||
    Math.abs(offsetRatio.y) > 0.002 ||
    Math.abs(
      clampPhotoScale(scale, maxScale) -
        clampPhotoScale(defaultScale, maxScale),
    ) > 0.01
  );
}

export function formatPhotoZoomLabel(
  scale: number,
  maxScale = MAX_PHOTO_FRAME_SCALE,
): string {
  const clamped = clampPhotoScale(scale, maxScale);
  return `${clamped.toFixed(2).replace(/0$/, '')}x`;
}

const ITALIAN_MONTHS_SHORT = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
] as const;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isFinitePositive(value: number | null | undefined): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && value > 0
  );
}

function isFiniteNonNegative(
  value: number | null | undefined,
): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && value >= 0
  );
}

function formatItalianInteger(value: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatItalianDecimal(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = roundClean(safe, decimals);
  return String(rounded).replace('.', ',');
}

export function formatShareWeight(
  weightKg: number | null | undefined,
  unit: WeightUnit,
  decimals = 1,
): string | null {
  if (!isFinitePositive(weightKg)) {
    return null;
  }
  const converted =
    unit === 'lb'
      ? kgToLb(weightKg, decimals)
      : roundClean(weightKg, decimals);
  if (!Number.isFinite(converted)) {
    return null;
  }
  return `${formatItalianDecimal(converted, decimals)} ${unit}`;
}

export function formatShareVolume(
  volumeKg: number | null | undefined,
  unit: WeightUnit,
): string {
  const safeKg = isFiniteNonNegative(volumeKg) ? volumeKg : 0;
  const converted =
    unit === 'lb' ? kgToLb(safeKg, 0) : roundClean(safeKg, 0);
  const safeConverted = Number.isFinite(converted) ? converted : 0;
  return `${formatItalianInteger(safeConverted)} ${unit}`;
}

export type DeltaDirection = 'up' | 'down' | 'flat';

export interface FormattedWeightDelta {
  readonly label: string;
  readonly direction: DeltaDirection;
  readonly deltaKg: number;
}

export function formatSignedWeightDelta(
  currentWeightKg: number | null | undefined,
  previousWeightKg: number | null | undefined,
  unit: WeightUnit,
): FormattedWeightDelta | null {
  if (!isFinitePositive(currentWeightKg) || !isFinitePositive(previousWeightKg)) {
    return null;
  }
  const deltaKg = roundClean(currentWeightKg - previousWeightKg, 2);
  const converted =
    unit === 'lb' ? kgToLb(deltaKg, 1) : roundClean(deltaKg, 1);
  if (!Number.isFinite(converted)) {
    return null;
  }
  if (converted === 0) {
    return {
      label: `0 ${unit}`,
      direction: 'flat',
      deltaKg: 0,
    };
  }
  const sign = converted > 0 ? '+' : '-';
  const absText = formatItalianDecimal(Math.abs(converted), 1);
  return {
    label: `${sign}${absText} ${unit}`,
    direction: converted > 0 ? 'up' : 'down',
    deltaKg,
  };
}

export function formatShareDuration(totalSec: number | null | undefined): string {
  const safe = isFiniteNonNegative(totalSec) ? Math.round(totalSec) : 0;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatShareDateFromTimestamp(
  timestampMs: number | null | undefined,
): string {
  if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) {
    return '';
  }
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const day = date.getDate();
  const month = ITALIAN_MONTHS_SHORT[date.getMonth()] ?? '';
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatShareDateFromIso(
  isoDate: string | null | undefined,
): string {
  if (typeof isoDate !== 'string') {
    return '';
  }
  const trimmed = isoDate.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) {
    return '';
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dayNumber = parseIsoDateToDayNumber(trimmed);
  if (dayNumber === null) {
    return '';
  }
  const monthLabel = ITALIAN_MONTHS_SHORT[month - 1] ?? '';
  return `${day} ${monthLabel} ${year}`;
}

export function formatShareDateCompactFromIso(
  isoDate: string | null | undefined,
): string {
  if (typeof isoDate !== 'string') {
    return '';
  }
  const trimmed = isoDate.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match || parseIsoDateToDayNumber(trimmed) === null) {
    return '';
  }
  const yearShort = match[1].slice(-2);
  const month = match[2];
  const day = match[3];
  return `${day}/${month}/${yearShort}`;
}

export function formatShareElapsedDays(daysElapsed: number | null | undefined): string {
  if (typeof daysElapsed !== 'number' || !Number.isFinite(daysElapsed)) {
    return '';
  }
  const safeDays = Math.max(0, Math.round(daysElapsed));
  if (safeDays === 0) {
    return 'Stesso giorno';
  }
  if (safeDays === 1) {
    return '1 giorno';
  }
  if (safeDays < 14) {
    return `${safeDays} giorni`;
  }
  const weeks = Math.round(safeDays / 7);
  return `${weeks} ${weeks === 1 ? 'settimana' : 'settimane'}`;
}

export function buildShareCardFileName(
  kind: ShareCardKind,
  timestampMs: number = Date.now(),
): string {
  const safeTs =
    typeof timestampMs === 'number' && Number.isFinite(timestampMs)
      ? Math.max(0, Math.trunc(timestampMs))
      : 0;
  return `hyper-${kind}-${safeTs}.png`;
}

// ---------------------------------------------------------------------------
// 1. Workout Share Card
// ---------------------------------------------------------------------------

export interface WorkoutShareExerciseInput {
  readonly exerciseName: string;
  readonly primaryMuscleLabel?: string | null;
  readonly workingSetsCount: number;
  readonly topWeightKg?: number | null;
  readonly topReps?: number | null;
}

export interface WorkoutShareCardInput {
  readonly title: string | null | undefined;
  readonly dateMs: number | null | undefined;
  readonly durationSec: number | null | undefined;
  readonly totalVolumeKg: number | null | undefined;
  readonly workingSetsCount: number | null | undefined;
  readonly prCount: number | null | undefined;
  readonly weightUnit: WeightUnit;
  readonly gymName?: string | null | undefined;
  readonly photoUri?: string | null | undefined;
  readonly showDate?: boolean;
  readonly showGym?: boolean;
  readonly showPhoto?: boolean;
  readonly exercises?: readonly WorkoutShareExerciseInput[];
  readonly prExerciseNames?: readonly string[];
  readonly maxVisibleExercises?: number;
}

export interface FormattedWorkoutShareKpi {
  readonly key: 'duration' | 'volume' | 'sets' | 'pr';
  readonly label: string;
  readonly value: string;
  readonly tone: 'rest' | 'neutral' | 'positive' | 'pr';
}

export interface FormattedWorkoutShareExerciseRow {
  readonly name: string;
  readonly muscleLabel: string | null;
  readonly setsLabel: string;
  readonly topSetLabel: string | null;
  readonly hasPr: boolean;
}

export interface FormattedWorkoutShareCard {
  readonly title: string;
  readonly dateLabel: string;
  readonly gymName: string | null;
  readonly photoUri: string | null;
  readonly hasPhoto: boolean;
  readonly durationLabel: string;
  readonly volumeLabel: string;
  readonly setsLabel: string;
  readonly prCount: number;
  readonly hasPr: boolean;
  readonly kpis: readonly FormattedWorkoutShareKpi[];
  readonly exercises: readonly FormattedWorkoutShareExerciseRow[];
  readonly totalExercisesCount: number;
  readonly remainingExercisesCount: number;
  readonly remainingExercisesLabel: string | null;
}

export function formatWorkoutShareCard(
  input: WorkoutShareCardInput,
): FormattedWorkoutShareCard {
  const showDate = input.showDate !== false;
  const showGym = input.showGym !== false;
  const showPhoto = input.showPhoto !== false;

  const trimmedTitle =
    typeof input.title === 'string' ? input.title.trim() : '';
  const title = trimmedTitle.length > 0 ? trimmedTitle : 'Allenamento';
  const dateLabel = showDate ? formatShareDateFromTimestamp(input.dateMs) : '';
  const cleanGymName =
    showGym && typeof input.gymName === 'string' && input.gymName.trim().length > 0
      ? input.gymName.trim()
      : null;
  const cleanPhotoUri =
    showPhoto &&
    typeof input.photoUri === 'string' &&
    input.photoUri.trim().length > 0
      ? input.photoUri.trim()
      : null;
  const durationLabel = formatShareDuration(input.durationSec);
  const volumeLabel = formatShareVolume(input.totalVolumeKg, input.weightUnit);

  const safeWorkingSets = isFiniteNonNegative(input.workingSetsCount)
    ? Math.round(input.workingSetsCount)
    : 0;
  const setsLabel = String(safeWorkingSets);

  const prCount = isFiniteNonNegative(input.prCount)
    ? Math.round(input.prCount)
    : 0;
  const hasPr = prCount > 0;

  const kpis: FormattedWorkoutShareKpi[] = [
    {
      key: 'duration',
      label: 'DURATA',
      value: durationLabel,
      tone: 'rest',
    },
    {
      key: 'volume',
      label: 'VOLUME TOTALE',
      value: volumeLabel,
      tone: 'neutral',
    },
    {
      key: 'sets',
      label: 'SERIE',
      value: setsLabel,
      tone: 'positive',
    },
  ];

  if (hasPr) {
    kpis.push({
      key: 'pr',
      label: 'PR',
      value: String(prCount),
      tone: 'pr',
    });
  }

  const prNameSet = new Set(
    (input.prExerciseNames ?? [])
      .filter((name): name is string => typeof name === 'string')
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name.length > 0),
  );

  const rawExercises = (input.exercises ?? []).filter(
    (ex) =>
      typeof ex.exerciseName === 'string' && ex.exerciseName.trim().length > 0,
  );

  const maxVisible =
    typeof input.maxVisibleExercises === 'number' &&
    Number.isFinite(input.maxVisibleExercises) &&
    input.maxVisibleExercises >= 1
      ? Math.floor(input.maxVisibleExercises)
      : 5;

  const visibleRaw = rawExercises.slice(0, maxVisible);
  const exercises: FormattedWorkoutShareExerciseRow[] = visibleRaw.map((ex) => {
    const cleanName = ex.exerciseName.trim();
    const safeSets = isFiniteNonNegative(ex.workingSetsCount)
      ? Math.round(ex.workingSetsCount)
      : 0;
    const setsText = safeSets === 1 ? '1 serie' : `${safeSets} serie`;

    const formattedTopWeight = formatShareWeight(
      ex.topWeightKg,
      input.weightUnit,
      1,
    );
    const hasTopReps = isFinitePositive(ex.topReps);
    let topSetLabel: string | null = null;
    if (formattedTopWeight && hasTopReps) {
      topSetLabel = `${formattedTopWeight} × ${Math.round(ex.topReps)}`;
    } else if (formattedTopWeight) {
      topSetLabel = formattedTopWeight;
    } else if (hasTopReps) {
      topSetLabel = `${Math.round(ex.topReps)} rip`;
    }

    const cleanMuscle =
      typeof ex.primaryMuscleLabel === 'string' &&
      ex.primaryMuscleLabel.trim().length > 0
        ? ex.primaryMuscleLabel.trim()
        : null;

    return {
      name: cleanName,
      muscleLabel: cleanMuscle,
      setsLabel: setsText,
      topSetLabel,
      hasPr: prNameSet.has(cleanName.toLowerCase()),
    };
  });

  const remainingExercisesCount = Math.max(
    0,
    rawExercises.length - exercises.length,
  );
  const remainingExercisesLabel =
    remainingExercisesCount > 0
      ? remainingExercisesCount === 1
        ? '+1 altro esercizio'
        : `+${remainingExercisesCount} altri esercizi`
      : null;

  return {
    title,
    dateLabel,
    gymName: cleanGymName,
    photoUri: cleanPhotoUri,
    hasPhoto: cleanPhotoUri !== null,
    durationLabel,
    volumeLabel,
    setsLabel,
    prCount,
    hasPr,
    kpis,
    exercises,
    totalExercisesCount: rawExercises.length,
    remainingExercisesCount,
    remainingExercisesLabel,
  };
}

// ---------------------------------------------------------------------------
// 2. Check-in Share Card
// ---------------------------------------------------------------------------

export type CheckInMeasurementKey =
  | 'neckCm'
  | 'shouldersCm'
  | 'chestCm'
  | 'armCm'
  | 'forearmCm'
  | 'waistCm'
  | 'hipsCm'
  | 'glutesCm'
  | 'thighCm'
  | 'calfCm';

export interface CheckInMeasurementOption {
  readonly key: CheckInMeasurementKey;
  readonly label: string;
}

export const CHECKIN_MEASUREMENT_OPTIONS: readonly CheckInMeasurementOption[] =
  [
    { key: 'neckCm', label: 'Collo' },
    { key: 'shouldersCm', label: 'Spalle' },
    { key: 'chestCm', label: 'Petto' },
    { key: 'armCm', label: 'Braccio' },
    { key: 'forearmCm', label: 'Avambraccio' },
    { key: 'waistCm', label: 'Vita' },
    { key: 'hipsCm', label: 'Fianchi' },
    { key: 'glutesCm', label: 'Glutei' },
    { key: 'thighCm', label: 'Coscia' },
    { key: 'calfCm', label: 'Polpaccio' },
  ] as const;

export interface CheckInShareCardInput {
  readonly date: string | null | undefined;
  readonly weightKg: number | null | undefined;
  readonly previousWeightKg?: number | null | undefined;
  readonly bodyFatPct?: number | null | undefined;
  readonly leanMassKg?: number | null | undefined;
  readonly neckCm?: number | null | undefined;
  readonly shouldersCm?: number | null | undefined;
  readonly chestCm?: number | null | undefined;
  readonly armCm?: number | null | undefined;
  readonly forearmCm?: number | null | undefined;
  readonly waistCm?: number | null | undefined;
  readonly hipsCm?: number | null | undefined;
  readonly glutesCm?: number | null | undefined;
  readonly thighCm?: number | null | undefined;
  readonly calfCm?: number | null | undefined;
  readonly photoUri?: string | null | undefined;
  readonly photoPoseLabel?: string | null | undefined;
  readonly note?: string | null | undefined;
  readonly showDate?: boolean;
  readonly showWeight?: boolean;
  readonly showBodyFat?: boolean;
  readonly showLeanMass?: boolean;
  readonly visibleMeasurementKeys?: readonly CheckInMeasurementKey[];
  readonly weightUnit: WeightUnit;
  readonly lengthUnit: LengthUnit;
}

export function hasCheckInBodyFat(
  input: Pick<CheckInShareCardInput, 'bodyFatPct'>,
): boolean {
  return isFinitePositive(input.bodyFatPct);
}

export function hasCheckInLeanMass(
  input: Pick<CheckInShareCardInput, 'leanMassKg'>,
): boolean {
  return isFinitePositive(input.leanMassKg);
}

export function getPopulatedCheckInMeasurementOptions(
  input: Pick<
    CheckInShareCardInput,
    | 'neckCm'
    | 'shouldersCm'
    | 'chestCm'
    | 'armCm'
    | 'forearmCm'
    | 'waistCm'
    | 'hipsCm'
    | 'glutesCm'
    | 'thighCm'
    | 'calfCm'
  >,
): readonly CheckInMeasurementOption[] {
  return CHECKIN_MEASUREMENT_OPTIONS.filter((opt) =>
    isFinitePositive(input[opt.key]),
  );
}

export interface FormattedCheckInMetricPill {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

export interface FormattedCheckInShareCard {
  readonly eyebrow: string;
  readonly dateLabel: string;
  readonly hasPhoto: boolean;
  readonly photoUri: string | null;
  readonly weightLabel: string | null;
  readonly weightDeltaLabel: string | null;
  readonly weightDeltaDirection: DeltaDirection | null;
  readonly metrics: readonly FormattedCheckInMetricPill[];
  readonly note: string | null;
}

/**
 * Finds the most recent check-in weight strictly older than `targetDate` (`YYYY-MM-DD`).
 */
export function findPreviousCheckInWeightKg(
  entries: readonly BodyCheckInEntry[],
  targetDate: string,
): number | null {
  const targetDay = parseIsoDateToDayNumber(targetDate);
  if (targetDay === null) {
    return null;
  }

  let bestDay = Number.NEGATIVE_INFINITY;
  let bestWeightKg: number | null = null;

  for (const entry of entries) {
    if (!isFinitePositive(entry.displayWeightKg)) {
      continue;
    }
    const entryDay = parseIsoDateToDayNumber(entry.date);
    if (entryDay === null || entryDay >= targetDay) {
      continue;
    }
    if (entryDay > bestDay) {
      bestDay = entryDay;
      bestWeightKg = entry.displayWeightKg;
    }
  }

  return bestWeightKg;
}

export function formatCheckInShareCard(
  input: CheckInShareCardInput,
): FormattedCheckInShareCard {
  const showDate = input.showDate !== false;
  const showWeight = input.showWeight !== false;
  const showBodyFat = input.showBodyFat !== false;
  const showLeanMass = input.showLeanMass !== false;
  const visibleMeasurementSet =
    input.visibleMeasurementKeys !== undefined
      ? new Set<CheckInMeasurementKey>(input.visibleMeasurementKeys)
      : null;

  const isMeasurementVisible = (key: CheckInMeasurementKey): boolean =>
    visibleMeasurementSet === null || visibleMeasurementSet.has(key);

  const dateLabel = showDate ? formatShareDateFromIso(input.date) : '';
  const cleanPhotoUri =
    typeof input.photoUri === 'string' && input.photoUri.trim().length > 0
      ? input.photoUri.trim()
      : null;

  const weightLabel = showWeight
    ? formatShareWeight(input.weightKg, input.weightUnit, 1)
    : null;
  const delta = showWeight
    ? formatSignedWeightDelta(
        input.weightKg,
        input.previousWeightKg,
        input.weightUnit,
      )
    : null;

  const metrics: FormattedCheckInMetricPill[] = [];

  if (showBodyFat && isFinitePositive(input.bodyFatPct)) {
    metrics.push({
      key: 'bodyFatPct',
      label: 'Massa grassa',
      value: `${formatItalianDecimal(input.bodyFatPct, 1)}%`,
    });
  }
  if (showLeanMass && isFinitePositive(input.leanMassKg)) {
    const formattedLeanMass = formatShareWeight(
      input.leanMassKg,
      input.weightUnit,
      1,
    );
    if (formattedLeanMass) {
      metrics.push({
        key: 'leanMassKg',
        label: 'Massa magra',
        value: formattedLeanMass,
      });
    }
  }
  for (const opt of CHECKIN_MEASUREMENT_OPTIONS) {
    const rawValue = input[opt.key];
    if (isMeasurementVisible(opt.key) && isFinitePositive(rawValue)) {
      metrics.push({
        key: opt.key,
        label: opt.label,
        value: formatCircumference(rawValue, input.lengthUnit),
      });
    }
  }

  const cleanNote =
    typeof input.note === 'string' && input.note.trim().length > 0
      ? input.note.trim()
      : null;

  return {
    eyebrow: 'PROGRESSO CORPOREO',
    dateLabel,
    hasPhoto: cleanPhotoUri !== null,
    photoUri: cleanPhotoUri,
    weightLabel,
    weightDeltaLabel: delta?.label ?? null,
    weightDeltaDirection: delta?.direction ?? null,
    metrics,
    note: cleanNote,
  };
}

// ---------------------------------------------------------------------------
// 3. Photo Compare Share Card (Prima / Dopo)
// ---------------------------------------------------------------------------

export interface PhotoCompareShareCardInput {
  readonly poseLabel?: string | null | undefined;
  readonly beforePhotoUri: string;
  readonly beforeDate: string | null | undefined;
  readonly beforeWeightKg: number | null | undefined;
  readonly afterPhotoUri: string;
  readonly afterDate: string | null | undefined;
  readonly afterWeightKg: number | null | undefined;
  readonly showDate?: boolean;
  readonly showWeight?: boolean;
  readonly layout?: PhotoCompareLayout;
  readonly weightUnit: WeightUnit;
}

export interface FormattedPhotoCompareShareCard {
  readonly layout: PhotoCompareLayout;
  readonly fallbackSummaryLabel: string;
  readonly beforePhotoUri: string;
  readonly beforeDateLabel: string;
  readonly beforeWeightLabel: string | null;
  readonly afterPhotoUri: string;
  readonly afterDateLabel: string;
  readonly afterWeightLabel: string | null;
  readonly daysElapsed: number | null;
  readonly elapsedLabel: string | null;
  readonly daysCountLabel: string | null;
  readonly weightDeltaLabel: string | null;
  readonly weightDeltaDirection: DeltaDirection | null;
  readonly summaryLabel: string;
}

export function formatPhotoCompareShareCard(
  input: PhotoCompareShareCardInput,
): FormattedPhotoCompareShareCard {
  const showDate = input.showDate !== false;
  const showWeight = input.showWeight !== false;
  const layout = resolvePhotoCompareLayout(input.layout);

  const beforeDateLabel = showDate
    ? formatShareDateCompactFromIso(input.beforeDate)
    : '';
  const afterDateLabel = showDate
    ? formatShareDateCompactFromIso(input.afterDate)
    : '';

  const beforeWeightLabel = showWeight
    ? formatShareWeight(input.beforeWeightKg, input.weightUnit, 1)
    : null;
  const afterWeightLabel = showWeight
    ? formatShareWeight(input.afterWeightKg, input.weightUnit, 1)
    : null;

  const beforeDay =
    showDate && typeof input.beforeDate === 'string'
      ? parseIsoDateToDayNumber(input.beforeDate)
      : null;
  const afterDay =
    showDate && typeof input.afterDate === 'string'
      ? parseIsoDateToDayNumber(input.afterDate)
      : null;

  const daysElapsed =
    showDate && beforeDay !== null && afterDay !== null
      ? Math.max(0, Math.abs(afterDay - beforeDay))
      : null;

  const elapsedLabel =
    showDate && daysElapsed !== null
      ? formatShareElapsedDays(daysElapsed)
      : null;

  const daysCountLabel =
    showDate && daysElapsed !== null && daysElapsed >= 14
      ? `${daysElapsed} giorni`
      : null;

  const delta = showWeight
    ? formatSignedWeightDelta(
        input.afterWeightKg,
        input.beforeWeightKg,
        input.weightUnit,
      )
    : null;

  const summaryParts: string[] = [];
  if (elapsedLabel) {
    summaryParts.push(elapsedLabel);
  }
  if (delta) {
    summaryParts.push(delta.label);
  }

  return {
    layout,
    fallbackSummaryLabel: 'PRIMA / DOPO',
    beforePhotoUri: input.beforePhotoUri,
    beforeDateLabel,
    beforeWeightLabel,
    afterPhotoUri: input.afterPhotoUri,
    afterDateLabel,
    afterWeightLabel,
    daysElapsed,
    elapsedLabel,
    daysCountLabel,
    weightDeltaLabel: delta?.label ?? null,
    weightDeltaDirection: delta?.direction ?? null,
    summaryLabel: summaryParts.join(' · '),
  };
}
