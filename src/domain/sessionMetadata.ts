import type { SFSymbol } from 'sf-symbols-typescript';

import { isFutureIsoDate, parseIsoDateParts } from '@/domain/bodyCheckIn';
import { getLocalIsoDate } from '@/domain/progressPhotos';

export type SessionVisibility = 'private' | 'friends' | 'public';

export interface SessionVisibilityOption {
  readonly value: SessionVisibility;
  readonly label: string;
  readonly caption: string;
  readonly accessibilityLabel: string;
  readonly icon: SFSymbol;
}

export const SESSION_VISIBILITY_OPTIONS: readonly SessionVisibilityOption[] = [
  {
    value: 'private',
    label: 'Privata',
    caption: 'Solo tu · pronta per la futura modalità online',
    accessibilityLabel: 'Visibilità Privata',
    icon: 'lock.fill',
  },
  {
    value: 'friends',
    label: 'Amici',
    caption: "Visibile agli amici quando sarà attivo l'online",
    accessibilityLabel: 'Visibilità Amici',
    icon: 'person.2.fill',
  },
  {
    value: 'public',
    label: 'Pubblica',
    caption: "Pubblica nel feed quando sarà attivo l'online",
    accessibilityLabel: 'Visibilità Pubblica',
    icon: 'globe',
  },
] as const;

export const MAX_GYM_NAME_LENGTH = 80;

/**
 * Validates and normalizes session visibility with safe fallback to `'private'`.
 */
export function normalizeSessionVisibility(raw: unknown): SessionVisibility {
  if (typeof raw !== 'string') {
    return 'private';
  }
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'private' ||
    normalized === 'friends' ||
    normalized === 'public'
  ) {
    return normalized;
  }
  return 'private';
}

export function isValidSessionVisibility(
  raw: unknown,
): raw is SessionVisibility {
  return raw === 'private' || raw === 'friends' || raw === 'public';
}

export function getSessionVisibilityLabel(
  visibility: SessionVisibility,
): string {
  switch (visibility) {
    case 'friends':
      return 'Amici';
    case 'public':
      return 'Pubblica';
    case 'private':
    default:
      return 'Privata';
  }
}

export function getSessionVisibilityCaption(
  visibility: SessionVisibility,
): string {
  const match = SESSION_VISIBILITY_OPTIONS.find(
    (opt) => opt.value === visibility,
  );
  return match?.caption ?? SESSION_VISIBILITY_OPTIONS[0].caption;
}

export function getSessionVisibilityIcon(
  visibility: SessionVisibility,
): SFSymbol {
  const match = SESSION_VISIBILITY_OPTIONS.find(
    (opt) => opt.value === visibility,
  );
  return match?.icon ?? 'lock.fill';
}

/**
 * Normalizes an optional gym name: trims surrounding whitespace, collapses
 * internal repeated spaces, caps length, and returns `null` when empty.
 */
export function normalizeGymName(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (collapsed.length === 0) {
    return null;
  }
  return collapsed.slice(0, MAX_GYM_NAME_LENGTH);
}

/**
 * Normalizes a local workout photo URI: trims and returns `null` when empty.
 */
export function normalizeSessionPhotoUri(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface ResolveSessionTimestampsParams {
  readonly selectedIsoDate: string;
  readonly originalStartedAtMs: number;
  readonly originalEndedAtMs: number;
  readonly manualDurationSec?: number | null;
  readonly todayIso?: string;
}

export interface ResolvedSessionTimestamps {
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly durationSec: number;
  readonly resolvedIsoDate: string;
}

/**
 * Recalculates coherent `startedAtMs` and `endedAtMs` timestamps when a session's
 * local calendar date (`YYYY-MM-DD`) is selected or edited at workout finish.
 *
 * Rules:
 * - Never allows dates in the future beyond `todayIso` (clamps/rejects to `todayIso`).
 * - Preserves exact original timestamps when the chosen date matches the original
 *   local day of `originalStartedAtMs`.
 * - When moved to an earlier date, preserves the session duration and local time-of-day
 *   so history, calendar, weekly, and 30D KPIs place the workout on the exact chosen day.
 */
export function resolveSessionTimestampsForIsoDate(
  params: ResolveSessionTimestampsParams,
): ResolvedSessionTimestamps {
  const safeOriginalStart = Number.isFinite(params.originalStartedAtMs)
    ? Math.round(params.originalStartedAtMs)
    : Date.now();
  const safeOriginalEnd =
    Number.isFinite(params.originalEndedAtMs) &&
    params.originalEndedAtMs >= safeOriginalStart
      ? Math.round(params.originalEndedAtMs)
      : safeOriginalStart;

  const durationSec =
    params.manualDurationSec !== undefined &&
    params.manualDurationSec !== null &&
    Number.isFinite(params.manualDurationSec) &&
    params.manualDurationSec >= 0
      ? Math.round(params.manualDurationSec)
      : Math.max(0, Math.round((safeOriginalEnd - safeOriginalStart) / 1000));

  const effectiveTodayIso =
    typeof params.todayIso === 'string' && parseIsoDateParts(params.todayIso)
      ? params.todayIso.trim()
      : getLocalIsoDate(safeOriginalEnd);

  const originalStartIso = getLocalIsoDate(safeOriginalStart);
  const trimmedCandidate =
    typeof params.selectedIsoDate === 'string'
      ? params.selectedIsoDate.trim()
      : '';

  let targetIso = effectiveTodayIso;
  if (parseIsoDateParts(trimmedCandidate) !== null) {
    targetIso = isFutureIsoDate(trimmedCandidate, effectiveTodayIso)
      ? effectiveTodayIso
      : trimmedCandidate;
  } else {
    targetIso = isFutureIsoDate(originalStartIso, effectiveTodayIso)
      ? effectiveTodayIso
      : originalStartIso;
  }

  // No day change: keep exact original start/end timestamps
  if (targetIso === originalStartIso) {
    return {
      startedAtMs: safeOriginalStart,
      endedAtMs: safeOriginalEnd,
      durationSec,
      resolvedIsoDate: targetIso,
    };
  }

  const parts = parseIsoDateParts(targetIso);
  if (!parts) {
    return {
      startedAtMs: safeOriginalStart,
      endedAtMs: safeOriginalEnd,
      durationSec,
      resolvedIsoDate: originalStartIso,
    };
  }

  // If moving to today from a previous day (e.g. session started before midnight),
  // anchor start inside today while preserving duration as closely as possible.
  if (targetIso === effectiveTodayIso) {
    const startOfTodayMs = new Date(
      parts.year,
      parts.month - 1,
      parts.day,
      0,
      0,
      0,
      0,
    ).getTime();
    const candidateStart = Math.max(
      startOfTodayMs,
      safeOriginalEnd - durationSec * 1000,
    );
    const nextEndedAtMs = candidateStart + durationSec * 1000;
    return {
      startedAtMs: candidateStart,
      endedAtMs: nextEndedAtMs,
      durationSec,
      resolvedIsoDate: targetIso,
    };
  }

  // Past day: place on chosen calendar day using original start local time-of-day
  const origDate = new Date(safeOriginalStart);
  const shiftedStartMs = new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    origDate.getHours(),
    origDate.getMinutes(),
    origDate.getSeconds(),
    origDate.getMilliseconds(),
  ).getTime();
  const shiftedEndMs = shiftedStartMs + durationSec * 1000;

  return {
    startedAtMs: shiftedStartMs,
    endedAtMs: shiftedEndMs,
    durationSec,
    resolvedIsoDate: targetIso,
  };
}
