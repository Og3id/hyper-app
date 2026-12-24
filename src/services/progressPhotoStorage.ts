import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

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

function getProgressPhotosDirectory(): Directory {
  const directory = new Directory(Paths.document, PROGRESS_PHOTOS_FOLDER);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/**
 * Copies an image chosen from `expo-image-picker` out of temporary iOS/Android cache
 * into persistent `Paths.document/progress-photos/<photoId>.<ext>`.
 */
export async function persistProgressPhotoFile(
  sourceUri: string,
  photoId: string,
): Promise<string> {
  const trimmedUri = sourceUri.trim();
  if (!trimmedUri) {
    throw new Error('Percorso immagine non valido.');
  }

  if (Platform.OS === 'web') {
    return trimmedUri;
  }

  const targetDir = getProgressPhotosDirectory();
  const ext = extractImageExtension(trimmedUri);
  const destinationFile = new File(targetDir, `${photoId}.${ext}`);

  // Avoid redundant copy if already stored at exact destination
  if (trimmedUri === destinationFile.uri && destinationFile.exists) {
    return destinationFile.uri;
  }

  const sourceFile = new File(trimmedUri);
  await sourceFile.copy(destinationFile, { overwrite: true });

  return destinationFile.uri;
}

/**
 * Safely deletes a locally stored progress photo file.
 * Silently ignores errors if the file is already missing or inaccessible.
 */
export function deleteStoredProgressPhoto(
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
    // File already removed or inaccessible — safe to ignore
  }
}

/**
 * Checks whether a persisted local progress photo file currently exists on disk.
 * Never throws; returns `false` if missing or unreadable so UI can show a clean fallback.
 */
export function checkStoredProgressPhotoExists(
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
