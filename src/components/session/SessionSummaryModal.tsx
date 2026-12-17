import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { formatWeight, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { CompletedSessionSummary } from '@/types/domain';

export interface SessionSummaryModalProps {
  summary: CompletedSessionSummary | null;
  weightUnit: WeightUnit;
  onClose: () => void;
}

function formatDurationHuman(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SessionSummaryModal({
  summary,
  weightUnit,
  onClose,
}: SessionSummaryModalProps) {
  const { theme } = useAppTheme();
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!summary) {
      return;
    }

    Keyboard.dismiss();

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });

    return () => {
      backSub.remove();
    };
  }, [summary, onClose]);

  if (!summary) {
    return null;
  }

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(180)}
      exiting={reduceMotion ? undefined : FadeOut.duration(140)}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        styles.overlayRoot,
        {
          backgroundColor: theme.isDark
            ? 'rgba(0, 0, 0, 0.86)'
            : 'rgba(9, 9, 11, 0.62)',
        },
      ]}
    >
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={styles.safeContainer}
      >
        <SurfaceCard highlighted style={styles.sheetCard}>
          <View style={styles.headerBlock}>
            <View
              style={[
                styles.heroBadge,
                {
                  backgroundColor:
                    summary.prCount > 0
                      ? theme.accent.prSoft
                      : theme.accent.positiveSoft,
                },
              ]}
            >
              <AppSymbol
                name={
                  summary.prCount > 0 ? 'trophy.fill' : 'checkmark.circle.fill'
                }
                size={26}
                color={
                  summary.prCount > 0 ? theme.accent.pr : theme.accent.positive
                }
                weight="semibold"
              />
            </View>

            <Text style={[typography.micro, { color: theme.accent.positive }]}>
              SESSIONE SALVATA
            </Text>
            <Text
              style={[
                typography.h1,
                styles.titleText,
                { color: theme.text.primary },
              ]}
            >
              {summary.title}
            </Text>
          </View>

          <View style={styles.metricsGrid}>
            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <AppSymbol
                name="clock.fill"
                size={15}
                color={theme.accent.rest}
                weight="semibold"
              />
              <MonoText variant="h2" color={theme.text.primary}>
                {formatDurationHuman(summary.durationSec)}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Durata
              </Text>
            </View>

            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <AppSymbol
                name="scalemass.fill"
                size={15}
                color={theme.text.primary}
                weight="semibold"
              />
              <MonoText variant="h2" color={theme.text.primary}>
                {formatWeight(summary.totalVolumeKg, weightUnit, 0)}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Volume Totale
              </Text>
            </View>

            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <AppSymbol
                name="flame.fill"
                size={15}
                color={theme.accent.positive}
                weight="semibold"
              />
              <MonoText variant="h2" color={theme.accent.positive}>
                {summary.workingSetsCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Serie Allenanti
              </Text>
            </View>

            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <AppSymbol
                name="trophy.fill"
                size={15}
                color={
                  summary.prCount > 0 ? theme.accent.pr : theme.text.muted
                }
                weight="semibold"
              />
              <MonoText
                variant="h2"
                color={
                  summary.prCount > 0 ? theme.accent.pr : theme.text.primary
                }
              >
                {summary.prCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                PR Sbloccati
              </Text>
            </View>
          </View>

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Torna alla tab Allenamento"
            style={({ pressed }) => [
              styles.doneButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.86 : 1,
                transform: [{ scale: pressed ? 0.985 : 1 }],
              },
            ]}
          >
            <Text
              style={[
                typography.body,
                styles.doneButtonLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Torna ad Allenamento
            </Text>
          </Pressable>
        </SurfaceCard>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    zIndex: 80,
    elevation: 20,
  },
  safeContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingVertical: spacing.xl,
  },
  sheetCard: {
    width: '100%',
  },
  headerBlock: {
    alignItems: 'center',
    gap: spacing.xs + 2,
    marginBottom: spacing.xl,
  },
  heroBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  titleText: {
    textAlign: 'center',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  metricBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  doneButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  doneButtonLabel: {
    fontWeight: '700',
  },
});
