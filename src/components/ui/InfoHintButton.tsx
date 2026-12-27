import * as Haptics from 'expo-haptics';
import { type ReactNode, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface InfoHintPoint {
  readonly icon?: SFSymbol;
  readonly tone?: 'brand' | 'positive' | 'neutral';
  readonly text: ReactNode;
}

export interface InfoHintButtonProps {
  readonly title: string;
  readonly points: readonly InfoHintPoint[];
  readonly headerIcon?: SFSymbol;
  readonly confirmLabel?: string;
  readonly accessibilityLabel?: string;
  readonly size?: number;
  readonly zIndex?: number;
  readonly hapticsEnabled?: boolean;
  readonly onBeforeOpen?: () => void;
  readonly onOpenChange?: (open: boolean) => void;
}

/**
 * Small, discrete SF Symbol `questionmark.circle` hint button (`size={14}`,
 * muted color, zero filled background or border) with generous `hitSlop` for
 * effortless tapping. Opens a concise `RootSheetPortal` `variant="center"`
 * info dialog with thin perimeter borders.
 */
export function InfoHintButton({
  title,
  points,
  headerIcon = 'info.circle',
  confirmLabel = 'Ho capito',
  accessibilityLabel,
  size = 14,
  zIndex = 115,
  hapticsEnabled = true,
  onBeforeOpen,
  onOpenChange,
}: InfoHintButtonProps) {
  const { theme } = useAppTheme();
  const [open, setOpen] = useState(false);

  const handleOpen = () => {
    Keyboard.dismiss();
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onBeforeOpen?.();
    setOpen(true);
    onOpenChange?.(true);
  };

  const handleClose = () => {
    setOpen(false);
    onOpenChange?.(false);
  };

  return (
    <>
      <Pressable
        onPress={handleOpen}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        style={({ pressed }) => [
          styles.triggerButton,
          { opacity: pressed ? 0.55 : 1 },
        ]}
      >
        <AppSymbol
          name="questionmark.circle"
          size={size}
          color={theme.text.muted}
          weight="regular"
        />
      </Pressable>

      <RootSheetPortal
        visible={open}
        variant="center"
        zIndex={zIndex}
        maxWidth={380}
        onRequestClose={handleClose}
        backdropAccessibilityLabel={`Chiudi ${title}`}
      >
        {open ? (
          <View style={styles.dialogBody}>
            <View style={styles.dialogHeader}>
              <View
                style={[
                  styles.dialogIconCircle,
                  { backgroundColor: theme.brand.soft },
                ]}
              >
                <AppSymbol
                  name={headerIcon}
                  size={17}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
              </View>
              <Text
                style={[
                  typography.h2,
                  styles.dialogTitle,
                  { color: theme.text.primary },
                ]}
              >
                {title}
              </Text>
            </View>

            <View style={styles.pointsList}>
              {points.map((point, index) => {
                const iconBg =
                  point.tone === 'positive'
                    ? theme.accent.positiveSoft
                    : point.tone === 'brand'
                      ? theme.brand.soft
                      : theme.surface.cardSubtle;
                const iconColor =
                  point.tone === 'positive'
                    ? theme.accent.positive
                    : point.tone === 'brand'
                      ? theme.brand.accentText
                      : theme.text.primary;

                return (
                  <View key={index} style={styles.pointRow}>
                    <View
                      style={[
                        styles.pointIconWrap,
                        { backgroundColor: iconBg },
                      ]}
                    >
                      <AppSymbol
                        name={point.icon ?? 'checkmark.circle.fill'}
                        size={14}
                        color={iconColor}
                        weight="semibold"
                      />
                    </View>
                    <Text
                      style={[
                        typography.caption,
                        styles.pointText,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {point.text}
                    </Text>
                  </View>
                );
              })}
            </View>

            <Pressable
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              style={({ pressed }) => [
                styles.confirmButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.84 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <Text
                style={[
                  typography.body,
                  styles.confirmButtonText,
                  { color: theme.button.primaryText },
                ]}
              >
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </RootSheetPortal>
    </>
  );
}

const styles = StyleSheet.create({
  triggerButton: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  dialogBody: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md + 2,
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  dialogIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dialogTitle: {
    flex: 1,
  },
  pointsList: {
    gap: spacing.md,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
  },
  pointIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  pointText: {
    flex: 1,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  confirmButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  confirmButtonText: {
    fontWeight: '700',
  },
});
