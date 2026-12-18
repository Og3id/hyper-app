import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { SetType } from '@/types/domain';

interface SetTypeOptionMeta {
  readonly type: SetType;
  readonly name: string;
  readonly description: string;
}

const SET_TYPE_META: readonly SetTypeOptionMeta[] = [
  {
    type: 'N',
    name: 'Normale',
    description:
      'Serie allenante standard. Contata in volume totale, serie allenanti settimanali e calcolo PR / 1RM.',
  },
  {
    type: 'W',
    name: 'Riscaldamento',
    description:
      'Serie di avvicinamento al carico. Esclusa da volume, serie allenanti settimanali e PR / 1RM.',
  },
  {
    type: 'D',
    name: 'Drop-set',
    description:
      'Serie consecutiva a carico ridotto senza pausa. Esclusa dalle serie settimanali (estende la serie madre), inclusa nel volume.',
  },
  {
    type: 'M',
    name: 'Myo-reps',
    description:
      'Serie ad alta densità con micro-recupero dedicato (15s). Inclusa nel volume; le mini-serie collegate restano sotto la madre.',
  },
  {
    type: 'F',
    name: 'Cedimento',
    description:
      'Serie portata al cedimento muscolare (RIR 0). Contata in volume, serie allenanti settimanali e PR / 1RM.',
  },
];

export interface SetTypeSheetProps {
  readonly visible: boolean;
  readonly exerciseName: string;
  readonly currentSetType: SetType;
  readonly canAddDropSet: boolean;
  readonly canAddMyoRep: boolean;
  readonly onSelectSetType: (setType: SetType) => void;
  readonly onAddDropSet: () => void;
  readonly onAddMyoRep: () => void;
  readonly onClose: () => void;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export function SetTypeSheet({
  visible,
  exerciseName,
  currentSetType,
  canAddDropSet,
  canAddMyoRep,
  onSelectSetType,
  onAddDropSet,
  onAddMyoRep,
  onClose,
}: SetTypeSheetProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [expandedHelpType, setExpandedHelpType] = useState<SetType | null>(null);
  const translateY = useSharedValue(0);

  useEffect(() => {
    translateY.value = 0;
    setExpandedHelpType(null);
  }, [visible, currentSetType, translateY]);

  const handleDismiss = () => {
    triggerLightHaptic();
    onClose();
  };

  // Swipe-down dismissal attached ONLY to the top header strip
  const headerPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(handleDismiss)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!visible) {
    return null;
  }

  const backdropColor = theme.isDark
    ? 'rgba(0, 0, 0, 0.90)'
    : theme.overlay.scrim;
  const sheetBgColor = theme.isDark ? '#121214' : theme.overlay.sheetSurface;

  return (
    <View style={styles.overlayRoot} accessibilityViewIsModal>
      <Pressable
        style={[styles.backdrop, { backgroundColor: backdropColor }]}
        onPress={handleDismiss}
        accessibilityRole="button"
        accessibilityLabel="Chiudi selezione tipo serie"
      />

      <Animated.View
        style={[
          styles.sheetWrap,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          animatedSheetStyle,
        ]}
      >
        <SurfaceCard
          highlighted
          style={{
            backgroundColor: sheetBgColor,
            borderColor: theme.overlay.sheetBorder,
            borderWidth: 1,
          }}
          contentStyle={styles.sheetInner}
        >
          {/* Swipe-down gesture exclusively bound to the top header strip */}
          <GestureDetector gesture={headerPanGesture}>
            <View
              collapsable={false}
              style={[styles.dragHeader, { backgroundColor: sheetBgColor }]}
            >
              <View style={styles.grabberWrap}>
                <View
                  style={[
                    styles.grabber,
                    { backgroundColor: theme.text.muted },
                  ]}
                />
              </View>

              <View style={styles.headerRow}>
                <View style={styles.headerTitleWrap}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    TIPO DI SERIE
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[typography.h2, { color: theme.text.primary }]}
                  >
                    {exerciseName}
                  </Text>
                </View>

