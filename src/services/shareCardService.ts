import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import { PixelRatio, Platform, type View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';

import {
  buildShareCardFileName,
  type ShareCardFormat,
  type ShareCardKind,
} from '@/domain/shareCardFormat';

export interface ShareCardExportParams {
  readonly viewRef: RefObject<ComponentRef<typeof View> | null>;
  readonly kind: ShareCardKind;
  readonly format: ShareCardFormat;
  readonly dialogTitle?: string;
}

export type ShareCardExportResult =
  | { readonly status: 'shared'; readonly fileUri: string }
  | { readonly status: 'unavailable'; readonly message: string }
  | { readonly status: 'error'; readonly message: string };

let lastCachedShareFileUri: string | null = null;

function deleteFileSafely(uri: string | null | undefined): void {
  if (!uri || Platform.OS === 'web') {
    return;
  }
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore missing or already-cleaned cache files
  }
}

export const SHARE_EXPORT_PIXEL_SIZE = {
  '4:5': { width: 1080, height: 1350 },
  '9:16': { width: 1080, height: 1920 },
} as const;

function resolveExportSize(format: ShareCardFormat): {
  readonly width: number;
  readonly height: number;
} {
  const target = SHARE_EXPORT_PIXEL_SIZE[format];
  // On iOS, UIGraphicsImageRenderer uses device pixelRatio (`rendererFormat.scale = 0`),
  // so dividing the target pixel dimensions by `PixelRatio.get()` guarantees exact
  // 1080×1350 (4:5) and 1080×1920 (9:16) crisp PNGs on both 2x and 3x Retina displays.
  // On Android, captureRef takes target pixel dimensions directly.
  if (Platform.OS === 'ios') {
    const deviceRatio = Math.max(1, PixelRatio.get() || 3);
    return {
      width: Math.round(target.width / deviceRatio),
      height: Math.round(target.height / deviceRatio),
    };
  }
  return {
    width: target.width,
    height: target.height,
  };
}

function waitForRenderFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });
}

/**
 * Captures a React Native view ref into a crisp PNG file in the cache directory
 * with a clean `.png` filename (`hyper-<kind>-<ts>.png`) and opens the native
 * OS share sheet via `expo-sharing`.
 *
 * Cleans up any previous temporary PNG cache file and safely handles errors or
 * user dismissal without ever blocking the UI.
 */
export async function exportAndShareCardImage({
  viewRef,
  kind,
  format,
  dialogTitle = 'Condividi',
}: ShareCardExportParams): Promise<ShareCardExportResult> {
  if (!viewRef.current) {
    return {
      status: 'error',
      message: 'Impossibile acquisire la card da condividere.',
    };
  }

  if (Platform.OS === 'web') {
    return {
      status: 'unavailable',
      message: 'La condivisione immagine è disponibile su iOS e Android.',
    };
  }

  let available = false;
  try {
    available = await Sharing.isAvailableAsync();
  } catch {
    available = false;
  }

  if (!available) {
    return {
      status: 'unavailable',
      message: 'Condivisione non disponibile su questo dispositivo.',
    };
  }

  let rawCapturedUri: string | null = null;

  try {
    // Ensure the dedicated offscreen export node has committed its latest
    // format, toggle, zoom, and image layout before native snapshot capture.
    await waitForRenderFrame();

    const { width, height } = resolveExportSize(format);
    rawCapturedUri = await captureRef(
      viewRef as unknown as Parameters<typeof captureRef>[0],
      {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
        width,
        height,
      },
    );

    if (!rawCapturedUri || rawCapturedUri.trim().length === 0) {
      return {
        status: 'error',
        message: 'Generazione immagine non riuscita.',
      };
    }

    // Remove previous cached share file before creating the new one
    if (lastCachedShareFileUri) {
      deleteFileSafely(lastCachedShareFileUri);
      lastCachedShareFileUri = null;
    }

    const fileName = buildShareCardFileName(kind, Date.now());
    const destinationFile = new File(Paths.cache, fileName);
    if (destinationFile.exists) {
      destinationFile.delete();
    }

    const sourceFile = new File(rawCapturedUri);
    await sourceFile.copy(destinationFile, { overwrite: true });
    lastCachedShareFileUri = destinationFile.uri;

    await Sharing.shareAsync(destinationFile.uri, {
      mimeType: 'image/png',
      UTI: 'public.png',
      dialogTitle,
    });

    return {
      status: 'shared',
      fileUri: destinationFile.uri,
    };
  } catch {
    return {
      status: 'error',
      message: 'Condivisione non completata.',
    };
  } finally {
    if (rawCapturedUri) {
      try {
        releaseCapture(rawCapturedUri);
      } catch {
        // Safe to ignore native temp cleanup failure
      }
    }
  }
}
