import {
  normalizeGymName,
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import type { UserProfile } from '@/domain/userProfile';
import type {
  CompletedSessionDetail,
  CompletedSessionSummary,
  Exercise,
  RoutineDetail,
  RoutineFolder,
  RoutineTargetSet,
  SaveRoutineExerciseInput,
  SaveRoutineInput,
} from '@/types/domain';

export type SocialPostType = 'workout' | 'routine' | 'progress' | 'note';

export type SocialFeedFilter = 'all' | 'workout' | 'routine' | 'mine' | 'saved';

export const LOCAL_OWN_AUTHOR_ID = 'local_self';
export const DEFAULT_AUTHOR_DISPLAY_NAME = 'Atleta HYPER';
export const DEFAULT_AUTHOR_USERNAME = 'atleta';
export const MAX_SOCIAL_CAPTION_LENGTH = 500;
export const MAX_SOCIAL_COMMENT_LENGTH = 300;

export interface SocialWorkoutExerciseSnapshot {
  readonly name: string;
  readonly workingSetsCount: number;
  readonly topWeightKg: number | null;
  readonly topReps: number | null;
}

export interface SocialWorkoutPayload {
  readonly kind: 'workout';
  readonly sessionId: string | null;
  readonly title: string;
  readonly durationSec: number;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly prCount: number;
  readonly exercises: readonly SocialWorkoutExerciseSnapshot[];
}

export interface SocialRoutineExercisePayload {
  readonly exerciseId: string | null;
  readonly name: string;
  readonly setsCount: number;
  readonly repsMin: number | null;
  readonly repsMax: number | null;
  readonly restSec: number;
}

export interface SocialRoutineDayPayload {
  readonly name: string;
  readonly notes: string | null;
  readonly exercises: readonly SocialRoutineExercisePayload[];
}

export interface SocialRoutinePayload {
  readonly kind: 'routine';
  readonly routineId: string | null;
  readonly folderId: string | null;
  readonly name: string;
  readonly description: string | null;
  readonly daysPerWeek: number;
  readonly days: readonly SocialRoutineDayPayload[];
}

export interface SocialProgressPayload {
  readonly kind: 'progress';
  readonly headline: string;
  readonly exerciseName: string | null;
  readonly metricLabel: string;
  readonly metricValue: string;
  readonly secondaryLabel: string | null;
  readonly secondaryValue: string | null;
}

export interface SocialPost {
  readonly id: string;
  readonly authorId: string;
  readonly authorName: string;
  readonly authorUsername: string;
  readonly authorAvatarUri: string | null;
  readonly isOwn: boolean;
  readonly isSample: boolean;
  readonly postType: SocialPostType;
  readonly visibility: SessionVisibility;
  readonly caption: string;
  readonly gymName: string | null;
  readonly photoUri: string | null;
  readonly payloadJson: string | null;
  readonly likesCount: number;
  readonly likedByMe: boolean;
  readonly bookmarkedByMe: boolean;
  readonly commentsCount: number;
  readonly createdAt: string;
}

export interface SocialComment {
  readonly id: string;
  readonly postId: string;
  readonly authorName: string;
  readonly authorUsername: string;
  readonly isOwn: boolean;
  readonly body: string;
  readonly createdAt: string;
}

export interface SocialHiddenAuthor {
  readonly authorId: string;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface SocialAuthorIdentity {
  readonly authorId: string;
  readonly authorName: string;
  readonly authorUsername: string;
  readonly authorAvatarUri: string | null;
}

export interface FeedFilterOptionItem {
  readonly id: SocialFeedFilter;
  readonly label: string;
}

export const SOCIAL_FEED_FILTER_OPTIONS: readonly FeedFilterOptionItem[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'workout', label: 'Allenamenti' },
  { id: 'routine', label: 'Schede' },
  { id: 'mine', label: 'I miei' },
  { id: 'saved', label: 'Salvati' },
] as const;

export function normalizeSocialPostType(raw: unknown): SocialPostType {
  if (
    raw === 'workout' ||
    raw === 'routine' ||
    raw === 'progress' ||
    raw === 'note'
  ) {
    return raw;
  }
  return 'note';
}

export function normalizeSocialCaption(raw: string | null | undefined): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.trim().slice(0, MAX_SOCIAL_CAPTION_LENGTH);
}

export function normalizeSocialCommentBody(
  raw: string | null | undefined,
): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.trim().slice(0, MAX_SOCIAL_COMMENT_LENGTH);
}

/**
 * Resolves the local user's public author identity from `UserProfile`,
 * falling back cleanly when display name or username have not been configured yet.
 */
