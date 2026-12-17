import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import {
  AndroidImportance,
  PermissionStatus,
  SchedulableTriggerInputTypes,
  cancelScheduledNotificationAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import restCompleteSound from '../../assets/sounds/rest_complete.wav';

const ANDROID_REST_CHANNEL_ID = 'hyper-rest-timer';
const CHIME_CLEANUP_TIMEOUT_MS = 1200;

let pendingNotificationId: string | null = null;
let notificationOpSeq = 0;
let notificationHandlerConfigured = false;
let androidChannelConfigured = false;
let autoPromptedThisSession = false;

let activeChimePlayer: AudioPlayer | null = null;
let activeChimeCleanupTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Configures expo-notifications so foreground notifications never display
 * intrusive duplicate banners while the app is open (the in-app LiquidGlassToast
 * and Audio Ducking chime handle foreground feedback).
 */
export function ensureNotificationHandlerConfigured(): void {
  if (notificationHandlerConfigured || Platform.OS === 'web') {
    return;
  }
  notificationHandlerConfigured = true;
  try {
    setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Safe fallback if notifications native module is unavailable
  }
}

async function ensureAndroidChannel(): Promise<void> {
  if (androidChannelConfigured || Platform.OS !== 'android') {
    return;
  }
  androidChannelConfigured = true;
  try {
    await setNotificationChannelAsync(ANDROID_REST_CHANNEL_ID, {
      name: 'Timer Recupero',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 180, 80, 180],
    });
  } catch {
    // Ignore channel setup issues
  }
}

export async function getTimerNotificationPermissionGranted(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    const perms = await getPermissionsAsync();
    return Boolean(perms.granted);
  } catch {
    return false;
  }
}

/**
 * Requests notification permissions non-invasively.
 * - When `explicit` is true (e.g. user toggles ON in Profile), always attempts
 *   request if not yet granted.
 * - When `explicit` is false (first rest timer start), only prompts once per app
 *   session if status is still undetermined; never blocks or throws if denied.
 */
export async function requestTimerNotificationPermission(
  explicit = false,
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  ensureNotificationHandlerConfigured();
  try {
    const existing = await getPermissionsAsync();
    if (existing.granted) {
      await ensureAndroidChannel();
      return true;
    }

    if (!explicit) {
      if (
        autoPromptedThisSession ||
        existing.status !== PermissionStatus.UNDETERMINED
      ) {
        return false;
      }
      autoPromptedThisSession = true;
    } else if (!existing.canAskAgain) {
      return false;
    }

    const requested = await requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowSound: true,
        allowBadge: false,
      },
    });
    if (requested.granted) {
      await ensureAndroidChannel();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Cancels any pending rest-timer local notification immediately.
 */
export async function cancelRestTimerNotification(): Promise<void> {
  notificationOpSeq += 1;
  const idToCancel = pendingNotificationId;
  pendingNotificationId = null;

  if (!idToCancel || Platform.OS === 'web') {
    return;
  }

  try {
    await cancelScheduledNotificationAsync(idToCancel);
  } catch {
    // Ignore already delivered/cancelled notification errors
  }
}

/**
 * Schedules (or atomically replaces) a single exact UTC local notification for
 * when the rest timer hits zero. Protects against rapid +15s/-15s/Skip races.
 */
export async function scheduleRestTimerNotification(
  targetEndAtMs: number | null,
  notificationsEnabled: boolean,
): Promise<void> {
  const opSeq = ++notificationOpSeq;

  const previousId = pendingNotificationId;
  pendingNotificationId = null;
  if (previousId && Platform.OS !== 'web') {
    cancelScheduledNotificationAsync(previousId).catch(() => {});
  }

  if (
    !notificationsEnabled ||
    Platform.OS === 'web' ||
    targetEndAtMs === null ||
    !Number.isFinite(targetEndAtMs) ||
    targetEndAtMs <= Date.now() + 500
  ) {
    return;
  }

  const granted = await requestTimerNotificationPermission(false);
  if (!granted || opSeq !== notificationOpSeq) {
    return;
  }

  const nowMs = Date.now();
  if (targetEndAtMs <= nowMs + 500) {
    return;
  }

  try {
    const scheduledId = await scheduleNotificationAsync({
      content: {
        title: 'Recupero completato',
        body: 'Pronto per la prossima serie',
        sound: 'default',
        ...(Platform.OS === 'android'
          ? { channelId: ANDROID_REST_CHANNEL_ID }
          : {}),
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: new Date(targetEndAtMs),
      },
    });

    // If timer was cancelled or updated while scheduling was in flight, cancel immediately.
    if (opSeq !== notificationOpSeq) {
      cancelScheduledNotificationAsync(scheduledId).catch(() => {});
      return;
    }

    pendingNotificationId = scheduledId;
  } catch {
    // Never break workout timer flow if scheduling fails
  }
}

function disposeActiveChimePlayer(): void {
  if (activeChimeCleanupTimer !== null) {
    clearTimeout(activeChimeCleanupTimer);
    activeChimeCleanupTimer = null;
  }
  if (activeChimePlayer !== null) {
    const playerToDispose = activeChimePlayer;
    activeChimePlayer = null;
    try {
      playerToDispose.remove();
    } catch {
      // Ignore already disposed player
    }
  }
}

/**
 * Plays a short, clean chime using non-destructive iOS audio ducking/mixing so
 * background music or podcasts (Spotify, Apple Music, etc.) are NEVER paused.
 * Because `keepAudioSessionActive` is false, AVAudioSession deactivates as soon
 * as the 0.34s chime finishes and music smoothly returns to full volume.
 */
export async function playRestCompleteChime(options?: {
  audioDuckingEnabled?: boolean;
}): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }

  const audioDuckingEnabled = options?.audioDuckingEnabled ?? true;

  try {
    disposeActiveChimePlayer();

    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      allowsRecording: false,
      interruptionMode: audioDuckingEnabled ? 'duckOthers' : 'mixWithOthers',
    });

    const player = createAudioPlayer(restCompleteSound, {
      updateInterval: 80,
      keepAudioSessionActive: false,
    });
    activeChimePlayer = player;
    player.volume = 0.85;

    const cleanup = () => {
      if (activeChimePlayer === player) {
        disposeActiveChimePlayer();
      } else {
        try {
          player.remove();
        } catch {
          // Ignore
        }
      }
    };

    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish || status.error !== null) {
        try {
          subscription.remove();
        } catch {
          // Ignore
        }
        cleanup();
      }
    });

    activeChimeCleanupTimer = setTimeout(() => {
      try {
        subscription.remove();
      } catch {
        // Ignore
      }
      cleanup();
    }, CHIME_CLEANUP_TIMEOUT_MS);

    player.play();
    return true;
  } catch {
    disposeActiveChimePlayer();
    return false;
  }
}

export function playTimerCompleteFeedback(options: {
  soundEnabled: boolean;
  audioDuckingEnabled: boolean;
  hapticsEnabled: boolean;
}): void {
  if (options.hapticsEnabled && Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
      () => {},
    );
  }

  if (options.soundEnabled && Platform.OS !== 'web') {
    playRestCompleteChime({
      audioDuckingEnabled: options.audioDuckingEnabled,
    }).catch(() => {});
  }
}

export async function testTimerSound(options: {
  audioDuckingEnabled: boolean;
  hapticsEnabled: boolean;
}): Promise<boolean> {
  if (options.hapticsEnabled && Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
  return playRestCompleteChime({
    audioDuckingEnabled: options.audioDuckingEnabled,
  });
}

// Configure foreground notification behavior immediately on import.
ensureNotificationHandlerConfigured();
