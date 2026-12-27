import type { MuscleVolumeTokens, ThemeTokens } from '@/theme/tokens';

export type ColorBlindMode =
  | 'none'
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia';

export const COLOR_BLIND_MODES: readonly ColorBlindMode[] = [
  'none',
  'protanopia',
  'deuteranopia',
  'tritanopia',
] as const;

export function normalizeColorBlindMode(raw: unknown): ColorBlindMode {
  if (raw === 'protanopia') {
    return 'protanopia';
  }
  if (raw === 'deuteranopia') {
    return 'deuteranopia';
  }
  if (raw === 'tritanopia') {
    return 'tritanopia';
  }
  return 'none';
}

export function getColorBlindModeDescription(mode: ColorBlindMode): string {
  switch (mode) {
    case 'protanopia':
      return 'Protanopia · spettro rosso-verde';
    case 'deuteranopia':
      return 'Deuteranopia · spettro verde-rosso';
    case 'tritanopia':
      return 'Tritanopia · spettro blu-giallo';
    case 'none':
      return 'Colori standard';
  }
}

const resolvedThemeCache = new WeakMap<
  ThemeTokens,
  Partial<Record<ColorBlindMode, ThemeTokens>>
>();

function buildProtanopiaMuscleVolume(
  baseTheme: ThemeTokens,
): MuscleVolumeTokens {
  if (baseTheme.isDark) {
    return {
      none: baseTheme.muscleVolume.none,
      belowMev: {
        fill: '#FEF08A',
        gradientCenter: '#FEF9C3',
        gradientEdge: '#FDE047',
        swatch: '#FEF08A',
        badgeBg: 'rgba(254, 240, 138, 0.16)',
        badgeText: '#FEF08A',
        metricText: '#FEF08A',
        border: 'rgba(254, 240, 138, 0.52)',
      },
      productive: {
        fill: '#38BDF8',
        gradientCenter: '#7DD3FC',
        gradientEdge: '#0284C7',
        swatch: '#38BDF8',
        badgeBg: 'rgba(56, 189, 248, 0.16)',
        badgeText: '#7DD3FC',
        metricText: '#7DD3FC',
        border: 'rgba(56, 189, 248, 0.50)',
      },
      aboveMav: {
        fill: '#1E3A8A',
        gradientCenter: '#1D4ED8',
        gradientEdge: '#172554',
        swatch: '#1E3A8A',
        badgeBg: '#1E3A8A',
        badgeText: '#FFFFFF',
        metricText: '#FFFFFF',
        border: 'rgba(125, 211, 252, 0.68)',
      },
    };
  }

  return {
    none: baseTheme.muscleVolume.none,
    belowMev: {
      fill: '#FACC15',
      gradientCenter: '#FEF08A',
      gradientEdge: '#EAB308',
      swatch: '#FACC15',
      badgeBg: 'rgba(234, 179, 8, 0.18)',
      badgeText: '#854D0E',
      metricText: '#854D0E',
      border: 'rgba(202, 138, 4, 0.55)',
    },
    productive: {
      fill: '#0284C7',
      gradientCenter: '#38BDF8',
      gradientEdge: '#0369A1',
      swatch: '#0284C7',
      badgeBg: 'rgba(2, 132, 199, 0.12)',
      badgeText: '#0369A1',
      metricText: '#0369A1',
      border: 'rgba(2, 132, 199, 0.46)',
    },
    aboveMav: {
      fill: '#1E3A8A',
      gradientCenter: '#1D4ED8',
      gradientEdge: '#172554',
      swatch: '#1E3A8A',
      badgeBg: '#1E3A8A',
      badgeText: '#FFFFFF',
      metricText: '#1E3A8A',
      border: 'rgba(30, 58, 138, 0.52)',
    },
  };
}

