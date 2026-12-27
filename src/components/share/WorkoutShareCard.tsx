import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  formatWorkoutShareCard,
  type ShareCardFormat,
  type WorkoutShareCardInput,
} from '@/domain/shareCardFormat';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, radii, spacing, typography } from '@/theme/tokens';

export interface WorkoutShareCardProps {
  readonly data: WorkoutShareCardInput;
  readonly format: ShareCardFormat;
}

export function WorkoutShareCard({ data, format }: WorkoutShareCardProps) {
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
});
