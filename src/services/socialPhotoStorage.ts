import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

const SOCIAL_PHOTOS_FOLDER = 'social_photos';

export type SocialPhotoPickResult =
  | { readonly status: 'picked'; readonly uri: string }
  | { readonly status: 'cancelled' }
  | { readonly status: 'denied'; readonly message: string }
  | { readonly status: 'error'; readonly message: string };

function sanitizePostIdForFilename(postId: string): string {
  const cleaned = postId.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'post';
}

function getSocialPhotosDirectory(): Directory {
  const directory = new Directory(Paths.document, SOCIAL_PHOTOS_FOLDER);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/**
 * Copies a social post photo picked via `expo-image-picker` into persistent local storage:
 * `FileSystem.documentDirectory + 'social_photos/post_<id>_<ts>.jpg'`.
 */
export async function persistSocialPhotoFile(
  sourceUri: string,
  postId: string,
  timestampMs: number = Date.now(),
): Promise<string> {
  const trimmedUri = sourceUri.trim();
  if (!trimmedUri) {
    throw new Error('Percorso foto non valido.');
  }

  if (Platform.OS === 'web') {
    return trimmedUri;
  }

  const targetDir = getSocialPhotosDirectory();
  const safeId = sanitizePostIdForFilename(postId);
  const safeTs = Number.isFinite(timestampMs)
    ? Math.max(0, Math.trunc(timestampMs))
    : Date.now();
  const destinationFile = new File(targetDir, `post_${safeId}_${safeTs}.jpg`);

  if (trimmedUri === destinationFile.uri && destinationFile.exists) {
    return destinationFile.uri;
  }

  const sourceFile = new File(trimmedUri);
  await sourceFile.copy(destinationFile, { overwrite: true });

  return destinationFile.uri;
}

/**
 * Safely deletes a photo owned by `social_photos/` when a post is removed.
 * Never deletes photos stored in `workout_photos/` so workout history remains intact.
 */
export function deleteStoredSocialPhoto(
  uri: string | null | undefined,
): void {
  if (!uri || Platform.OS === 'web') {
    return;
  }
  const trimmed = uri.trim();
  if (!trimmed || !trimmed.includes(SOCIAL_PHOTOS_FOLDER)) {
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

export async function pickSocialPhotoFromSource(
  source: 'camera' | 'library',
): Promise<SocialPhotoPickResult> {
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
          'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo.',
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

export interface PromptSocialPhotoOptions {
  readonly hasPhoto?: boolean;
  readonly onSelect: (source: 'camera' | 'library') => void;
  readonly onRemove?: () => void;
}

export function promptSocialPhotoSource(
  onSelectOrOptions:
    | ((source: 'camera' | 'library') => void)
    | PromptSocialPhotoOptions,
): void {
  const optionsObj: PromptSocialPhotoOptions =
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
        title: showRemove ? 'Foto del post' : 'Aggiungi foto',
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
    showRemove ? 'Foto del post' : 'Aggiungi foto',
    showRemove
      ? 'Gestisci la foto allegata al post.'
      : 'Scegli come allegare una foto al post.',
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
