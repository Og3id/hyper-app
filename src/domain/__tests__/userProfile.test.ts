import { describe, expect, it } from 'vitest';

import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  validateBackupPayload,
} from '@/domain/backup';
import {
  createDefaultUserProfile,
  getProfileInitials,
  hasUnsavedUserProfileChanges,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_HOME_GYM_LENGTH,
  MAX_USERNAME_LENGTH,
  normalizeBackupUserProfile,
  normalizeUsername,
  validateUserProfile,
  type UserProfileDraft,
} from '@/domain/userProfile';

function createMinimalValidBackup(extraData: Record<string, unknown> = {}) {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: '2026-12-27T12:00:00.000Z',
    appVersion: '1.0.0',
    data: {
      app_settings: [],
      custom_exercises: [],
      workout_templates: [],
      template_days: [],
      template_exercises: [],
      workout_sessions: [],
      session_exercises: [],
      session_sets: [],
      body_measurements: [],
      ...extraData,
    },
  };
}

describe('normalizeUsername', () => {
  it('strips leading @ symbols, lowercases, and keeps only [a-z0-9._]', () => {
    expect(normalizeUsername('@Marco.Rossi_99')).toBe('marco.rossi_99');
    expect(normalizeUsername('@@@HYPER!!User 123')).toBe('hyperuser123');
    expect(normalizeUsername('  @Diego-Fit  ')).toBe('diegofit');
  });

  it('caps normalized username at 24 characters', () => {
    const raw = '@abcdefghijklmnopqrstuvwxyz0123456789';
    const normalized = normalizeUsername(raw);
    expect(normalized).toHaveLength(MAX_USERNAME_LENGTH);
    expect(normalized).toBe('abcdefghijklmnopqrstuvwx');
  });

  it('returns empty string for empty or invalid-only inputs', () => {
    expect(normalizeUsername('')).toBe('');
    expect(normalizeUsername('   ')).toBe('');
    expect(normalizeUsername('@@@!!!---')).toBe('');
  });
});

