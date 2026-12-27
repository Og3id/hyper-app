export type ThemeMode = 'obsidian' | 'cobalt' | 'highContrast';

export type ThemeId = ThemeMode;

export const THEME_MODES: readonly ThemeMode[] = [
  'obsidian',
  'cobalt',
  'highContrast',
] as const;

export function normalizeThemeMode(raw: unknown): ThemeMode {
  if (raw === 'cobalt') {
    return 'cobalt';
  }
  if (raw === 'highContrast') {
    return 'highContrast';
  }
  return 'obsidian';
}

export function isDarkThemeMode(mode: ThemeMode): boolean {
  return mode !== 'highContrast';
}

export type AmbientState = 'idle' | 'resting' | 'prUnlocked';

export type SetType = 'N' | 'W' | 'D' | 'F' | 'M';

export interface SetBadgeColors {
  readonly text: string;
  readonly bg: string;
}

export interface SideBadgeColors {
  readonly text: string;
  readonly border: string;
  readonly bgLeft: string;
  readonly bgRight: string;
}

export interface MuscleVolumeZoneColorTokens {
  readonly fill: string;
  readonly gradientCenter: string;
  readonly gradientEdge: string;
  readonly swatch: string;
  readonly badgeBg: string;
  readonly badgeText: string;
  readonly metricText: string;
  readonly border: string;
}

export interface MuscleVolumeTokens {
  readonly none: MuscleVolumeZoneColorTokens;
  readonly belowMev: MuscleVolumeZoneColorTokens;
  readonly productive: MuscleVolumeZoneColorTokens;
  readonly aboveMav: MuscleVolumeZoneColorTokens;
}

