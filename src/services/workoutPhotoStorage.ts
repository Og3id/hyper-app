import {
  checkLocalPhotoExists,
  copyPhotoToLocalDir,
  deleteLocalPhotoSafely,
  pickLocalPhotoFromSource,
  promptLocalPhotoActionSheet,
  type LocalPhotoPickResult,
} from '@/services/localPhotoStorage';

const WORKOUT_PHOTOS_FOLDER = 'workout_photos';

export type WorkoutPhotoPickResult = LocalPhotoPickResult;

function sanitizeSessionIdForFilename(sessionId: string): string {
  const cleaned = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'session';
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
  const safeId = sanitizeSessionIdForFilename(sessionId);
  const safeTs = Number.isFinite(timestampMs)
    ? Math.max(0, Math.trunc(timestampMs))
    : Date.now();

  return copyPhotoToLocalDir({
    sourceUri,
    folderName: WORKOUT_PHOTOS_FOLDER,
    fileName: `session_${safeId}_${safeTs}.jpg`,
    invalidUriError: 'Percorso foto allenamento non valido.',
  });
}

/**
 * Safely deletes a previously persisted workout photo file when replaced or removed.
 */
export function deleteStoredWorkoutPhoto(
  uri: string | null | undefined,
): void {
  deleteLocalPhotoSafely(uri);
}

/**
 * Non-throwing check for whether a local workout photo exists on disk.
 */
export function checkStoredWorkoutPhotoExists(
  uri: string | null | undefined,
): boolean {
  return checkLocalPhotoExists(uri);
}

/**
 * Launches either the camera or photo library, requesting OS permissions ONLY at tap time.
 */
export async function pickWorkoutPhotoFromSource(
  source: 'camera' | 'library',
): Promise<WorkoutPhotoPickResult> {
  return pickLocalPhotoFromSource(source, {
    allowsEditing: false,
    quality: 0.85,
    cameraDeniedMessage:
      'Permesso fotocamera negato. Abilita la fotocamera nelle Impostazioni del dispositivo per scattare una foto.',
    libraryDeniedMessage:
      'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo per selezionare un’immagine.',
  });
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

  promptLocalPhotoActionSheet({
    title: 'Foto allenamento',
    alertMessage: showRemove
      ? 'Gestisci la foto della seduta.'
      : 'Scegli come aggiungere una foto alla seduta.',
    showRemove,
    onSelectSource: optionsObj.onSelect,
    onRemove: optionsObj.onRemove,
  });
}
