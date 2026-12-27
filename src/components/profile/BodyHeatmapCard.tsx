import * as Haptics from 'expo-haptics';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  G,
  Path,
  RadialGradient,
  Stop,
  Image as SvgImage,
} from 'react-native-svg';

import {
  ANATOMY_ASPECT_RATIO,
  ANATOMY_FILL_RULE,
  ANATOMY_IMAGE_HEIGHT,
  ANATOMY_IMAGE_WIDTH,
  ANATOMY_VIEWBOX,
  BACK_ANATOMY_PATHS,
  BACK_BODY_CLIP_PATH,
  FRONT_ANATOMY_PATHS,
  FRONT_BODY_CLIP_PATH,
  buildActiveMusclesClipPath,
  type AnatomyOverlayPath,
} from '@/components/profile/bodyHeatmapPaths';
import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  InfoHintButton,
  type InfoHintPoint,
} from '@/components/ui/InfoHintButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  resolveHeatmapZoneOverlayVisual,
  type HeatmapMuscleKey,
  type HeatmapZoneLevel,
} from '@/domain/muscleBalance';
import type { MuscleVolumePeriod } from '@/domain/profileStats';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  typography,
  type ThemeTokens,
} from '@/theme/tokens';
import { getMuscleLabel, type MuscleKey } from '@/types/domain';

// Static requires for Metro / Expo Go asset bundling (600x1100 transparent RGBA assets)
const FRONT_ANATOMY_IMAGE: ImageSourcePropType = require('../../../assets/anatomy/body_front.png');
const BACK_ANATOMY_IMAGE: ImageSourcePropType = require('../../../assets/anatomy/body_back.png');
const FRONT_ANATOMY_SHADING_IMAGE: ImageSourcePropType = require('../../../assets/anatomy/body_front_shading.png');
const BACK_ANATOMY_SHADING_IMAGE: ImageSourcePropType = require('../../../assets/anatomy/body_back_shading.png');

const VOLUME_PERIOD_OPTIONS: readonly SlidingSegmentedOption<MuscleVolumePeriod>[] = [
  {
    value: 'week',
    label: 'Questa sett.',
    accessibilityLabel: 'Periodo analisi Questa settimana',
  },
  {
    value: '30d',
    label: '30G',
    accessibilityLabel: 'Periodo analisi ultimi 30 giorni',
  },
] as const;

type ActiveHeatmapZoneLevel = Exclude<HeatmapZoneLevel, 'none'>;

const ACTIVE_ZONE_GRADIENT_LEVELS: readonly ActiveHeatmapZoneLevel[] = [
  'below_mev',
  'productive',
  'above_mav',
] as const;

export const MEV_MAV_INFO_HINT_POINTS: readonly InfoHintPoint[] = [
  {
    icon: 'checkmark.circle.fill',
    tone: 'positive',
    text: '< MEV indica stimolo minimo sotto soglia efficace; MEV–MAV è la fascia produttiva ideale; > MAV segnala un volume alto da monitorare per il recupero.',
  },
  {
    icon: 'dumbbell.fill',
    tone: 'brand',
    text: 'Conteggio frazionario: ogni serie allenante vale 1.0 sul muscolo primario e 0.5 sui muscoli secondari coinvolti.',
  },
  {
    icon: 'info.circle',
    tone: 'neutral',
    text: 'Le serie di riscaldamento (W) e le attività cardio sono escluse automaticamente dal conteggio del volume settimanale.',
  },
] as const;

export interface BodyHeatmapCardProps {
  readonly zoneLevels: Readonly<Record<MuscleKey, HeatmapZoneLevel>>;
  readonly period: MuscleVolumePeriod;
  readonly activeMusclesCount: number;
  readonly selectedMuscleKey: string | null;
  readonly hapticsEnabled: boolean;
  readonly onSelectPeriod: (period: MuscleVolumePeriod) => void;
  readonly onSelectMuscle: (muscleKey: HeatmapMuscleKey) => void;
}

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function getHeatmapPeriodDescription(period: MuscleVolumePeriod): string {
  return period === 'week'
    ? 'Settimana corrente (Lun–Dom)'
    : 'Media settimanale · ultimi 30 giorni';
}

function getZoneLevelAccessibilityLabel(level: HeatmapZoneLevel): string {
  switch (level) {
    case 'productive':
      return 'fascia produttiva MEV–MAV';
    case 'above_mav':
      return 'sopra MAV';
    case 'below_mev':
      return 'sotto MEV';
    case 'none':
      return '0 serie';
  }
}