export interface ChartTokens {
  readonly primary: string;
  readonly areaStart: string;
  readonly areaEnd: string;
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
    readonly keyboardAccessorySurface: string;
    readonly keyboardAccessoryBorder: string;
  };
  readonly button: {
    readonly primaryBg: string;
    readonly primaryPressedBg: string;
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
  readonly brand: {
    readonly primary: string;
    readonly onPrimary: string;
    readonly pressed: string;
    readonly accentText: string;
    readonly soft: string;
    readonly softSurfaceOpaque: string;
    readonly border: string;
  };
  readonly chart: ChartTokens;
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
  readonly sideBadges: SideBadgeColors;
  readonly muscleVolume: MuscleVolumeTokens;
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
    elevated: '#111113',
  },
  surface: {
    card: '#111113',
    cardSubtle: '#1C1C1F',
    border: 'rgba(255, 255, 255, 0.10)',
    borderHighlight: 'rgba(255, 255, 255, 0.18)',
    divider: 'rgba(255, 255, 255, 0.10)',
    borderWidth: borderWidths.surface,
  },
  glass: {
    fallbackSurface: 'rgba(26, 26, 30, 0.88)',
    border: 'rgba(255, 255, 255, 0.14)',
    blurIntensity: 48,
    tintColor: undefined,
    semanticTints: {
      neutral: undefined,
      primary: 'rgba(124, 92, 255, 0.16)',
      rest: 'rgba(48, 209, 88, 0.20)',
      success: 'rgba(48, 209, 88, 0.20)',
      warning: 'rgba(255, 159, 10, 0.24)',
      pr: 'rgba(255, 214, 10, 0.22)',
      danger: 'rgba(255, 69, 58, 0.22)',
    },
  },
  overlay: {
    scrim: 'rgba(0, 0, 0, 0.90)',
    scrimStrong: 'rgba(0, 0, 0, 0.92)',
    sheetSurface: '#121214',
    sheetBorder: 'rgba(255, 255, 255, 0.18)',
    keyboardAccessorySurface: '#262629',
    keyboardAccessoryBorder: 'rgba(255, 255, 255, 0.16)',
  },
  button: {
    primaryBg: '#7C5CFF',
    primaryPressedBg: '#6A48F5',
    primaryText: '#FFFFFF',
    secondaryBg: 'rgba(255, 255, 255, 0.10)',
    secondaryText: '#FFFFFF',
    secondaryBorder: 'rgba(255, 255, 255, 0.12)',
  },
  text: {
    primary: '#FFFFFF',
    secondary: '#A1A1AA',
    muted: '#71717A',
  },
  brand: {
    primary: '#7C5CFF',
    onPrimary: '#FFFFFF',
    pressed: '#6A48F5',
    accentText: '#9B84FF',
    soft: 'rgba(124, 92, 255, 0.16)',
    softSurfaceOpaque: '#231E3A',
    border: 'rgba(124, 92, 255, 0.48)',
  },
  chart: {
    primary: '#22D3EE',
    areaStart: 'rgba(34, 211, 238, 0.24)',
    areaEnd: 'rgba(34, 211, 238, 0.0)',
  },
  accent: {
    positive: '#30D158',
    positiveSoft: 'rgba(48, 209, 88, 0.16)',
    rest: '#30D158',
    restSoft: 'rgba(48, 209, 88, 0.16)',
    pr: '#FFD60A',
    prSoft: 'rgba(255, 214, 10, 0.16)',
    warning: '#FF9F0A',
    warningSoft: 'rgba(255, 159, 10, 0.16)',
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
      resting: ['#30D158', '#052E16'],
      prUnlocked: ['#FFD60A', '#451A03'],
    },
  },
  setBadges: {
    N: { text: '#A1A1AA', bg: '#1C1C1F' },
    W: { text: '#FF9F0A', bg: 'rgba(255, 159, 10, 0.16)' },
    D: { text: '#9B84FF', bg: 'rgba(124, 92, 255, 0.16)' },
    F: { text: '#FF453A', bg: 'rgba(255, 69, 58, 0.16)' },
    M: { text: '#30D158', bg: 'rgba(48, 209, 88, 0.16)' },
  },
  sideBadges: {
    text: '#A1A1AA',
    border: 'rgba(255, 255, 255, 0.10)',
    bgLeft: '#1C1C1F',
    bgRight: '#0E0E11',
  },
  muscleVolume: {
    none: {
      fill: 'transparent',
      gradientCenter: 'transparent',
      gradientEdge: 'transparent',
      swatch: '#1C1C1F',
      badgeBg: '#1C1C1F',
      badgeText: '#71717A',
      metricText: '#71717A',
      border: 'rgba(255, 255, 255, 0.18)',
    },
    belowMev: {
      fill: '#B8A6FF',
      gradientCenter: '#D4C8FF',
      gradientEdge: '#9E88FA',
      swatch: '#B8A6FF',
      badgeBg: 'rgba(184, 166, 255, 0.16)',
      badgeText: '#B8A6FF',
      metricText: '#B8A6FF',
      border: 'rgba(184, 166, 255, 0.45)',
    },
    productive: {
      fill: '#7C5CFF',
      gradientCenter: '#9E85FF',
      gradientEdge: '#6240EB',
      swatch: '#7C5CFF',
      badgeBg: 'rgba(124, 92, 255, 0.16)',
      badgeText: '#9B84FF',
      metricText: '#9B84FF',
      border: 'rgba(124, 92, 255, 0.48)',
    },
    aboveMav: {
      fill: '#4328C8',
      gradientCenter: '#5B3EE0',
      gradientEdge: '#331BA8',
      swatch: '#4328C8',
      badgeBg: '#4328C8',
      badgeText: '#FFFFFF',
      metricText: '#FFFFFF',
      border: 'rgba(184, 166, 255, 0.62)',
    },
  },
};

