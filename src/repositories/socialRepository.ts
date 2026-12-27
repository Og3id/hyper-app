import { getDatabase } from '@/db/client';
import {
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  normalizePostGymName,
  normalizeSocialCaption,
  normalizeSocialCommentBody,
  normalizeSocialPostType,
  type SocialComment,
  type SocialHiddenAuthor,
  type SocialPost,
  type SocialPostType,
} from '@/domain/socialFeed';
import { generateUuidV4 } from '@/utils/uuid';

export interface CreateSocialPostRecordInput {
  readonly id?: string;
  readonly authorId: string;
  readonly authorName: string;
  readonly authorUsername: string;
  readonly authorAvatarUri: string | null;
  readonly isOwn: boolean;
  readonly isSample?: boolean;
  readonly postType: SocialPostType;
  readonly visibility: SessionVisibility;
  readonly caption: string;
  readonly gymName?: string | null;
  readonly photoUri?: string | null;
  readonly payloadJson?: string | null;
  readonly createdAt?: string;
}

export interface AddSocialCommentRecordInput {
  readonly id?: string;
  readonly postId: string;
  readonly authorName: string;
  readonly authorUsername: string;
  readonly isOwn: boolean;
  readonly body: string;
  readonly createdAt?: string;
}

export interface UpdateSocialPostMetadataInput {
  readonly visibility?: SessionVisibility;
  readonly gymName?: string | null;
  readonly photoUri?: string | null;
  readonly payloadJson?: string | null;
}

export interface ToggleLikeResult {
  readonly likedByMe: boolean;
  readonly likesCount: number;
}

export interface ToggleBookmarkResult {
  readonly bookmarkedByMe: boolean;
}

/**
 * Abstract repository contract for the Social Feed engine.
 * Implemented locally by `sqliteSocialRepository` and ready for a future
 * remote `supabaseSocialRepository` drop-in without modifying UI components.
 */
export interface SocialRepository {
  listPosts(): Promise<SocialPost[]>;
  countOwnPosts(): Promise<number>;
  createPost(input: CreateSocialPostRecordInput): Promise<SocialPost>;
  updatePostVisibility(
    postId: string,
    visibility: SessionVisibility,
  ): Promise<SocialPost | null>;
  updatePostMetadata(
    postId: string,
    patch: UpdateSocialPostMetadataInput,
  ): Promise<SocialPost | null>;
  deletePost(postId: string): Promise<void>;
  toggleLike(postId: string): Promise<ToggleLikeResult | null>;
  toggleBookmark(postId: string): Promise<ToggleBookmarkResult | null>;
  listComments(postId: string): Promise<SocialComment[]>;
  addComment(input: AddSocialCommentRecordInput): Promise<SocialComment>;
  deleteComment(commentId: string): Promise<void>;
  listHiddenAuthors(): Promise<SocialHiddenAuthor[]>;
  hideAuthor(
    authorId: string,
    reason?: string | null,
  ): Promise<SocialHiddenAuthor>;
  unhideAuthor(authorId: string): Promise<void>;
  seedSampleFeedIfNeeded(
    seedPosts: readonly SocialPost[],
    seedComments: readonly SocialComment[],
  ): Promise<boolean>;
  clearSamplePosts(): Promise<number>;
}

interface SocialPostDbRow {
  id: string;
  author_id: string;
  author_name: string;
  author_username: string;
  author_avatar_uri: string | null;
  is_own: number;
  is_sample: number;
  post_type: string;
  visibility: string;
  caption: string;
  gym_name: string | null;
  photo_uri: string | null;
  payload_json: string | null;
  likes_count: number;
  liked_by_me: number;
  bookmarked_by_me: number;
  comments_count: number;
  created_at: string;
}

interface SocialCommentDbRow {
  id: string;
  post_id: string;
  author_name: string;
  author_username: string;
  is_own: number;
  body: string;
  created_at: string;
}

interface SocialHiddenAuthorDbRow {
  author_id: string;
  reason: string | null;
  created_at: string;
}

