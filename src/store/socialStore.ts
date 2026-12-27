import { create } from 'zustand';

import { getDatabase } from '@/db/client';
import { moderateText } from '@/domain/contentModeration';
import { toLocalDateKey } from '@/domain/history';
import {
  normalizeGymName,
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  buildWorkoutPayloadFromCompletedSession,
  createSampleSocialFeedSeed,
  parseWorkoutPayload,
  resolveAuthorIdentity,
  shouldAutoPublishSessionToFeed,
  type SocialComment,
  type SocialPost,
  type SocialPostType,
  type SocialProgressPayload,
  type SocialRoutinePayload,
  type SocialWorkoutPayload,
} from '@/domain/socialFeed';
import { getSocialRepository } from '@/repositories/socialRepository';
import {
  deleteStoredSocialPhoto,
  persistSocialPhotoFile,
} from '@/services/socialPhotoStorage';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import type {
  CompletedSessionDetail,
  CompletedSessionSummary,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

export interface ComposerRecentSessionOption {
  readonly id: string;
  readonly title: string;
  readonly startedAtMs: number;
  readonly durationSec: number;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly prCount: number;
  readonly gymName: string | null;
  readonly photoUri: string | null;
  readonly localDateKey: string;
  readonly exercises: readonly {
    readonly name: string;
    readonly workingSetsCount: number;
    readonly topWeightKg: number | null;
    readonly topReps: number | null;
  }[];
}

export interface CreateFeedPostParams {
  readonly postType: SocialPostType;
  readonly visibility: SessionVisibility;
  readonly caption: string;
  readonly gymName?: string | null;
  readonly pendingPhotoUri?: string | null;
  readonly existingPhotoUri?: string | null;
  readonly workoutPayload?: SocialWorkoutPayload | null;
  readonly routinePayload?: SocialRoutinePayload | null;
  readonly progressPayload?: SocialProgressPayload | null;
}

export interface AutoPublishWorkoutParams {
  readonly summary: CompletedSessionSummary;
  readonly detail?: CompletedSessionDetail | null;
  readonly visibility: SessionVisibility;
  readonly publishToFeed: boolean;
  readonly gymName?: string | null;
  readonly photoUri?: string | null;
}

interface SocialStoreState {
  posts: SocialPost[];
  ownPostsCount: number;
  hiddenAuthorIds: string[];
  commentsByPostId: Record<string, SocialComment[]>;
  loadingCommentsByPostId: Record<string, boolean>;
  importedRoutinePostIds: Record<string, boolean>;
  recentSessionsForComposer: ComposerRecentSessionOption[];
  isLoadingRecentSessions: boolean;
  isHydrated: boolean;
  isLoading: boolean;

  hydrateSocialFeed: () => Promise<void>;
  dismissSamplePosts: () => Promise<number>;
  createPost: (params: CreateFeedPostParams) => Promise<SocialPost>;
  publishCompletedWorkoutToFeed: (
    params: AutoPublishWorkoutParams,
  ) => Promise<SocialPost | null>;
  syncWorkoutPostForSession: (
    params: AutoPublishWorkoutParams,
  ) => Promise<SocialPost | null>;
  hasPublishedWorkoutPostForSession: (sessionId: string) => boolean;
  updatePostVisibility: (
    postId: string,
    visibility: SessionVisibility,
  ) => Promise<SocialPost | null>;
  deletePost: (postId: string) => Promise<void>;
  toggleLike: (postId: string) => Promise<void>;
  toggleBookmark: (postId: string) => Promise<void>;
  loadComments: (postId: string) => Promise<SocialComment[]>;
  addComment: (postId: string, body: string) => Promise<SocialComment>;
  hideAuthor: (authorId: string, reason?: string | null) => Promise<void>;
  markRoutinePostImported: (postId: string) => void;
  loadRecentSessionsForComposer: (
    limit?: number,
  ) => Promise<ComposerRecentSessionOption[]>;
}

function countOwn(posts: readonly SocialPost[]): number {
  let total = 0;
  for (const post of posts) {
    if (post.isOwn) {
      total += 1;
    }
  }
  return total;
}

async function fetchRecentCompletedSessionsAsync(
  limit: number,
): Promise<ComposerRecentSessionOption[]> {
  const db = getDatabase();
  const safeLimit = Math.max(1, Math.min(20, Math.round(limit)));

  const sessionRows = await db.getAllAsync<{
    id: string;
    title: string;
    started_at_ms: number;
    ended_at_ms: number | null;
    manual_duration_sec: number | null;
    total_volume_kg: number;
    working_sets_count: number;
    gym_name: string | null;
    photo_uri: string | null;
    pr_count: number;
  }>(
    `SELECT
       ws.id,
       ws.title,
       ws.started_at_ms,
       ws.ended_at_ms,
       ws.manual_duration_sec,
       ws.total_volume_kg,
       ws.working_sets_count,
       ws.gym_name,
       ws.photo_uri,
       (
         SELECT COUNT(*)
         FROM session_sets ss
         INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
         WHERE se.session_id = ws.id
           AND se.is_skipped = 0
           AND ss.is_completed = 1
           AND (ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1)
       ) AS pr_count
     FROM workout_sessions ws
     WHERE ws.status = 'completed'
     ORDER BY ws.started_at_ms DESC
     LIMIT ?;`,
    [safeLimit],
  );

  if (sessionRows.length === 0) {
    return [];
  }

  const sessionIds = sessionRows.map((row) => row.id);
  const placeholders = sessionIds.map(() => '?').join(', ');

  const exerciseSetRows = await db.getAllAsync<{
    session_id: string;
    session_exercise_id: string;
    exercise_name: string;
    set_type: string;
    weight_kg: number | null;
    reps: number | null;
  }>(
    `SELECT
       se.session_id,
       se.id AS session_exercise_id,
       e.name AS exercise_name,
       ss.set_type,
       ss.weight_kg,
       ss.reps
     FROM session_exercises se
     INNER JOIN exercises e ON e.id = se.exercise_id
     INNER JOIN session_sets ss ON ss.session_exercise_id = se.id
     WHERE se.session_id IN (${placeholders})
       AND se.is_skipped = 0
       AND ss.is_completed = 1
     ORDER BY se.sort_order ASC, ss.set_order ASC;`,
    sessionIds,
  );

  const exercisesBySession = new Map<
    string,
    Map<
      string,
      {
        name: string;
        workingSetsCount: number;
        topWeightKg: number | null;
        topReps: number | null;
      }
    >
  >();

  for (const row of exerciseSetRows) {
    let perSession = exercisesBySession.get(row.session_id);
    if (!perSession) {
      perSession = new Map();
      exercisesBySession.set(row.session_id, perSession);
    }
    let entry = perSession.get(row.session_exercise_id);
    if (!entry) {
      entry = {
        name: row.exercise_name,
        workingSetsCount: 0,
        topWeightKg: null,
        topReps: null,
      };
      perSession.set(row.session_exercise_id, entry);
    }

    if (row.set_type !== 'W') {
      entry.workingSetsCount += 1;
      const w = row.weight_kg;
      const r = row.reps;
      if (w !== null && (entry.topWeightKg === null || w > entry.topWeightKg)) {
        entry.topWeightKg = w;
        entry.topReps = r;
      } else if (
        w !== null &&
        entry.topWeightKg !== null &&
        w === entry.topWeightKg &&
        r !== null &&
        (entry.topReps === null || r > entry.topReps)
      ) {
        entry.topReps = r;
      } else if (
        entry.topWeightKg === null &&
        r !== null &&
        (entry.topReps === null || r > entry.topReps)
      ) {
        entry.topReps = r;
      }
    }
  }

  return sessionRows.map((row) => {
    const durationSec =
      row.manual_duration_sec !== null &&
      Number.isFinite(row.manual_duration_sec)
        ? Math.max(0, Math.round(row.manual_duration_sec))
        : Math.max(
            0,
            Math.round(((row.ended_at_ms ?? row.started_at_ms) - row.started_at_ms) / 1000),
          );

    const exMap = exercisesBySession.get(row.id);
    const exercises = exMap ? Array.from(exMap.values()) : [];

    return {
      id: row.id,
      title: row.title,
      startedAtMs: row.started_at_ms,
      durationSec,
      totalVolumeKg: row.total_volume_kg,
      workingSetsCount: row.working_sets_count,
      prCount: row.pr_count ?? 0,
      gymName: normalizeGymName(row.gym_name),
      photoUri: normalizeSessionPhotoUri(row.photo_uri),
      localDateKey: toLocalDateKey(row.started_at_ms),
      exercises,
    };
  });
}

export const useSocialStore = create<SocialStoreState>((set, get) => ({
  posts: [],
  ownPostsCount: 0,
  hiddenAuthorIds: [],
  commentsByPostId: {},
  loadingCommentsByPostId: {},
  importedRoutinePostIds: {},
  recentSessionsForComposer: [],
  isLoadingRecentSessions: false,
  isHydrated: false,
  isLoading: false,

  hydrateSocialFeed: async () => {
    set({ isLoading: true });
    try {
      const repo = getSocialRepository();
      const dismissed =
        useSettingsStore.getState().settings.sample_feed_dismissed;

      if (!dismissed) {
        const seed = createSampleSocialFeedSeed();
        await repo.seedSampleFeedIfNeeded(seed.posts, seed.comments);
      }

      const [posts, hiddenAuthors] = await Promise.all([
        repo.listPosts(),
        repo.listHiddenAuthors(),
      ]);

      set({
        posts,
        ownPostsCount: countOwn(posts),
        hiddenAuthorIds: hiddenAuthors.map((item) => item.authorId),
        isHydrated: true,
        isLoading: false,
      });
    } catch {
      set({
        isHydrated: true,
        isLoading: false,
      });
    }
  },

  dismissSamplePosts: async () => {
    const repo = getSocialRepository();
    const removed = await repo.clearSamplePosts();
    useSettingsStore.getState().setSampleFeedDismissed(true);

    set((state) => {
      const remaining = state.posts.filter((post) => !post.isSample);
      return {
        posts: remaining,
        ownPostsCount: countOwn(remaining),
      };
    });

    return removed;
  },

  createPost: async (params) => {
    const captionCheck = moderateText(params.caption, 'post_caption');
    if (!captionCheck.ok) {
      throw new Error(
        captionCheck.message ??
          'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.',
      );
    }
    if (params.postType === 'workout' && params.workoutPayload) {
      const titleCheck = moderateText(
        params.workoutPayload.title,
        'post_title',
      );
      if (!titleCheck.ok) {
        throw new Error(
          titleCheck.message ??
            "Il titolo dell'allenamento contiene termini non consentiti online.",
        );
      }
    }
    if (params.postType === 'routine' && params.routinePayload) {
      const titleCheck = moderateText(
        params.routinePayload.name,
        'post_title',
      );
      if (!titleCheck.ok) {
        throw new Error(
          titleCheck.message ??
            'Il titolo della scheda contiene termini non consentiti online.',
        );
      }
      const descCheck = moderateText(
        params.routinePayload.description,
        'post_caption',
      );
      if (!descCheck.ok) {
        throw new Error(
          descCheck.message ??
            'La descrizione della scheda contiene termini non consentiti online.',
        );
      }
    }

    const repo = getSocialRepository();
    const profile = useProfileStore.getState().profile;
    const identity = resolveAuthorIdentity(profile);
    const postId = generateUuidV4();

    let resolvedPhotoUri: string | null = normalizeSessionPhotoUri(
      params.existingPhotoUri,
    );
    let persistedNewSocialPhotoUri: string | null = null;

    if (params.pendingPhotoUri && params.pendingPhotoUri.trim().length > 0) {
      resolvedPhotoUri = await persistSocialPhotoFile(
        params.pendingPhotoUri,
        postId,
      );
      persistedNewSocialPhotoUri = resolvedPhotoUri;
    }

    let payloadJson: string | null = null;
    if (params.postType === 'workout' && params.workoutPayload) {
      payloadJson = JSON.stringify(params.workoutPayload);
    } else if (params.postType === 'routine' && params.routinePayload) {
      payloadJson = JSON.stringify(params.routinePayload);
    } else if (params.postType === 'progress' && params.progressPayload) {
      payloadJson = JSON.stringify(params.progressPayload);
    }

    try {
      const created = await repo.createPost({
        id: postId,
        authorId: identity.authorId,
        authorName: identity.authorName,
        authorUsername: identity.authorUsername,
        authorAvatarUri: identity.authorAvatarUri,
        isOwn: true,
        isSample: false,
        postType: params.postType,
        visibility: normalizeSessionVisibility(params.visibility),
        caption: params.caption,
        gymName: params.gymName,
        photoUri: resolvedPhotoUri,
        payloadJson,
      });

      set((state) => {
        const nextPosts = [created, ...state.posts];
        return {
          posts: nextPosts,
          ownPostsCount: countOwn(nextPosts),
        };
      });

      return created;
    } catch (error) {
      if (persistedNewSocialPhotoUri) {
        deleteStoredSocialPhoto(persistedNewSocialPhotoUri);
      }
      throw error;
    }
  },

  publishCompletedWorkoutToFeed: async (params) => {
    if (!shouldAutoPublishSessionToFeed(params.visibility, params.publishToFeed)) {
      return null;
    }

    const workoutPayload = buildWorkoutPayloadFromCompletedSession(
      params.summary,
      params.detail,
    );

    const caption = params.summary.notes?.trim() ?? '';
    const gymName =
      params.gymName !== undefined
        ? params.gymName
        : (params.summary.gymName ?? null);
    const photoUri =
      params.photoUri !== undefined
        ? params.photoUri
        : (params.summary.photoUri ?? null);

    return get().createPost({
      postType: 'workout',
      visibility: params.visibility,
      caption,
      gymName,
      existingPhotoUri: photoUri,
      workoutPayload,
    });
  },

  hasPublishedWorkoutPostForSession: (sessionId) => {
    if (!sessionId) {
      return false;
    }
    return get().posts.some((post) => {
      if (!post.isOwn || post.postType !== 'workout') {
        return false;
      }
      const parsed = parseWorkoutPayload(post.payloadJson);
      return parsed?.sessionId === sessionId;
    });
  },

  syncWorkoutPostForSession: async (params) => {
    if (!get().isHydrated) {
      await get().hydrateSocialFeed();
    }

    const sessionId = params.summary.id;
    const existingPost = get().posts.find((post) => {
      if (!post.isOwn || post.postType !== 'workout') {
        return false;
      }
      const parsed = parseWorkoutPayload(post.payloadJson);
      return parsed?.sessionId === sessionId;
    });

    const shouldExistInFeed = shouldAutoPublishSessionToFeed(
      params.visibility,
      params.publishToFeed,
    );

    if (!shouldExistInFeed) {
      if (existingPost) {
        await get().deletePost(existingPost.id);
      }
      return null;
    }

    const gymName =
      params.gymName !== undefined
        ? params.gymName
        : (params.summary.gymName ?? null);
    const photoUri =
      params.photoUri !== undefined
        ? params.photoUri
        : (params.summary.photoUri ?? null);

    if (existingPost) {
      const repo = getSocialRepository();
      const workoutPayload = buildWorkoutPayloadFromCompletedSession(
        params.summary,
        params.detail,
      );
      const updated = await repo.updatePostMetadata(existingPost.id, {
        visibility: params.visibility,
        gymName,
        photoUri,
        payloadJson: JSON.stringify(workoutPayload),
      });
      if (updated) {
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === updated.id ? updated : post,
          ),
        }));
      }
      return updated;
    }

    return get().publishCompletedWorkoutToFeed({
      ...params,
      gymName,
      photoUri,
    });
  },

  updatePostVisibility: async (postId, visibility) => {
    const repo = getSocialRepository();
    const updated = await repo.updatePostVisibility(postId, visibility);
    if (!updated) {
      return null;
    }
    set((state) => ({
      posts: state.posts.map((post) => (post.id === postId ? updated : post)),
    }));
    return updated;
  },

  deletePost: async (postId) => {
    const target = get().posts.find((post) => post.id === postId);
    const repo = getSocialRepository();
    await repo.deletePost(postId);

    if (target?.photoUri) {
      deleteStoredSocialPhoto(target.photoUri);
    }

    set((state) => {
      const nextPosts = state.posts.filter((post) => post.id !== postId);
      const nextComments = { ...state.commentsByPostId };
      delete nextComments[postId];
      return {
        posts: nextPosts,
        ownPostsCount: countOwn(nextPosts),
        commentsByPostId: nextComments,
      };
    });
  },

  toggleLike: async (postId) => {
    const previousPosts = get().posts;
    const target = previousPosts.find((post) => post.id === postId);
    if (!target) {
      return;
    }

    const optimisticLiked = !target.likedByMe;
    const optimisticCount = Math.max(
      0,
      target.likesCount + (optimisticLiked ? 1 : -1),
    );

    set((state) => ({
      posts: state.posts.map((post) =>
        post.id === postId
          ? {
              ...post,
              likedByMe: optimisticLiked,
              likesCount: optimisticCount,
            }
          : post,
      ),
    }));

    try {
      const result = await getSocialRepository().toggleLike(postId);
      if (result) {
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  likedByMe: result.likedByMe,
                  likesCount: result.likesCount,
                }
              : post,
          ),
        }));
      }
    } catch {
      set({ posts: previousPosts });
    }
  },

  toggleBookmark: async (postId) => {
    const previousPosts = get().posts;
    const target = previousPosts.find((post) => post.id === postId);
    if (!target) {
      return;
    }

    const optimisticBookmarked = !target.bookmarkedByMe;
    set((state) => ({
      posts: state.posts.map((post) =>
        post.id === postId
          ? { ...post, bookmarkedByMe: optimisticBookmarked }
          : post,
      ),
    }));

    try {
      const result = await getSocialRepository().toggleBookmark(postId);
      if (result) {
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId
              ? { ...post, bookmarkedByMe: result.bookmarkedByMe }
              : post,
          ),
        }));
      }
    } catch {
      set({ posts: previousPosts });
    }
  },

  loadComments: async (postId) => {
    set((state) => ({
      loadingCommentsByPostId: {
        ...state.loadingCommentsByPostId,
        [postId]: true,
      },
    }));

    try {
      const list = await getSocialRepository().listComments(postId);
      set((state) => ({
        commentsByPostId: {
          ...state.commentsByPostId,
          [postId]: list,
        },
        loadingCommentsByPostId: {
          ...state.loadingCommentsByPostId,
          [postId]: false,
        },
      }));
      return list;
    } catch {
      set((state) => ({
        loadingCommentsByPostId: {
          ...state.loadingCommentsByPostId,
          [postId]: false,
        },
      }));
      return [];
    }
  },

  addComment: async (postId, body) => {
    const moderation = moderateText(body, 'comment');
    if (!moderation.ok) {
      throw new Error(
        moderation.message ??
          'Il commento contiene termini non consentiti online. Modificalo prima di inviare.',
      );
    }
    const profile = useProfileStore.getState().profile;
    const identity = resolveAuthorIdentity(profile);
    const created = await getSocialRepository().addComment({
      postId,
      authorName: identity.authorName,
      authorUsername: identity.authorUsername,
      isOwn: true,
      body,
    });

    set((state) => {
      const existing = state.commentsByPostId[postId] ?? [];
      return {
        commentsByPostId: {
          ...state.commentsByPostId,
          [postId]: [...existing, created],
        },
        posts: state.posts.map((post) =>
          post.id === postId
            ? { ...post, commentsCount: post.commentsCount + 1 }
            : post,
        ),
      };
    });

    return created;
  },

  hideAuthor: async (authorId, reason) => {
    const cleanId = authorId.trim();
    if (!cleanId) {
      return;
    }
    await getSocialRepository().hideAuthor(cleanId, reason);
    set((state) => ({
      hiddenAuthorIds: state.hiddenAuthorIds.includes(cleanId)
        ? state.hiddenAuthorIds
        : [...state.hiddenAuthorIds, cleanId],
    }));
  },

  markRoutinePostImported: (postId) => {
    set((state) => ({
      importedRoutinePostIds: {
        ...state.importedRoutinePostIds,
        [postId]: true,
      },
    }));
  },

  loadRecentSessionsForComposer: async (limit = 10) => {
    set({ isLoadingRecentSessions: true });
    try {
      const items = await fetchRecentCompletedSessionsAsync(limit);
      set({
        recentSessionsForComposer: items,
        isLoadingRecentSessions: false,
      });
      return items;
    } catch {
      set({ isLoadingRecentSessions: false });
      return [];
    }
  },
}));