                <LiquidGlassButton
                  variant="circle"
                  size="md"
                  tone="neutral"
                  icon="xmark"
                  iconSize={15}
                  iconWeight="bold"
                  accessibilityLabel="Chiudi foglio tipo serie"
                  onPress={handleDismiss}
                />
              </View>
            </View>
          </GestureDetector>

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {SET_TYPE_META.map((option) => {
              const isSelected = option.type === currentSetType;
              const isHelpOpen = expandedHelpType === option.type;
              const badge = theme.setBadges[option.type];

              return (
                <View
                  key={option.type}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: isSelected
                        ? theme.isDark
                          ? 'rgba(255, 255, 255, 0.08)'
                          : theme.accent.positiveSoft
                        : theme.surface.cardSubtle,
                      borderColor: isSelected
                        ? theme.accent.positive
                        : theme.surface.border,
                    },
                  ]}
                >
                  <View style={styles.optionRow}>
                    <Pressable
                      onPress={() => {
                        triggerLightHaptic();
                        onSelectSetType(option.type);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                      accessibilityLabel={`Seleziona ${option.name} (${option.type})`}
                      style={({ pressed }) => [
                        styles.optionSelectArea,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <View
                        style={[
                          styles.typeBadge,
                          { backgroundColor: badge.bg },
                        ]}
                      >
                        <MonoText variant="micro" color={badge.text}>
                          {option.type}
                        </MonoText>
                      </View>

                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.optionName,
                          { color: theme.text.primary },
                        ]}
                      >
                        {option.name}
                      </Text>

                      {isSelected ? (
                        <AppSymbol
                          name="checkmark.circle.fill"
                          size={19}
                          color={theme.accent.positive}
                          weight="semibold"
                        />
                      ) : null}
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerLightHaptic();
                        setExpandedHelpType((prev) =>
                          prev === option.type ? null : option.type,
                        );
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isHelpOpen }}
                      accessibilityLabel={`Informazioni su ${option.name}`}
                      style={({ pressed }) => [
                        styles.helpButton,
                        {
                          backgroundColor: isHelpOpen
                            ? theme.accent.restSoft
                            : 'transparent',
                          opacity: pressed ? 0.68 : 1,
                        },
                      ]}
                    >
                      <AppSymbol
                        name={
                          isHelpOpen
                            ? 'questionmark.circle.fill'
                            : 'questionmark.circle'
                        }
                        size={19}
                        color={
                          isHelpOpen ? theme.accent.rest : theme.text.secondary
                        }
                        weight="semibold"
                      />
                    </Pressable>
                  </View>

                  {isHelpOpen ? (
                    <View
                      style={[
                        styles.helpBox,
                        { borderTopColor: theme.surface.border },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.helpText,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {option.description}
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })}

            {canAddDropSet || canAddMyoRep ? (
              <View
                style={[
                  styles.quickActionsSection,
                  { borderTopColor: theme.surface.border },
                ]}
              >
                {canAddDropSet ? (
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      onAddDropSet();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi drop-set collegato"
                    style={({ pressed }) => [
                      styles.quickActionButton,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="plus.circle.fill"
                      size={16}
                      color={theme.setBadges.D.text}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.quickActionLabel,
                        { color: theme.text.primary },
                      ]}
                    >
                      Aggiungi Drop-set
                    </Text>
                  </Pressable>
                ) : null}

                {canAddMyoRep ? (
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      onAddMyoRep();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi mini-serie Myo-rep"
                    style={({ pressed }) => [
                      styles.quickActionButton,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="plus.circle.fill"
                      size={16}
                      color={theme.setBadges.M.text}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.quickActionLabel,
                        { color: theme.text.primary },
                      ]}
                    >
                      Aggiungi Myo-rep
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </SurfaceCard>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 70,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheetWrap: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.md,
  },
  sheetInner: {
    padding: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.md,
  },
  dragHeader: {
    minHeight: 68,
    width: '100%',
  },
  grabberWrap: {
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: 3,
    opacity: 0.6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2,
  },
  listScroll: {
    maxHeight: 420,
  },
  listContent: {
    gap: spacing.sm,
  },
  optionCard: {
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    overflow: 'hidden',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTargets.sessionControl,
    paddingRight: spacing.xs,
  },
  optionSelectArea: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  typeBadge: {
    width: 30,
    height: 30,
    borderRadius: radii.badge,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionName: {
    flex: 1,
    fontWeight: '600',
  },
  helpButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpBox: {
    borderTopWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  helpText: {
    lineHeight: 18,
  },
  quickActionsSection: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 0.5,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickActionButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickActionLabel: {
    fontWeight: '600',
  },
});
