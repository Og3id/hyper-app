import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

const WORKOUT_PHOTOS_FOLDER = 'workout_photos';

export type WorkoutPhotoPickResult =
  | { readonly status: 'picked'; readonly uri: string }
  | { readonly status: 'cancelled' }
  | { readonly status: 'denied'; readonly message: string }
  | { readonly status: 'error'; readonly message: string };

function sanitizeSessionIdForFilename(sessionId: string): string {
  const cleaned = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'session';
}

function getWorkoutPhotosDirectory(): Directory {
  const directory = new Directory(Paths.document, WORKOUT_PHOTOS_FOLDER);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/**
 * Copies a workout photo picked via `expo-image-picker` into persistent local storage:
 * `FileSystem.documentDirectory + 'workout_photos/session_<id>_<ts>.jpg'`.
 */
export async function persistWorkoutPhotoFile(
  sourceUri: string,
  sessionId: string,
  timestampMs: number = Date.now(),
): Promise<string> {
  const trimmedUri = sourceUri.trim();
  if (!trimmedUri) {
    throw new Error('Percorso foto allenamento non valido.');
  }

  if (Platform.OS === 'web') {
    return trimmedUri;
  }

  const targetDir = getWorkoutPhotosDirectory();
  const safeId = sanitizeSessionIdForFilename(sessionId);
  const safeTs = Number.isFinite(timestampMs)
    ? Math.max(0, Math.trunc(timestampMs))
    : Date.now();
  const destinationFile = new File(targetDir, `session_${safeId}_${safeTs}.jpg`);

  if (trimmedUri === destinationFile.uri && destinationFile.exists) {
    return destinationFile.uri;
  }

  const sourceFile = new File(trimmedUri);
  await sourceFile.copy(destinationFile, { overwrite: true });

  return destinationFile.uri;
}

/**
 * Safely deletes a previously persisted workout photo file when replaced or removed.
 */
export function deleteStoredWorkoutPhoto(
  uri: string | null | undefined,
): void {
  if (!uri || Platform.OS === 'web') {
    return;
  }
  const trimmed = uri.trim();
  if (!trimmed) {
    return;
  }
  try {
    const file = new File(trimmed);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Safe to ignore missing or already-removed local file
  }
}

/**
 * Non-throwing check for whether a local workout photo exists on disk.
 */
export function checkStoredWorkoutPhotoExists(
  uri: string | null | undefined,
): boolean {
  if (!uri) {
    return false;
  }
  const trimmed = uri.trim();
  if (!trimmed) {
    return false;
  }
  if (Platform.OS === 'web') {
    return true;
  }
  try {
    return new File(trimmed).exists;
  } catch {
    return false;
  }
}

/**
 * Launches either the camera or photo library, requesting OS permissions ONLY at tap time.
 */
export async function pickWorkoutPhotoFromSource(
  source: 'camera' | 'library',
): Promise<WorkoutPhotoPickResult> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return {
          status: 'denied',
          message:
            'Permesso fotocamera negato. Abilita la fotocamera nelle Impostazioni del dispositivo per scattare una foto.',
        };
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: false,
      });

      if (result.canceled || !result.assets?.[0]?.uri) {
        return { status: 'cancelled' };
      }

      return { status: 'picked', uri: result.assets[0].uri };
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return {
        status: 'denied',
        message:
          'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo per selezionare un’immagine.',
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: false,
    });

    if (result.canceled || !result.assets?.[0]?.uri) {
      return { status: 'cancelled' };
    }

    return { status: 'picked', uri: result.assets[0].uri };
  } catch {
    return {
      status: 'error',
      message:
        source === 'camera'
          ? 'Fotocamera non disponibile su questo dispositivo. Prova dalla libreria.'
          : 'Impossibile aprire la libreria foto in questo momento. Riprova.',
    };
  }
}

export interface PromptWorkoutPhotoOptions {
  readonly hasPhoto?: boolean;
  readonly onSelect: (source: 'camera' | 'library') => void;
  readonly onRemove?: () => void;
}

/**
 * Opens native iOS ActionSheetIOS (or cross-platform Alert fallback) to let the user
 * choose between `Scatta foto`, `Scegli dalla libreria`, and (when a photo is already
 * attached) destructive `Rimuovi foto`.
 */
export function promptWorkoutPhotoSource(
  onSelectOrOptions:
    | ((source: 'camera' | 'library') => void)
    | PromptWorkoutPhotoOptions,
): void {
  const optionsObj: PromptWorkoutPhotoOptions =
    typeof onSelectOrOptions === 'function'
      ? { onSelect: onSelectOrOptions, hasPhoto: false }
      : onSelectOrOptions;

  const showRemove = Boolean(optionsObj.hasPhoto && optionsObj.onRemove);

  if (Platform.OS === 'ios') {
    const options = showRemove
      ? ['Annulla', 'Scatta foto', 'Scegli dalla libreria', 'Rimuovi foto']
      : ['Annulla', 'Scatta foto', 'Scegli dalla libreria'];

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Foto allenamento',
        options,
        cancelButtonIndex: 0,
        ...(showRemove ? { destructiveButtonIndex: 3 } : {}),
      },
      (buttonIndex) => {
        if (buttonIndex === 1) {
          optionsObj.onSelect('camera');
        } else if (buttonIndex === 2) {
          optionsObj.onSelect('library');
        } else if (showRemove && buttonIndex === 3) {
          optionsObj.onRemove?.();
        }
      },
    );
    return;
  }

  Alert.alert(
    'Foto allenamento',
    showRemove
      ? 'Gestisci la foto della seduta.'
      : 'Scegli come aggiungere una foto alla seduta.',
    [
      {
        text: 'Scatta foto',
        onPress: () => optionsObj.onSelect('camera'),
      },
      {
        text: 'Scegli dalla libreria',
        onPress: () => optionsObj.onSelect('library'),
      },
      ...(showRemove
        ? [
            {
              text: 'Rimuovi foto',
              style: 'destructive' as const,
              onPress: () => optionsObj.onRemove?.(),
            },
          ]
        : []),
      {
        text: 'Annulla',
        style: 'cancel',
      },
    ],
  );
}