export const highContrastTheme: ThemeTokens = {
  mode: 'highContrast',
  isDark: false,
  bg: {
    canvas: '#FFFFFF',
    elevated: '#F4F4F6',
  },
  surface: {
    card: '#F4F4F6',
    cardSubtle: '#EAEAEE',
    border: 'rgba(0, 0, 0, 0.10)',
    borderHighlight: 'rgba(0, 0, 0, 0.18)',
    divider: 'rgba(0, 0, 0, 0.10)',
    borderWidth: borderWidths.surface,
  },
  glass: {
    fallbackSurface: 'rgba(244, 245, 248, 0.86)',
    border: 'rgba(9, 9, 11, 0.12)',
    blurIntensity: 48,
    tintColor: 'rgba(242, 244, 248, 0.22)',
    semanticTints: {
      neutral: 'rgba(242, 244, 248, 0.22)',
      primary: 'rgba(91, 61, 245, 0.12)',
      rest: 'rgba(21, 128, 61, 0.16)',
      success: 'rgba(21, 128, 61, 0.16)',
      warning: 'rgba(234, 88, 12, 0.18)',
      pr: 'rgba(180, 83, 9, 0.16)',
      danger: 'rgba(220, 38, 38, 0.16)',
    },
  },
  overlay: {
    scrim: 'rgba(9, 9, 11, 0.88)',
    scrimStrong: 'rgba(9, 9, 11, 0.90)',
    sheetSurface: '#FAFAFC',
    sheetBorder: 'rgba(0, 0, 0, 0.16)',
    keyboardAccessorySurface: '#F2F2F7',
    keyboardAccessoryBorder: 'rgba(0, 0, 0, 0.14)',
  },
  button: {
    primaryBg: '#5B3DF5',
    primaryPressedBg: '#4A2CE0',
    primaryText: '#FFFFFF',
    secondaryBg: '#EAEAEE',
    secondaryText: '#09090B',
    secondaryBorder: 'rgba(0, 0, 0, 0.14)',
  },
  text: {
    primary: '#09090B',
    secondary: '#52525B',
    muted: '#71717A',
  },
  brand: {
    primary: '#5B3DF5',
    onPrimary: '#FFFFFF',
    pressed: '#4A2CE0',
    accentText: '#5B3DF5',
    soft: 'rgba(91, 61, 245, 0.10)',
    softSurfaceOpaque: '#EAE7FB',
    border: 'rgba(91, 61, 245, 0.42)',
  },
  chart: {
    primary: '#0284C7',
    areaStart: 'rgba(2, 132, 199, 0.18)',
    areaEnd: 'rgba(2, 132, 199, 0.0)',
  },
  accent: {
    positive: '#15803D',
    positiveSoft: 'rgba(21, 128, 61, 0.12)',
    rest: '#15803D',
    restSoft: 'rgba(21, 128, 61, 0.12)',
    pr: '#B45309',
    prSoft: 'rgba(180, 83, 9, 0.12)',
    warning: '#EA580C',
    warningSoft: 'rgba(234, 88, 12, 0.12)',
    danger: '#DC2626',
    dangerSoft: 'rgba(220, 38, 38, 0.12)',
  },
  ambient: {
    opacityByState: {
      idle: 0.03,
      resting: 0.07,
      prUnlocked: 0.08,
    },
    colors: {
      idle: ['#A1A1AA', '#FFFFFF'],
      resting: ['#15803D', '#DCFCE7'],
      prUnlocked: ['#B45309', '#FEF3C7'],
    },
  },
  setBadges: {
    N: { text: '#52525B', bg: '#EAEAEE' },
    W: { text: '#EA580C', bg: 'rgba(234, 88, 12, 0.12)' },
    D: { text: '#5B3DF5', bg: 'rgba(91, 61, 245, 0.10)' },
    F: { text: '#DC2626', bg: 'rgba(220, 38, 38, 0.12)' },
    M: { text: '#15803D', bg: 'rgba(21, 128, 61, 0.12)' },
  },
  sideBadges: {
    text: '#52525B',
    border: 'rgba(0, 0, 0, 0.10)',
    bgLeft: '#EAEAEE',
    bgRight: '#D8D8DF',
  },
  muscleVolume: {
    none: {
      fill: 'transparent',
      gradientCenter: 'transparent',
      gradientEdge: 'transparent',
      swatch: '#EAEAEE',
      badgeBg: '#EAEAEE',
      badgeText: '#71717A',
      metricText: '#71717A',
      border: 'rgba(0, 0, 0, 0.18)',
    },
    belowMev: {
      fill: '#A594FF',
      gradientCenter: '#C4B8FF',
      gradientEdge: '#8B77F5',
      swatch: '#A594FF',
      badgeBg: 'rgba(165, 148, 255, 0.20)',
      badgeText: '#5B3DF5',
      metricText: '#5B3DF5',
      border: 'rgba(165, 148, 255, 0.55)',
    },
    productive: {
      fill: '#5B3DF5',
      gradientCenter: '#7D63FF',
      gradientEdge: '#4D30E6',
      swatch: '#5B3DF5',
      badgeBg: 'rgba(91, 61, 245, 0.10)',
      badgeText: '#5B3DF5',
      metricText: '#5B3DF5',
      border: 'rgba(91, 61, 245, 0.42)',
    },
    aboveMav: {
      fill: '#3720A8',
      gradientCenter: '#462BC0',
      gradientEdge: '#281585',
      swatch: '#3720A8',
      badgeBg: '#3720A8',
      badgeText: '#FFFFFF',
      metricText: '#3720A8',
      border: 'rgba(55, 32, 168, 0.48)',
    },
  },
};

