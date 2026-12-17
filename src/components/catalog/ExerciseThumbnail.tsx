import { Image, type ImageSource } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/store/themeStore';
import type { Exercise } from '@/types/domain';

/**
 * Mappa locale tipizzata opzionale per miniature statiche degli esercizi.
 * Chiave = `exercise.mediaPosterKey` oppure `exercise.id`.
 * Finché non sono associati asset reali, la mappa resta vuota e il componente restituisce `null`.
 */
export const EXERCISE_THUMBNAIL_ASSETS: Readonly<
  Partial<Record<string, ImageSource>>
> = {};

const IMAGE_URI_REGEX = /^(https?:\/\/|file:\/\/|asset:\/\/|data:image\/)/i;

function normalizeValidImageUri(raw?: string | null): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || !IMAGE_URI_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export interface ExerciseThumbnailSourceInput {
  readonly exercise?:
    | (Pick<Exercise, 'id' | 'mediaPosterKey'> & {
        readonly thumbnailUrl?: string | null;
        readonly imageUrl?: string | null;
        readonly mediaUrl?: string | null;
      })
    | null;
  readonly source?: ImageSource | null;
  readonly thumbnailUrl?: string | null;
  readonly imageUrl?: string | null;
  readonly mediaUrl?: string | null;
  readonly mediaPosterKey?: string | null;
}

export function resolveExerciseThumbnailSource(
  input: ExerciseThumbnailSourceInput,
): { readonly source: ImageSource; readonly key: string } | null {
  if (input.source) {
    const key =
      typeof input.source === 'number'
        ? `asset:${input.source}`
        : typeof input.source === 'string'
          ? `str:${input.source}`
          : `uri:${input.source.uri ?? ''}`;
    if (key !== 'uri:') {
      return { source: input.source, key };
    }
  }

  const candidateUrls = [
    input.thumbnailUrl,
    input.imageUrl,
    input.mediaUrl,
    input.exercise?.thumbnailUrl,
    input.exercise?.imageUrl,
    input.exercise?.mediaUrl,
  ];

  for (const candidate of candidateUrls) {
    const validUri = normalizeValidImageUri(candidate);
    if (validUri) {
      return { source: { uri: validUri }, key: `uri:${validUri}` };
    }
  }

  const posterKey =
    input.mediaPosterKey ?? input.exercise?.mediaPosterKey ?? null;
  if (posterKey) {
    const mappedAsset = EXERCISE_THUMBNAIL_ASSETS[posterKey];
    if (mappedAsset) {
      return { source: mappedAsset, key: `poster:${posterKey}` };
    }
    const posterUri = normalizeValidImageUri(posterKey);
    if (posterUri) {
      return { source: { uri: posterUri }, key: `uri:${posterUri}` };
    }
  }

  const exerciseId = input.exercise?.id;
  if (exerciseId) {
    const mappedById = EXERCISE_THUMBNAIL_ASSETS[exerciseId];
    if (mappedById) {
      return { source: mappedById, key: `id:${exerciseId}` };
    }
  }

  return null;
}

export interface ExerciseThumbnailProps extends ExerciseThumbnailSourceInput {
  readonly size?: number;
  readonly accessibilityLabel?: string;
}

/**
 * Slot miniatura esercizio da posizionare immediatamente a sinistra del titolo.
 * Regola rigorosa: se l'esercizio non ha un'immagine reale valorizzata o il caricamento fallisce,
 * restituisce `null` (zero spazio vuoto, nessun segnaposto grigio).
 */
export function ExerciseThumbnail({
  exercise,
  source,
  thumbnailUrl,
  imageUrl,
  mediaUrl,
  mediaPosterKey,
  size = 38,
  accessibilityLabel,
}: ExerciseThumbnailProps) {
  const { theme } = useAppTheme();
  const [failedSourceKey, setFailedSourceKey] = useState<string | null>(null);

  const resolved = resolveExerciseThumbnailSource({
    exercise,
    source,
    thumbnailUrl,
    imageUrl,
    mediaUrl,
    mediaPosterKey,
  });

  if (!resolved || failedSourceKey === resolved.key) {
    return null;
  }

  const radius = Math.round(size * 0.26);

  return (
    <View
      accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: theme.surface.cardSubtle,
          borderColor: theme.surface.border,
          borderWidth: theme.surface.borderWidth,
        },
      ]}
    >
      <Image
        source={resolved.source}
        contentFit="cover"
        transition={120}
        onError={() => setFailedSourceKey(resolved.key)}
        style={{ width: size, height: size, borderRadius: radius }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    flexShrink: 0,
  },
});
