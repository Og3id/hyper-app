import { getDatabase } from '@/db/client';
import {
  createDefaultUserProfile,
  normalizeUserProfileGoal,
  normalizeUsername,
  type BackupUserProfileRow,
  type UserProfile,
  type ValidatedUserProfileInput,
} from '@/domain/userProfile';

interface UserProfileDbRow {
  id: number;
  display_name: string;
  username: string;
  bio: string;
  avatar_uri: string | null;
  home_gym: string | null;
  goal: string;
  is_private: number;
  show_weight_in_posts: number;
  updated_at: string;
}

function mapUserProfileRow(row: UserProfileDbRow | null | undefined): UserProfile {
  if (!row) {
    return createDefaultUserProfile();
  }

  return {
    displayName: typeof row.display_name === 'string' ? row.display_name : '',
    username:
      typeof row.username === 'string' ? normalizeUsername(row.username) : '',
    bio: typeof row.bio === 'string' ? row.bio : '',
    avatarUri:
      typeof row.avatar_uri === 'string' && row.avatar_uri.trim().length > 0
        ? row.avatar_uri.trim()
        : null,
    homeGym:
      typeof row.home_gym === 'string' && row.home_gym.trim().length > 0
        ? row.home_gym.trim()
        : null,
    goal: normalizeUserProfileGoal(row.goal),
    isPrivate: row.is_private === 1,
    showWeightInPosts: row.show_weight_in_posts === 1,
    updatedAt:
      typeof row.updated_at === 'string' && row.updated_at.trim().length > 0
        ? row.updated_at
        : new Date(0).toISOString(),
  };
}

/**
 * Asynchronously reads the single-row `user_profile` record (id = 1).
 * Always used for reactive store hydration so SQLite is never read in render paths.
 */
export async function getUserProfileAsync(): Promise<UserProfile> {
  const db = getDatabase();
  const row = await db.getFirstAsync<UserProfileDbRow>(
    `SELECT
       id,
       display_name,
       username,
       bio,
       avatar_uri,
       home_gym,
       goal,
       is_private,
       show_weight_in_posts,
       updated_at
     FROM user_profile
     WHERE id = 1;`,
  );
  return mapUserProfileRow(row);
}

/**
 * Reads the raw single-row `user_profile` record for synchronous JSON backup export.
 */
export function getUserProfileBackupRowSync(): BackupUserProfileRow | null {
  const db = getDatabase();
  const row = db.getFirstSync<UserProfileDbRow>(
    `SELECT
       id,
       display_name,
       username,
       bio,
       avatar_uri,
       home_gym,
       goal,
       is_private,
       show_weight_in_posts,
       updated_at
     FROM user_profile
     WHERE id = 1;`,
  );
  if (!row) {
    return null;
  }
  return {
    id: 1,
    display_name: row.display_name,
    username: row.username,
    bio: row.bio,
    avatar_uri: row.avatar_uri,
    home_gym: row.home_gym,
    goal: normalizeUserProfileGoal(row.goal),
    is_private: row.is_private === 1 ? 1 : 0,
    show_weight_in_posts: row.show_weight_in_posts === 1 ? 1 : 0,
    updated_at: row.updated_at,
  };
}

/**
 * Asynchronously upserts the single-row `user_profile` record (id = 1).
 */
export async function upsertUserProfileAsync(
  input: ValidatedUserProfileInput,
  updatedAt: string = new Date().toISOString(),
): Promise<UserProfile> {
  const db = getDatabase();

  await db.runAsync(
    `INSERT INTO user_profile (
       id,
       display_name,
       username,
       bio,
       avatar_uri,
       home_gym,
       goal,
       is_private,
       show_weight_in_posts,
       updated_at
     ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       display_name = excluded.display_name,
       username = excluded.username,
       bio = excluded.bio,
       avatar_uri = excluded.avatar_uri,
       home_gym = excluded.home_gym,
       goal = excluded.goal,
       is_private = excluded.is_private,
       show_weight_in_posts = excluded.show_weight_in_posts,
       updated_at = excluded.updated_at;`,
    [
      input.displayName,
      input.username,
      input.bio,
      input.avatarUri,
      input.homeGym,
      input.goal,
      input.isPrivate ? 1 : 0,
      input.showWeightInPosts ? 1 : 0,
      updatedAt,
    ],
  );

  return {
    ...input,
    updatedAt,
  };
}
