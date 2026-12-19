import { Image, type ImageSource } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import type { ExerciseFilterCategory } from '@/domain/exerciseFilters';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve } from '@/theme/tokens';
import type { EquipmentKey, MuscleKey, TrainingTypeKey } from '@/types/domain';

type VisualTone = 'neutral' | 'positive' | 'rest' | 'warning' | 'pr' | 'danger';

interface OptionVisualSpec {
  readonly primarySymbol: SFSymbol;
  readonly badgeSymbol?: SFSymbol;
  readonly tone: VisualTone;
}

/**
 * Mappa opzionale tipizzata per immagini/PNG custom delle opzioni filtro.
 * Chiave nel formato `${category}:${optionKey}` (es. "muscle:chest", "equipment:barbell").
 * Finché non sono configurati asset custom, il componente usa il visual vettoriale SF Symbols dedicato.
 */
export const FILTER_OPTION_IMAGE_MAP: Readonly<
  Partial<Record<string, ImageSource>>
> = {};

const TYPE_VISUALS: Record<TrainingTypeKey, OptionVisualSpec> = {
  strength_hypertrophy: {
    primarySymbol: 'dumbbell.fill',
    tone: 'neutral',
  },
  cardio: {
    primarySymbol: 'figure.run',
    tone: 'danger',
  },
  mobility_stretching: {
    primarySymbol: 'figure.flexibility',
    tone: 'positive',
  },
  plyometrics_power: {
    primarySymbol: 'bolt.fill',
    tone: 'pr',
  },
  isometric: {
    primarySymbol: 'stopwatch.fill',
    tone: 'warning',
  },
  olympic_weightlifting: {
    primarySymbol: 'figure.strengthtraining.traditional',
    tone: 'rest',
  },
};

const EQUIPMENT_VISUALS: Record<EquipmentKey, OptionVisualSpec> = {
  bodyweight: {
    primarySymbol: 'figure.stand',
    tone: 'positive',
  },
  barbell: {
    primarySymbol: 'dumbbell.fill',
    badgeSymbol: 'minus',
    tone: 'neutral',
  },
  ez_special_bar: {
    primarySymbol: 'dumbbell.fill',
    badgeSymbol: 'waveform.path',
    tone: 'rest',
  },
  dumbbell: {
    primarySymbol: 'dumbbell',
    tone: 'rest',
  },
  cable: {
    primarySymbol: 'arrow.up.and.down.circle.fill',
    tone: 'rest',
  },
  machine: {
    primarySymbol: 'slider.horizontal.3',
    tone: 'warning',
  },
  smith_machine: {
    primarySymbol: 'square.grid.3x1.below.line.grid.1x2',
    tone: 'warning',
  },
  kettlebell: {
    primarySymbol: 'scalemass.fill',
    tone: 'pr',
  },
  resistance_band: {
    primarySymbol: 'waveform.path',
    tone: 'positive',
  },
  suspension: {
    primarySymbol: 'figure.climbing',
    tone: 'positive',
  },
  cardio_machine: {
    primarySymbol: 'heart.circle.fill',
    tone: 'danger',
  },
  other: {
    primarySymbol: 'circle.grid.2x2.fill',
    tone: 'neutral',
  },
};

const MUSCLE_VISUALS: Record<MuscleKey, OptionVisualSpec> = {
  chest: {
    primarySymbol: 'figure.arms.open',
    badgeSymbol: 'arrow.forward',
    tone: 'rest',
  },
  shoulders: {
    primarySymbol: 'arrow.up.forward.circle.fill',
    tone: 'rest',
  },
  triceps: {
    primarySymbol: 'bolt.circle.fill',
    tone: 'rest',
  },
  back_lats: {
    primarySymbol: 'figure.rower',
    tone: 'positive',
  },
  back_upper: {
    primarySymbol: 'figure.climbing',
    tone: 'positive',
  },
  lower_back: {
    primarySymbol: 'figure.flexibility',
    tone: 'warning',
  },
  biceps: {
    primarySymbol: 'figure.strengthtraining.traditional',
    tone: 'positive',
  },
  forearms: {
    primarySymbol: 'hand.raised.fill',
    tone: 'neutral',
  },
  quads: {
    primarySymbol: 'figure.walk',
    tone: 'pr',
  },
  hamstrings: {
    primarySymbol: 'figure.step.training',
    tone: 'pr',
  },
  glutes: {
    primarySymbol: 'figure.highintensity.intervaltraining',
    tone: 'pr',
  },
  calves: {
    primarySymbol: 'shoeprints.fill',
    tone: 'pr',
  },
  adductors: {
    primarySymbol: 'arrow.right.and.line.vertical.and.arrow.left',
    tone: 'pr',
  },
  abductors: {
    primarySymbol: 'arrow.left.and.line.vertical.and.arrow.right',
    tone: 'pr',
  },
  abs: {
    primarySymbol: 'figure.core.training',
    tone: 'warning',
  },
  neck: {
    primarySymbol: 'figure.mind.and.body',
    tone: 'neutral',
  },
  full_body: {
    primarySymbol: 'figure.mixed.cardio',
    tone: 'danger',
  },
};