function buildDeuteranopiaMuscleVolume(
  baseTheme: ThemeTokens,
): MuscleVolumeTokens {
  if (baseTheme.isDark) {
    return {
      none: baseTheme.muscleVolume.none,
      belowMev: {
        fill: '#BAE6FD',
        gradientCenter: '#E0F2FE',
        gradientEdge: '#7DD3FC',
        swatch: '#BAE6FD',
        badgeBg: 'rgba(186, 230, 253, 0.16)',
        badgeText: '#BAE6FD',
        metricText: '#BAE6FD',
        border: 'rgba(186, 230, 253, 0.52)',
      },
      productive: {
        fill: '#2563EB',
        gradientCenter: '#60A5FA',
        gradientEdge: '#1D4ED8',
        swatch: '#2563EB',
        badgeBg: 'rgba(37, 99, 235, 0.18)',
        badgeText: '#60A5FA',
        metricText: '#60A5FA',
        border: 'rgba(96, 165, 250, 0.52)',
      },
      aboveMav: {
        fill: '#172554',
        gradientCenter: '#1E3A8A',
        gradientEdge: '#0F172A',
        swatch: '#172554',
        badgeBg: '#172554',
        badgeText: '#FFFFFF',
        metricText: '#FFFFFF',
        border: 'rgba(186, 230, 253, 0.68)',
      },
    };
  }

  return {
    none: baseTheme.muscleVolume.none,
    belowMev: {
      fill: '#7DD3FC',
      gradientCenter: '#BAE6FD',
      gradientEdge: '#38BDF8',
      swatch: '#7DD3FC',
      badgeBg: 'rgba(125, 211, 252, 0.24)',
      badgeText: '#0369A1',
      metricText: '#0369A1',
      border: 'rgba(56, 189, 248, 0.55)',
    },
    productive: {
      fill: '#1D4ED8',
      gradientCenter: '#3B82F6',
      gradientEdge: '#1E40AF',
      swatch: '#1D4ED8',
      badgeBg: 'rgba(29, 78, 216, 0.12)',
      badgeText: '#1D4ED8',
      metricText: '#1D4ED8',
      border: 'rgba(29, 78, 216, 0.46)',
    },
    aboveMav: {
      fill: '#172554',
      gradientCenter: '#1E3A8A',
      gradientEdge: '#0F172A',
      swatch: '#172554',
      badgeBg: '#172554',
      badgeText: '#FFFFFF',
      metricText: '#172554',
      border: 'rgba(23, 37, 84, 0.52)',
    },
  };
}

function buildRedGreenDeficiencyTheme(
  baseTheme: ThemeTokens,
  mode: 'protanopia' | 'deuteranopia',
): ThemeTokens {
  const isDark = baseTheme.isDark;
  const accent = isDark
    ? {
        positive: '#38BDF8',
        positiveSoft: 'rgba(56, 189, 248, 0.16)',
        rest: '#38BDF8',
        restSoft: 'rgba(56, 189, 248, 0.16)',
        pr: '#FDE047',
        prSoft: 'rgba(253, 224, 71, 0.16)',
        warning: '#FBBF24',
        warningSoft: 'rgba(251, 191, 36, 0.16)',
        danger: '#E879F9',
        dangerSoft: 'rgba(232, 121, 249, 0.16)',
      }
    : {
        positive: '#0284C7',
        positiveSoft: 'rgba(2, 132, 199, 0.12)',
        rest: '#0284C7',
        restSoft: 'rgba(2, 132, 199, 0.12)',
        pr: '#CA8A04',
        prSoft: 'rgba(202, 138, 4, 0.12)',
        warning: '#D97706',
        warningSoft: 'rgba(217, 119, 6, 0.12)',
        danger: '#C026D3',
        dangerSoft: 'rgba(192, 38, 211, 0.12)',
      };

  const muscleVolume =
    mode === 'protanopia'
      ? buildProtanopiaMuscleVolume(baseTheme)
      : buildDeuteranopiaMuscleVolume(baseTheme);

  return {
    ...baseTheme,
    glass: {
      ...baseTheme.glass,
      semanticTints: {
        ...baseTheme.glass.semanticTints,
        rest: isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(2, 132, 199, 0.16)',
        success: isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(2, 132, 199, 0.16)',
        warning: isDark ? 'rgba(251, 191, 36, 0.24)' : 'rgba(217, 119, 6, 0.18)',
        pr: isDark ? 'rgba(253, 224, 71, 0.22)' : 'rgba(202, 138, 4, 0.16)',
        danger: isDark
          ? 'rgba(232, 121, 249, 0.22)'
          : 'rgba(192, 38, 211, 0.16)',
      },
    },
    accent,
    ambient: {
      ...baseTheme.ambient,
      colors: {
        idle: baseTheme.ambient.colors.idle,
        resting: isDark ? ['#38BDF8', '#082F49'] : ['#0284C7', '#E0F2FE'],
        prUnlocked: isDark ? ['#FDE047', '#422006'] : ['#CA8A04', '#FEF9C3'],
      },
    },
    setBadges: {
      ...baseTheme.setBadges,
      W: { text: accent.warning, bg: accent.warningSoft },
      F: { text: accent.danger, bg: accent.dangerSoft },
      M: { text: accent.positive, bg: accent.positiveSoft },
    },
    muscleVolume,
  };
}

