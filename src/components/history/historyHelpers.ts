import * as Haptics from 'expo-haptics';
import { Alert, Platform } from 'react-native';

import {
  isActiveSessionConflictError,
  releaseSessionLaunchLock,
  tryAcquireSessionLaunchLock,
} from '@/components/routines/routineHelpers';
import {
  formatWeight,
  metersToKm,
  metersToMi,
  roundClean,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import type { Side, TrackingMode } from '@/types/domain';

const ITALIAN_MONTHS = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
] as const;

const ITALIAN_MONTHS_SHORT = [
  'Gen',
  'Feb',
  'Mar',
  'Apr',
  'Mag',
  'Giu',
  'Lug',
  'Ago',
  'Set',
  'Ott',
  'Nov',
  'Dic',
] as const;

const ITALIAN_WEEKDAYS_SHORT = [
  'Dom',
  'Lun',
  'Mar',
  'Mer',
  'Gio',
  'Ven',
  'Sab',
] as const;

export const CALENDAR_WEEKDAY_HEADERS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'] as const;

export function formatItalianMonthYear(year: number, month: number): string {
  const monthName = ITALIAN_MONTHS[Math.max(0, Math.min(11, month - 1))];
  return `${monthName} ${year}`;
}

export function formatShortDate(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = ITALIAN_MONTHS_SHORT[date.getMonth()];
  return `${day} ${month}`;
}

export function formatShortDateNumeric(timestampMs: number): string {
  const date = new Date(timestampMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

export function formatFullSessionDateTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  const weekday = ITALIAN_WEEKDAYS_SHORT[date.getDay()];
  const day = date.getDate();
  const month = ITALIAN_MONTHS_SHORT[date.getMonth()];
  const year = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${weekday} ${day} ${month} ${year} · ${hh}:${mm}`;
}

export function formatLocalDateKeyLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) {
    return dateKey;
  }
  const year = Number.parseInt(parts[0], 10);
  const month = Number.parseInt(parts[1], 10);
  const day = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return dateKey;
  }
  const date = new Date(year, month - 1, day);
  const weekday = ITALIAN_WEEKDAYS_SHORT[date.getDay()];
  const monthLabel = ITALIAN_MONTHS_SHORT[month - 1] ?? '';
  return `${weekday} ${day} ${monthLabel}`;
}

export function formatDurationCompact(durationSec: number): string {
  const safe = Math.max(0, Math.round(durationSec));
  if (safe < 60) {
    return `${safe}s`;
  }
  const totalMin = Math.round(safe / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${totalMin} min`;
}

export function formatTimedSec(durationSec: number): string {
  const safe = Math.max(0, Math.round(durationSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDistance(
  distanceM: number,
  unit: DistanceUnit,
  decimals = 2,
): string {
  const safeM = Number.isFinite(distanceM) ? Math.max(0, distanceM) : 0;
  if (unit === 'mi') {
    return `${metersToMi(safeM, decimals)} mi`;
  }
  if (safeM < 1000) {
    return `${Math.round(safeM)} m`;
  }
  return `${metersToKm(safeM, decimals)} km`;
}

export function formatSideBadge(side: Side): string | null {
  if (side === 'left') {
    return 'SX';
  }
  if (side === 'right') {
    return 'DX';
  }
  return null;
}

export function formatCompletedSetSummary(params: {
  readonly trackingMode: TrackingMode;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
  readonly weightUnit: WeightUnit;
  readonly distanceUnit: DistanceUnit;
}): string {
  const {
    trackingMode,
    weightKg,
    reps,
    durationSec,
    distanceM,
    weightUnit,
    distanceUnit,
  } = params;

  if (trackingMode === 'timed') {
    const dur =
      durationSec !== null && durationSec > 0
        ? formatTimedSec(durationSec)
        : '—';
    if (weightKg !== null && weightKg > 0) {
      return `${dur} · +${formatWeight(weightKg, weightUnit)}`;
    }
    return dur;
  }

  if (trackingMode === 'cardio') {
    const parts: string[] = [];
    if (durationSec !== null && durationSec > 0) {
      parts.push(formatTimedSec(durationSec));
    }
    if (distanceM !== null && distanceM > 0) {
      parts.push(formatDistance(distanceM, distanceUnit));
    }
    return parts.length > 0 ? parts.join(' · ') : '—';
  }

  if (trackingMode === 'bodyweight') {
    const repLabel = reps !== null ? `${reps} rip` : '—';
    if (weightKg !== null && Number.isFinite(weightKg) && weightKg !== 0) {
      const sign = weightKg > 0 ? '+' : '-';
      const absFormatted = formatWeight(Math.abs(weightKg), weightUnit);
      return `CL ${sign}${absFormatted} × ${reps ?? 0}`;
    }
    return `CL × ${repLabel}`;
  }

  // strength | dumbbell
  const weightLabel =
    weightKg !== null && Number.isFinite(weightKg)
      ? formatWeight(weightKg, weightUnit)
      : `0 ${weightUnit}`;
  const repsLabel = reps !== null ? String(reps) : '0';
  return `${weightLabel} × ${repsLabel}`;
}

export function formatCompactSetsNumber(value: number): string {
  const clean = roundClean(value, 1);
  return Number.isInteger(clean) ? String(clean) : clean.toFixed(1);
}

/**
 * Repeats a past completed session. Never silently overwrites an active session
 * and never exposes raw internal error codes: prompts with Resume / Discard & Start / Cancel.
 * Protected by the shared session launch lock against rapid double taps.
 */
export function launchSessionFromPastSession(params: {
  readonly pastSessionId: string;
  readonly sessionTitle: string;
  readonly onNavigateToSession: () => void;
}): void {
  const { pastSessionId, sessionTitle, onNavigateToSession } = params;

  if (!tryAcquireSessionLaunchLock()) {
    return;
  }

  const promptActiveConflict = (activeTitle: string) => {
    Alert.alert(
      'Sessione già in corso',
      `Hai già "${activeTitle}" attiva. Vuoi riprenderla oppure scartarla per avviare "${sessionTitle}"?`,
      [
        {
          text: 'Riprendi sessione attiva',
          onPress: () => {
            if (Platform.OS !== 'web') {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                () => {},
              );
            }
            onNavigateToSession();
            releaseSessionLaunchLock(750);
          },
        },
        {
          text: 'Scarta e avvia questa',
          style: 'destructive',
          onPress: () => startFresh(true),
        },
        {
          text: 'Annulla',
          style: 'cancel',
          onPress: () => releaseSessionLaunchLock(0),
        },
      ],
      {
        cancelable: true,
        onDismiss: () => releaseSessionLaunchLock(0),
      },
    );
  };

  const startFresh = (discardExisting: boolean) => {
    try {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      useActiveSessionStore
        .getState()
        .startSessionFromPastSession(pastSessionId, { discardExisting });
      onNavigateToSession();
      releaseSessionLaunchLock(750);
    } catch (error) {
      if (!discardExisting && isActiveSessionConflictError(error)) {
        useActiveSessionStore.getState().hydrateActiveSession();
        const hydratedSession = useActiveSessionStore.getState().session;
        promptActiveConflict(hydratedSession?.title ?? 'Allenamento attivo');
        return;
      }

      releaseSessionLaunchLock(0);
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile ripetere la sessione selezionata.';
      Alert.alert('Errore avvio sessione', msg);
    }
  };

  const activeSession = useActiveSessionStore.getState().session;
  if (activeSession !== null) {
    promptActiveConflict(activeSession.title);
    return;
  }

  startFresh(false);
}
