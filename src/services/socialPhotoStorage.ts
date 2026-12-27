import {
  copyPhotoToLocalDir,
  deleteLocalPhotoSafely,
  pickLocalPhotoFromSource,
  promptLocalPhotoActionSheet,
  type LocalPhotoPickResult,
} from '@/services/localPhotoStorage';

const SOCIAL_PHOTOS_FOLDER = 'social_photos';

export type SocialPhotoPickResult = LocalPhotoPickResult;

function sanitizePostIdForFilename(postId: string): string {
  const cleaned = postId.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'post';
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
  const safeId = sanitizePostIdForFilename(postId);
  const safeTs = Number.isFinite(timestampMs)
    ? Math.max(0, Math.trunc(timestampMs))
    : Date.now();

  return copyPhotoToLocalDir({
    sourceUri,
    folderName: SOCIAL_PHOTOS_FOLDER,
    fileName: `post_${safeId}_${safeTs}.jpg`,
    invalidUriError: 'Percorso foto non valido.',
  });
}

/**
 * Safely deletes a photo owned by `social_photos/` when a post is removed.
 * Never deletes photos stored in `workout_photos/` so workout history remains intact.
 */
export function deleteStoredSocialPhoto(
  uri: string | null | undefined,
): void {
  deleteLocalPhotoSafely(uri, SOCIAL_PHOTOS_FOLDER);
}

export async function pickSocialPhotoFromSource(
  source: 'camera' | 'library',
): Promise<SocialPhotoPickResult> {
  return pickLocalPhotoFromSource(source, {
    allowsEditing: false,
    quality: 0.92,
    cameraDeniedMessage:
      'Permesso fotocamera negato. Abilita la fotocamera nelle Impostazioni del dispositivo per scattare una foto.',
    libraryDeniedMessage:
      'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo.',
  });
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

  promptLocalPhotoActionSheet({
    title: showRemove ? 'Foto del post' : 'Aggiungi foto',
    alertMessage: showRemove
      ? 'Gestisci la foto allegata al post.'
      : 'Scegli come allegare una foto al post.',
    showRemove,
    onSelectSource: optionsObj.onSelect,
    onRemove: optionsObj.onRemove,
  });
}