function buildTritanopiaTheme(baseTheme: ThemeTokens): ThemeTokens {
  const isDark = baseTheme.isDark;

  const brand = isDark
    ? {
        primary: '#F43F5E',
        onPrimary: '#FFFFFF',
        pressed: '#E11D48',
        accentText: '#FB7185',
        soft: 'rgba(244, 63, 94, 0.16)',
        softSurfaceOpaque: '#2E161D',
        border: 'rgba(244, 63, 94, 0.48)',
      }
    : {
        primary: '#E11D48',
        onPrimary: '#FFFFFF',
        pressed: '#BE123C',
        accentText: '#E11D48',
        soft: 'rgba(225, 29, 72, 0.10)',
        softSurfaceOpaque: '#FDE8EC',
        border: 'rgba(225, 29, 72, 0.42)',
      };

  const accent = isDark
    ? {
        positive: '#2DD4BF',
        positiveSoft: 'rgba(45, 212, 191, 0.16)',
        rest: '#2DD4BF',
        restSoft: 'rgba(45, 212, 191, 0.16)',
        pr: '#FB7185',
        prSoft: 'rgba(251, 113, 133, 0.18)',
        warning: '#F9A8D4',
        warningSoft: 'rgba(249, 168, 212, 0.16)',
        danger: '#EF4444',
        dangerSoft: 'rgba(239, 68, 68, 0.16)',
      }
    : {
        positive: '#0D9488',
        positiveSoft: 'rgba(13, 148, 136, 0.12)',
        rest: '#0D9488',
        restSoft: 'rgba(13, 148, 136, 0.12)',
        pr: '#E11D48',
        prSoft: 'rgba(225, 29, 72, 0.12)',
        warning: '#BE185D',
        warningSoft: 'rgba(190, 24, 93, 0.12)',
        danger: '#B91C1C',
        dangerSoft: 'rgba(185, 28, 28, 0.12)',
      };

  const chart = isDark
    ? {
        primary: '#22D3EE',
        areaStart: 'rgba(34, 211, 238, 0.24)',
        areaEnd: 'rgba(34, 211, 238, 0.0)',
      }
    : {
        primary: '#0F766E',
        areaStart: 'rgba(15, 118, 110, 0.18)',
        areaEnd: 'rgba(15, 118, 110, 0.0)',
      };

  const muscleVolume: MuscleVolumeTokens = isDark
    ? {
        none: baseTheme.muscleVolume.none,
        belowMev: {
          fill: '#FDA4AF',
          gradientCenter: '#FECDD3',
          gradientEdge: '#FB7185',
          swatch: '#FDA4AF',
          badgeBg: 'rgba(253, 164, 175, 0.16)',
          badgeText: '#FDA4AF',
          metricText: '#FDA4AF',
          border: 'rgba(253, 164, 175, 0.50)',
        },
        productive: {
          fill: '#E11D48',
          gradientCenter: '#FB7185',
          gradientEdge: '#BE123C',
          swatch: '#E11D48',
          badgeBg: 'rgba(225, 29, 72, 0.18)',
          badgeText: '#FB7185',
          metricText: '#FB7185',
          border: 'rgba(244, 63, 94, 0.52)',
        },
        aboveMav: {
          fill: '#881337',
          gradientCenter: '#9F1239',
          gradientEdge: '#4C0519',
          swatch: '#881337',
          badgeBg: '#881337',
          badgeText: '#FFFFFF',
          metricText: '#FFFFFF',
          border: 'rgba(253, 164, 175, 0.72)',
        },
      }
    : {
        none: baseTheme.muscleVolume.none,
        belowMev: {
          fill: '#FDA4AF',
          gradientCenter: '#FECDD3',
          gradientEdge: '#FB7185',
          swatch: '#FDA4AF',
          badgeBg: 'rgba(253, 164, 175, 0.28)',
          badgeText: '#BE123C',
          metricText: '#BE123C',
          border: 'rgba(244, 63, 94, 0.50)',
        },
        productive: {
          fill: '#E11D48',
          gradientCenter: '#F43F5E',
          gradientEdge: '#BE123C',
          swatch: '#E11D48',
          badgeBg: 'rgba(225, 29, 72, 0.12)',
          badgeText: '#E11D48',
          metricText: '#E11D48',
          border: 'rgba(225, 29, 72, 0.45)',
        },
        aboveMav: {
          fill: '#881337',
          gradientCenter: '#9F1239',
          gradientEdge: '#4C0519',
          swatch: '#881337',
          badgeBg: '#881337',
          badgeText: '#FFFFFF',
          metricText: '#881337',
          border: 'rgba(136, 19, 55, 0.52)',
        },
      };

  return {
    ...baseTheme,
    glass: {
      ...baseTheme.glass,
      semanticTints: {
        ...baseTheme.glass.semanticTints,
        primary: isDark ? 'rgba(244, 63, 94, 0.16)' : 'rgba(225, 29, 72, 0.12)',
        rest: isDark ? 'rgba(45, 212, 191, 0.20)' : 'rgba(13, 148, 136, 0.16)',
        success: isDark
          ? 'rgba(45, 212, 191, 0.20)'
          : 'rgba(13, 148, 136, 0.16)',
        warning: isDark
          ? 'rgba(249, 168, 212, 0.22)'
          : 'rgba(190, 24, 93, 0.16)',
        pr: isDark ? 'rgba(251, 113, 133, 0.22)' : 'rgba(225, 29, 72, 0.16)',
        danger: isDark ? 'rgba(239, 68, 68, 0.22)' : 'rgba(185, 28, 28, 0.16)',
      },
    },
    button: {
      ...baseTheme.button,
      primaryBg: brand.primary,
      primaryPressedBg: brand.pressed,
      primaryText: brand.onPrimary,
    },
    brand,
    chart,
    accent,
    ambient: {
      ...baseTheme.ambient,
      colors: {
        idle: baseTheme.ambient.colors.idle,
        resting: isDark ? ['#2DD4BF', '#042F2E'] : ['#0D9488', '#CCFBF1'],
        prUnlocked: isDark ? ['#FB7185', '#4C0519'] : ['#E11D48', '#FFE4E6'],
      },
    },
    setBadges: {
      ...baseTheme.setBadges,
      W: { text: accent.warning, bg: accent.warningSoft },
      D: { text: brand.accentText, bg: brand.soft },
      F: { text: accent.danger, bg: accent.dangerSoft },
      M: { text: accent.positive, bg: accent.positiveSoft },
    },
    muscleVolume,
  };
}

/**
 * Pure colorblind-safe theme resolver supporting all 3 base themes (`obsidian`,
 * `cobalt`, `highContrast`) and all 3 deficiency profiles (`protanopia`,
 * `deuteranopia`, `tritanopia`) without altering any key or geometric metric.
 */
export function resolveThemeWithColorBlindMode(
  baseTheme: ThemeTokens,
  mode: ColorBlindMode,
): ThemeTokens {
  const normalized = normalizeColorBlindMode(mode);
  if (normalized === 'none') {
    return baseTheme;
  }

  let cacheEntry = resolvedThemeCache.get(baseTheme);
  if (cacheEntry?.[normalized]) {
    return cacheEntry[normalized];
  }

  const resolved =
    normalized === 'tritanopia'
      ? buildTritanopiaTheme(baseTheme)
      : buildRedGreenDeficiencyTheme(baseTheme, normalized);

  if (!cacheEntry) {
    cacheEntry = {};
    resolvedThemeCache.set(baseTheme, cacheEntry);
  }
  cacheEntry[normalized] = resolved;
  return resolved;
}
