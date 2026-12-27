import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

const PROFILE_FOLDER = 'profile';

export type AvatarPickResult =
  | { readonly status: 'picked'; readonly uri: string }
  | { readonly status: 'cancelled' }
  | { readonly status: 'denied'; readonly message: string }
  | { readonly status: 'error'; readonly message: string };

function getProfileDirectory(): Directory {
  const directory = new Directory(Paths.document, PROFILE_FOLDER);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/**
 * Safely deletes a previously persisted local avatar file when replaced or removed.
 */
export function deleteStoredAvatar(uri: string | null | undefined): void {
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
 * Non-throwing check for whether a stored local avatar exists on disk.
 */
export function checkStoredAvatarExists(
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
 * Copies a chosen avatar image into persistent local storage:
 * `FileSystem.documentDirectory + 'profile/avatar_<ts>.jpg'`
 * and removes any previous avatar file if replaced.
 */
export async function persistAvatarFile(
  sourceUri: string,
  previousAvatarUri?: string | null,
  timestampMs: number = Date.now(),
): Promise<string> {
  const trimmedUri = sourceUri.trim();
  if (!trimmedUri) {
    throw new Error('Percorso foto profilo non valido.');
  }

  if (Platform.OS === 'web') {
    return trimmedUri;
  }

  const targetDir = getProfileDirectory();
  const safeTs = Number.isFinite(timestampMs)
    ? Math.max(0, Math.trunc(timestampMs))
    : Date.now();
  const destinationFile = new File(targetDir, `avatar_${safeTs}.jpg`);

  if (trimmedUri === destinationFile.uri && destinationFile.exists) {
    return destinationFile.uri;
  }

  const sourceFile = new File(trimmedUri);
  await sourceFile.copy(destinationFile, { overwrite: true });

  if (previousAvatarUri && previousAvatarUri.trim() !== destinationFile.uri) {
    deleteStoredAvatar(previousAvatarUri);
  }

  return destinationFile.uri;
}

/**
 * Launches either the camera or photo library with 1:1 square editing and 0.85 quality,
 * requesting OS permissions strictly on tap.
 */
export async function pickAvatarFromSource(
  source: 'camera' | 'library',
): Promise<AvatarPickResult> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return {
          status: 'denied',
          message:
            'Permesso fotocamera negato. Abilita la fotocamera nelle Impostazioni del dispositivo per scattare la foto profilo.',
        };
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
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
          'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo per scegliere un avatar.',
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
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

export interface PromptAvatarOptions {
  readonly hasAvatar: boolean;
  readonly onSelectSource: (source: 'camera' | 'library') => void;
  readonly onRemoveAvatar: () => void;
}

/**
 * Opens native iOS ActionSheetIOS (or cross-platform Alert fallback) with
 * `Scatta foto`, `Scegli dalla libreria`, and optional `Rimuovi foto`.
 */
export function promptAvatarActionSheet({
  hasAvatar,
  onSelectSource,
  onRemoveAvatar,
}: PromptAvatarOptions): void {
  if (Platform.OS === 'ios') {
    const options = hasAvatar
      ? ['Annulla', 'Scatta foto', 'Scegli dalla libreria', 'Rimuovi foto']
      : ['Annulla', 'Scatta foto', 'Scegli dalla libreria'];

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Foto profilo',
        options,
        cancelButtonIndex: 0,
        ...(hasAvatar ? { destructiveButtonIndex: 3 } : {}),
      },
      (buttonIndex) => {
        if (buttonIndex === 1) {
          onSelectSource('camera');
        } else if (buttonIndex === 2) {
          onSelectSource('library');
        } else if (hasAvatar && buttonIndex === 3) {
          onRemoveAvatar();
        }
      },
    );
    return;
  }

  Alert.alert('Foto profilo', 'Scegli come aggiornare la tua foto profilo.', [
    {
      text: 'Scatta foto',
      onPress: () => onSelectSource('camera'),
    },
    {
      text: 'Scegli dalla libreria',
      onPress: () => onSelectSource('library'),
    },
    ...(hasAvatar
      ? [
          {
            text: 'Rimuovi foto',
            style: 'destructive' as const,
            onPress: onRemoveAvatar,
          },
        ]
      : []),
    {
      text: 'Annulla',
      style: 'cancel',
    },
  ]);
}
