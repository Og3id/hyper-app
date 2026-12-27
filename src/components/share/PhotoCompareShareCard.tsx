import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { DraggableFramedPhoto } from '@/components/share/DraggableFramedPhoto';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  DEFAULT_PHOTO_FRAME_SCALE,
  formatPhotoCompareShareCard,
  ZERO_PHOTO_OFFSET,
  type PhotoCompareShareCardInput,
  type PhotoFrameOffset,
  type ShareCardFormat,
} from '@/domain/shareCardFormat';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, radii, spacing, typography } from '@/theme/tokens';

export interface PhotoCompareShareCardProps {
  readonly data: PhotoCompareShareCardInput;
  readonly format: ShareCardFormat;
  readonly beforeOffsetRatio?: PhotoFrameOffset;
  readonly afterOffsetRatio?: PhotoFrameOffset;
  readonly onBeforeOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  readonly onAfterOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  readonly beforeOffset?: PhotoFrameOffset;
  readonly afterOffset?: PhotoFrameOffset;
  readonly onBeforeOffsetChange?: (nextOffset: PhotoFrameOffset) => void;
  readonly onAfterOffsetChange?: (nextOffset: PhotoFrameOffset) => void;
  readonly beforeScale?: number;
  readonly afterScale?: number;
  readonly onBeforeScaleChange?: (nextScale: number) => void;
  readonly onAfterScaleChange?: (nextScale: number) => void;
  readonly previewScale?: number;
  readonly interactive?: boolean;
  readonly disableFade?: boolean;
}