export function resolveAuthorIdentity(
  profile: Pick<UserProfile, 'displayName' | 'username' | 'avatarUri'>,
): SocialAuthorIdentity {
  const cleanName = profile.displayName.trim();
  const cleanUsername = profile.username.trim().replace(/^@+/, '');
  return {
    authorId: LOCAL_OWN_AUTHOR_ID,
    authorName: cleanName.length > 0 ? cleanName : DEFAULT_AUTHOR_DISPLAY_NAME,
    authorUsername:
      cleanUsername.length > 0 ? cleanUsername : DEFAULT_AUTHOR_USERNAME,
    authorAvatarUri: normalizeSessionPhotoUri(profile.avatarUri),
  };
}

/**
 * Strict privacy guard: sessions saved with `'private'` visibility MUST NEVER
 * generate an automatic post in the Explore Feed, regardless of switch state.
 */
export function shouldAutoPublishSessionToFeed(
  visibility: SessionVisibility,
  publishToFeedEnabled: boolean,
): boolean {
  const normalized = normalizeSessionVisibility(visibility);
  if (normalized === 'private') {
    return false;
  }
  return Boolean(publishToFeedEnabled);
}

export function parseWorkoutPayload(
  payloadJson: string | null | undefined,
): SocialWorkoutPayload | null {
  if (!payloadJson) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const title =
      typeof obj.title === 'string' && obj.title.trim().length > 0
        ? obj.title.trim()
        : 'Allenamento';
    const durationSec =
      typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec)
        ? Math.max(0, Math.round(obj.durationSec))
        : 0;
    const totalVolumeKg =
      typeof obj.totalVolumeKg === 'number' &&
      Number.isFinite(obj.totalVolumeKg)
        ? Math.max(0, Math.round(obj.totalVolumeKg * 10) / 10)
        : 0;
    const workingSetsCount =
      typeof obj.workingSetsCount === 'number' &&
      Number.isFinite(obj.workingSetsCount)
        ? Math.max(0, Math.round(obj.workingSetsCount))
        : 0;
    const prCount =
      typeof obj.prCount === 'number' && Number.isFinite(obj.prCount)
        ? Math.max(0, Math.round(obj.prCount))
        : 0;

    const rawExercises = Array.isArray(obj.exercises) ? obj.exercises : [];
    const exercises: SocialWorkoutExerciseSnapshot[] = [];
    for (const item of rawExercises) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const ex = item as Record<string, unknown>;
      const name = typeof ex.name === 'string' ? ex.name.trim() : '';
      if (!name) {
        continue;
      }
      exercises.push({
        name,
        workingSetsCount:
          typeof ex.workingSetsCount === 'number' &&
          Number.isFinite(ex.workingSetsCount)
            ? Math.max(0, Math.round(ex.workingSetsCount))
            : 0,
        topWeightKg:
          typeof ex.topWeightKg === 'number' && Number.isFinite(ex.topWeightKg)
            ? ex.topWeightKg
            : null,
        topReps:
          typeof ex.topReps === 'number' && Number.isFinite(ex.topReps)
            ? Math.max(0, Math.round(ex.topReps))
            : null,
      });
    }

    return {
      kind: 'workout',
      sessionId: typeof obj.sessionId === 'string' ? obj.sessionId : null,
      title,
      durationSec,
      totalVolumeKg,
      workingSetsCount,
      prCount,
      exercises,
    };
  } catch {
    return null;
  }
}

