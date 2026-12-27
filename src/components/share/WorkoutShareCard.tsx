import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { DraggableFramedPhoto } from '@/components/share/DraggableFramedPhoto';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  DEFAULT_PHOTO_FRAME_SCALE,
  formatWorkoutShareCard,
  ZERO_PHOTO_OFFSET,
  type PhotoFrameOffset,
  type ShareCardFormat,
  type WorkoutShareCardInput,
} from '@/domain/shareCardFormat';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, radii, spacing, typography } from '@/theme/tokens';

export interface WorkoutShareCardProps {
  readonly data: WorkoutShareCardInput;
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

export function WorkoutShareCard({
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
}: WorkoutShareCardProps) {
  const { theme } = useAppTheme();
  const isStory = format === '9:16';

  const formatted = formatWorkoutShareCard({
    ...data,
    maxVisibleExercises: data.maxVisibleExercises ?? (isStory ? 5 : 4),
  });

  const getKpiColor = (
    tone: 'rest' | 'neutral' | 'positive' | 'pr',
  ): string => {
    switch (tone) {
      case 'rest':
        return theme.accent.rest;
      case 'positive':
        return theme.accent.positive;
      case 'pr':
        return theme.accent.pr;
      default:
        return theme.text.primary;
    }
  };

  const getKpiIcon = (
    key: 'duration' | 'volume' | 'sets' | 'pr',
  ): 'clock.fill' | 'scalemass.fill' | 'flame.fill' | 'trophy.fill' => {
    switch (key) {
      case 'duration':
        return 'clock.fill';
      case 'volume':
        return 'scalemass.fill';
      case 'sets':
        return 'flame.fill';
      case 'pr':
        return 'trophy.fill';
    }
  };

  const isFourKpiGrid = formatted.kpis.length === 4;

  // Variant 1: Photo-first Workout Share Card with draggable framing + dark gradient scrims
  if (formatted.hasPhoto && formatted.photoUri) {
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
          accessibilityLabel="Foto allenamento trascinabile e ingrandibile per regolare l’inquadratura"
          style={StyleSheet.absoluteFill}
        />

        {/* Top scrim for brand + date legibility */}
        <LinearGradient
          colors={['rgba(0, 0, 0, 0.74)', 'rgba(0, 0, 0, 0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.photoTopScrim}
          pointerEvents="none"
        />

        {/* Bottom scrim for title, gym, KPIs & brand legibility */}
        <LinearGradient
          colors={[
            'rgba(0, 0, 0, 0)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.94)',
          ]}
          locations={[0, 0.44, 1]}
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
          {/* Top Brand + Date Pill */}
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

            {formatted.dateLabel.length > 0 ? (
              <View style={styles.photoDatePill}>
                <MonoText variant="micro" color="#FFFFFF" numberOfLines={1}>
                  {formatted.dateLabel}
                </MonoText>
              </View>
            ) : null}
          </View>

          {/* Bottom Content Overlay */}
          <View style={styles.photoBottomContent}>
            <View style={styles.photoHeroBlock}>
              <View style={styles.eyebrowRow}>
                <AppSymbol
                  name="checkmark.circle.fill"
                  size={12}
                  color={theme.accent.positive}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.micro,
                    styles.eyebrowText,
                    { color: theme.accent.positive },
                  ]}
                >
                  ALLENAMENTO COMPLETATO
                </Text>
              </View>

              <Text
                numberOfLines={2}
                style={[
                  isStory ? styles.titleStory : styles.titlePost,
                  styles.photoTitleText,
                ]}
              >
                {formatted.title}
              </Text>

              {formatted.gymName ? (
                <View style={styles.photoGymRow}>
                  <AppSymbol
                    name="mappin.and.ellipse"
                    size={11}
                    color="rgba(255, 255, 255, 0.82)"
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[typography.caption, styles.photoGymText]}
                  >
                    {formatted.gymName}
                  </Text>
                </View>
              ) : null}
            </View>

            <View
              style={[
                styles.kpiGrid,
                isFourKpiGrid ? styles.kpiGridTwoCol : styles.kpiGridThreeCol,
              ]}
            >
              {formatted.kpis.map((kpi) => {
                const valueColor =
                  kpi.tone === 'neutral' ? '#FFFFFF' : getKpiColor(kpi.tone);
                return (
                  <View
                    key={kpi.key}
                    style={[
                      styles.photoKpiTile,
                      isFourKpiGrid ? styles.kpiTileHalf : styles.kpiTileThird,
                    ]}
                  >
                    <View style={styles.kpiLabelRow}>
                      <AppSymbol
                        name={getKpiIcon(kpi.key)}
                        size={11}
                        color={valueColor}
                        weight="semibold"
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.microSubtle,
                          styles.photoKpiLabelText,
                        ]}
                      >
                        {kpi.label}
                      </Text>
                    </View>
                    <MonoText
                      variant={isFourKpiGrid ? 'h2' : 'body'}
                      color={valueColor}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={styles.kpiValueText}
                    >
                      {kpi.value}
                    </MonoText>
                  </View>
                );
              })}
            </View>

            <View style={styles.footerRow}>
              <View
                style={[
                  styles.footerAccentBar,
                  { backgroundColor: theme.brand.primary },
                ]}
              />
              <Text style={[typography.microSubtle, styles.photoFooterText]}>
                TRACCIATO CON HYPER
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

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
        {/* Top Brand + Date Header */}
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
            <MonoText
              variant="micro"
              color={theme.text.secondary}
              numberOfLines={1}
            >
              {formatted.dateLabel.toUpperCase()}
            </MonoText>
          ) : null}
        </View>

        {/* Session Title Block */}
        <View style={styles.heroBlock}>
          <View style={styles.eyebrowRow}>
            <AppSymbol
              name="checkmark.circle.fill"
              size={12}
              color={theme.accent.positive}
              weight="semibold"
            />
            <Text
              style={[
                typography.micro,
                styles.eyebrowText,
                { color: theme.accent.positive },
              ]}
            >
              ALLENAMENTO COMPLETATO
            </Text>
          </View>
          <Text
            numberOfLines={2}
            style={[
              isStory ? styles.titleStory : styles.titlePost,
              { color: theme.text.primary },
            ]}
          >
            {formatted.title}
          </Text>
          {formatted.gymName ? (
            <View style={styles.gymRow}>
              <AppSymbol
                name="mappin.and.ellipse"
                size={11}
                color={theme.text.secondary}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.gymText,
                  { color: theme.text.secondary },
                ]}
              >
                {formatted.gymName}
              </Text>
            </View>
          ) : null}
        </View>

        {/* KPI Grid */}
        <View
          style={[
            styles.kpiGrid,
            isFourKpiGrid ? styles.kpiGridTwoCol : styles.kpiGridThreeCol,
          ]}
        >
          {formatted.kpis.map((kpi) => {
            const accentColor = getKpiColor(kpi.tone);
            return (
              <View
                key={kpi.key}
                style={[
                  styles.kpiTile,
                  isFourKpiGrid ? styles.kpiTileHalf : styles.kpiTileThird,
                  {
                    backgroundColor: theme.surface.card,
                    borderColor:
                      kpi.key === 'pr'
                        ? theme.accent.prSoft
                        : theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <View style={styles.kpiLabelRow}>
                  <AppSymbol
                    name={getKpiIcon(kpi.key)}
                    size={11}
                    color={accentColor}
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      styles.kpiLabelText,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {kpi.label}
                  </Text>
                </View>
                <MonoText
                  variant={isFourKpiGrid ? 'h2' : 'body'}
                  color={accentColor}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={styles.kpiValueText}
                >
                  {kpi.value}
                </MonoText>
              </View>
            );
          })}
        </View>

        {/* Exercises Summary Card */}
        {formatted.exercises.length > 0 ? (
          <View
            style={[
              styles.exercisesCard,
              {
                backgroundColor: theme.surface.card,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <View style={styles.exercisesHeader}>
              <Text
                style={[
                  typography.microSubtle,
                  styles.exercisesHeaderLabel,
                  { color: theme.text.secondary },
                ]}
              >
                ESERCIZI PRINCIPALI
              </Text>
              <MonoText variant="micro" color={theme.text.muted}>
                {String(formatted.totalExercisesCount)}
              </MonoText>
            </View>

            <View style={styles.exercisesList}>
              {formatted.exercises.map((ex, idx) => (
                <View
                  key={`${ex.name}-${idx}`}
                  style={[
                    styles.exerciseRow,
                    idx > 0 && {
                      borderTopColor: theme.surface.divider,
                      borderTopWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <View style={styles.exerciseNameWrap}>
                    <View
                      style={[
                        styles.exerciseIndexDot,
                        {
                          backgroundColor: ex.hasPr
                            ? theme.accent.pr
                            : theme.brand.primary,
                        },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        styles.exerciseName,
                        { color: theme.text.primary },
                      ]}
                    >
                      {ex.name}
                    </Text>
                    {ex.hasPr ? (
                      <AppSymbol
                        name="trophy.fill"
                        size={10}
                        color={theme.accent.pr}
                        weight="semibold"
                      />
                    ) : null}
                  </View>

                  <MonoText
                    variant="micro"
                    color={theme.text.secondary}
                    numberOfLines={1}
                    style={styles.exerciseMeta}
                  >
                    {isStory && ex.topSetLabel
                      ? `${ex.setsLabel} · ${ex.topSetLabel}`
                      : ex.setsLabel}
                  </MonoText>
                </View>
              ))}
            </View>

            {formatted.remainingExercisesLabel ? (
              <View
                style={[
                  styles.remainingRow,
                  {
                    borderTopColor: theme.surface.divider,
                    borderTopWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <MonoText variant="micro" color={theme.brand.accentText}>
                  {formatted.remainingExercisesLabel}
                </MonoText>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Minimal Brand Footer */}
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
    gap: spacing.sm + 2,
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
  heroBlock: {
    gap: 4,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrowText: {
    letterSpacing: 0.9,
  },
  titlePost: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  titleStory: {
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  kpiGridTwoCol: {
    flexWrap: 'wrap',
  },
  kpiGridThreeCol: {
    flexWrap: 'nowrap',
  },
  kpiTile: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm + 2,
    gap: 3,
  },
  kpiTileHalf: {
    width: '48.2%',
    flexGrow: 1,
  },
  kpiTileThird: {
    flex: 1,
  },
  kpiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  kpiLabelText: {
    fontSize: 9.5,
    letterSpacing: 0.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  kpiValueText: {
    fontWeight: '800',
  },
  exercisesCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 6,
  },
  exercisesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 2,
  },
  exercisesHeaderLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  exercisesList: {
    gap: 0,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  exerciseNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  exerciseIndexDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    flexShrink: 0,
  },
  exerciseName: {
    flexShrink: 1,
    fontWeight: '600',
  },
  exerciseMeta: {
    flexShrink: 0,
    fontWeight: '600',
  },
  remainingRow: {
    paddingTop: 6,
    alignItems: 'center',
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
  gymRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  gymText: {
    flexShrink: 1,
    fontWeight: '600',
  },
  // Photo overlay variant
  photoTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 112,
  },
  photoBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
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
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  photoBottomContent: {
    gap: spacing.sm + 2,
  },
  photoHeroBlock: {
    gap: 4,
  },
  photoTitleText: {
    color: '#FFFFFF',
  },
  photoGymRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  photoGymText: {
    color: 'rgba(255, 255, 255, 0.84)',
    fontWeight: '600',
    flexShrink: 1,
  },
  photoKpiTile: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm + 2,
    gap: 3,
  },
  photoKpiLabelText: {
    color: 'rgba(255, 255, 255, 0.76)',
    fontSize: 9.5,
    letterSpacing: 0.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  photoFooterText: {
    color: 'rgba(255, 255, 255, 0.7)',
    letterSpacing: 1.2,
    fontWeight: '700',
    fontSize: 10,
  },
});
