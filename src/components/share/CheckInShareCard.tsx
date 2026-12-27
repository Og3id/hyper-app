import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { DraggableFramedPhoto } from '@/components/share/DraggableFramedPhoto';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  DEFAULT_PHOTO_FRAME_SCALE,
  formatCheckInShareCard,
  ZERO_PHOTO_OFFSET,
  type CheckInShareCardInput,
  type PhotoFrameOffset,
  type ShareCardFormat,
} from '@/domain/shareCardFormat';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, radii, spacing, typography } from '@/theme/tokens';

export interface CheckInShareCardProps {
  readonly data: CheckInShareCardInput;
  readonly format: ShareCardFormat;
  readonly photoOffsetRatio?: PhotoFrameOffset;
  readonly onPhotoOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  readonly photoOffset?: PhotoFrameOffset;
  readonly onPhotoOffsetChange?: (nextOffset: PhotoFrameOffset) => void;
  readonly photoScale?: number;
  readonly onPhotoScaleChange?: (nextScale: number) => void;
  readonly previewScale?: number;
  readonly interactive?: boolean;
  readonly disableFade?: boolean;
}

export function CheckInShareCard({
  data,
  format,
  photoOffsetRatio,
  onPhotoOffsetRatioChange,
  photoOffset = ZERO_PHOTO_OFFSET,
  onPhotoOffsetChange,
  photoScale = DEFAULT_PHOTO_FRAME_SCALE,
  onPhotoScaleChange,
  previewScale = 1,
  interactive = true,
  disableFade = false,
}: CheckInShareCardProps) {
  const { theme } = useAppTheme();
  const isStory = format === '9:16';
  const formatted = formatCheckInShareCard(data);

  const deltaColor =
    formatted.weightDeltaDirection === 'down'
      ? theme.accent.positive
      : formatted.weightDeltaDirection === 'up'
        ? theme.accent.warning
        : theme.text.secondary;

  // Variant 1: Photo-first Check-in Card with clean dark gradient overlay
  if (formatted.hasPhoto && formatted.photoUri) {
    const visibleMetrics = formatted.metrics;

    return (
      <View
        style={[
          styles.canvas,
          {
            backgroundColor: '#000000',
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <DraggableFramedPhoto
          uri={formatted.photoUri}
          offsetRatio={photoOffsetRatio}
          onOffsetRatioChange={onPhotoOffsetRatioChange}
          offset={photoOffset}
          onOffsetChange={onPhotoOffsetChange}
          scale={photoScale}
          onScaleChange={onPhotoScaleChange}
          previewScale={previewScale}
          enabled={
            interactive &&
            Boolean(
              onPhotoOffsetRatioChange ||
                onPhotoOffsetChange ||
                onPhotoScaleChange,
            )
          }
          disableFade={disableFade}
          style={StyleSheet.absoluteFill}
        />

        {/* Top scrim for brand + date legibility */}
        <LinearGradient
          colors={['rgba(0, 0, 0, 0.72)', 'rgba(0, 0, 0, 0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.photoTopScrim}
          pointerEvents="none"
        />

        {/* Bottom scrim for metrics legibility */}
        <LinearGradient
          colors={[
            'rgba(0, 0, 0, 0)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.94)',
          ]}
          locations={[0, 0.48, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.photoBottomScrim}
          pointerEvents="none"
        />

        <View
          pointerEvents="none"
          style={[
            styles.photoOverlayInner,
            isStory ? styles.innerStory : styles.innerPost,
          ]}
        >
          {/* Top Brand + Date/Pose Header */}
          <View style={styles.topHeader}>
            <View style={styles.brandBadge}>
              <View
                style={[
                  styles.brandDot,
                  { backgroundColor: theme.brand.primary },
                ]}
              >
                <AppSymbol
                  name="bolt.fill"
                  size={10}
                  color={theme.brand.onPrimary}
                  weight="bold"
                />
              </View>
              <Text style={[typography.micro, styles.photoBrandWordmark]}>
                HYPER
              </Text>
            </View>

            {formatted.photoPoseLabel || formatted.dateLabel.length > 0 ? (
              <View style={styles.photoDatePill}>
                {formatted.photoPoseLabel ? (
                  <Text
                    style={[
                      typography.microSubtle,
                      styles.photoPoseLabel,
                    ]}
                  >
                    {formatted.photoPoseLabel.toUpperCase()}
                  </Text>
                ) : null}
                {formatted.photoPoseLabel && formatted.dateLabel.length > 0 ? (
                  <View style={styles.photoDotSep} />
                ) : null}
                {formatted.dateLabel.length > 0 ? (
                  <MonoText variant="micro" color="#FFFFFF">
                    {formatted.dateLabel}
                  </MonoText>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Bottom Metrics Overlay */}
          <View style={styles.photoBottomContent}>
            <Text style={[typography.micro, styles.photoEyebrow]}>
              {formatted.eyebrow}
            </Text>

            {formatted.weightLabel ? (
              <View style={styles.photoWeightRow}>
                <MonoText
                  variant="h1"
                  color="#FFFFFF"
                  style={styles.photoWeightValue}
                >
                  {formatted.weightLabel}
                </MonoText>

                {formatted.weightDeltaLabel ? (
                  <View style={styles.photoDeltaPill}>
                    <MonoText
                      variant="caption"
                      color={deltaColor}
                      style={styles.deltaValueText}
                    >
                      {formatted.weightDeltaLabel}
                    </MonoText>
                  </View>
                ) : null}
              </View>
            ) : null}

            {visibleMetrics.length > 0 ? (
              <View style={styles.photoMetricsWrap}>
                {visibleMetrics.map((metric) => (
                  <View key={metric.key} style={styles.photoMetricPill}>
                    <Text
                      style={[
                        typography.microSubtle,
                        styles.photoMetricLabel,
                      ]}
                    >
                      {metric.label}
                    </Text>
                    <MonoText
                      variant="caption"
                      color="#FFFFFF"
                      style={styles.photoMetricValue}
                    >
                      {metric.value}
                    </MonoText>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.footerRow}>
              <View
                style={[
                  styles.footerAccentBar,
                  { backgroundColor: theme.brand.primary },
                ]}
              />
              <Text
                style={[
                  typography.microSubtle,
                  styles.photoFooterText,
                ]}
              >
                HYPER
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  // Variant 2: Typographic Measurements-only Check-in Card
  const visibleMetrics = formatted.metrics;

  return (
    <View
      style={[
        styles.canvas,
        {
          backgroundColor: theme.bg.canvas,
          borderColor: theme.surface.border,
          borderWidth: theme.surface.borderWidth,
        },
      ]}
    >
      <LinearGradient
        colors={[theme.brand.soft, 'rgba(0, 0, 0, 0)']}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 0.55 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View
        style={[
          styles.inner,
          isStory ? styles.innerStory : styles.innerPost,
        ]}
      >
        {/* Top Brand + Date */}
        <View style={styles.topHeader}>
          <View style={styles.brandBadge}>
            <View
              style={[
                styles.brandDot,
                { backgroundColor: theme.brand.primary },
              ]}
            >
              <AppSymbol
                name="bolt.fill"
                size={10}
                color={theme.brand.onPrimary}
                weight="bold"
              />
            </View>
            <Text
              style={[
                typography.micro,
                styles.brandWordmark,
                { color: theme.text.primary },
              ]}
            >
              HYPER
            </Text>
          </View>

          {formatted.dateLabel.length > 0 ? (
            <MonoText variant="micro" color={theme.text.secondary}>
              {formatted.dateLabel.toUpperCase()}
            </MonoText>
          ) : null}
        </View>

        {/* Main Hero Weight / Title Card */}
        <View style={styles.typoCenterBlock}>
          <View style={styles.eyebrowRow}>
            <AppSymbol
              name="scalemass"
              size={12}
              color={theme.brand.accentText}
              weight="semibold"
            />
            <Text
              style={[
                typography.micro,
                styles.eyebrowText,
                { color: theme.brand.accentText },
              ]}
            >
              {formatted.eyebrow}
            </Text>
          </View>

          {formatted.weightLabel ? (
            <View
              style={[
                styles.weightHeroCard,
                {
                  backgroundColor: theme.surface.card,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text
                style={[
                  typography.microSubtle,
                  { color: theme.text.secondary },
                ]}
              >
                PESO CORPOREO
              </Text>
              <MonoText
                variant="h1"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={isStory ? styles.heroWeightStory : styles.heroWeightPost}
              >
                {formatted.weightLabel}
              </MonoText>

              {formatted.weightDeltaLabel ? (
                <View
                  style={[
                    styles.deltaPill,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <MonoText
                    variant="caption"
                    color={deltaColor}
                    style={styles.deltaValueText}
                  >
                    {formatted.weightDeltaLabel}
                  </MonoText>
                  <Text
                    style={[
                      typography.microSubtle,
                      { color: theme.text.muted },
                    ]}
                  >
                    vs precedente
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Text
              style={[
                styles.fallbackHeadline,
                { color: theme.text.primary },
              ]}
            >
              Rilevazione Misure
            </Text>
          )}

          {/* Populated Circumferences & Body Fat Grid */}
          {visibleMetrics.length > 0 ? (
            <View style={styles.typoMetricsGrid}>
              {visibleMetrics.map((metric) => (
                <View
                  key={metric.key}
                  style={[
                    styles.typoMetricTile,
                    {
                      backgroundColor: theme.surface.card,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {metric.label.toUpperCase()}
                  </Text>
                  <MonoText
                    variant="body"
                    color={theme.text.primary}
                    numberOfLines={1}
                    style={styles.typoMetricValue}
                  >
                    {metric.value}
                  </MonoText>
                </View>
              ))}
            </View>
          ) : null}

          {isStory && formatted.note ? (
            <View
              style={[
                styles.noteBox,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <Text
                numberOfLines={2}
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                {formatted.note}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Footer */}
        <View style={styles.footerRow}>
          <View
            style={[
              styles.footerAccentBar,
              { backgroundColor: theme.brand.primary },
            ]}
          />
          <Text
            style={[
              typography.microSubtle,
              styles.footerBrandText,
              { color: theme.text.muted },
            ]}
          >
            TRACCIATO CON HYPER
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    borderRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
  },
  inner: {
    flex: 1,
    justifyContent: 'space-between',
  },
  innerPost: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  innerStory: {
    paddingHorizontal: spacing.lg + 2,
    paddingVertical: spacing.xl + 4,
    gap: spacing.lg,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandDot: {
    width: 18,
    height: 18,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWordmark: {
    letterSpacing: 1.8,
    fontWeight: '800',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrowText: {
    letterSpacing: 1,
  },
  // Photo overlay variant
  photoTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 110,
  },
  photoBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  photoOverlayInner: {
    flex: 1,
    justifyContent: 'space-between',
  },
  photoBrandWordmark: {
    color: '#FFFFFF',
    letterSpacing: 1.8,
    fontWeight: '800',
  },
  photoDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  photoPoseLabel: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontWeight: '700',
    fontSize: 10,
  },
  photoDotSep: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  photoBottomContent: {
    gap: spacing.sm,
  },
  photoEyebrow: {
    color: 'rgba(255, 255, 255, 0.78)',
    letterSpacing: 1.2,
  },
  photoWeightRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  photoWeightValue: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '800',
  },
  photoDeltaPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  photoMetricsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  photoMetricPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  photoMetricLabel: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 10,
  },
  photoMetricValue: {
    fontWeight: '700',
  },
  photoFooterText: {
    color: 'rgba(255, 255, 255, 0.68)',
    letterSpacing: 1.6,
    fontWeight: '700',
    fontSize: 10,
  },
  // Typographic measurements variant
  typoCenterBlock: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  weightHeroCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  heroWeightPost: {
    fontSize: 38,
    lineHeight: 42,
    fontWeight: '800',
  },
  heroWeightStory: {
    fontSize: 44,
    lineHeight: 48,
    fontWeight: '800',
  },
  fallbackHeadline: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '800',
  },
  deltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    marginTop: 2,
  },
  deltaValueText: {
    fontWeight: '700',
  },
  typoMetricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  typoMetricTile: {
    width: '48.2%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 2,
  },
  typoMetricValue: {
    fontWeight: '700',
  },
  noteBox: {
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  footerAccentBar: {
    width: 22,
    height: 3,
    borderRadius: radii.pill,
  },
  footerBrandText: {
    letterSpacing: 1.2,
    fontWeight: '700',
    fontSize: 10,
  },
});
