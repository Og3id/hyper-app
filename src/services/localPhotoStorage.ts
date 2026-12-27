import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

export type LocalPhotoSource = 'camera' | 'library';

export type LocalPhotoPickResult =
  | { readonly status: 'picked'; readonly uri: string }
  | { readonly status: 'cancelled' }
  | { readonly status: 'denied'; readonly message: string }
  | { readonly status: 'error'; readonly message: string };

export interface CopyPhotoToLocalDirParams {
  readonly sourceUri: string;
  readonly folderName: string;
  readonly fileName: string;
  readonly previousUri?: string | null;
  readonly previousRequiredFolderSegment?: string;
  readonly invalidUriError?: string;
}

export interface PickLocalPhotoOptions {
  readonly allowsEditing?: boolean;
  readonly aspect?: [number, number];
  readonly quality?: number;
  readonly cameraDeniedMessage?: string;
  readonly libraryDeniedMessage?: string;
  readonly cameraErrorMessage?: string;
  readonly libraryErrorMessage?: string;
}

export interface PromptLocalPhotoActionSheetOptions {
  readonly title: string;
  readonly alertMessage: string;
  readonly showRemove?: boolean;
  readonly onSelectSource: (source: LocalPhotoSource) => void;
  readonly onRemove?: () => void;
}

const DEFAULT_CAMERA_DENIED_MESSAGE =
  'Permesso fotocamera negato. Abilita la fotocamera nelle Impostazioni del dispositivo per scattare una foto.';
const DEFAULT_LIBRARY_DENIED_MESSAGE =
  'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo.';
const DEFAULT_CAMERA_ERROR_MESSAGE =
  'Fotocamera non disponibile su questo dispositivo. Prova dalla libreria.';
const DEFAULT_LIBRARY_ERROR_MESSAGE =
  'Impossibile aprire la libreria foto in questo momento. Riprova.';

/**
 * Ensures the target photo subdirectory exists under `Paths.document` and returns it.
 */
export function ensureLocalPhotoDir(folderName: string): Directory {
  const directory = new Directory(Paths.document, folderName);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/**
 * Safely deletes a previously persisted local photo file.
 * When `requiredFolderSegment` is provided, refuses to delete any URI that does
 * not contain that folder segment (e.g. protects `workout_photos/` from social deletes).
 */
export function deleteLocalPhotoSafely(
  uri: string | null | undefined,
  requiredFolderSegment?: string,
): void {
  if (!uri || Platform.OS === 'web') {
    return;
  }
  const trimmed = uri.trim();
  if (!trimmed) {
    return;
  }
  if (requiredFolderSegment && !trimmed.includes(requiredFolderSegment)) {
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
 * Non-throwing check for whether a persisted local photo file exists on disk.
 */
export function checkLocalPhotoExists(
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
 * Copies a picked image into persistent local storage under `Paths.document/<folderName>/<fileName>`,
 * optionally deleting a replaced `previousUri`.
 */
export async function copyPhotoToLocalDir({
  sourceUri,
  folderName,
  fileName,
  previousUri,
  previousRequiredFolderSegment,
  invalidUriError = 'Percorso foto non valido.',
}: CopyPhotoToLocalDirParams): Promise<string> {
  const trimmedUri = sourceUri.trim();
  if (!trimmedUri) {
    throw new Error(invalidUriError);
  }

  if (Platform.OS === 'web') {
    return trimmedUri;
  }

  const targetDir = ensureLocalPhotoDir(folderName);
  const destinationFile = new File(targetDir, fileName);

  if (trimmedUri === destinationFile.uri && destinationFile.exists) {
    return destinationFile.uri;
  }

  const sourceFile = new File(trimmedUri);
  await sourceFile.copy(destinationFile, { overwrite: true });

  if (previousUri && previousUri.trim() !== destinationFile.uri) {
    deleteLocalPhotoSafely(previousUri, previousRequiredFolderSegment);
  }

  return destinationFile.uri;
}

/**
 * Launches either the camera or photo library, requesting OS permissions strictly on tap.
 */
export async function pickLocalPhotoFromSource(
  source: LocalPhotoSource,
  pickerOptions: PickLocalPhotoOptions = {},
): Promise<LocalPhotoPickResult> {
  const {
    allowsEditing = false,
    aspect,
    quality = 0.85,
    cameraDeniedMessage = DEFAULT_CAMERA_DENIED_MESSAGE,
    libraryDeniedMessage = DEFAULT_LIBRARY_DENIED_MESSAGE,
    cameraErrorMessage = DEFAULT_CAMERA_ERROR_MESSAGE,
    libraryErrorMessage = DEFAULT_LIBRARY_ERROR_MESSAGE,
  } = pickerOptions;

  const launchOptions: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing,
    quality,
    ...(aspect ? { aspect } : {}),
  };

  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return {
          status: 'denied',
          message: cameraDeniedMessage,
        };
      }

      const result = await ImagePicker.launchCameraAsync(launchOptions);
      if (result.canceled || !result.assets?.[0]?.uri) {
        return { status: 'cancelled' };
      }

      return { status: 'picked', uri: result.assets[0].uri };
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return {
        status: 'denied',
        message: libraryDeniedMessage,
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync(launchOptions);
    if (result.canceled || !result.assets?.[0]?.uri) {
      return { status: 'cancelled' };
    }

    return { status: 'picked', uri: result.assets[0].uri };
  } catch {
    return {
      status: 'error',
      message: source === 'camera' ? cameraErrorMessage : libraryErrorMessage,
    };
  }
}

/**
 * Opens native iOS `ActionSheetIOS` (or cross-platform `Alert` fallback) with
 * `Scatta foto`, `Scegli dalla libreria`, and optional destructive `Rimuovi foto`.
 */
export function promptLocalPhotoActionSheet({
  title,
  alertMessage,
  showRemove = false,
  onSelectSource,
  onRemove,
}: PromptLocalPhotoActionSheetOptions): void {
  const canRemove = Boolean(showRemove && onRemove);

  if (Platform.OS === 'ios') {
    const options = canRemove
      ? ['Annulla', 'Scatta foto', 'Scegli dalla libreria', 'Rimuovi foto']
      : ['Annulla', 'Scatta foto', 'Scegli dalla libreria'];

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options,
        cancelButtonIndex: 0,
        ...(canRemove ? { destructiveButtonIndex: 3 } : {}),
      },
      (buttonIndex) => {
        if (buttonIndex === 1) {
          onSelectSource('camera');
        } else if (buttonIndex === 2) {
          onSelectSource('library');
        } else if (canRemove && buttonIndex === 3) {
          onRemove?.();
        }
      },
    );
    return;
  }

  Alert.alert(title, alertMessage, [
    {
      text: 'Scatta foto',
      onPress: () => onSelectSource('camera'),
    },
    {
      text: 'Scegli dalla libreria',
      onPress: () => onSelectSource('library'),
    },
    ...(canRemove
      ? [
          {
            text: 'Rimuovi foto',
            style: 'destructive' as const,
            onPress: () => onRemove?.(),
          },
        ]
      : []),
    {
      text: 'Annulla',
      style: 'cancel',
    },
  ]);
}
