import { Image as ExpoImage } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { checkStoredProgressPhotoExists } from '@/services/progressPhotoStorage';
import { useAppTheme } from '@/store/themeStore';
import { spacing, typography } from '@/theme/tokens';

export interface ProgressPhotoImageProps {
  readonly uri: string;
  readonly style?: StyleProp<ImageStyle>;
  readonly fallbackCompact?: boolean;
  readonly resizeMode?: 'cover' | 'contain';
  readonly fadeDuration?: number;
  /**
   * Controls whether `expo-image` may downsample decoded bitmaps to container size.
   * Defaults to `true` for thumbnails; pass `false` for zoomable frames, share cards,
   * full-screen views, and feed posts to preserve full sharpness.
   */
  readonly allowDownscaling?: boolean;
}

/**
 * Renders a local progress photo with graceful missing-file / decode-error fallback.
 * Uses `expo-image` for sharp full-resolution decoding when `allowDownscaling={false}`.
 * Never performs synchronous SQLite or file-system I/O inside the render path.
 */
export function ProgressPhotoImage({
  uri,
  style,
  fallbackCompact = false,
  resizeMode = 'cover',
  fadeDuration,
  allowDownscaling = true,
}: ProgressPhotoImageProps) {
  const { theme } = useAppTheme();
  const [missingUri, setMissingUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => {
        if (!active) {
          return;
        }
        const exists = checkStoredProgressPhotoExists(uri);
        if (!exists) {
          setMissingUri(uri);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uri]);

  const showFallback = uri.trim().length === 0 || missingUri === uri;

  if (showFallback) {
    return (
      <View
        style={[
          styles.imageFallback,
          { backgroundColor: theme.surface.cardSubtle },
          style,
        ]}
      >
        <AppSymbol
          name="photo"
          size={fallbackCompact ? 18 : 26}
          color={theme.text.muted}
          weight="medium"
        />
        {!fallbackCompact ? (
          <Text
            numberOfLines={2}
            style={[
              typography.microSubtle,
              styles.imageFallbackLabel,
              { color: theme.text.muted },
            ]}
          >
            Foto non disponibile
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <ExpoImage
      source={{ uri }}
      contentFit={resizeMode}
      allowDownscaling={allowDownscaling}
      transition={fadeDuration === 0 ? 0 : 120}
      onError={() => setMissingUri(uri)}
      style={style}
    />
  );
}

const styles = StyleSheet.create({
  imageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  imageFallbackLabel: {
    textAlign: 'center',
  },
});