function mapPostRow(row: SocialPostDbRow): SocialPost {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorUsername: row.author_username,
    authorAvatarUri: normalizeSessionPhotoUri(row.author_avatar_uri),
    isOwn: row.is_own === 1,
    isSample: row.is_sample === 1,
    postType: normalizeSocialPostType(row.post_type),
    visibility: normalizeSessionVisibility(row.visibility),
    caption: typeof row.caption === 'string' ? row.caption : '',
    gymName: normalizePostGymName(row.gym_name),
    photoUri: normalizeSessionPhotoUri(row.photo_uri),
    payloadJson: row.payload_json ?? null,
    likesCount: Math.max(0, Math.round(row.likes_count ?? 0)),
    likedByMe: row.liked_by_me === 1,
    bookmarkedByMe: row.bookmarked_by_me === 1,
    commentsCount: Math.max(0, Math.round(row.comments_count ?? 0)),
    createdAt: row.created_at,
  };
}

function mapCommentRow(row: SocialCommentDbRow): SocialComment {
  return {
    id: row.id,
    postId: row.post_id,
    authorName: row.author_name,
    authorUsername: row.author_username,
    isOwn: row.is_own === 1,
    body: row.body,
    createdAt: row.created_at,
  };
}

function mapHiddenAuthorRow(row: SocialHiddenAuthorDbRow): SocialHiddenAuthor {
  return {
    authorId: row.author_id,
    reason: row.reason ?? null,
    createdAt: row.created_at,
  };
}

async function getPostByIdAsync(postId: string): Promise<SocialPost | null> {
  const db = getDatabase();
  const row = await db.getFirstAsync<SocialPostDbRow>(
    `SELECT
       sp.*,
       (
         SELECT COUNT(*)
         FROM social_comments sc
         WHERE sc.post_id = sp.id
       ) AS comments_count
     FROM social_posts sp
     WHERE sp.id = ?;`,
    [postId],
  );
  return row ? mapPostRow(row) : null;
}

