import type { SFSymbol } from 'sf-symbols-typescript';

import { moderateText } from '@/domain/contentModeration';

export type UserProfileGoal = 'hypertrophy' | 'strength' | 'recomp';

export const USER_PROFILE_GOALS: readonly UserProfileGoal[] = [
  'hypertrophy',
  'strength',
  'recomp',
] as const;

export interface UserProfileGoalOption {
  readonly value: UserProfileGoal;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: SFSymbol;
}

export const USER_PROFILE_GOAL_OPTIONS: readonly UserProfileGoalOption[] = [
  {
    value: 'hypertrophy',
    label: 'Ipertrofia',
    shortLabel: 'Ipertrofia',
    icon: 'flame.fill',
  },
  {
    value: 'strength',
    label: 'Forza',
    shortLabel: 'Forza',
    icon: 'dumbbell.fill',
  },
  {
    value: 'recomp',
    label: 'Ricomposizione',
    shortLabel: 'Ricomp.',
    icon: 'sparkles',
  },
] as const;

export const MAX_DISPLAY_NAME_LENGTH = 40;
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 24;
export const MAX_BIO_LENGTH = 140;
export const MAX_HOME_GYM_LENGTH = 50;

export interface UserProfile {
  readonly displayName: string;
  readonly username: string;
  readonly bio: string;
  readonly avatarUri: string | null;
  readonly homeGym: string | null;
  readonly goal: UserProfileGoal;
  readonly isPrivate: boolean;
  readonly showWeightInPosts: boolean;
  readonly updatedAt: string;
}

export interface UserProfileDraft {
  readonly displayName: string;
  readonly username: string;
  readonly bio: string;
  readonly avatarUri?: string | null;
  readonly homeGym?: string | null;
  readonly goal: UserProfileGoal;
  readonly isPrivate: boolean;
  readonly showWeightInPosts: boolean;
}

export interface ValidatedUserProfileInput {
  readonly displayName: string;
  readonly username: string;
  readonly bio: string;
  readonly avatarUri: string | null;
  readonly homeGym: string | null;
  readonly goal: UserProfileGoal;
  readonly isPrivate: boolean;
  readonly showWeightInPosts: boolean;
}

export type UserProfileValidationField =
  | 'displayName'
  | 'username'
  | 'bio'
  | 'homeGym';

export type UserProfileValidationResult =
  | {
      readonly ok: true;
      readonly value: ValidatedUserProfileInput;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly field: UserProfileValidationField;
    };

export interface BackupUserProfileRow {
  readonly id?: number;
  readonly display_name: string;
  readonly username: string;
  readonly bio: string;
  readonly avatar_uri: string | null;
  readonly home_gym: string | null;
  readonly goal: UserProfileGoal;
  readonly is_private: number;
  readonly show_weight_in_posts: number;
  readonly updated_at: string;
}

export function createDefaultUserProfile(
  updatedAt: string = new Date(0).toISOString(),
): UserProfile {
  return {
    displayName: '',
    username: '',
    bio: '',
    avatarUri: null,
    homeGym: null,
    goal: 'hypertrophy',
    isPrivate: false,
    showWeightInPosts: false,
    updatedAt,
  };
}

export const DEFAULT_USER_PROFILE: UserProfile = createDefaultUserProfile();

export function normalizeUserProfileGoal(raw: unknown): UserProfileGoal {
  if (raw === 'strength' || raw === 'recomp' || raw === 'hypertrophy') {
    return raw;
  }
  return 'hypertrophy';
}

export function getUserProfileGoalLabel(goal: UserProfileGoal): string {
  switch (goal) {
    case 'strength':
      return 'Forza';
    case 'recomp':
      return 'Ricomposizione';
    case 'hypertrophy':
    default:
      return 'Ipertrofia';
  }
}

export function getUserProfileGoalIcon(goal: UserProfileGoal): SFSymbol {
  const match = USER_PROFILE_GOAL_OPTIONS.find((item) => item.value === goal);
  return match?.icon ?? 'flame.fill';
}

/**
 * Strips leading `@`, lowercases, keeps only `[a-z0-9._]`, caps at 24 characters,
 * and returns `''` when empty.
 */
