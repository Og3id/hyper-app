import * as Haptics from 'expo-haptics';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { useActiveSessionStore } from '@/store/activeSessionStore';

export function formatRoutineLastPerformed(
  timestampMs: number | null,
  nowMs = Date.now(),
): string {
  if (timestampMs === null || !Number.isFinite(timestampMs)) {
    return 'Mai eseguita';
  }

  const date = new Date(timestampMs);
  const now = new Date(nowMs);

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return 'Eseguita oggi';
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) {
    return 'Eseguita ieri';
  }

  const diffDays = Math.floor((nowMs - timestampMs) / (1000 * 60 * 60 * 24));
  if (diffDays > 1 && diffDays < 7) {
    return `${diffDays} giorni fa`;
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `Ultima: ${day}/${month}`;
}

export interface ActionSheetOption {
  readonly label: string;
  readonly destructive?: boolean;
  readonly onPress: () => void;
}

/**
 * Shows native `ActionSheetIOS` on iOS, with a clean `Alert.alert` fallback on Android/web.
 * Zero `<Modal>` usage -> zero UIKit presentation conflicts.
 */
export function showNativeActionMenu(params: {
  title?: string;
  message?: string;
  options: readonly ActionSheetOption[];
}): void {
  const { title, message, options } = params;
  if (options.length === 0) {
    return;
  }

  if (Platform.OS === 'ios') {
    const labels = [...options.map((opt) => opt.label), 'Annulla'];
    const cancelButtonIndex = labels.length - 1;
    const destructiveIndex = options.findIndex((opt) => opt.destructive);

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: labels,
        cancelButtonIndex,
        destructiveButtonIndex:
          destructiveIndex >= 0 ? destructiveIndex : undefined,
      },
      (buttonIndex) => {
        if (buttonIndex >= 0 && buttonIndex < options.length) {
          options[buttonIndex].onPress();
        }
      },
    );
    return;
  }

  Alert.alert(title ?? 'Opzioni', message, [
    ...options.map((opt) => ({
      text: opt.label,
      style: opt.destructive ? ('destructive' as const) : ('default' as const),
      onPress: opt.onPress,
    })),
    { text: 'Annulla', style: 'cancel' },
  ]);
}

let isSessionLaunchInFlight = false;
let sessionLaunchCooldownUntilMs = 0;

export function isSessionLaunchLocked(nowMs = Date.now()): boolean {
  return (
    isSessionLaunchInFlight ||
    nowMs < sessionLaunchCooldownUntilMs ||
    useActiveSessionStore.getState().isSessionScreenOpen
  );
}

export function tryAcquireSessionLaunchLock(nowMs = Date.now()): boolean {
  if (isSessionLaunchLocked(nowMs)) {
    return false;
  }
  isSessionLaunchInFlight = true;
  return true;
}

export function releaseSessionLaunchLock(cooldownMs = 0): void {
  isSessionLaunchInFlight = false;
  if (cooldownMs > 0) {
    sessionLaunchCooldownUntilMs = Date.now() + cooldownMs;
  } else {
    sessionLaunchCooldownUntilMs = 0;
  }
}

export function isActiveSessionConflictError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.includes('ACTIVE_SESSION_CONFLICT')
  );
}

/**
 * Starts a workout session from a routine. If a session is already `in_progress`
 * (either in memory or in SQLite), never silently overwrites it and never shows raw
 * internal error codes: prompts with Resume / Discard & Start / Cancel.
 * Protected by an in-flight + cooldown lock against rapid double taps.
 */
export function launchSessionFromRoutine(params: {
  routineId: string;
  routineName: string;
  onNavigateToSession: () => void;
}): void {
  const { routineId, routineName, onNavigateToSession } = params;

  if (!tryAcquireSessionLaunchLock()) {
    return;
  }

  const promptActiveConflict = (activeTitle: string) => {
    Alert.alert(
      'Sessione già in corso',
      `Hai già "${activeTitle}" attiva. Vuoi riprenderla oppure scartarla per avviare "${routineName}"?`,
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
        .startSessionFromRoutine(routineId, { discardExisting });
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
          : 'Impossibile avviare la seduta selezionata.';
      Alert.alert('Errore avvio seduta', msg);
    }
  };

  const activeSession = useActiveSessionStore.getState().session;
  if (activeSession !== null) {
    promptActiveConflict(activeSession.title);
    return;
  }

  startFresh(false);
}
