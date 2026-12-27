import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface CollapsibleAnalysisCardProps {
  readonly title: string;
  readonly subtitle?: string | null;
  readonly titleAccessory?: ReactNode;
  readonly hapticsEnabled: boolean;
  readonly defaultExpanded?: boolean;
  readonly expanded?: boolean;
  readonly onToggleExpanded?: (nextExpanded: boolean) => void;
  readonly children: ReactNode;
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

export function CollapsibleAnalysisCard({
  title,
  subtitle,
  titleAccessory,
  hapticsEnabled,
  defaultExpanded = false,
  expanded: controlledExpanded,
  onToggleExpanded,
  children,
}: CollapsibleAnalysisCardProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);

  const isControlled = controlledExpanded !== undefined;
  const isExpanded = isControlled ? controlledExpanded : internalExpanded;

  const chevronRotation = useSharedValue(isExpanded ? 90 : 0);

  useEffect(() => {
    const targetDeg = isExpanded ? 90 : 0;
    if (reduceMotion) {
      chevronRotation.value = targetDeg;
    } else {
      chevronRotation.value = withTiming(targetDeg, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [isExpanded, reduceMotion, chevronRotation]);

  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRotation.value}deg` }],
  }));

  const handleToggle = () => {
    const nextExpanded = !isExpanded;
    triggerSelectionHaptic(hapticsEnabled);

    if (!reduceMotion && Platform.OS !== 'web') {
      LayoutAnimation.configureNext({
        duration: 220,
        create: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.opacity,
        },
        update: {
          type: LayoutAnimation.Types.easeInEaseOut,
        },
      });
    }

    if (!isControlled) {
      setInternalExpanded(nextExpanded);
    }
    onToggleExpanded?.(nextExpanded);
  };

  return (
    <SurfaceCard padded={false}>
      {titleAccessory ? (
        <View style={styles.headerPressable}>
          <View style={styles.headerTextBlock}>
            <View style={styles.titleAccessoryRow}>
              <Pressable
                onPress={handleToggle}
                accessibilityRole="button"
                accessibilityState={{ expanded: isExpanded }}
                accessibilityLabel={`${title}${subtitle ? `, ${subtitle}` : ''}. Tocca per ${isExpanded ? 'ridurre' : 'espandere'}`}
                style={({ pressed }) => [
                  styles.titleTextPressable,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[typography.h2, { color: theme.text.primary }]}
                >
                  {title}
                </Text>
              </Pressable>

              <View style={styles.titleAccessoryWrap}>{titleAccessory}</View>

              <Pressable
                onPress={handleToggle}
                accessible={false}
                style={styles.titleFillerPressable}
              />
            </View>

            {subtitle ? (
              <Pressable
                onPress={handleToggle}
                accessible={false}
                style={({ pressed }) => [{ opacity: pressed ? 0.72 : 1 }]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.subtitleText,
                    { color: theme.text.secondary },
                  ]}
                >
                  {subtitle}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={handleToggle}
            accessible={false}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
            style={({ pressed }) => [
              styles.chevronWrap,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <Animated.View style={chevronAnimatedStyle}>
              <AppSymbol
                name="chevron.right"
                size={14}
                color={isExpanded ? theme.brand.primary : theme.text.secondary}
                weight="semibold"
              />
            </Animated.View>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={handleToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          accessibilityLabel={`${title}${subtitle ? `, ${subtitle}` : ''}. Tocca per ${isExpanded ? 'ridurre' : 'espandere'}`}
          style={({ pressed }) => [
            styles.headerPressable,
            { opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={styles.headerTextBlock}>
            <Text
              numberOfLines={1}
              style={[typography.h2, { color: theme.text.primary }]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.subtitleText,
                  { color: theme.text.secondary },
                ]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>

          <Animated.View style={[styles.chevronWrap, chevronAnimatedStyle]}>
            <AppSymbol
              name="chevron.right"
              size={14}
              color={isExpanded ? theme.brand.primary : theme.text.secondary}
              weight="semibold"
            />
          </Animated.View>
        </Pressable>
      )}

      {isExpanded ? (
        <View
          style={[
            styles.bodyContainer,
            {
              borderTopColor: theme.surface.divider,
              borderTopWidth: theme.surface.borderWidth,
            },
          ]}
        >
          {children}
        </View>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerPressable: {
    minHeight: touchTargets.sessionControl + 8,
    paddingHorizontal: layoutMetrics.cardPadding,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleAccessoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  titleTextPressable: {
    flexShrink: 1,
  },
  titleAccessoryWrap: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleFillerPressable: {
    flex: 1,
    alignSelf: 'stretch',
  },
  subtitleText: {
    fontVariant: ['tabular-nums'],
  },
  chevronWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyContainer: {
    paddingHorizontal: layoutMetrics.cardPadding,
    paddingTop: spacing.md,
    paddingBottom: layoutMetrics.cardPadding,
  },
});