export function normalizeUsername(raw: string): string {
  if (typeof raw !== 'string') {
    return '';
  }
  const stripped = raw.trim().replace(/^@+/, '').toLowerCase();
  const filtered = stripped.replace(/[^a-z0-9._]/g, '');
  if (filtered.length === 0) {
    return '';
  }
  return filtered.slice(0, MAX_USERNAME_LENGTH);
}

function normalizeOptionalString(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeHomeGymValue(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  return collapsed.length > 0 ? collapsed : null;
}

/**
 * Pure validator for user profile drafts before SQLite persistence.
 */
export function validateUserProfile(
  draft: UserProfileDraft,
): UserProfileValidationResult {
  const displayName =
    typeof draft.displayName === 'string' ? draft.displayName.trim() : '';
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      field: 'displayName',
      error: `Il nome può contenere al massimo ${MAX_DISPLAY_NAME_LENGTH} caratteri.`,
    };
  }
  const displayNameModeration = moderateText(displayName, 'display_name');
  if (!displayNameModeration.ok) {
    return {
      ok: false,
      field: 'displayName',
      error:
        displayNameModeration.message ??
        'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.',
    };
  }

  const rawUsernameStripped =
    typeof draft.username === 'string'
      ? draft.username.trim().replace(/^@+/, '')
      : '';

  let normalizedUsername = '';
  if (rawUsernameStripped.length > 0) {
    if (rawUsernameStripped.length > MAX_USERNAME_LENGTH) {
      return {
        ok: false,
        field: 'username',
        error: `L'username può contenere al massimo ${MAX_USERNAME_LENGTH} caratteri.`,
      };
    }

    const lowered = rawUsernameStripped.toLowerCase();
    if (!/^[a-z0-9._]+$/.test(lowered)) {
      return {
        ok: false,
        field: 'username',
        error:
          "L'username può contenere solo lettere, numeri, punti (.) e trattini bassi (_).",
      };
    }

    normalizedUsername = normalizeUsername(lowered);
    if (normalizedUsername.length < MIN_USERNAME_LENGTH) {
      return {
        ok: false,
        field: 'username',
        error: `L'username deve avere almeno ${MIN_USERNAME_LENGTH} caratteri.`,
      };
    }

    const usernameModeration = moderateText(normalizedUsername, 'username');
    if (!usernameModeration.ok) {
      return {
        ok: false,
        field: 'username',
        error:
          usernameModeration.message ??
          'Questo username è riservato o non consentito.',
      };
    }
  }

  const bio = typeof draft.bio === 'string' ? draft.bio.trim() : '';
  if (bio.length > MAX_BIO_LENGTH) {
    return {
      ok: false,
      field: 'bio',
      error: `La bio può contenere al massimo ${MAX_BIO_LENGTH} caratteri.`,
    };
  }
  const bioModeration = moderateText(bio, 'bio');
  if (!bioModeration.ok) {
    return {
      ok: false,
      field: 'bio',
      error:
        bioModeration.message ??
        'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.',
    };
  }

  const homeGym = normalizeHomeGymValue(draft.homeGym);
  if (homeGym !== null && homeGym.length > MAX_HOME_GYM_LENGTH) {
    return {
      ok: false,
      field: 'homeGym',
      error: `Il nome della palestra può contenere al massimo ${MAX_HOME_GYM_LENGTH} caratteri.`,
    };
  }

  return {
    ok: true,
    value: {
      displayName,
      username: normalizedUsername,
      bio,
      avatarUri: normalizeOptionalString(draft.avatarUri),
      homeGym,
      goal: normalizeUserProfileGoal(draft.goal),
      isPrivate: Boolean(draft.isPrivate),
      showWeightInPosts: Boolean(draft.showWeightInPosts),
    },
  };
}

function extractLeadingAlnum(token: string): string {
  const match = token.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/);
  return match ? match[0].toUpperCase() : '';
}

/**
 * Generates a clean 1–2 letter monogram from `displayName`, falling back to
 * `username` when no display name is provided. Returns `''` when both are empty.
 */
