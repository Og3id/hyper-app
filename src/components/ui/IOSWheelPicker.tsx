import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { useAppTheme } from '@/store/themeStore';
import { spacing, typography } from '@/theme/tokens';

export const WHEEL_ITEM_HEIGHT = 44;
export const WHEEL_VISIBLE_ROWS = 5;
export const WHEEL_HEIGHT = WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ROWS; // 220
const WHEEL_VERTICAL_PADDING = WHEEL_ITEM_HEIGHT * 2; // 88

function toTransparentHexColor(color: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) {
    return 'transparent';
  }
  const hex = match[1];
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, 0)`;
}

export interface WheelPickerOption<T extends string | number = string> {
  readonly value: T;
  readonly label: string;
  readonly sfSymbol?: SFSymbol;
}

export interface IOSWheelPickerProps<T extends string | number = string> {
  options: readonly WheelPickerOption<T>[];
  selectedValue: T;
  onValueChange: (value: T) => void;
  mono?: boolean;
  fadeBaseColor?: string;
}

interface WheelRowProps {
  index: number;
  label: string;
  sfSymbol?: SFSymbol;
  isSelected: boolean;
  mono: boolean;
  scrollY: SharedValue<number>;
  primaryColor: string;
  secondaryColor: string;
  onPress: (index: number) => void;
}

function WheelRow({
  index,
  label,
  sfSymbol,
  isSelected,
  mono,
  scrollY,
  primaryColor,
  secondaryColor,
  onPress,
}: WheelRowProps) {
  const animatedRowStyle = useAnimatedStyle(() => {
    const distance = Math.abs(scrollY.value / WHEEL_ITEM_HEIGHT - index);
    const clamped = Math.min(distance, 2.2);
    const opacity = interpolate(
      clamped,
      [0, 1, 2],
      [1, 0.78, 0.46],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(
      clamped,
      [0, 1, 2],
      [1, 0.94, 0.87],
      Extrapolation.CLAMP,
    );

    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const textColor = isSelected ? primaryColor : secondaryColor;

  return (
    <Pressable
      onPress={() => onPress(index)}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={label}
      style={styles.rowPressable}
    >
      <Animated.View style={[styles.rowContent, animatedRowStyle]}>
        {sfSymbol ? (
          <AppSymbol
            name={sfSymbol}
            size={17}
            color={textColor}
            weight={isSelected ? 'semibold' : 'regular'}
          />
        ) : null}

        {mono ? (
          <MonoText
            variant="h2"
            color={textColor}
            numberOfLines={1}
            style={isSelected ? styles.selectedText : styles.unselectedText}
          >
            {label}
          </MonoText>
        ) : (
          <Text
            numberOfLines={1}
            style={[
              typography.h2,
              isSelected ? styles.selectedText : styles.unselectedText,
              { color: textColor },
            ]}
          >
            {label}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

function triggerSelectionHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

export function IOSWheelPicker<T extends string | number = string>({
  options,
  selectedValue,
  onValueChange,
  mono = false,
  fadeBaseColor,
}: IOSWheelPickerProps<T>) {
  const { theme } = useAppTheme();

  const resolvedIndex = Math.max(
    0,
    options.findIndex((item) => item.value === selectedValue),
  );

  const listRef = useRef<FlatList<WheelPickerOption<T>>>(null);
  const lastHapticIndexRef = useRef<number>(resolvedIndex);
  const isScrollingRef = useRef(false);

  const [activeIndex, setActiveIndex] = useState(resolvedIndex);
  const scrollY = useSharedValue(resolvedIndex * WHEEL_ITEM_HEIGHT);

  useEffect(() => {
    if (isScrollingRef.current) {
      return;
    }
    if (resolvedIndex !== lastHapticIndexRef.current) {
      lastHapticIndexRef.current = resolvedIndex;
      setActiveIndex(resolvedIndex);
      scrollY.value = resolvedIndex * WHEEL_ITEM_HEIGHT;
      listRef.current?.scrollToOffset({
        offset: resolvedIndex * WHEEL_ITEM_HEIGHT,
        animated: false,
      });
    }
  }, [resolvedIndex, scrollY]);

  const clampIndex = (rawOffsetY: number): number => {
    const index = Math.round(rawOffsetY / WHEEL_ITEM_HEIGHT);
    return Math.max(0, Math.min(options.length - 1, index));
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    scrollY.value = offsetY;

    const nextIndex = clampIndex(offsetY);
    if (nextIndex !== lastHapticIndexRef.current) {
      lastHapticIndexRef.current = nextIndex;
      setActiveIndex(nextIndex);
      triggerSelectionHaptic();
      const nextOption = options[nextIndex];
      if (nextOption && nextOption.value !== selectedValue) {
        onValueChange(nextOption.value);
      }
    }
  };

  const commitOffset = (offsetY: number) => {
    isScrollingRef.current = false;
    const nextIndex = clampIndex(offsetY);
    if (nextIndex !== lastHapticIndexRef.current) {
      lastHapticIndexRef.current = nextIndex;
      triggerSelectionHaptic();
    }
    setActiveIndex(nextIndex);
    const nextOption = options[nextIndex];
    if (nextOption && nextOption.value !== selectedValue) {
      onValueChange(nextOption.value);
    }
  };

  const handleScrollBeginDrag = () => {
    isScrollingRef.current = true;
  };

  const handleScrollEndDrag = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    const velocityY = event.nativeEvent.velocity?.y ?? 0;
    if (Math.abs(velocityY) < 0.05) {
      commitOffset(event.nativeEvent.contentOffset.y);
    }
  };

  const handleMomentumScrollEnd = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    commitOffset(event.nativeEvent.contentOffset.y);
  };

  const handlePressRow = (index: number) => {
    if (index < 0 || index >= options.length) {
      return;
    }
    isScrollingRef.current = false;
    if (index !== lastHapticIndexRef.current) {
      lastHapticIndexRef.current = index;
      triggerSelectionHaptic();
    }
    setActiveIndex(index);
    listRef.current?.scrollToOffset({
      offset: index * WHEEL_ITEM_HEIGHT,
      animated: true,
    });
    const option = options[index];
    if (option && option.value !== selectedValue) {
      onValueChange(option.value);
    }
  };

  const maskColor = fadeBaseColor ?? theme.overlay.sheetSurface;
  const maskTransparent = toTransparentHexColor(maskColor);
  const wheelPrimaryColor = theme.text.primary;
  const wheelSecondaryColor = theme.text.secondary;
  const highlightBg = theme.surface.cardSubtle;
  const highlightBorder = theme.surface.borderHighlight;

  return (
    <View style={styles.container}>
      {/* Center selection highlight band */}
      <View
        pointerEvents="none"
        style={[
          styles.selectionBand,
          {
            backgroundColor: highlightBg,
            borderColor: highlightBorder,
          },
        ]}
      />

      <FlatList
        ref={listRef}
        data={options}
        keyExtractor={(item) => String(item.value)}
        initialScrollIndex={resolvedIndex}
        getItemLayout={(_, index) => ({
          length: WHEEL_ITEM_HEIGHT,
          offset: WHEEL_ITEM_HEIGHT * index,
          index,
        })}
        snapToInterval={WHEEL_ITEM_HEIGHT}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        bounces
        nestedScrollEnabled
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        contentContainerStyle={styles.listContent}
        renderItem={({ item, index }) => (
          <WheelRow
            index={index}
            label={item.label}
            sfSymbol={item.sfSymbol}
            isSelected={index === activeIndex}
            mono={mono}
            scrollY={scrollY}
            primaryColor={wheelPrimaryColor}
            secondaryColor={wheelSecondaryColor}
            onPress={handlePressRow}
          />
        )}
      />

      {/* Top drum depth gradient */}
      <LinearGradient
        pointerEvents="none"
        colors={[maskColor, maskTransparent]}
        locations={[0, 0.85]}
        style={[styles.fadeMask, styles.topMask]}
      />

      {/* Bottom drum depth gradient */}
      <LinearGradient
        pointerEvents="none"
        colors={[maskTransparent, maskColor]}
        locations={[0.15, 1]}
        style={[styles.fadeMask, styles.bottomMask]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: WHEEL_HEIGHT,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  listContent: {
    paddingVertical: WHEEL_VERTICAL_PADDING,
  },
  selectionBand: {
    position: 'absolute',
    top: WHEEL_VERTICAL_PADDING,
    left: spacing.md,
    right: spacing.md,
    height: WHEEL_ITEM_HEIGHT,
    borderRadius: 12,
    borderWidth: 0.5,
  },
  rowPressable: {
    height: WHEEL_ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  rowContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  selectedText: {
    fontWeight: '600',
  },
  unselectedText: {
    fontWeight: '400',
  },
  fadeMask: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: WHEEL_ITEM_HEIGHT * 1.4,
  },
  topMask: {
    top: 0,
  },
  bottomMask: {
    bottom: 0,
  },
});
