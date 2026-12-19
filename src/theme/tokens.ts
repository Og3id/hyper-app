export type ThemeMode = 'obsidian' | 'highContrast';

export type AmbientState = 'idle' | 'resting' | 'prUnlocked';

export type SetType = 'N' | 'W' | 'D' | 'F' | 'M';

export interface SetBadgeColors {
  readonly text: string;
  readonly bg: string;
}

export type SemanticTone =
  | 'neutral'
  | 'primary'
  | 'rest'
  | 'success'
  | 'warning'
  | 'pr'
  | 'danger';

export interface ThemeTokens {
  readonly mode: ThemeMode;
  readonly isDark: boolean;
  readonly bg: {
    readonly canvas: string;
    readonly elevated: string;
  };
  readonly surface: {
    readonly card: string;
    readonly cardSubtle: string;
    readonly border: string;
    readonly borderHighlight: string;
    readonly divider: string;
    readonly borderWidth: number;
  };
  readonly glass: {
    readonly fallbackSurface: string;
    readonly border: string;
    readonly blurIntensity: number;
    readonly tintColor: string | undefined;
    readonly semanticTints: Record<SemanticTone, string | undefined>;
  };
  readonly overlay: {
    readonly scrim: string;
    readonly scrimStrong: string;
    readonly sheetSurface: string;
    readonly sheetBorder: string;
  };
  readonly button: {
    readonly primaryBg: string;
    readonly primaryText: string;
    readonly secondaryBg: string;
    readonly secondaryText: string;
    readonly secondaryBorder: string;
  };
  readonly text: {
    readonly primary: string;
    readonly secondary: string;
    readonly muted: string;
  };
  readonly accent: {
    readonly positive: string;
    readonly positiveSoft: string;
    readonly rest: string;
    readonly restSoft: string;
    readonly pr: string;
    readonly prSoft: string;
    readonly warning: string;
    readonly warningSoft: string;
    readonly danger: string;
    readonly dangerSoft: string;
  };
  readonly ambient: {
    readonly opacityByState: Record<AmbientState, number>;
    readonly colors: Record<AmbientState, readonly [string, string]>;
  };
  readonly setBadges: Record<SetType, SetBadgeColors>;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  badge: 8,
  input: 12,
  cardCompact: 18,
  card: 24,
  cardLarge: 28,
  miniBar: 28,
  button: 999,
  pill: 999,
} as const;

export const continuousCurve = {
  borderCurve: 'continuous' as const,
};

export function squircle(borderRadius: number) {
  return {
    borderRadius,
    borderCurve: 'continuous' as const,
  };
}

export const touchTargets = {
  min: 44,
  sessionControl: 48,
} as const;

export const borderWidths = {
  surface: 1,
  glass: 1,
  sheet: 1,
} as const;

export const typography = {
  displayTimer: {
    fontSize: 32,
    lineHeight: 36,
    fontWeight: '700' as const,
    letterSpacing: -0.6,
  },
  // Livello 1: Titoli schermata & Card esercizio
  h1: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700' as const,
    letterSpacing: -0.6,
  },
  cardTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '700' as const,
    letterSpacing: -0.35,
  },
  // Livello 2: Header controllo, etichette sezione, titoli sedute
  h2: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600' as const,
    letterSpacing: -0.25,
  },
  sectionLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700' as const,
    letterSpacing: 0.45,
  },
  // Livello 3: Righe serie, input numerici, controlli secondari
  body: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500' as const,
    letterSpacing: -0.1,
  },
  caption: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500' as const,
  },
  // Livello 4: Micro-riga Prec:, sottotitoli, unità
  micro: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600' as const,
    letterSpacing: 0.35,
  },
  microSubtle: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500' as const,
    letterSpacing: 0,
  },
} as const;

export type TypographyVariant = keyof typeof typography;