export function getProfileInitials(
  displayName: string,
  username: string,
): string {
  const trimmedName = typeof displayName === 'string' ? displayName.trim() : '';
  if (trimmedName.length > 0) {
    const words = trimmedName
      .split(/\s+/)
      .map(extractLeadingAlnum)
      .filter((ch) => ch.length > 0);
    if (words.length >= 2) {
      return `${words[0]}${words[1]}`;
    }
    if (words.length === 1) {
      return words[0];
    }
  }

  const normalizedHandle = normalizeUsername(username);
  if (normalizedHandle.length > 0) {
    const parts = normalizedHandle
      .split(/[._]+/)
      .map(extractLeadingAlnum)
      .filter((ch) => ch.length > 0);
    if (parts.length >= 2) {
      return `${parts[0]}${parts[1]}`;
    }
    if (parts.length === 1) {
      return parts[0];
    }
  }

  return '';
}

export function hasUnsavedUserProfileChanges(
  initial: UserProfileDraft,
  current: UserProfileDraft,
): boolean {
  return (
    initial.displayName.trim() !== current.displayName.trim() ||
    normalizeUsername(initial.username) !==
      normalizeUsername(current.username) ||
    initial.bio.trim() !== current.bio.trim() ||
    (initial.avatarUri ?? null) !== (current.avatarUri ?? null) ||
    (normalizeHomeGymValue(initial.homeGym) ?? null) !==
      (normalizeHomeGymValue(current.homeGym) ?? null) ||
    initial.goal !== current.goal ||
    Boolean(initial.isPrivate) !== Boolean(current.isPrivate) ||
    Boolean(initial.showWeightInPosts) !== Boolean(current.showWeightInPosts)
  );
}

/**
 * Safely normalizes an optional `user_profile` / `userProfile` entry from JSON backups
 * (supports both snake_case SQLite rows and camelCase objects; returns `null` when absent).
 */
export function normalizeBackupUserProfile(
  raw: unknown,
  fallbackUpdatedAt: string = new Date(0).toISOString(),
): BackupUserProfileRow | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const rawDisplayName =
    typeof record.display_name === 'string'
      ? record.display_name
      : typeof record.displayName === 'string'
        ? record.displayName
        : '';
  const rawUsername =
    typeof record.username === 'string' ? record.username : '';
  const rawBio = typeof record.bio === 'string' ? record.bio : '';
  const rawAvatarUri =
    typeof record.avatar_uri === 'string'
      ? record.avatar_uri
      : typeof record.avatarUri === 'string'
        ? record.avatarUri
        : null;
  const rawHomeGym =
    typeof record.home_gym === 'string'
      ? record.home_gym
      : typeof record.homeGym === 'string'
        ? record.homeGym
        : null;
  const rawGoal = record.goal;
  const rawIsPrivate =
    record.is_private !== undefined ? record.is_private : record.isPrivate;
  const rawShowWeight =
    record.show_weight_in_posts !== undefined
      ? record.show_weight_in_posts
      : record.showWeightInPosts;
  const rawUpdatedAt =
    typeof record.updated_at === 'string'
      ? record.updated_at
      : typeof record.updatedAt === 'string'
        ? record.updatedAt
        : fallbackUpdatedAt;

  const displayName = rawDisplayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  const candidateUsername = normalizeUsername(rawUsername);
  const username =
    candidateUsername.length >= MIN_USERNAME_LENGTH ? candidateUsername : '';
  const bio = rawBio.trim().slice(0, MAX_BIO_LENGTH);
  const avatarUri = normalizeOptionalString(rawAvatarUri);
  const normalizedGym = normalizeHomeGymValue(rawHomeGym);
  const homeGym =
    normalizedGym !== null
      ? normalizedGym.slice(0, MAX_HOME_GYM_LENGTH)
      : null;
  const goal = normalizeUserProfileGoal(rawGoal);
  const isPrivate = rawIsPrivate === 1 || rawIsPrivate === true ? 1 : 0;
  const showWeightInPosts =
    rawShowWeight === 1 || rawShowWeight === true ? 1 : 0;
  const updatedAt =
    rawUpdatedAt.trim().length > 0 && !Number.isNaN(Date.parse(rawUpdatedAt))
      ? rawUpdatedAt.trim()
      : fallbackUpdatedAt;

  return {
    id: 1,
    display_name: displayName,
    username,
    bio,
    avatar_uri: avatarUri,
    home_gym: homeGym,
    goal,
    is_private: isPrivate,
    show_weight_in_posts: showWeightInPosts,
    updated_at: updatedAt,
  };
}
