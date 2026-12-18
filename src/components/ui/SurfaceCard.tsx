import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, layoutMetrics, radii } from '@/theme/tokens';

export interface SurfaceCardProps {
  children: ReactNode;
  tone?: 'default' | 'subtle';
  highlighted?: boolean;
  padded?: boolean;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function SurfaceCard({
  children,
  tone = 'default',
  highlighted = false,
  padded = true,
  radius = radii.card,
  style,
  contentStyle,
}: SurfaceCardProps) {
  const { theme } = useAppTheme();

  const backgroundColor =
    tone === 'subtle' ? theme.surface.cardSubtle : theme.surface.card;
  const borderColor = highlighted
    ? theme.surface.borderHighlight
    : theme.surface.border;

  return (
    <View
      style={[
        styles.container,
        {
          borderRadius: radius,
          borderWidth: theme.surface.borderWidth,
          borderColor,
          backgroundColor,
        },
        style,
      ]}
    >
      <View style={[padded && styles.padded, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    ...continuousCurve,
  },
  padded: {
    padding: layoutMetrics.cardPadding,
  },
});
