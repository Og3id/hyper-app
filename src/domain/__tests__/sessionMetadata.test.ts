import { describe, expect, it } from 'vitest';

import { getLocalIsoDate } from '@/domain/progressPhotos';
import {
  getSessionVisibilityCaption,
  getSessionVisibilityIcon,
  getSessionVisibilityLabel,
  isValidSessionVisibility,
  MAX_GYM_NAME_LENGTH,
  normalizeGymName,
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  resolveSessionTimestampsForIsoDate,
  SESSION_VISIBILITY_OPTIONS,
} from '@/domain/sessionMetadata';

describe('sessionMetadata — visibility validation & fallback', () => {
  it('accepts private, friends, and public visibility values', () => {
    expect(isValidSessionVisibility('private')).toBe(true);
    expect(isValidSessionVisibility('friends')).toBe(true);
    expect(isValidSessionVisibility('public')).toBe(true);
    expect(isValidSessionVisibility('followers')).toBe(false);
    expect(isValidSessionVisibility(null)).toBe(false);

    expect(normalizeSessionVisibility('private')).toBe('private');
    expect(normalizeSessionVisibility('friends')).toBe('friends');
    expect(normalizeSessionVisibility('public')).toBe('public');
    expect(normalizeSessionVisibility('  PUBLIC ')).toBe('public');
  });

  it('falls back to private for unknown, empty, or non-string values', () => {
    expect(normalizeSessionVisibility(undefined)).toBe('private');
    expect(normalizeSessionVisibility(null)).toBe('private');
    expect(normalizeSessionVisibility('')).toBe('private');
    expect(normalizeSessionVisibility('team')).toBe('private');
    expect(normalizeSessionVisibility(42)).toBe('private');
  });

  it('exposes consistent Italian labels, captions, and SF Symbol icons', () => {
    expect(SESSION_VISIBILITY_OPTIONS.map((o) => o.value)).toEqual([
      'private',
      'friends',
      'public',
    ]);
    expect(getSessionVisibilityLabel('private')).toBe('Privata');
    expect(getSessionVisibilityLabel('friends')).toBe('Amici');
    expect(getSessionVisibilityLabel('public')).toBe('Pubblica');

    expect(getSessionVisibilityCaption('private').length).toBeGreaterThan(5);
    expect(getSessionVisibilityCaption('friends').length).toBeGreaterThan(5);
    expect(getSessionVisibilityCaption('public').length).toBeGreaterThan(5);

    expect(getSessionVisibilityIcon('private')).toBe('lock.fill');
    expect(getSessionVisibilityIcon('friends')).toBe('person.2.fill');
    expect(getSessionVisibilityIcon('public')).toBe('globe');
  });
});

describe('sessionMetadata — gymName & photoUri normalization', () => {
  it('trims gymName, collapses repeated spaces, and converts empty strings to null', () => {
    expect(normalizeGymName('  Virgin   Active  Milano ')).toBe(
      'Virgin Active Milano',
    );
    expect(normalizeGymName('')).toBeNull();
    expect(normalizeGymName('    ')).toBeNull();
    expect(normalizeGymName(null)).toBeNull();
    expect(normalizeGymName(undefined)).toBeNull();

    const longName = 'A'.repeat(MAX_GYM_NAME_LENGTH + 25);
    expect(normalizeGymName(longName)).toHaveLength(MAX_GYM_NAME_LENGTH);
  });

  it('normalizes photoUri cleanly', () => {
    expect(
      normalizeSessionPhotoUri('  file:///docs/workout_photos/s1.jpg  '),
    ).toBe('file:///docs/workout_photos/s1.jpg');
    expect(normalizeSessionPhotoUri('   ')).toBeNull();
    expect(normalizeSessionPhotoUri(null)).toBeNull();
    expect(normalizeSessionPhotoUri(undefined)).toBeNull();
  });
});

describe('sessionMetadata — resolveSessionTimestampsForIsoDate', () => {
  it('preserves exact timestamps when selected date matches original start day', () => {
    const startMs = new Date(2026, 11, 27, 10, 15, 0).getTime();
    const endMs = new Date(2026, 11, 27, 11, 20, 0).getTime();

    const resolved = resolveSessionTimestampsForIsoDate({
      selectedIsoDate: '2026-12-27',
      originalStartedAtMs: startMs,
      originalEndedAtMs: endMs,
      todayIso: '2026-12-27',
    });

    expect(resolved.startedAtMs).toBe(startMs);
    expect(resolved.endedAtMs).toBe(endMs);
    expect(resolved.durationSec).toBe(3900);
    expect(resolved.resolvedIsoDate).toBe('2026-12-27');
  });

  it('recalculates timestamps onto a past calendar date preserving duration and local day', () => {
    const startMs = new Date(2026, 11, 27, 18, 30, 0).getTime();
    const endMs = new Date(2026, 11, 27, 19, 30, 0).getTime();

    const resolved = resolveSessionTimestampsForIsoDate({
      selectedIsoDate: '2026-12-20',
      originalStartedAtMs: startMs,
      originalEndedAtMs: endMs,
      todayIso: '2026-12-27',
    });

    expect(resolved.resolvedIsoDate).toBe('2026-12-20');
    expect(getLocalIsoDate(resolved.startedAtMs)).toBe('2026-12-20');
    expect(resolved.durationSec).toBe(3600);
    expect(resolved.endedAtMs - resolved.startedAtMs).toBe(3600 * 1000);
    expect(new Date(resolved.startedAtMs).getHours()).toBe(18);
    expect(new Date(resolved.startedAtMs).getMinutes()).toBe(30);
  });

  it('clamps future dates so a session can never be saved in the future', () => {
    const startMs = new Date(2026, 11, 27, 14, 0, 0).getTime();
    const endMs = new Date(2026, 11, 27, 14, 50, 0).getTime();

    const resolved = resolveSessionTimestampsForIsoDate({
      selectedIsoDate: '2026-12-31',
      originalStartedAtMs: startMs,
      originalEndedAtMs: endMs,
      todayIso: '2026-12-27',
    });

    expect(resolved.resolvedIsoDate).toBe('2026-12-27');
    expect(getLocalIsoDate(resolved.startedAtMs)).toBe('2026-12-27');
    expect(resolved.startedAtMs).toBe(startMs);
    expect(resolved.endedAtMs).toBe(endMs);
  });

  it('handles invalid ISO date strings and manualDurationSec safely', () => {
    const startMs = new Date(2026, 11, 27, 9, 0, 0).getTime();
    const endMs = new Date(2026, 11, 27, 9, 45, 0).getTime();

    const resolved = resolveSessionTimestampsForIsoDate({
      selectedIsoDate: '2026-02-30',
      originalStartedAtMs: startMs,
      originalEndedAtMs: endMs,
      manualDurationSec: 2400,
      todayIso: '2026-12-27',
    });

    expect(resolved.resolvedIsoDate).toBe('2026-12-27');
    expect(resolved.durationSec).toBe(2400);
    expect(Number.isFinite(resolved.startedAtMs)).toBe(true);
    expect(Number.isFinite(resolved.endedAtMs)).toBe(true);
  });
});
