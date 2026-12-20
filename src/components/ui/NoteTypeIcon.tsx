import { StyleSheet, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { useAppTheme } from '@/store/themeStore';

export type NoteTypeIconVariant = 'add' | 'pinned' | 'template' | 'session';
export type NoteIconSurfaceTone = 'card' | 'pill' | 'sheet' | 'sheetRow';

export interface NoteTypeIconProps {
  readonly variant: NoteTypeIconVariant;
  readonly size?: number;
  readonly color?: string;
  readonly badgeColor?: string;
  readonly surfaceTone?: NoteIconSurfaceTone;
  readonly cutoutColor?: string;
}

const BADGE_SYMBOL_BY_VARIANT: Readonly<Record<NoteTypeIconVariant, SFSymbol>> =
  {
    add: 'plus',
    pinned: 'pin.fill',
    template: 'folder.fill',
    session: 'clock.fill',
  };

function resolveOpaqueCutoutColor(
  isDark: boolean,
  surfaceTone: NoteIconSurfaceTone,
  cardColor: string,
  sheetColor: string,
): string {
  if (isDark) {
    switch (surfaceTone) {
      case 'pill':
        return '#1D1D20';
      case 'sheet':
        return '#121214';
      case 'sheetRow':
        return '#1C1C1F';
      case 'card':
      default:
        return '#121214';
    }
  }

  switch (surfaceTone) {
    case 'pill':
      return '#EFEFF2';
    case 'sheet':
      return sheetColor;
    case 'sheetRow':
      return '#F1F1F4';
    case 'card':
    default:
      return cardColor;
  }
}

/**
 * Monochrome Apple SF Symbols-style note icon with 4 consistent variants:
 * rounded square note sheet with horizontal lines and a crisp curved bottom-right
 * cutout hosting the scope badge (`+`, pin, folder, clock).
 * Pixel-identical dimensions across `obsidian` and `highContrast`.
 */
export function NoteTypeIcon({
  variant,
  size = 16,
  color,
  badgeColor,
  surfaceTone = 'card',
  cutoutColor,
}: NoteTypeIconProps) {
  const { theme } = useAppTheme();

  const resolvedColor = color ?? theme.text.primary;
  const resolvedBadgeColor = badgeColor ?? resolvedColor;
  const resolvedCutoutColor =
    cutoutColor ??
    resolveOpaqueCutoutColor(
      theme.isDark,
      surfaceTone,
      theme.surface.card,
      theme.overlay.sheetSurface,
    );

  const baseSize = Math.max(10, Math.round(size * 0.88));
  const badgeOuterSize = Math.max(7, Math.round(size * 0.56));
  const badgeInnerSize = Math.max(5, Math.round(size * 0.36));
  const badgeSymbol = BADGE_SYMBOL_BY_VARIANT[variant];

  return (
    <View
      pointerEvents="none"
      style={[styles.root, { width: size, height: size }]}
    >
      <View style={styles.baseSheetWrap}>
        <AppSymbol
          name="note.text"
          size={baseSize}
          color={resolvedColor}
          weight="medium"
        />
      </View>

      <View
        style={[
          styles.badgeCutout,
          {
            width: badgeOuterSize,
            height: badgeOuterSize,
            borderRadius: badgeOuterSize / 2,
            backgroundColor: resolvedCutoutColor,
          },
        ]}
      >
        <AppSymbol
          name={badgeSymbol}
          size={badgeInnerSize}
          color={resolvedBadgeColor}
          weight="bold"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    flexShrink: 0,
  },
  baseSheetWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCutout: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
