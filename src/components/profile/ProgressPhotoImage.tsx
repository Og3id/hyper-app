import { useEffect, useState } from 'react';
import {
  Image,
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
}

/**
 * Renders a local progress photo with graceful missing-file / decode-error fallback.
 * Never performs synchronous SQLite or file-system I/O inside the render path.
 */
export function ProgressPhotoImage({
  uri,
  style,
  fallbackCompact = false,
  resizeMode = 'cover',
  fadeDuration,
}: ProgressPhotoImageProps) {
  const { theme } = useAppTheme();
  const [missingUri, setMissingUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const exists = checkStoredProgressPhotoExists(uri);
    if (active && !exists) {
      setMissingUri(uri);
    }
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
    <Image
      source={{ uri }}
      resizeMode={resizeMode}
      fadeDuration={fadeDuration}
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