export const sqliteSocialRepository: SocialRepository = {
  async listPosts(): Promise<SocialPost[]> {
    const db = getDatabase();
    const rows = await db.getAllAsync<SocialPostDbRow>(
      `SELECT
         sp.*,
         (
           SELECT COUNT(*)
           FROM social_comments sc
           WHERE sc.post_id = sp.id
         ) AS comments_count
       FROM social_posts sp
       ORDER BY sp.created_at DESC, sp.rowid DESC;`,
    );
    return rows.map(mapPostRow);
  },

  async countOwnPosts(): Promise<number> {
    const db = getDatabase();
    const row = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM social_posts WHERE is_own = 1;',
    );
    return Math.max(0, Math.round(row?.cnt ?? 0));
  },

  async createPost(input: CreateSocialPostRecordInput): Promise<SocialPost> {
    const db = getDatabase();
    const id = input.id?.trim() || generateUuidV4();
    const createdAt = input.createdAt || new Date().toISOString();
    const postType = normalizeSocialPostType(input.postType);
    const visibility = normalizeSessionVisibility(input.visibility);
    const caption = normalizeSocialCaption(input.caption);
    const gymName = normalizePostGymName(input.gymName);
    const photoUri = normalizeSessionPhotoUri(input.photoUri);
    const avatarUri = normalizeSessionPhotoUri(input.authorAvatarUri);
    const payloadJson = input.payloadJson ?? null;
    const isOwn = input.isOwn ? 1 : 0;
    const isSample = input.isSample ? 1 : 0;

    await db.runAsync(
      `INSERT INTO social_posts (
         id,
         author_id,
         author_name,
         author_username,
         author_avatar_uri,
         is_own,
         is_sample,
         post_type,
         visibility,
         caption,
         gym_name,
         photo_uri,
         payload_json,
         likes_count,
         liked_by_me,
         bookmarked_by_me,
         created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?);`,
      [
        id,
        input.authorId,
        input.authorName,
        input.authorUsername,
        avatarUri,
        isOwn,
        isSample,
        postType,
        visibility,
        caption,
        gymName,
        photoUri,
        payloadJson,
        createdAt,
      ],
    );

    return {
      id,
      authorId: input.authorId,
      authorName: input.authorName,
      authorUsername: input.authorUsername,
      authorAvatarUri: avatarUri,
      isOwn: input.isOwn,
      isSample: Boolean(input.isSample),
      postType,
      visibility,
      caption,
      gymName,
      photoUri,
      payloadJson,
      likesCount: 0,
      likedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 0,
      createdAt,
    };
  },

  async updatePostVisibility(
    postId: string,
    visibility: SessionVisibility,
  ): Promise<SocialPost | null> {
    const db = getDatabase();
    const normalized = normalizeSessionVisibility(visibility);
    await db.runAsync(
      'UPDATE social_posts SET visibility = ? WHERE id = ?;',
      [normalized, postId],
    );
    return getPostByIdAsync(postId);
  },

  async updatePostMetadata(
    postId: string,
    patch: UpdateSocialPostMetadataInput,
  ): Promise<SocialPost | null> {
    const existing = await getPostByIdAsync(postId);
    if (!existing) {
      return null;
    }

    const db = getDatabase();
    const nextVisibility =
      patch.visibility !== undefined
        ? normalizeSessionVisibility(patch.visibility)
        : existing.visibility;
    const nextGymName =
      patch.gymName !== undefined
        ? normalizePostGymName(patch.gymName)
        : existing.gymName;
    const nextPhotoUri =
      patch.photoUri !== undefined
        ? normalizeSessionPhotoUri(patch.photoUri)
        : existing.photoUri;
    const nextPayloadJson =
      patch.payloadJson !== undefined ? patch.payloadJson : existing.payloadJson;

    await db.runAsync(
      `UPDATE social_posts
       SET visibility = ?,
           gym_name = ?,
           photo_uri = ?,
           payload_json = ?
       WHERE id = ?;`,
      [nextVisibility, nextGymName, nextPhotoUri, nextPayloadJson, postId],
    );

    return getPostByIdAsync(postId);
  },

  async deletePost(postId: string): Promise<void> {
    const db = getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM social_comments WHERE post_id = ?;', [
        postId,
      ]);
      await db.runAsync('DELETE FROM social_posts WHERE id = ?;', [postId]);
    });
  },

  async toggleLike(postId: string): Promise<ToggleLikeResult | null> {
    const db = getDatabase();
    const row = await db.getFirstAsync<{
      likes_count: number;
      liked_by_me: number;
    }>(
      'SELECT likes_count, liked_by_me FROM social_posts WHERE id = ?;',
      [postId],
    );
    if (!row) {
      return null;
    }

    const nextLiked = row.liked_by_me !== 1;
    const nextCount = Math.max(0, row.likes_count + (nextLiked ? 1 : -1));

    await db.runAsync(
      `UPDATE social_posts
       SET liked_by_me = ?,
           likes_count = ?
       WHERE id = ?;`,
      [nextLiked ? 1 : 0, nextCount, postId],
    );

    return {
      likedByMe: nextLiked,
      likesCount: nextCount,
    };
  },

  async toggleBookmark(postId: string): Promise<ToggleBookmarkResult | null> {
    const db = getDatabase();
    const row = await db.getFirstAsync<{ bookmarked_by_me: number }>(
      'SELECT bookmarked_by_me FROM social_posts WHERE id = ?;',
      [postId],
    );
    if (!row) {
      return null;
    }

    const nextBookmarked = row.bookmarked_by_me !== 1;
    await db.runAsync(
      'UPDATE social_posts SET bookmarked_by_me = ? WHERE id = ?;',
      [nextBookmarked ? 1 : 0, postId],
    );

    return {
      bookmarkedByMe: nextBookmarked,
    };
  },

  async listComments(postId: string): Promise<SocialComment[]> {
    const db = getDatabase();
    const rows = await db.getAllAsync<SocialCommentDbRow>(
      `SELECT
         id,
         post_id,
         author_name,
         author_username,
         is_own,
         body,
         created_at
       FROM social_comments
       WHERE post_id = ?
       ORDER BY created_at ASC, rowid ASC;`,
      [postId],
    );
    return rows.map(mapCommentRow);
  },

  async addComment(input: AddSocialCommentRecordInput): Promise<SocialComment> {
    const db = getDatabase();
    const body = normalizeSocialCommentBody(input.body);
    if (body.length === 0) {
      throw new Error('Scrivi un commento prima di inviare.');
    }

    const id = input.id?.trim() || generateUuidV4();
    const createdAt = input.createdAt || new Date().toISOString();

    await db.runAsync(
      `INSERT INTO social_comments (
         id,
         post_id,
         author_name,
         author_username,
         is_own,
         body,
         created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.postId,
        input.authorName,
        input.authorUsername,
        input.isOwn ? 1 : 0,
        body,
        createdAt,
      ],
    );

    return {
      id,
      postId: input.postId,
      authorName: input.authorName,
      authorUsername: input.authorUsername,
      isOwn: input.isOwn,
      body,
      createdAt,
    };
  },

  async deleteComment(commentId: string): Promise<void> {
    const db = getDatabase();
    await db.runAsync('DELETE FROM social_comments WHERE id = ?;', [commentId]);
  },

  async listHiddenAuthors(): Promise<SocialHiddenAuthor[]> {
    const db = getDatabase();
    const rows = await db.getAllAsync<SocialHiddenAuthorDbRow>(
      `SELECT author_id, reason, created_at
       FROM social_hidden_authors
       ORDER BY created_at DESC;`,
    );
    return rows.map(mapHiddenAuthorRow);
  },

  async hideAuthor(
    authorId: string,
    reason?: string | null,
  ): Promise<SocialHiddenAuthor> {
    const db = getDatabase();
    const cleanId = authorId.trim();
    const cleanReason = reason && reason.trim().length > 0 ? reason.trim() : null;
    const createdAt = new Date().toISOString();

    await db.runAsync(
      `INSERT INTO social_hidden_authors (author_id, reason, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(author_id) DO UPDATE SET
         reason = excluded.reason,
         created_at = excluded.created_at;`,
      [cleanId, cleanReason, createdAt],
    );

    return {
      authorId: cleanId,
      reason: cleanReason,
      createdAt,
    };
  },

  async unhideAuthor(authorId: string): Promise<void> {
    const db = getDatabase();
    await db.runAsync(
      'DELETE FROM social_hidden_authors WHERE author_id = ?;',
      [authorId],
    );
  },

  async seedSampleFeedIfNeeded(
    seedPosts: readonly SocialPost[],
    seedComments: readonly SocialComment[],
  ): Promise<boolean> {
    const db = getDatabase();
    const existing = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM social_posts WHERE is_sample = 1;',
    );
    if ((existing?.cnt ?? 0) > 0) {
      return false;
    }

    await db.withTransactionAsync(async () => {
      for (const post of seedPosts) {
        await db.runAsync(
          `INSERT OR IGNORE INTO social_posts (
             id,
             author_id,
             author_name,
             author_username,
             author_avatar_uri,
             is_own,
             is_sample,
             post_type,
             visibility,
             caption,
             gym_name,
             photo_uri,
             payload_json,
             likes_count,
             liked_by_me,
             bookmarked_by_me,
             created_at
           ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            post.id,
            post.authorId,
            post.authorName,
            post.authorUsername,
            post.authorAvatarUri,
            post.isOwn ? 1 : 0,
            post.postType,
            post.visibility,
            post.caption,
            post.gymName,
            post.photoUri,
            post.payloadJson,
            post.likesCount,
            post.likedByMe ? 1 : 0,
            post.bookmarkedByMe ? 1 : 0,
            post.createdAt,
          ],
        );
      }

      for (const comment of seedComments) {
        await db.runAsync(
          `INSERT OR IGNORE INTO social_comments (
             id,
             post_id,
             author_name,
             author_username,
             is_own,
             body,
             created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            comment.id,
            comment.postId,
            comment.authorName,
            comment.authorUsername,
            comment.isOwn ? 1 : 0,
            comment.body,
            comment.createdAt,
          ],
        );
      }
    });

    return true;
  },

  async clearSamplePosts(): Promise<number> {
    const db = getDatabase();
    const countRow = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM social_posts WHERE is_sample = 1;',
    );
    const removedCount = Math.max(0, Math.round(countRow?.cnt ?? 0));
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `DELETE FROM social_comments
         WHERE post_id IN (SELECT id FROM social_posts WHERE is_sample = 1);`,
      );
      await db.runAsync('DELETE FROM social_posts WHERE is_sample = 1;');
    });
    return removedCount;
  },
};

let activeSocialRepository: SocialRepository = sqliteSocialRepository;

export function getSocialRepository(): SocialRepository {
  return activeSocialRepository;
}

export function setSocialRepository(repository: SocialRepository): void {
  activeSocialRepository = repository;
}