export function parseRoutinePayload(
  payloadJson: string | null | undefined,
): SocialRoutinePayload | null {
  if (!payloadJson) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) {
      return null;
    }
    const rawDays = Array.isArray(obj.days) ? obj.days : [];
    const days: SocialRoutineDayPayload[] = [];
    for (const rawDay of rawDays) {
      if (!rawDay || typeof rawDay !== 'object') {
        continue;
      }
      const d = rawDay as Record<string, unknown>;
      const dayName = typeof d.name === 'string' ? d.name.trim() : '';
      if (!dayName) {
        continue;
      }
      const rawExs = Array.isArray(d.exercises) ? d.exercises : [];
      const exercises: SocialRoutineExercisePayload[] = [];
      for (const rawEx of rawExs) {
        if (!rawEx || typeof rawEx !== 'object') {
          continue;
        }
        const ex = rawEx as Record<string, unknown>;
        const exName = typeof ex.name === 'string' ? ex.name.trim() : '';
        if (!exName) {
          continue;
        }
        const setsCount =
          typeof ex.setsCount === 'number' && Number.isFinite(ex.setsCount)
            ? Math.max(1, Math.min(20, Math.round(ex.setsCount)))
            : 3;
        const repsMin =
          typeof ex.repsMin === 'number' && Number.isFinite(ex.repsMin)
            ? Math.max(1, Math.round(ex.repsMin))
            : null;
        const repsMax =
          typeof ex.repsMax === 'number' && Number.isFinite(ex.repsMax)
            ? Math.max(repsMin ?? 1, Math.round(ex.repsMax))
            : null;
        const restSec =
          typeof ex.restSec === 'number' && Number.isFinite(ex.restSec)
            ? Math.max(15, Math.min(600, Math.round(ex.restSec)))
            : 120;

        exercises.push({
          exerciseId:
            typeof ex.exerciseId === 'string' && ex.exerciseId.trim().length > 0
              ? ex.exerciseId.trim()
              : null,
          name: exName,
          setsCount,
          repsMin,
          repsMax,
          restSec,
        });
      }
      if (exercises.length > 0) {
        days.push({
          name: dayName,
          notes:
            typeof d.notes === 'string' && d.notes.trim().length > 0
              ? d.notes.trim()
              : null,
          exercises,
        });
      }
    }

    if (days.length === 0) {
      return null;
    }

    const daysPerWeek =
      typeof obj.daysPerWeek === 'number' && Number.isFinite(obj.daysPerWeek)
        ? Math.max(1, Math.min(7, Math.round(obj.daysPerWeek)))
        : Math.max(1, Math.min(7, days.length));

    return {
      kind: 'routine',
      routineId: typeof obj.routineId === 'string' ? obj.routineId : null,
      folderId: typeof obj.folderId === 'string' ? obj.folderId : null,
      name,
      description:
        typeof obj.description === 'string' && obj.description.trim().length > 0
          ? obj.description.trim()
          : null,
      daysPerWeek,
      days,
    };
  } catch {
    return null;
  }
}

export function parseProgressPayload(
  payloadJson: string | null | undefined,
): SocialProgressPayload | null {
  if (!payloadJson) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const headline =
      typeof obj.headline === 'string' ? obj.headline.trim() : '';
    const metricLabel =
      typeof obj.metricLabel === 'string' ? obj.metricLabel.trim() : 'Record';
    const metricValue =
      typeof obj.metricValue === 'string' ? obj.metricValue.trim() : '';
    if (!headline && !metricValue) {
      return null;
    }
    return {
      kind: 'progress',
      headline: headline || metricValue,
      exerciseName:
        typeof obj.exerciseName === 'string' &&
        obj.exerciseName.trim().length > 0
          ? obj.exerciseName.trim()
          : null,
      metricLabel,
      metricValue: metricValue || headline,
      secondaryLabel:
        typeof obj.secondaryLabel === 'string' &&
        obj.secondaryLabel.trim().length > 0
          ? obj.secondaryLabel.trim()
          : null,
      secondaryValue:
        typeof obj.secondaryValue === 'string' &&
        obj.secondaryValue.trim().length > 0
          ? obj.secondaryValue.trim()
          : null,
    };
  } catch {
    return null;
  }
}

export interface FilterSocialFeedOptions {
  readonly filter: SocialFeedFilter;
  readonly query: string;
  readonly hiddenAuthorIds: ReadonlySet<string> | readonly string[];
}

function getSearchablePayloadText(post: SocialPost): string {
  if (!post.payloadJson) {
    return '';
  }
  if (post.postType === 'workout') {
    const parsed = parseWorkoutPayload(post.payloadJson);
    if (!parsed) {
      return '';
    }
    const exerciseNames = parsed.exercises.map((e) => e.name).join(' ');
    return `${parsed.title} ${exerciseNames}`;
  }
  if (post.postType === 'routine') {
    const parsed = parseRoutinePayload(post.payloadJson);
    if (!parsed) {
      return '';
    }
    const dayText = parsed.days
      .map((d) => `${d.name} ${d.exercises.map((e) => e.name).join(' ')}`)
      .join(' ');
    return `${parsed.name} ${parsed.description ?? ''} ${dayText}`;
  }
  if (post.postType === 'progress') {
    const parsed = parseProgressPayload(post.payloadJson);
    if (!parsed) {
      return '';
    }
    return `${parsed.headline} ${parsed.exerciseName ?? ''} ${parsed.metricValue} ${parsed.secondaryValue ?? ''}`;
  }
  return '';
}

/**
 * Pure filter + search pipeline for the Explore Feed.
 * - Excludes any post whose `authorId` is in `hiddenAuthorIds`.
 * - Filters by tab (`all | workout | routine | mine | saved`).
 * - Matches query against caption, author name, `@username`, gym name, workout title,
 *   routine title/days/exercises, or progress headline.
 */