export function PhotoCompareShareCard({
  data,
  format,
  beforeOffsetRatio,
  afterOffsetRatio,
  onBeforeOffsetRatioChange,
  onAfterOffsetRatioChange,
  beforeOffset = ZERO_PHOTO_OFFSET,
  afterOffset = ZERO_PHOTO_OFFSET,
  onBeforeOffsetChange,
  onAfterOffsetChange,
  beforeScale = DEFAULT_PHOTO_FRAME_SCALE,
  afterScale = DEFAULT_PHOTO_FRAME_SCALE,
  onBeforeScaleChange,
  onAfterScaleChange,
  previewScale = 1,
  interactive = true,
  disableFade = false,
}: PhotoCompareShareCardProps) {
  const { theme } = useAppTheme();
  const isStory = format === '9:16';
  const formatted = formatPhotoCompareShareCard(data);

  const deltaColor =
    formatted.weightDeltaDirection === 'down'
      ? theme.accent.positive
      : formatted.weightDeltaDirection === 'up'
        ? theme.accent.warning
        : theme.text.primary;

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
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 0.35 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View
        style={[
          styles.inner,
          isStory ? styles.innerStory : styles.innerPost,
        ]}
      >
        {/* Top Micro Header */}
        <View style={styles.topHeader}>
          <View style={styles.topLeftGroup}>
            <Text
              style={[
                typography.micro,
                styles.eyebrowText,
                { color: theme.brand.accentText },
              ]}
            >
              PRIMA / DOPO
            </Text>
            <View
              style={[
                styles.sepDot,
                { backgroundColor: theme.text.muted },
              ]}
            />
            <Text
              style={[
                typography.microSubtle,
                styles.poseText,
                { color: theme.text.secondary },
              ]}
            >
              {formatted.poseLabel.toUpperCase()}
            </Text>
          </View>

          <View style={styles.brandBadge}>
            <View
              style={[
                styles.brandDot,
                { backgroundColor: theme.brand.primary },
              ]}
            >
              <AppSymbol
                name="bolt.fill"
                size={9}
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
        </View>

        {/* Side-by-side Prima / Dopo Photos */}
        <View style={styles.photosRow}>
          {/* Prima */}
          <View
            style={[
              styles.photoPane,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <DraggableFramedPhoto
              uri={formatted.beforePhotoUri}
              offsetRatio={beforeOffsetRatio}
              onOffsetRatioChange={onBeforeOffsetRatioChange}
              offset={beforeOffset}
              onOffsetChange={onBeforeOffsetChange}
              scale={beforeScale}
              onScaleChange={onBeforeScaleChange}
              previewScale={previewScale}
              enabled={
                interactive &&
                Boolean(
                  onBeforeOffsetRatioChange ||
                    onBeforeOffsetChange ||
                    onBeforeScaleChange,
                )
              }
              disableFade={disableFade}
              accessibilityLabel="Foto Prima trascinabile e ingrandibile per regolare l’inquadratura"
              style={StyleSheet.absoluteFill}
            />

            <View pointerEvents="none" style={styles.slotBadgeBefore}>
              <Text style={[typography.microSubtle, styles.slotBadgeTextBefore]}>
                PRIMA
              </Text>
            </View>

            {formatted.beforeDateLabel.length > 0 || formatted.beforeWeightLabel ? (
              <LinearGradient
                colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.84)']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.paneBottomScrim}
                pointerEvents="none"
              >
                {formatted.beforeDateLabel.length > 0 ? (
                  <MonoText
                    variant="micro"
                    color="#FFFFFF"
                    numberOfLines={1}
                    style={styles.paneDateText}
                  >
                    {formatted.beforeDateLabel}
                  </MonoText>
                ) : null}
                {formatted.beforeWeightLabel ? (
                  <MonoText
                    variant="caption"
                    color="rgba(255, 255, 255, 0.86)"
                    numberOfLines={1}
                    style={styles.paneWeightText}
                  >
                    {formatted.beforeWeightLabel}
                  </MonoText>
                ) : null}
              </LinearGradient>
            ) : null}
          </View>

          {/* Dopo */}
          <View
            style={[
              styles.photoPane,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <DraggableFramedPhoto
              uri={formatted.afterPhotoUri}
              offsetRatio={afterOffsetRatio}
              onOffsetRatioChange={onAfterOffsetRatioChange}
              offset={afterOffset}
              onOffsetChange={onAfterOffsetChange}
              scale={afterScale}
              onScaleChange={onAfterScaleChange}
              previewScale={previewScale}
              enabled={
                interactive &&
                Boolean(
                  onAfterOffsetRatioChange ||
                    onAfterOffsetChange ||
                    onAfterScaleChange,
                )
              }
              disableFade={disableFade}
              accessibilityLabel="Foto Dopo trascinabile e ingrandibile per regolare l’inquadratura"
              style={StyleSheet.absoluteFill}
            />

            <View
              pointerEvents="none"
              style={[
                styles.slotBadgeAfter,
                { backgroundColor: theme.brand.primary },
              ]}
            >
              <Text
                style={[
                  typography.microSubtle,
                  styles.slotBadgeTextAfter,
                  { color: theme.brand.onPrimary },
                ]}
              >
                DOPO
              </Text>
            </View>

            {formatted.afterDateLabel.length > 0 || formatted.afterWeightLabel ? (
              <LinearGradient
                colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.84)']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.paneBottomScrim}
                pointerEvents="none"
              >
                {formatted.afterDateLabel.length > 0 ? (
                  <MonoText
                    variant="micro"
                    color="#FFFFFF"
                    numberOfLines={1}
                    style={styles.paneDateText}
                  >
                    {formatted.afterDateLabel}
                  </MonoText>
                ) : null}
                {formatted.afterWeightLabel ? (
                  <MonoText
                    variant="caption"
                    color="rgba(255, 255, 255, 0.86)"
                    numberOfLines={1}
                    style={styles.paneWeightText}
                  >
                    {formatted.afterWeightLabel}
                  </MonoText>
                ) : null}
              </LinearGradient>
            ) : null}
          </View>
        </View>

        {/* Bottom Summary Bar */}
        <View
          style={[
            styles.summaryBar,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <View style={styles.summaryMetricsGroup}>
            {formatted.elapsedLabel ? (
              <View style={styles.summaryMetricItem}>
                <AppSymbol
                  name="calendar"
                  size={12}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
                <View style={styles.summaryMetricTextWrap}>
                  <MonoText
                    variant="caption"
                    color={theme.text.primary}
                    numberOfLines={1}
                    style={styles.summaryPrimaryText}
                  >
                    {formatted.elapsedLabel}
                  </MonoText>
                  {formatted.daysCountLabel ? (
                    <MonoText
                      variant="micro"
                      color={theme.text.muted}
                      numberOfLines={1}
                    >
                      {formatted.daysCountLabel}
                    </MonoText>
                  ) : null}
                </View>
              </View>
            ) : null}

            {formatted.elapsedLabel && formatted.weightDeltaLabel ? (
              <View
                style={[
                  styles.summaryDivider,
                  { backgroundColor: theme.surface.divider },
                ]}
              />
            ) : null}

            {formatted.weightDeltaLabel ? (
              <View style={styles.summaryMetricItem}>
                <AppSymbol
                  name="scalemass"
                  size={12}
                  color={deltaColor}
                  weight="semibold"
                />
                <MonoText
                  variant="caption"
                  color={deltaColor}
                  numberOfLines={1}
                  style={styles.summaryPrimaryText}
                >
                  {formatted.weightDeltaLabel}
                </MonoText>
              </View>
            ) : null}

            {!formatted.elapsedLabel && !formatted.weightDeltaLabel ? (
              <Text
                numberOfLines={1}
                style={[
                  typography.micro,
                  styles.summaryFallbackText,
                  { color: theme.text.secondary },
                ]}
              >
                PROGRESSO · {formatted.poseLabel.toUpperCase()}
              </Text>
            ) : null}
          </View>

          <View
            style={[
              styles.footerBadge,
              {
                backgroundColor: theme.brand.soft,
                borderColor: theme.brand.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <Text
              style={[
                typography.microSubtle,
                styles.footerBadgeText,
                { color: theme.brand.accentText },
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

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    borderRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
  },
  inner: {
    flex: 1,
  },
  innerPost: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.sm + 2,
  },
  innerStory: {
    paddingHorizontal: spacing.md + 2,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    gap: spacing.sm,
  },
  topLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrowText: {
    letterSpacing: 1,
    fontWeight: '800',
  },
  sepDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  poseText: {
    fontWeight: '700',
    fontSize: 10,
    letterSpacing: 0.8,
  },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  brandDot: {
    width: 16,
    height: 16,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWordmark: {
    letterSpacing: 1.6,
    fontWeight: '800',
  },
  photosRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  photoPane: {
    flex: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  slotBadgeBefore: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  slotBadgeTextBefore: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  slotBadgeAfter: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  slotBadgeTextAfter: {
    fontWeight: '800',
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  paneBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingTop: 26,
    paddingBottom: 9,
    gap: 1,
  },
  paneDateText: {
    fontWeight: '700',
  },
  paneWeightText: {
    fontWeight: '600',
  },
  summaryBar: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryMetricsGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    minWidth: 0,
  },
  summaryMetricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  summaryMetricTextWrap: {
    gap: 0,
  },
  summaryPrimaryText: {
    fontWeight: '700',
  },
  summaryFallbackText: {
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  summaryDivider: {
    width: 1,
    height: 22,
  },
  footerBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  footerBadgeText: {
    fontWeight: '800',
    fontSize: 10,
    letterSpacing: 1.2,
  },
});
