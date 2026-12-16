import { Ionicons } from '@expo/vector-icons';
import { SymbolView, type SymbolWeight } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { Platform, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

type FallbackGlyph = ComponentProps<typeof Ionicons>['name'];

const NON_IOS_FALLBACK_MAP: Partial<Record<SFSymbol, FallbackGlyph>> = {
  plus: 'add',
  xmark: 'close',
  'play.fill': 'play',
  'pause.fill': 'pause',
  'stop.fill': 'stop',
  timer: 'timer-outline',
  stopwatch: 'stopwatch-outline',
  'arrow.counterclockwise': 'refresh',
  'forward.end.fill': 'play-skip-forward',
  'slider.horizontal.3': 'options-outline',
  'checkmark.circle.fill': 'checkmark-circle',
  'chevron.right': 'chevron-forward',
  'flame.fill': 'flame',
  'trophy.fill': 'trophy',
  'sun.max': 'sunny-outline',
  'moon.fill': 'moon',
  'circle.lefthalf.filled': 'contrast-outline',
  'dumbbell.fill': 'barbell',
  'square.grid.2x2.fill': 'grid',
  'person.crop.circle': 'person-circle-outline',
  'bell.badge.fill': 'notifications',
  'calendar': 'calendar-outline',
  'figure.arms.open': 'body-outline',
  'gearshape': 'settings-outline',
  'books.vertical.fill': 'library-outline',
  'sparkles': 'sparkles-outline',
  'bolt.fill': 'flash',
};

export interface AppSymbolProps {
  name: SFSymbol;
  size?: number;
  color: ColorValue;
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
}

export function AppSymbol({
  name,
  size = 20,
  color,
  weight = 'semibold',
  style,
}: AppSymbolProps) {
  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        name={name}
        size={size}
        tintColor={color}
        weight={weight}
        resizeMode="scaleAspectFit"
        style={style}
      />
    );
  }

  const fallbackName: FallbackGlyph =
    NON_IOS_FALLBACK_MAP[name] ?? 'ellipse-outline';

  return (
    <Ionicons
      name={fallbackName}
      size={size}
      color={typeof color === 'string' ? color : '#FFFFFF'}
    />
  );
}