export const cobaltTheme: ThemeTokens = {
  mode: 'cobalt',
  isDark: true,
  bg: {
    ...obsidianTheme.bg,
  },
  surface: {
    ...obsidianTheme.surface,
  },
  glass: {
    ...obsidianTheme.glass,
    semanticTints: {
      ...obsidianTheme.glass.semanticTints,
      primary: 'rgba(59, 130, 246, 0.16)',
    },
  },
  overlay: {
    ...obsidianTheme.overlay,
  },
  button: {
    ...obsidianTheme.button,
    primaryBg: '#2563EB',
    primaryPressedBg: '#1D4ED8',
    primaryText: '#FFFFFF',
  },
  text: {
    ...obsidianTheme.text,
  },
  brand: {
    primary: '#2563EB',
    onPrimary: '#FFFFFF',
    pressed: '#1D4ED8',
    accentText: '#60A5FA',
    soft: 'rgba(59, 130, 246, 0.16)',
    softSurfaceOpaque: '#182337',
    border: 'rgba(59, 130, 246, 0.48)',
  },
  chart: {
    primary: '#3B82F6',
    areaStart: 'rgba(59, 130, 246, 0.24)',
    areaEnd: 'rgba(59, 130, 246, 0.0)',
  },
  accent: {
    ...obsidianTheme.accent,
  },
  ambient: {
    ...obsidianTheme.ambient,
  },
  setBadges: {
    ...obsidianTheme.setBadges,
    D: { text: '#60A5FA', bg: 'rgba(59, 130, 246, 0.16)' },
  },
  sideBadges: {
    ...obsidianTheme.sideBadges,
  },
  muscleVolume: {
    none: {
      ...obsidianTheme.muscleVolume.none,
    },
    belowMev: {
      fill: '#7DD3FC',
      gradientCenter: '#BAE6FD',
      gradientEdge: '#60A5FA',
      swatch: '#7DD3FC',
      badgeBg: 'rgba(125, 211, 252, 0.16)',
      badgeText: '#7DD3FC',
      metricText: '#7DD3FC',
      border: 'rgba(125, 211, 252, 0.45)',
    },
    productive: {
      fill: '#2563EB',
      gradientCenter: '#3B82F6',
      gradientEdge: '#1D4ED8',
      swatch: '#2563EB',
      badgeBg: 'rgba(59, 130, 246, 0.16)',
      badgeText: '#60A5FA',
      metricText: '#60A5FA',
      border: 'rgba(59, 130, 246, 0.48)',
    },
    aboveMav: {
      fill: '#1E3A8A',
      gradientCenter: '#2548A8',
      gradientEdge: '#172E6E',
      swatch: '#1E3A8A',
      badgeBg: '#1E3A8A',
      badgeText: '#FFFFFF',
      metricText: '#FFFFFF',
      border: 'rgba(125, 211, 252, 0.62)',
    },
  },
};

export const themes: Record<ThemeMode, ThemeTokens> = {
  obsidian: obsidianTheme,
  cobalt: cobaltTheme,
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
