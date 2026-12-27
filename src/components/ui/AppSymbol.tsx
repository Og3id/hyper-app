import { Ionicons } from '@expo/vector-icons';
import { SymbolView, type SymbolWeight } from 'expo-symbols';
import type { ComponentProps } from 'react';
import {
  Platform,
  type ColorValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

type FallbackGlyph = ComponentProps<typeof Ionicons>['name'];

const NON_IOS_FALLBACK_MAP: Partial<Record<SFSymbol, FallbackGlyph>> = {
  plus: 'add',
  xmark: 'close',
  'xmark.circle.fill': 'close-circle',
  'play.fill': 'play',
  'pause.fill': 'pause',
  'stop.fill': 'stop',
  timer: 'timer-outline',
  stopwatch: 'stopwatch-outline',
  'arrow.counterclockwise': 'refresh',
  'forward.end.fill': 'play-skip-forward',
  'slider.horizontal.3': 'options-outline',
  'checkmark.circle.fill': 'checkmark-circle',
  circle: 'ellipse-outline',
  'chevron.right': 'chevron-forward',
  'chevron.down': 'chevron-down',
  'chevron.up': 'chevron-up',
  'chevron.up.chevron.down': 'chevron-expand-outline',
  flame: 'flame-outline',
  'flame.fill': 'flame',
  'line.3.horizontal': 'reorder-three-outline',
  'arrow.up.arrow.down': 'swap-vertical-outline',
  'info.circle': 'information-circle-outline',
  'exclamationmark.circle.fill': 'alert-circle',
  'trophy.fill': 'trophy',
  'sun.max': 'sunny-outline',
  'moon.fill': 'moon',
  'circle.lefthalf.filled': 'contrast-outline',
  dumbbell: 'barbell-outline',
  'dumbbell.fill': 'barbell',
  'square.grid.2x2.fill': 'grid',
  'circle.grid.2x2': 'grid-outline',
  'person.crop.circle': 'person-circle-outline',
  'bell.badge.fill': 'notifications',
  calendar: 'calendar-outline',
  'figure.arms.open': 'body-outline',
  'figure.strengthtraining.functional': 'body-outline',
  'figure.core.training': 'fitness-outline',
  'figure.run': 'walk-outline',
  'figure.stand': 'accessibility-outline',
  gearshape: 'settings-outline',
  'gearshape.2.fill': 'cog-outline',
  'arrow.up.and.down.circle': 'swap-vertical-outline',
  'scalemass.fill': 'barbell-outline',
  'heart.circle.fill': 'heart-circle-outline',
  'books.vertical.fill': 'library-outline',
  sparkles: 'sparkles-outline',
  'bolt.fill': 'flash',
  magnifyingglass: 'search',
  ellipsis: 'ellipsis-horizontal',
  'lightbulb.fill': 'bulb',
  'play.rectangle.fill': 'play-circle-outline',
  star: 'star-outline',
  'star.fill': 'star',
  'person.fill': 'person',
  'wrench.and.screwdriver': 'construct-outline',
  'wrench.and.screwdriver.fill': 'construct',
  'clock.arrow.circlepath': 'time-outline',
  'line.3.horizontal.decrease': 'filter-outline',
  'line.3.horizontal.decrease.circle.fill': 'options',
  'square.grid.3x1.below.line.grid.1x2': 'grid-outline',
  'waveform.path': 'pulse-outline',
  'figure.mind.and.body': 'body-outline',
  'arrow.left.arrow.right': 'swap-horizontal-outline',
  'stopwatch.fill': 'stopwatch',
  '2.circle.fill': 'ellipse',
  'arrow.up.and.down.circle.fill': 'swap-vertical-outline',
  'circle.grid.2x2.fill': 'grid',
  'arrow.forward': 'arrow-forward',
  'arrow.up': 'arrow-up',
  'arrow.down': 'arrow-down',
  clock: 'time-outline',
  'clock.fill': 'time',
  'pin.fill': 'pin',
  folder: 'folder-outline',
  'folder.fill': 'folder',
  'folder.badge.plus': 'folder-open-outline',
  'folder.fill.badge.plus': 'folder-open',
  'folder.badge.minus': 'folder-outline',
  'doc.on.doc.fill': 'copy',
  'minus.circle': 'remove-circle-outline',
  'figure.rower': 'fitness-outline',
  'figure.climbing': 'body-outline',
  'figure.flexibility': 'body-outline',
  'arrow.up.forward.circle.fill': 'arrow-up-circle',
  'arrow.left.and.right.circle.fill': 'swap-horizontal',
  'arrow.uturn.backward.circle.fill': 'return-up-back',
  'figure.strengthtraining.traditional': 'barbell-outline',
  'bolt.circle.fill': 'flash',
  'hand.raised.fill': 'hand-left',
  'figure.walk': 'walk',
  'figure.step.training': 'footsteps',
  'figure.highintensity.intervaltraining': 'flame',
  'arrow.right.and.line.vertical.and.arrow.left': 'contract-outline',
  'arrow.left.and.line.vertical.and.arrow.right': 'expand-outline',
  'arrow.up.left.and.arrow.down.right': 'expand-outline',
  'arrow.down.right.and.arrow.up.left': 'contract-outline',
  'shoeprints.fill': 'footsteps',
  'arrow.triangle.2.circlepath': 'sync',
  'heart.fill': 'heart',
  'figure.mixed.cardio': 'pulse',
  minus: 'remove',
  'questionmark.circle': 'help-circle-outline',
  'questionmark.circle.fill': 'help-circle',
  'plus.circle.fill': 'add-circle',
  trash: 'trash-outline',
  'trash.fill': 'trash',
  checkmark: 'checkmark',
  'keyboard.chevron.compact.down': 'chevron-down',
  link: 'link-outline',
  'note.text': 'document-text-outline',
  'square.and.arrow.up': 'share-outline',
  photo: 'image-outline',
  camera: 'camera-outline',
  ruler: 'resize-outline',
  scalemass: 'scale-outline',
  'rectangle.split.2x1': 'albums-outline',
  'rectangle.split.1x2': 'albums-outline',
  safari: 'compass-outline',
  'safari.fill': 'compass',
  pencil: 'pencil-outline',
  'lock.fill': 'lock-closed',
  'building.2': 'business-outline',
  mappin: 'location-outline',
  'camera.fill': 'camera',
  'photo.on.rectangle': 'images-outline',
  'person.2.fill': 'people',
  globe: 'globe-outline',
  'person.crop.circle.fill': 'person-circle',
  'rectangle.stack': 'layers-outline',
  bolt: 'flash-outline',
  'bubble.left': 'chatbubble-outline',
  bookmark: 'bookmark-outline',
  'bookmark.fill': 'bookmark',
  'arrow.up.circle.fill': 'arrow-up-circle',
  'mappin.and.ellipse': 'location-outline',
  'square.and.arrow.down': 'download-outline',
  flag: 'flag-outline',
  'eye.slash': 'eye-off-outline',
  'text.bubble': 'chatbox-outline',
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
