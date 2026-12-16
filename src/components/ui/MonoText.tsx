import { StyleSheet, Text, type TextProps } from 'react-native';

import { useAppTheme } from '@/store/themeStore';
import { typography, type TypographyVariant } from '@/theme/tokens';

export interface MonoTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: string;
}

export function MonoText({
  variant = 'body',
  color,
  style,
  children,
  ...rest
}: MonoTextProps) {
  const { theme } = useAppTheme();

  return (
    <Text
      {...rest}
      style={[
        typography[variant],
        { color: color ?? theme.text.primary },
        style,
        styles.tabular,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  tabular: {
    fontVariant: ['tabular-nums'],
  },
});
