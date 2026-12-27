import {
  checkLocalPhotoExists,
  copyPhotoToLocalDir,
  deleteLocalPhotoSafely,
  pickLocalPhotoFromSource,
  promptLocalPhotoActionSheet,
  type LocalPhotoPickResult,
} from '@/services/localPhotoStorage';

const PROFILE_FOLDER = 'profile';

export type AvatarPickResult = LocalPhotoPickResult;

/**
 * Safely deletes a previously persisted local avatar file when replaced or removed.
 */
export function deleteStoredAvatar(uri: string | null | undefined): void {
  deleteLocalPhotoSafely(uri);
}

/**
 * Non-throwing check for whether a stored local avatar exists on disk.
 */
export function checkStoredAvatarExists(
  uri: string | null | undefined,
): boolean {
  return checkLocalPhotoExists(uri);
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
  const safeTs = Number.isFinite(timestampMs)
    ? Math.max(0, Math.trunc(timestampMs))
    : Date.now();

  return copyPhotoToLocalDir({
    sourceUri,
    folderName: PROFILE_FOLDER,
    fileName: `avatar_${safeTs}.jpg`,
    previousUri: previousAvatarUri,
    invalidUriError: 'Percorso foto profilo non valido.',
  });
}

/**
 * Launches either the camera or photo library with 1:1 square editing and 0.85 quality,
 * requesting OS permissions strictly on tap.
 */
export async function pickAvatarFromSource(
  source: 'camera' | 'library',
): Promise<AvatarPickResult> {
  return pickLocalPhotoFromSource(source, {
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
    cameraDeniedMessage:
      'Permesso fotocamera negato. Abilita la fotocamera nelle Impostazioni del dispositivo per scattare la foto profilo.',
    libraryDeniedMessage:
      'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo per scegliere un avatar.',
  });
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
  promptLocalPhotoActionSheet({
    title: 'Foto profilo',
    alertMessage: 'Scegli come aggiornare la tua foto profilo.',
    showRemove: hasAvatar,
    onSelectSource,
    onRemove: onRemoveAvatar,
  });
}
