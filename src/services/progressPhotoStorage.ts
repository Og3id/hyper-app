import {
  checkLocalPhotoExists,
  copyPhotoToLocalDir,
  deleteLocalPhotoSafely,
} from '@/services/localPhotoStorage';

const PROGRESS_PHOTOS_FOLDER = 'progress-photos';
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'heic', 'webp']);

function extractImageExtension(sourceUri: string): string {
  const withoutQuery = sourceUri.split('?')[0]?.split('#')[0] ?? '';
  const dotIdx = withoutQuery.lastIndexOf('.');
  if (dotIdx === -1 || dotIdx === withoutQuery.length - 1) {
    return 'jpg';
  }
  const candidate = withoutQuery.slice(dotIdx + 1).toLowerCase();
  if (ALLOWED_EXTENSIONS.has(candidate)) {
    return candidate === 'jpeg' ? 'jpg' : candidate;
  }
  return 'jpg';
}

/**
 * Copies an image chosen from `expo-image-picker` out of temporary iOS/Android cache
 * into persistent `Paths.document/progress-photos/<photoId>.<ext>`.
 */
export async function persistProgressPhotoFile(
  sourceUri: string,
  photoId: string,
): Promise<string> {
  const ext = extractImageExtension(sourceUri.trim());

  return copyPhotoToLocalDir({
    sourceUri,
    folderName: PROGRESS_PHOTOS_FOLDER,
    fileName: `${photoId}.${ext}`,
    invalidUriError: 'Percorso immagine non valido.',
  });
}

/**
 * Safely deletes a locally stored progress photo file.
 * Silently ignores errors if the file is already missing or inaccessible.
 */
export function deleteStoredProgressPhoto(
  uri: string | null | undefined,
): void {
  deleteLocalPhotoSafely(uri);
}

/**
 * Checks whether a persisted local progress photo file currently exists on disk.
 * Never throws; returns `false` if missing or unreadable so UI can show a clean fallback.
 */
export function checkStoredProgressPhotoExists(
  uri: string | null | undefined,
): boolean {
  return checkLocalPhotoExists(uri);
}