describe('validateUserProfile', () => {
  const baseDraft: UserProfileDraft = {
    displayName: 'Marco Rossi',
    username: '@Marco.Rossi',
    bio: 'Focus su forza e ipertrofia naturale.',
    avatarUri: 'file:///documents/profile/avatar_123.jpg',
    homeGym: 'Virgin Active   Milano',
    goal: 'hypertrophy',
    isPrivate: true,
    showWeightInPosts: false,
  };

  it('accepts and normalizes a valid complete profile draft', () => {
    const result = validateUserProfile(baseDraft);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toEqual({
      displayName: 'Marco Rossi',
      username: 'marco.rossi',
      bio: 'Focus su forza e ipertrofia naturale.',
      avatarUri: 'file:///documents/profile/avatar_123.jpg',
      homeGym: 'Virgin Active Milano',
      goal: 'hypertrophy',
      isPrivate: true,
      showWeightInPosts: false,
    });
  });

  it('accepts an empty optional profile draft (all text fields blank)', () => {
    const result = validateUserProfile({
      displayName: '   ',
      username: '',
      bio: '',
      avatarUri: null,
      homeGym: '   ',
      goal: 'strength',
      isPrivate: false,
      showWeightInPosts: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.displayName).toBe('');
    expect(result.value.username).toBe('');
    expect(result.value.bio).toBe('');
    expect(result.value.homeGym).toBeNull();
    expect(result.value.goal).toBe('strength');
  });

  it('rejects displayName exceeding 40 characters', () => {
    const result = validateUserProfile({
      ...baseDraft,
      displayName: 'A'.repeat(MAX_DISPLAY_NAME_LENGTH + 1),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('displayName');
    }
  });

  it('validates username length (3..24) and allowed charset when provided', () => {
    const tooShort = validateUserProfile({ ...baseDraft, username: '@ab' });
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) {
      expect(tooShort.field).toBe('username');
    }

    const tooLong = validateUserProfile({
      ...baseDraft,
      username: 'a'.repeat(MAX_USERNAME_LENGTH + 1),
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(tooLong.field).toBe('username');
    }

    const invalidChars = validateUserProfile({
      ...baseDraft,
      username: 'marco rossi!',
    });
    expect(invalidChars.ok).toBe(false);
    if (!invalidChars.ok) {
      expect(invalidChars.field).toBe('username');
    }

    const exactMin = validateUserProfile({ ...baseDraft, username: '@fit' });
    expect(exactMin.ok).toBe(true);
    if (exactMin.ok) {
      expect(exactMin.value.username).toBe('fit');
    }

    const exactMax = validateUserProfile({
      ...baseDraft,
      username: 'a'.repeat(MAX_USERNAME_LENGTH),
    });
    expect(exactMax.ok).toBe(true);
  });

  it('rejects bio exceeding 140 characters', () => {
    const result = validateUserProfile({
      ...baseDraft,
      bio: 'B'.repeat(MAX_BIO_LENGTH + 1),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('bio');
    }
  });

  it('rejects homeGym exceeding 50 characters', () => {
    const result = validateUserProfile({
      ...baseDraft,
      homeGym: 'G'.repeat(MAX_HOME_GYM_LENGTH + 1),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('homeGym');
    }
  });
});

describe('getProfileInitials', () => {
  it('returns 2 uppercase initials for multi-word display names', () => {
    expect(getProfileInitials('Marco Rossi', '')).toBe('MR');
    expect(getProfileInitials('  anna   maria bianchi ', 'annab')).toBe('AM');
  });

  it('returns 1 uppercase initial for single-word display names', () => {
    expect(getProfileInitials('Diego', '')).toBe('D');
  });

  it('falls back to username when displayName is empty', () => {
    expect(getProfileInitials('', '@luca.verdi')).toBe('LV');
    expect(getProfileInitials('', 'coach_max')).toBe('CM');
    expect(getProfileInitials('', '@hyper')).toBe('H');
  });

  it('returns empty string when both displayName and username are empty', () => {
    expect(getProfileInitials('', '')).toBe('');
    expect(getProfileInitials('   ', '@@@')).toBe('');
  });
});

describe('hasUnsavedUserProfileChanges', () => {
  it('detects real field edits and ignores surrounding whitespace no-ops', () => {
    const base = createDefaultUserProfile();
    const initial: UserProfileDraft = {
      displayName: 'Marco',
      username: 'marco.fit',
      bio: 'Powerbuilding',
      avatarUri: null,
      homeGym: 'Iron Club',
      goal: base.goal,
      isPrivate: false,
      showWeightInPosts: false,
    };

    expect(
      hasUnsavedUserProfileChanges(initial, {
        ...initial,
        displayName: '  Marco  ',
        username: '@MARCO.FIT',
        homeGym: ' Iron   Club ',
      }),
    ).toBe(false);

    expect(
      hasUnsavedUserProfileChanges(initial, {
        ...initial,
        isPrivate: true,
      }),
    ).toBe(true);

    expect(
      hasUnsavedUserProfileChanges(initial, {
        ...initial,
        goal: 'recomp',
      }),
    ).toBe(true);
  });
});

describe('JSON backup backward compatibility for user_profile', () => {
  it('accepts legacy backups that omit user_profile entirely', () => {
    const legacy = createMinimalValidBackup();
    const result = validateBackupPayload(legacy);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.payload.data.user_profile).toBeUndefined();
  });

  it('validates and preserves snake_case user_profile rows in modern backups', () => {
    const modern = createMinimalValidBackup({
      user_profile: {
        id: 1,
        display_name: 'Elena Neri',
        username: '@Elena.Neri',
        bio: 'Upper/Lower 4x',
        avatar_uri: 'file:///documents/profile/avatar_999.jpg',
        home_gym: 'FitActive',
        goal: 'recomp',
        is_private: 1,
        show_weight_in_posts: 0,
        updated_at: '2026-12-27T11:30:00.000Z',
      },
    });

    const result = validateBackupPayload(modern);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.payload.data.user_profile).toEqual({
      id: 1,
      display_name: 'Elena Neri',
      username: 'elena.neri',
      bio: 'Upper/Lower 4x',
      avatar_uri: 'file:///documents/profile/avatar_999.jpg',
      home_gym: 'FitActive',
      goal: 'recomp',
      is_private: 1,
      show_weight_in_posts: 0,
      updated_at: '2026-12-27T11:30:00.000Z',
    });
  });

  it('normalizes camelCase userProfile aliases and sanitizes invalid legacy values', () => {
    const camelBackup = createMinimalValidBackup({
      userProfile: {
        displayName: '  Giulia  ',
        username: 'ab', // shorter than 3 chars -> sanitized to ''
        bio: 'Forza',
        homeGym: '   Home   Gym  ',
        goal: 'unknown_goal',
        isPrivate: true,
        showWeightInPosts: true,
      },
    });

    const result = validateBackupPayload(camelBackup);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.payload.data.user_profile).toEqual({
      id: 1,
      display_name: 'Giulia',
      username: '',
      bio: 'Forza',
      avatar_uri: null,
      home_gym: 'Home Gym',
      goal: 'hypertrophy',
      is_private: 1,
      show_weight_in_posts: 1,
      updated_at: '2026-12-27T12:00:00.000Z',
    });
  });

  it('rejects corrupted non-object user_profile payloads', () => {
    const corrupted = createMinimalValidBackup({
      user_profile: ['not-an-object'],
    });
    const result = validateBackupPayload(corrupted);
    expect(result.ok).toBe(false);
  });

  it('returns null from normalizeBackupUserProfile when absent', () => {
    expect(normalizeBackupUserProfile(undefined)).toBeNull();
    expect(normalizeBackupUserProfile(null)).toBeNull();
  });
});