interface AnatomicalFigureProps {
  readonly side: 'front' | 'back';
  readonly title: 'FRONTE' | 'RETRO';
  readonly clipPathD: string;
  readonly baseImageSource: ImageSourcePropType;
  readonly shadingImageSource: ImageSourcePropType;
  readonly paths: readonly AnatomyOverlayPath[];
  readonly zoneLevels: Readonly<Record<MuscleKey, HeatmapZoneLevel>>;
  readonly selectedMuscleKey: string | null;
  readonly theme: ThemeTokens;
  readonly onPressMuscle: (muscleKey: HeatmapMuscleKey) => void;
}

function AnatomicalFigure({
  side,
  title,
  clipPathD,
  baseImageSource,
  shadingImageSource,
  paths,
  zoneLevels,
  selectedMuscleKey,
  theme,
  onPressMuscle,
}: AnatomicalFigureProps) {
  const silhouetteClipId = `${side}-body-silhouette`;
  const activeClip = buildActiveMusclesClipPath(paths, zoneLevels);
  const activeClipId = `${side}-active-clip-${activeClip.signature}`;

  return (
    <View style={styles.figureColumn}>
      <Text
        style={[
          typography.micro,
          styles.figureLabel,
          { color: theme.text.secondary },
        ]}
      >
        {title}
      </Text>

      <View style={styles.figureCanvas}>
        {/* Layer 1: Base 3D sculpted grey clay anatomy (untouched for 0-set muscles) */}
        <Image
          source={baseImageSource}
          resizeMode="stretch"
          fadeDuration={0}
          accessibilityIgnoresInvertColors
          style={[StyleSheet.absoluteFill, styles.anatomyImage]}
        />

        {/* Layer 2 (saturated 3-tone brand radial fills) + Layer 3 (3D fiber shading & highlights over active muscles) + Top interactive hit targets */}
        <Svg
          viewBox={ANATOMY_VIEWBOX}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <ClipPath id={silhouetteClipId}>
              <Path
                d={clipPathD}
                fillRule={ANATOMY_FILL_RULE}
                clipRule={ANATOMY_FILL_RULE}
              />
            </ClipPath>

            {ACTIVE_ZONE_GRADIENT_LEVELS.map((level) => {
              const visual = resolveHeatmapZoneOverlayVisual(
                level,
                false,
                theme,
              );
              return (
                <RadialGradient
                  key={level}
                  id={`${side}-zone-${level}`}
                  gradientUnits="objectBoundingBox"
                  cx="50%"
                  cy="42%"
                  fx="50%"
                  fy="38%"
                  rx="58%"
                  ry="58%"
                >
                  <Stop
                    offset="0%"
                    stopColor={visual.gradientCenter}
                    stopOpacity="1"
                  />
                  <Stop
                    offset="60%"
                    stopColor={visual.fill}
                    stopOpacity="1"
                  />
                  <Stop
                    offset="100%"
                    stopColor={visual.gradientEdge}
                    stopOpacity="1"
                  />
                </RadialGradient>
              );
            })}

            {activeClip.activeCount > 0 ? (
              <ClipPath id={activeClipId}>
                <Path
                  d={activeClip.pathD}
                  fillRule={ANATOMY_FILL_RULE}
                  clipRule={ANATOMY_FILL_RULE}
                />
              </ClipPath>
            ) : null}
          </Defs>

          <G clipPath={`url(#${silhouetteClipId})`}>
            {/* Layer 2: Soft-gradient 3-tone brand fills for trained muscles only (evenodd + zero stroke, grouped by level to avoid sub-bundle overlap seams) */}
            {ACTIVE_ZONE_GRADIENT_LEVELS.map((level) => {
              const levelRegions = paths.filter(
                (region) => (zoneLevels[region.muscleKey] ?? 'none') === level,
              );
              if (levelRegions.length === 0) {
                return null;
              }
              const visual = resolveHeatmapZoneOverlayVisual(
                level,
                false,
                theme,
              );
              return (
                <G
                  key={`${side}-fill-group-${level}`}
                  opacity={visual.fillOpacity}
                  pointerEvents="none"
                >
                  {levelRegions.map((region) => (
                    <Path
                      key={`${region.id}-fill`}
                      d={region.d}
                      fill={`url(#${side}-zone-${level})`}
                      fillRule={ANATOMY_FILL_RULE}
                      stroke="none"
                      pointerEvents="none"
                    />
                  ))}
                </G>
              );
            })}

            {/* Layer 3: 3D striations, dark grooves & specular highlights strictly double-clipped to inset silhouette & active muscles only */}
            {activeClip.activeCount > 0 ? (
              <SvgImage
                href={shadingImageSource}
                x={0}
                y={0}
                width={ANATOMY_IMAGE_WIDTH}
                height={ANATOMY_IMAGE_HEIGHT}
                preserveAspectRatio="xMidYMid meet"
                opacity={0.92}
                clipPath={`url(#${activeClipId})`}
                pointerEvents="none"
              />
            ) : null}

            {/* Layer 4: Transparent interactive hit-targets on top (0-set muscles stay transparent; selection outline only when tapped) */}
            {paths.map((region) => {
              const level = zoneLevels[region.muscleKey] ?? 'none';
              const isSelected = selectedMuscleKey === region.muscleKey;
              const selectedVisual = isSelected
                ? resolveHeatmapZoneOverlayVisual(level, true, theme)
                : null;
              const label = getMuscleLabel(region.muscleKey);

              return (
                <Path
                  key={`${region.id}-hit`}
                  d={region.d}
                  fill="transparent"
                  fillRule={ANATOMY_FILL_RULE}
                  stroke={selectedVisual ? selectedVisual.stroke : 'none'}
                  strokeOpacity={selectedVisual ? selectedVisual.strokeOpacity : 0}
                  strokeWidth={selectedVisual ? selectedVisual.strokeWidth : 0}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  onPress={() => onPressMuscle(region.muscleKey)}
                  accessible
                  accessibilityLabel={`${label} (${title.toLowerCase()}): ${getZoneLevelAccessibilityLabel(level)}. Tocca per il dettaglio esercizi`}
                />
              );
            })}
          </G>
        </Svg>
      </View>
    </View>
  );
}