export const obsidianTheme: ThemeTokens = {
  mode: 'obsidian',
  isDark: true,
  bg: {
    canvas: '#000000',
    elevated: '#121214',
  },
  surface: {
    card: '#121214',
    cardSubtle: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(255, 255, 255, 0.09)',
    borderHighlight: 'rgba(255, 255, 255, 0.16)',
    divider: 'rgba(255, 255, 255, 0.08)',
    borderWidth: borderWidths.surface,
  },
  glass: {
    fallbackSurface: 'rgba(26, 26, 30, 0.86)',
    border: 'rgba(255, 255, 255, 0.14)',
    blurIntensity: 48,
    tintColor: undefined,
    semanticTints: {
      neutral: undefined,
      primary: 'rgba(255, 255, 255, 0.22)',
      rest: 'rgba(45, 212, 191, 0.22)',
      success: 'rgba(74, 222, 128, 0.22)',
      warning: 'rgba(251, 146, 60, 0.26)',
      pr: 'rgba(245, 183, 59, 0.24)',
      danger: 'rgba(255, 69, 58, 0.24)',
    },
  },
  overlay: {
    scrim: 'rgba(0, 0, 0, 0.90)',
    scrimStrong: 'rgba(0, 0, 0, 0.92)',
    sheetSurface: '#121214',
    sheetBorder: 'rgba(255, 255, 255, 0.16)',
  },
  button: {
    primaryBg: '#FFFFFF',
    primaryText: '#000000',
    secondaryBg: 'rgba(255, 255, 255, 0.10)',
    secondaryText: '#FFFFFF',
    secondaryBorder: 'rgba(255, 255, 255, 0.12)',
  },
  text: {
    primary: '#FFFFFF',
    secondary: '#9A9AA3',
    muted: '#63636B',
  },
  accent: {
    positive: '#4ADE80',
    positiveSoft: 'rgba(74, 222, 128, 0.14)',
    rest: '#2DD4BF',
    restSoft: 'rgba(45, 212, 191, 0.16)',
    pr: '#F5B73B',
    prSoft: 'rgba(245, 183, 59, 0.16)',
    warning: '#FB923C',
    warningSoft: 'rgba(251, 146, 60, 0.16)',
    danger: '#FF453A',
    dangerSoft: 'rgba(255, 69, 58, 0.16)',
  },
  ambient: {
    opacityByState: {
      idle: 0.07,
      resting: 0.14,
      prUnlocked: 0.16,
    },
    colors: {
      idle: ['#3A3A44', '#000000'],
      resting: ['#22C55E', '#052E16'],
      prUnlocked: ['#F59E0B', '#451A03'],
    },
  },
  setBadges: {
    N: { text: '#9A9AA3', bg: 'rgba(255, 255, 255, 0.07)' },
    W: { text: '#FB923C', bg: 'rgba(251, 146, 60, 0.16)' },
    D: { text: '#C4B5FD', bg: 'rgba(196, 181, 253, 0.16)' },
    F: { text: '#FF453A', bg: 'rgba(255, 69, 58, 0.16)' },
    M: { text: '#4ADE80', bg: 'rgba(74, 222, 128, 0.16)' },
  },
};

export const highContrastTheme: ThemeTokens = {
  mode: 'highContrast',
  isDark: false,
  bg: {
    canvas: '#FFFFFF',
    elevated: '#F4F5F7',
  },
  surface: {
    card: '#F4F5F7',
    cardSubtle: '#E8EBEF',
    border: '#CBD5E1',
    borderHighlight: '#94A3B8',
    divider: '#CBD5E1',
    borderWidth: borderWidths.surface,
  },
  glass: {
    fallbackSurface: '#FFFFFF',
    border: '#CBD5E1',
    blurIntensity: 0,
    tintColor: '#FFFFFF',
    semanticTints: {
      neutral: '#FFFFFF',
      primary: '#09090B',
      rest: '#CCFBF1',
      success: '#DCFCE7',
      warning: '#FFEDD5',
      pr: '#FEF3C7',
      danger: '#FEE2E2',
    },
  },
  overlay: {
    scrim: 'rgba(9, 9, 11, 0.88)',
    scrimStrong: 'rgba(9, 9, 11, 0.90)',
    sheetSurface: '#FFFFFF',
    sheetBorder: '#CBD5E1',
  },
  button: {
    primaryBg: '#09090B',
    primaryText: '#FFFFFF',
    secondaryBg: '#E2E8F0',
    secondaryText: '#09090B',
    secondaryBorder: '#CBD5E1',
  },
  text: {
    primary: '#09090B',
    secondary: '#334155',
    muted: '#64748B',
  },
  accent: {
    positive: '#15803D',
    positiveSoft: 'rgba(21, 128, 61, 0.12)',
    rest: '#0F766E',
    restSoft: 'rgba(15, 118, 110, 0.12)',
    pr: '#B45309',
    prSoft: 'rgba(180, 83, 9, 0.14)',
    warning: '#C2410C',
    warningSoft: 'rgba(194, 65, 12, 0.14)',
    danger: '#B91C1C',
    dangerSoft: 'rgba(185, 28, 28, 0.12)',
  },
  ambient: {
    opacityByState: {
      idle: 0.03,
      resting: 0.07,
      prUnlocked: 0.08,
    },
    colors: {
      idle: ['#94A3B8', '#FFFFFF'],
      resting: ['#0F766E', '#E2E8F0'],
      prUnlocked: ['#B45309', '#FEF3C7'],
    },
  },
  setBadges: {
    N: { text: '#334155', bg: '#E2E8F0' },
    W: { text: '#C2410C', bg: 'rgba(194, 65, 12, 0.14)' },
    D: { text: '#6D28D9', bg: 'rgba(109, 40, 217, 0.14)' },
    F: { text: '#B91C1C', bg: 'rgba(185, 28, 28, 0.14)' },
    M: { text: '#15803D', bg: 'rgba(21, 128, 61, 0.14)' },
  },
};

export const themes: Record<ThemeMode, ThemeTokens> = {
  obsidian: obsidianTheme,
  highContrast: highContrastTheme,
};

export const layoutMetrics = {
  screenPaddingHorizontal: spacing.lg,
  cardPadding: spacing.lg,
  nativeTabBarClearance: 96,
  accessoryClearance: 72,
  pillHeight: 56,
  miniBarCircleSize: 44,
  miniBarPadding: 6,
  miniBarRadius: 28,
} as const;