function getVisualSpec(
  category: ExerciseFilterCategory,
  optionKey: string,
): OptionVisualSpec {
  if (category === 'type' && optionKey in TYPE_VISUALS) {
    return TYPE_VISUALS[optionKey as TrainingTypeKey];
  }
  if (category === 'equipment' && optionKey in EQUIPMENT_VISUALS) {
    return EQUIPMENT_VISUALS[optionKey as EquipmentKey];
  }
  if (category === 'muscle' && optionKey in MUSCLE_VISUALS) {
    return MUSCLE_VISUALS[optionKey as MuscleKey];
  }
  return { primarySymbol: 'circle.grid.2x2.fill', tone: 'neutral' };
}

export interface FilterOptionMediaProps {
  readonly category: ExerciseFilterCategory;
  readonly optionKey: string;
  readonly selected?: boolean;
  readonly size?: number;
}

export function FilterOptionMedia({
  category,
  optionKey,
  selected = false,
  size = 40,
}: FilterOptionMediaProps) {
  const { theme } = useAppTheme();
  const [failedMapKey, setFailedMapKey] = useState<string | null>(null);

  const mapKey = `${category}:${optionKey}`;
  const customImage = FILTER_OPTION_IMAGE_MAP[mapKey];
  const radius = Math.round(size * 0.3);

  if (customImage && failedMapKey !== mapKey) {
    return (
      <View
        style={[
          styles.mediaFrame,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: theme.surface.cardSubtle,
            borderColor: selected
              ? theme.accent.positive
              : theme.surface.border,
            borderWidth: selected ? 1.5 : theme.surface.borderWidth,
          },
        ]}
      >
        <Image
          source={customImage}
          contentFit="cover"
          transition={120}
          onError={() => setFailedMapKey(mapKey)}
          style={{ width: size, height: size, borderRadius: radius }}
        />
      </View>
    );
  }

  const spec = getVisualSpec(category, optionKey);

  let accentColor = theme.text.primary;
  let softBg = theme.surface.cardSubtle;

  switch (spec.tone) {
    case 'positive':
      accentColor = theme.accent.positive;
      softBg = theme.accent.positiveSoft;
      break;
    case 'rest':
      accentColor = theme.accent.rest;
      softBg = theme.accent.restSoft;
      break;
    case 'warning':
      accentColor = theme.accent.warning;
      softBg = theme.accent.warningSoft;
      break;
    case 'pr':
      accentColor = theme.accent.pr;
      softBg = theme.accent.prSoft;
      break;
    case 'danger':
      accentColor = theme.accent.danger;
      softBg = theme.accent.dangerSoft;
      break;
    case 'neutral':
      accentColor = theme.text.primary;
      softBg = theme.surface.cardSubtle;
      break;
  }

  const frameBg = selected ? theme.accent.positiveSoft : softBg;
  const frameBorder = selected
    ? theme.accent.positive
    : theme.surface.borderHighlight;
  const iconColor = selected ? theme.accent.positive : accentColor;

  return (
    <View
      style={[
        styles.mediaFrame,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: frameBg,
          borderColor: frameBorder,
          borderWidth: selected ? 1.25 : theme.surface.borderWidth,
        },
      ]}
    >
      <AppSymbol
        name={spec.primarySymbol}
        size={Math.round(size * 0.48)}
        color={iconColor}
        weight="semibold"
      />
      {spec.badgeSymbol ? (
        <View
          style={[
            styles.cornerBadge,
            {
              backgroundColor: theme.overlay.sheetSurface,
              borderColor: frameBorder,
            },
          ]}
        >
          <AppSymbol
            name={spec.badgeSymbol}
            size={9}
            color={iconColor}
            weight="bold"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mediaFrame: {
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  cornerBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