export function BodyHeatmapCard({
  zoneLevels,
  period,
  activeMusclesCount,
  selectedMuscleKey,
  hapticsEnabled,
  onSelectPeriod,
  onSelectMuscle,
}: BodyHeatmapCardProps) {
  const { theme, colorBlindMode } = useAppTheme();
  const isColorBlindActive = colorBlindMode !== 'none';

  const handlePressMuscle = (muscleKey: HeatmapMuscleKey) => {
    triggerLightHaptic(hapticsEnabled);
    onSelectMuscle(muscleKey);
  };

  return (
    <SurfaceCard>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerTitleBlock}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            MAPPA VOLUMI
          </Text>
          <View style={styles.titleWithHintRow}>
            <Text
              numberOfLines={1}
              style={[
                typography.h2,
                styles.titleText,
                { color: theme.text.primary },
              ]}
            >
              Mappa Corporea
            </Text>
            <InfoHintButton
              title="Fasce MEV e MAV"
              headerIcon="slider.horizontal.3"
              points={MEV_MAV_INFO_HINT_POINTS}
              hapticsEnabled={hapticsEnabled}
              size={14}
              accessibilityLabel="Spiegazione fasce di volume MEV e MAV"
            />
          </View>
        </View>

        <View
          style={[
            styles.activeBadge,
            {
              backgroundColor:
                activeMusclesCount > 0
                  ? theme.brand.soft
                  : theme.surface.cardSubtle,
            },
          ]}
        >
          <MonoText
            variant="caption"
            color={
              activeMusclesCount > 0
                ? theme.brand.accentText
                : theme.text.secondary
            }
            style={styles.activeBadgeText}
          >
            {activeMusclesCount}/16 attivi
          </MonoText>
        </View>
      </View>

      {/* Shared Period Selector: Questa sett. | 30G */}
      <SlidingSegmentedControl
        options={VOLUME_PERIOD_OPTIONS}
        value={period}
        onChange={onSelectPeriod}
        size="md"
        surface="subtle"
        hapticsEnabled={hapticsEnabled}
        accessibilityRole="radiogroup"
        itemAccessibilityRole="radio"
        style={styles.periodTrack}
      />

      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.82}
        style={[
          typography.caption,
          styles.periodDescription,
          { color: theme.text.secondary },
        ]}
      >
        {getHeatmapPeriodDescription(period)}
      </Text>

      {/* Side-by-side Front & Back 3D Muscular Anatomy with 3-Layer Shading Stack */}
      <View style={styles.figuresStage}>
        <AnatomicalFigure
          side="front"
          title="FRONTE"
          clipPathD={FRONT_BODY_CLIP_PATH}
          baseImageSource={FRONT_ANATOMY_IMAGE}
          shadingImageSource={FRONT_ANATOMY_SHADING_IMAGE}
          paths={FRONT_ANATOMY_PATHS}
          zoneLevels={zoneLevels}
          selectedMuscleKey={selectedMuscleKey}
          theme={theme}
          onPressMuscle={handlePressMuscle}
        />

        <View
          pointerEvents="none"
          style={[
            styles.figuresDivider,
            { backgroundColor: theme.surface.divider },
          ]}
        />

        <AnatomicalFigure
          side="back"
          title="RETRO"
          clipPathD={BACK_BODY_CLIP_PATH}
          baseImageSource={BACK_ANATOMY_IMAGE}
          shadingImageSource={BACK_ANATOMY_SHADING_IMAGE}
          paths={BACK_ANATOMY_PATHS}
          zoneLevels={zoneLevels}
          selectedMuscleKey={selectedMuscleKey}
          theme={theme}
          onPressMuscle={handlePressMuscle}
        />
      </View>

      {/* Compact Horizontal Legend: 0 | < MEV | MEV–MAV | > MAV */}
      <View
        style={[
          styles.legendBar,
          {
            borderTopColor: theme.surface.divider,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: isColorBlindActive
                    ? 'transparent'
                    : theme.muscleVolume.none.swatch,
                  borderColor: theme.muscleVolume.none.border,
                  borderWidth: isColorBlindActive
                    ? 1.5
                    : theme.surface.borderWidth,
                },
              ]}
            />
            <MonoText variant="microSubtle" color={theme.text.secondary}>
              0
            </MonoText>
          </View>

          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                isColorBlindActive
                  ? {
                      backgroundColor: 'transparent',
                      borderColor: theme.muscleVolume.belowMev.border,
                      borderWidth: 1,
                    }
                  : {
                      backgroundColor: theme.muscleVolume.belowMev.swatch,
                      borderColor: theme.muscleVolume.belowMev.border,
                      borderWidth: theme.surface.borderWidth,
                    },
              ]}
            >
              {isColorBlindActive ? (
                <View
                  style={[
                    styles.legendDotSmall,
                    { backgroundColor: theme.muscleVolume.belowMev.swatch },
                  ]}
                />
              ) : null}
            </View>
            <Text
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              {'< MEV'}
            </Text>
          </View>

          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                isColorBlindActive
                  ? {
                      backgroundColor: 'transparent',
                      borderColor: theme.muscleVolume.productive.border,
                      borderWidth: 1,
                    }
                  : {
                      backgroundColor: theme.muscleVolume.productive.swatch,
                      borderColor: theme.muscleVolume.productive.border,
                      borderWidth: theme.surface.borderWidth,
                    },
              ]}
            >
              {isColorBlindActive ? (
                <View
                  style={[
                    styles.legendDotMedium,
                    { backgroundColor: theme.muscleVolume.productive.swatch },
                  ]}
                />
              ) : null}
            </View>
            <Text
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              MEV–MAV
            </Text>
          </View>

          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: theme.muscleVolume.aboveMav.swatch,
                  borderColor: theme.muscleVolume.aboveMav.border,
                  borderWidth: isColorBlindActive
                    ? 1.5
                    : theme.surface.borderWidth,
                },
              ]}
            />
            <Text
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              {'> MAV'}
            </Text>
          </View>
        </View>

        <View style={styles.hintRow}>
          <AppSymbol
            name="hand.tap"
            size={12}
            color={theme.text.muted}
            weight="medium"
          />
          <Text style={[typography.microSubtle, { color: theme.text.muted }]}>
            Tocca un distretto per il dettaglio esercizi
          </Text>
        </View>
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  titleWithHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  titleText: {
    flexShrink: 1,
  },
  activeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  activeBadgeText: {
    fontWeight: '700',
  },
  periodTrack: {
    marginTop: spacing.md,
  },
  periodDescription: {
    marginTop: spacing.xs + 2,
    textAlign: 'center',
  },
  figuresStage: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  figureColumn: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
  },
  figureLabel: {
    textAlign: 'center',
  },
  figureCanvas: {
    width: '100%',
    maxWidth: 196,
    aspectRatio: ANATOMY_ASPECT_RATIO,
    position: 'relative',
  },
  anatomyImage: {
    width: '100%',
    height: '100%',
  },
  figuresDivider: {
    width: StyleSheet.hairlineWidth,
    marginVertical: spacing.xxl,
    opacity: 0.35,
  },
  legendBar: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendDotSmall: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  legendDotMedium: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
});