export function filterSocialFeedPosts(
  posts: readonly SocialPost[],
  options: FilterSocialFeedOptions,
): SocialPost[] {
  const hiddenSet =
    options.hiddenAuthorIds instanceof Set
      ? options.hiddenAuthorIds
      : new Set(options.hiddenAuthorIds);
  const normalizedQuery = options.query.trim().toLowerCase();

  return posts.filter((post) => {
    if (hiddenSet.has(post.authorId)) {
      return false;
    }

    switch (options.filter) {
      case 'workout':
        if (post.postType !== 'workout') {
          return false;
        }
        break;
      case 'routine':
        if (post.postType !== 'routine') {
          return false;
        }
        break;
      case 'mine':
        if (!post.isOwn) {
          return false;
        }
        break;
      case 'saved':
        if (!post.bookmarkedByMe) {
          return false;
        }
        break;
      case 'all':
      default:
        break;
    }

    if (normalizedQuery.length === 0) {
      return true;
    }

    const haystack = [
      post.caption,
      post.authorName,
      post.authorUsername,
      `@${post.authorUsername}`,
      post.gymName ?? '',
      getSearchablePayloadText(post),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

export interface ExerciseLookupEntry {
  readonly id: string;
  readonly name: string;
  readonly defaultRestSec?: number;
  readonly defaultWarmupRestSec?: number;
}

export type SharedRoutineImportPlanResult =
  | {
      readonly ok: true;
      readonly shouldCreateFolder: boolean;
      readonly folderName: string;
      readonly folderDescription: string | null;
      readonly routines: readonly SaveRoutineInput[];
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

function normalizeLookupName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveCatalogExercise(
  entry: SocialRoutineExercisePayload,
  byId: ReadonlyMap<string, ExerciseLookupEntry>,
  normalizedList: readonly {
    readonly normalizedName: string;
    readonly exercise: ExerciseLookupEntry;
  }[],
): ExerciseLookupEntry | null {
  if (entry.exerciseId) {
    const exactId = byId.get(entry.exerciseId);
    if (exactId) {
      return exactId;
    }
  }

  const target = normalizeLookupName(entry.name);
  if (target.length > 0) {
    const exactName = normalizedList.find(
      (item) => item.normalizedName === target,
    );
    if (exactName) {
      return exactName.exercise;
    }

    const partialMatch = normalizedList.find(
      (item) =>
        item.normalizedName.includes(target) ||
        target.includes(item.normalizedName),
    );
    if (partialMatch) {
      return partialMatch.exercise;
    }

    const tokens = target.split(' ').filter((token) => token.length >= 4);
    if (tokens.length > 0) {
      let bestMatch: ExerciseLookupEntry | null = null;
      let bestScore = 0;
      for (const item of normalizedList) {
        let score = 0;
        for (const token of tokens) {
          if (item.normalizedName.includes(token)) {
            score += 1;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestMatch = item.exercise;
        }
      }
      if (bestMatch && bestScore > 0) {
        return bestMatch;
      }
    }
  }

  return null;
}

/**
 * Validates a shared `SocialRoutinePayload` and converts it into a ready-to-save
 * folder + `SaveRoutineInput[]` plan compatible with `routineStore`.
 */
export function convertSharedRoutinePayloadToImportPlan(
  payload: SocialRoutinePayload | null | undefined,
  availableExercises: readonly ExerciseLookupEntry[],
  idGenerator: () => string = () =>
    `imp_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`,
): SharedRoutineImportPlanResult {
  if (!payload || !payload.name.trim()) {
    return {
      ok: false,
      error: 'Scheda condivisa non valida: titolo mancante.',
    };
  }

  if (!Array.isArray(payload.days) || payload.days.length === 0) {
    return {
      ok: false,
      error: 'Scheda condivisa non valida: nessuna seduta presente.',
    };
  }

  if (availableExercises.length === 0) {
    return {
      ok: false,
      error: 'Catalogo esercizi vuoto: impossibile importare la scheda.',
    };
  }

  const byId = new Map<string, ExerciseLookupEntry>();
  const normalizedList = availableExercises.map((exercise) => {
    byId.set(exercise.id, exercise);
    return {
      normalizedName: normalizeLookupName(exercise.name),
      exercise,
    };
  });

  const routines: SaveRoutineInput[] = [];

  for (const day of payload.days) {
    const dayName = day.name.trim();
    if (!dayName) {
      continue;
    }

    const mappedExercises: SaveRoutineExerciseInput[] = [];
    for (const ex of day.exercises) {
      const matched = resolveCatalogExercise(ex, byId, normalizedList);
      if (!matched) {
        continue;
      }

      const safeSetsCount = Math.max(1, Math.min(20, Math.round(ex.setsCount)));
      const targetSets: RoutineTargetSet[] = [];
      for (let i = 0; i < safeSetsCount; i += 1) {
        targetSets.push({
          id: idGenerator(),
          setType: 'N',
          side: 'both',
          parentSetId: null,
          weightKg: null,
          reps: ex.repsMin,
          repsMax: ex.repsMax,
          rir: 2,
          durationSec: null,
          distanceM: null,
        });
      }

      mappedExercises.push({
        exerciseId: matched.id,
        supersetGroupId: null,
        restSec: ex.restSec > 0 ? ex.restSec : (matched.defaultRestSec ?? 120),
        warmupRestSec: matched.defaultWarmupRestSec ?? 60,
        myoRestSec: 15,
        weightUnitOverride: null,
        recurringNotes: null,
        templateNotes: null,
        targetSets,
      });
    }

    if (mappedExercises.length > 0) {
      routines.push({
        folderId: null,
        name: dayName,
        notes: day.notes,
        exercises: mappedExercises,
      });
    }
  }

  if (routines.length === 0) {
    return {
      ok: false,
      error:
        'Nessun esercizio della scheda è stato trovato nel catalogo locale.',
    };
  }

  return {
    ok: true,
    shouldCreateFolder: routines.length > 1 || payload.daysPerWeek > 1,
    folderName: payload.name.trim(),
    folderDescription:
      payload.description?.trim() ||
      `Importata dal Feed · ${payload.daysPerWeek} gg/sett`,
    routines,
  };
}

/**
 * Serializes a completed workout session into a `SocialWorkoutPayload`.
 */
export function buildWorkoutPayloadFromCompletedSession(
  summary: CompletedSessionSummary,
  detail?: CompletedSessionDetail | null,
): SocialWorkoutPayload {
  const exercises: SocialWorkoutExerciseSnapshot[] = [];

  if (detail && detail.exercises.length > 0) {
    for (const ex of detail.exercises) {
      if (ex.isSkipped) {
        continue;
      }
      const workingSets = ex.sets.filter(
        (s) => s.isCompleted && s.setType !== 'W',
      );
      if (workingSets.length === 0 && ex.sets.length === 0) {
        continue;
      }
      let topWeightKg: number | null = null;
      let topReps: number | null = null;
      for (const s of workingSets) {
        const w = s.weightKg ?? null;
        const r = s.reps ?? null;
        if (w !== null && (topWeightKg === null || w > topWeightKg)) {
          topWeightKg = w;
          topReps = r;
        } else if (
          w !== null &&
          topWeightKg !== null &&
          w === topWeightKg &&
          r !== null &&
          (topReps === null || r > topReps)
        ) {
          topReps = r;
        } else if (topWeightKg === null && r !== null && (topReps === null || r > topReps)) {
          topReps = r;
        }
      }
      exercises.push({
        name: ex.exercise.name,
        workingSetsCount: workingSets.length,
        topWeightKg,
        topReps,
      });
    }
  } else if (summary.exerciseSummaries && summary.exerciseSummaries.length > 0) {
    for (const item of summary.exerciseSummaries) {
      exercises.push({
        name: item.exerciseName,
        workingSetsCount: item.workingSetsCount,
        topWeightKg: item.topWeightKg ?? null,
        topReps: item.topReps ?? null,
      });
    }
  }

  return {
    kind: 'workout',
    sessionId: summary.id,
    title: summary.title.trim() || 'Allenamento',
    durationSec: Math.max(0, Math.round(summary.durationSec)),
    totalVolumeKg: Math.max(0, Math.round(summary.totalVolumeKg * 10) / 10),
    workingSetsCount: Math.max(0, Math.round(summary.workingSetsCount)),
    prCount: Math.max(0, Math.round(summary.prCount)),
    exercises,
  };
}

function serializeRoutineDetailDay(day: RoutineDetail): SocialRoutineDayPayload {
  return {
    name: day.name,
    notes: day.notes,
    exercises: day.exercises.map((ex) => {
      const workingTargetSets = ex.targetSets.filter((s) => s.setType !== 'W');
      const sourceSets =
        workingTargetSets.length > 0 ? workingTargetSets : ex.targetSets;
      const firstSet = sourceSets[0];
      return {
        exerciseId: ex.exerciseId,
        name: ex.exercise.name,
        setsCount: Math.max(1, sourceSets.length),
        repsMin: firstSet?.reps ?? null,
        repsMax: firstSet?.repsMax ?? null,
        restSec: ex.restSec,
      };
    }),
  };
}

/**
 * Serializes a single saved routine or a full folder program into a shareable `SocialRoutinePayload`.
 */
export function buildRoutinePayloadFromSelection(params: {
  readonly folder?: RoutineFolder | null;
  readonly routines: readonly RoutineDetail[];
}): SocialRoutinePayload | null {
  const validDays = params.routines
    .map(serializeRoutineDetailDay)
    .filter((d) => d.exercises.length > 0);

  if (validDays.length === 0) {
    return null;
  }

  const primaryRoutine = params.routines[0];
  const name = params.folder?.name?.trim() || primaryRoutine?.name?.trim() || '';
  if (!name) {
    return null;
  }

  return {
    kind: 'routine',
    routineId: params.folder ? null : (primaryRoutine?.id ?? null),
    folderId: params.folder?.id ?? null,
    name,
    description: params.folder?.description ?? primaryRoutine?.notes ?? null,
    daysPerWeek: Math.max(1, Math.min(7, validDays.length)),
    days: validDays,
  };
}

/**
 * Formats an ISO timestamp into crisp Italian relative time (`Adesso`, `12 min fa`, `2h fa`, `Ieri`, `3 gg fa`, `12 ott`).
 */
export function formatRelativePostTime(
  isoString: string,
  nowMs: number = Date.now(),
): string {
  const parsedMs = Date.parse(isoString);
  if (!Number.isFinite(parsedMs)) {
    return 'Oggi';
  }

  const diffMs = Math.max(0, nowMs - parsedMs);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) {
    return 'Adesso';
  }
  if (diffMin < 60) {
    return `${diffMin} min fa`;
  }

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return `${diffHours}h fa`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return 'Ieri';
  }
  if (diffDays < 7) {
    return `${diffDays} gg fa`;
  }

  const date = new Date(parsedMs);
  const months = [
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
  ];
  return `${date.getDate()} ${months[date.getMonth()] ?? ''}`.trim();
}

export function formatRepRangeLabel(
  repsMin: number | null,
  repsMax: number | null,
): string {
  if (repsMin !== null && repsMax !== null && repsMax > repsMin) {
    return `${repsMin}-${repsMax}`;
  }
  if (repsMin !== null) {
    return `${repsMin}`;
  }
  if (repsMax !== null) {
    return `${repsMax}`;
  }
  return '8-12';
}

export interface SampleSocialFeedSeed {
  readonly posts: readonly SocialPost[];
  readonly comments: readonly SocialComment[];
}

/**
 * Builds the 4 realistic Italian sample posts + 2 starter comments (`isSample = true`).
 * Zero emoji, credible gym numbers, real catalog exercise IDs for 1-tap routine import.
 */
export function createSampleSocialFeedSeed(
  nowMs: number = Date.now(),
): SampleSocialFeedSeed {
  const hourMs = 3_600_000;

  const workoutPayload: SocialWorkoutPayload = {
    kind: 'workout',
    sessionId: null,
    title: 'Upper Ipertrofia A · Blocco 2',
    durationSec: 68 * 60,
    totalVolumeKg: 14280,
    workingSetsCount: 18,
    prCount: 2,
    exercises: [
      {
        name: 'Panca Inclinata Manubri',
        workingSetsCount: 4,
        topWeightKg: 36,
        topReps: 9,
      },
      {
        name: 'Trazioni Zavorrate',
        workingSetsCount: 4,
        topWeightKg: 15,
        topReps: 8,
      },
      {
        name: 'Alzate Laterali Cavo',
        workingSetsCount: 5,
        topWeightKg: 12.5,
        topReps: 14,
      },
      {
        name: 'Pushdown Corda',
        workingSetsCount: 5,
        topWeightKg: 27.5,
        topReps: 12,
      },
    ],
  };

  const routinePayload: SocialRoutinePayload = {
    kind: 'routine',
    routineId: null,
    folderId: null,
    name: 'Upper / Lower 4gg · Focus Spalle & Schiena',
    description:
      'Progressione lineare doppia su fondamentali + volume mirato su deltoide laterale e dorso.',
    daysPerWeek: 4,
    days: [
      {
        name: 'Upper A · Spalle & Tirata',
        notes: 'Mantieni RIR 1-2 sui multiarticolari, fermo breve in allungamento.',
        exercises: [
          {
            exerciseId: 'c1bfd466-365e-51f3-91a6-019e46c9f81d',
            name: 'Military Press (Lento Avanti Bilanciere)',
            setsCount: 4,
            repsMin: 6,
            repsMax: 8,
            restSec: 150,
          },
          {
            exerciseId: 'fe222f49-24d5-58f5-b228-10d5928e86c7',
            name: 'Trazioni alla Sbarra (Presa Prona)',
            setsCount: 4,
            repsMin: 6,
            repsMax: 10,
            restSec: 150,
          },
          {
            exerciseId: '6655bf30-eb80-5fb7-87d6-d04a9dfa2b18',
            name: 'Panca Inclinata Bilanciere',
            setsCount: 3,
            repsMin: 8,
            repsMax: 10,
            restSec: 120,
          },
          {
            exerciseId: '04f0a7d7-8f45-5ea4-9e28-97fb2fb67424',
            name: 'Alzate Laterali con Manubri',
            setsCount: 4,
            repsMin: 12,
            repsMax: 15,
            restSec: 75,
          },
          {
            exerciseId: '0c8bd632-94d8-5b49-bba5-b5e88b8db623',
            name: 'Face Pull al Cavo',
            setsCount: 3,
            repsMin: 12,
            repsMax: 15,
            restSec: 75,
          },
        ],
      },
      {
        name: 'Lower A · Quadricipiti',
        notes: 'Eccentrica controllata 3s sullo squat.',
        exercises: [
          {
            exerciseId: 'a50481e7-0de0-5aa5-9b82-7f6851dd7547',
            name: 'Squat con Bilanciere (Back Squat)',
            setsCount: 4,
            repsMin: 6,
            repsMax: 8,
            restSec: 180,
          },
          {
            exerciseId: '9929212d-4ffa-5be8-bd3c-b26af895129d',
            name: 'Leg Press 45°',
            setsCount: 3,
            repsMin: 10,
            repsMax: 12,
            restSec: 120,
          },
          {
            exerciseId: 'dc4cd1a5-4d22-5ae2-a7b1-1bd5f990fea0',
            name: 'Leg Curl Sdraiato (Prone)',
            setsCount: 3,
            repsMin: 10,
            repsMax: 12,
            restSec: 90,
          },
        ],
      },
      {
        name: 'Upper B · Schiena & Braccia',
        notes: 'Focus spessore dorso e richiamo deltoide laterale.',
        exercises: [
          {
            exerciseId: '3eda8844-e144-57ca-9655-bea2fe6a0b30',
            name: 'Rematore con Bilanciere',
            setsCount: 4,
            repsMin: 6,
            repsMax: 8,
            restSec: 150,
          },
          {
            exerciseId: 'fc9f9f94-942c-5634-a370-06dc867b3ea3',
            name: 'Lat Machine Presa Larga',
            setsCount: 3,
            repsMin: 8,
            repsMax: 12,
            restSec: 120,
          },
          {
            exerciseId: '04f0a7d7-8f45-5ea4-9e28-97fb2fb67424',
            name: 'Alzate Laterali con Manubri',
            setsCount: 4,
            repsMin: 12,
            repsMax: 15,
            restSec: 75,
          },
          {
            exerciseId: '45855bfb-2f06-56c1-a860-e64fcef5f81b',
            name: 'Pushdown Tricipiti al Cavo con Corda',
            setsCount: 3,
            repsMin: 10,
            repsMax: 12,
            restSec: 75,
          },
          {
            exerciseId: '08f4f4c8-4b2d-5d29-9669-a51d5d878b57',
            name: 'Curl con Bilanciere Dritto',
            setsCount: 3,
            repsMin: 8,
            repsMax: 12,
            restSec: 75,
          },
        ],
      },
      {
        name: 'Lower B · Catena Posteriore',
        notes: 'Allungamento pieno sui femorali senza perdere la schiena neutra.',
        exercises: [
          {
            exerciseId: 'd21ed5bc-023b-53c2-b813-8faaf437361c',
            name: 'Stacco Rumeno con Bilanciere (RDL)',
            setsCount: 4,
            repsMin: 6,
            repsMax: 8,
            restSec: 180,
          },
          {
            exerciseId: '9929212d-4ffa-5be8-bd3c-b26af895129d',
            name: 'Leg Press 45°',
            setsCount: 3,
            repsMin: 10,
            repsMax: 12,
            restSec: 120,
          },
          {
            exerciseId: 'dc4cd1a5-4d22-5ae2-a7b1-1bd5f990fea0',
            name: 'Leg Curl Sdraiato (Prone)',
            setsCount: 4,
            repsMin: 10,
            repsMax: 15,
            restSec: 90,
          },
        ],
      },
    ],
  };

  const progressPayload: SocialProgressPayload = {
    kind: 'progress',
    headline: 'Nuovo PR · Stacco Rumeno 130 kg × 8',
    exerciseName: 'Stacco Rumeno con Bilanciere (RDL)',
    metricLabel: 'SERIE RECORD',
    metricValue: '130 kg × 8',
    secondaryLabel: '1RM STIMATO',
    secondaryValue: 'e1RM 165 kg',
  };

  const posts: SocialPost[] = [
    {
      id: 'sample_post_workout_marco',
      authorId: 'sample_marco_ferri',
      authorName: 'Marco Ferri',
      authorUsername: 'marco.ferri',
      authorAvatarUri: null,
      isOwn: false,
      isSample: true,
      postType: 'workout',
      visibility: 'public',
      caption:
        'Settimana 3 chiusa a RIR 1 pulito. Sulla panca inclinata ho tenuto 36 kg per 9 rep senza perdere traiettoria; prossima seduta salgo a 38 kg.',
      gymName: 'Iron Lab',
      photoUri: null,
      payloadJson: JSON.stringify(workoutPayload),
      likesCount: 18,
      likedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 0,
      createdAt: new Date(nowMs - 2 * hourMs).toISOString(),
    },
    {
      id: 'sample_post_routine_elena',
      authorId: 'sample_elena_conti',
      authorName: 'Elena Conti',
      authorUsername: 'elena.conti',
      authorAvatarUri: null,
      isOwn: false,
      isSample: true,
      postType: 'routine',
      visibility: 'public',
      caption:
        'Condivido la mia 4 giorni di questo blocco: volume sostenibile su 60-70 minuti e richiamo dedicato su deltoidi laterali e dorso alto.',
      gymName: 'Officina Forza',
      photoUri: null,
      payloadJson: JSON.stringify(routinePayload),
      likesCount: 27,
      likedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 0,
      createdAt: new Date(nowMs - 6 * hourMs).toISOString(),
    },
    {
      id: 'sample_post_progress_lorenzo',
      authorId: 'sample_lorenzo_galli',
      authorName: 'Lorenzo Galli',
      authorUsername: 'lorenzo.galli',
      authorAvatarUri: null,
      isOwn: false,
      isSample: true,
      postType: 'progress',
      visibility: 'public',
      caption:
        'Quinta settimana del mesociclo catena posteriore: fermo di 1 secondo in basso e bracing costante. +10 kg rispetto al blocco precedente mantenendo la tecnica pulita.',
      gymName: 'Barbell Club Milano',
      photoUri: null,
      payloadJson: JSON.stringify(progressPayload),
      likesCount: 21,
      likedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 0,
      createdAt: new Date(nowMs - 19 * hourMs).toISOString(),
    },
    {
      id: 'sample_post_note_sara',
      authorId: 'sample_sara_vitali',
      authorName: 'Sara Vitali',
      authorUsername: 'sara.vitali',
      authorAvatarUri: null,
      isOwn: false,
      isSample: true,
      postType: 'note',
      visibility: 'public',
      caption:
        'Domanda tecnica sul volume settimanale: come state gestendo polpacci e deltoidi posteriori tra MEV e MAV su 4 sedute? Meglio distribuirli in 3 micro-richiami da 4 serie o concentrare 6 serie due volte a settimana?',
      gymName: null,
      photoUri: null,
      payloadJson: null,
      likesCount: 9,
      likedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 2,
      createdAt: new Date(nowMs - 28 * hourMs).toISOString(),
    },
  ];

  const comments: SocialComment[] = [
    {
      id: 'sample_comment_sara_1',
      postId: 'sample_post_note_sara',
      authorName: 'Marco Ferri',
      authorUsername: 'marco.ferri',
      isOwn: false,
      body: 'Con 3 richiami da 4 serie recupero molto meglio e mantengo la tensione alta fino all’ultima rep, soprattutto sui deltoidi posteriori.',
      createdAt: new Date(nowMs - 25 * hourMs).toISOString(),
    },
    {
      id: 'sample_comment_sara_2',
      postId: 'sample_post_note_sara',
      authorName: 'Elena Conti',
      authorUsername: 'elena.conti',
      isOwn: false,
      body: 'Per i polpacci io faccio 2x5 serie con fermo 2s in basso a inizio Lower: se li metto alla fine perdo intensità.',
      createdAt: new Date(nowMs - 22 * hourMs).toISOString(),
    },
  ];

  return { posts, comments };
}

export function extractExerciseLookupEntries(
  exercises: readonly Exercise[],
): ExerciseLookupEntry[] {
  return exercises.map((ex) => ({
    id: ex.id,
    name: ex.name,
    defaultRestSec: ex.defaultRestSec,
    defaultWarmupRestSec: ex.defaultWarmupRestSec,
  }));
}

export function normalizePostGymName(raw: string | null | undefined): string | null {
  return normalizeGymName(raw);
}
