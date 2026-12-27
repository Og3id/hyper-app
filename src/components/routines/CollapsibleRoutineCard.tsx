import * as Haptics from 'expo-haptics';
import { useEffect, type ReactNode } from 'react';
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

import { formatRoutineLastPerformed } from '@/components/routines/routineHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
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
import {
  getMuscleLabel,
  type RoutineFolder,
  type RoutineSummary,
} from '@/types/domain';

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function animateCollapseLayout(reduceMotion: boolean): void {
  if (reduceMotion || Platform.OS === 'web') {
    return;
  }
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

export interface CollapsibleRoutineCardProps {
  readonly routine: RoutineSummary;
  readonly expanded: boolean;
  readonly hapticsEnabled: boolean;
  readonly onToggleExpanded: (routineId: string) => void;
  readonly onStart: (routine: RoutineSummary) => void;
  readonly onEdit: (routineId: string) => void;
  readonly onOpenMenu: (routine: RoutineSummary) => void;
}

export function CollapsibleRoutineCard({
  routine,
  expanded,
  hapticsEnabled,
  onToggleExpanded,
  onStart,
  onEdit,
  onOpenMenu,
}: CollapsibleRoutineCardProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const chevronRotation = useSharedValue(expanded ? 90 : 0);

  useEffect(() => {
    const targetDeg = expanded ? 90 : 0;
    if (reduceMotion) {
      chevronRotation.value = targetDeg;
    } else {
      chevronRotation.value = withTiming(targetDeg, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [expanded, reduceMotion, chevronRotation]);

  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRotation.value}deg` }],
  }));

  const handleToggle = () => {
    triggerSelectionHaptic(hapticsEnabled);
    animateCollapseLayout(Boolean(reduceMotion));
    onToggleExpanded(routine.id);
  };

  const remainingExercises = Math.max(
    0,
    routine.exerciseCount - routine.exercisePreviewNames.length,
  );
  const lastPerformedLabel = formatRoutineLastPerformed(
    routine.lastPerformedAtMs,
  );

  return (
    <SurfaceCard padded={false} style={styles.routineCard}>
      <View style={styles.headerContainer}>
        <Pressable
          onPress={handleToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${routine.name}, ${routine.exerciseCount} esercizi, ${routine.totalSetsCount} serie. Tocca per ${expanded ? 'ridurre' : 'espandere'}`}
          style={({ pressed }) => [
            styles.headerToggleArea,
            { opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={styles.titleBlock}>
            <Text
              numberOfLines={1}
              style={[typography.cardTitle, { color: theme.text.primary }]}
            >
              {routine.name}
            </Text>

            <View style={styles.compactMetaRow}>
              <MonoText variant="caption" color={theme.text.secondary}>
                {routine.exerciseCount}{' '}
                {routine.exerciseCount === 1 ? 'es.' : 'es.'}
              </MonoText>
              <Text style={[typography.caption, { color: theme.text.muted }]}>
                ·
              </Text>
              <MonoText variant="caption" color={theme.text.secondary}>
                {routine.totalSetsCount} serie
              </MonoText>
              <Text style={[typography.caption, { color: theme.text.muted }]}>
                ·
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.lastPerformedText,
                  { color: theme.text.muted },
                ]}
              >
                {lastPerformedLabel}
              </Text>
            </View>
          </View>
        </Pressable>

        <View style={styles.headerRightCluster}>
          {!expanded ? (
            <Pressable
              onPress={() => onStart(routine)}
              accessibilityRole="button"
              accessibilityLabel={`Avvia seduta ${routine.name}`}
              style={({ pressed }) => [
                styles.compactStartButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.84 : 1,
                  transform: [{ scale: pressed ? 0.97 : 1 }],
                },
              ]}
            >
              <AppSymbol
                name="play.fill"
                size={12}
                color={theme.button.primaryText}
                weight="bold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.compactStartLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Avvia
              </Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => onOpenMenu(routine)}
              accessibilityRole="button"
              accessibilityLabel={`Opzioni seduta ${routine.name}`}
              style={({ pressed }) => [
                styles.headerMenuButton,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="ellipsis"
                size={16}
                color={theme.text.secondary}
                weight="semibold"
              />
            </Pressable>
          )}

          <Pressable
            onPress={handleToggle}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={
              expanded
                ? `Riduci dettagli ${routine.name}`
                : `Espandi dettagli ${routine.name}`
            }
            style={({ pressed }) => [
              styles.chevronHitArea,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Animated.View style={[styles.chevronWrap, chevronAnimatedStyle]}>
              <AppSymbol
                name="chevron.right"
                size={14}
                color={expanded ? theme.brand.primary : theme.text.secondary}
                weight="semibold"
              />
            </Animated.View>
          </Pressable>
        </View>
      </View>

      {expanded ? (
        <View
          style={[
            styles.expandedBody,
            {
              borderTopColor: theme.surface.divider,
              borderTopWidth: theme.surface.borderWidth,
            },
          ]}
        >
          {routine.exercisePreviewNames.length > 0 ? (
            <View style={styles.exercisePreviewList}>
              {routine.exercisePreviewNames.map((exName, idx) => (
                <View key={`${routine.id}_${idx}`} style={styles.previewLine}>
                  <View
                    style={[
                      styles.previewIndexBadge,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                      },
                    ]}
                  >
                    <MonoText
                      variant="micro"
                      color={theme.text.secondary}
                      style={styles.previewIndexText}
                    >
                      {idx + 1}
                    </MonoText>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.previewExerciseText,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {exName}
                  </Text>
                </View>
              ))}
              {remainingExercises > 0 ? (
                <MonoText
                  variant="microSubtle"
                  color={theme.text.muted}
                  style={styles.moreExercisesText}
                >
                  +{remainingExercises}{' '}
                  {remainingExercises === 1
                    ? 'altro esercizio'
                    : 'altri esercizi'}
                </MonoText>
              ) : null}
            </View>
          ) : (
            <Pressable
              onPress={() => onEdit(routine.id)}
              accessibilityRole="button"
              accessibilityLabel={`Modifica seduta vuota ${routine.name}`}
            >
              <Text
                style={[
                  typography.caption,
                  styles.emptyRoutineHint,
                  { color: theme.text.muted },
                ]}
              >
                Nessun esercizio pianificato · Tocca Modifica per aggiungerli
              </Text>
            </Pressable>
          )}

          {routine.primaryMuscles.length > 0 ? (
            <View style={styles.musclesRow}>
              {routine.primaryMuscles.map((muscleKey) => (
                <View
                  key={muscleKey}
                  style={[
                    styles.muscleChip,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    {getMuscleLabel(muscleKey)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.cardFooterRow}>
            <Pressable
              onPress={() => onEdit(routine.id)}
              accessibilityRole="button"
              accessibilityLabel={`Modifica seduta ${routine.name}`}
              style={({ pressed }) => [
                styles.editRoutineButton,
                {
                  backgroundColor: theme.button.secondaryBg,
                  borderColor: theme.button.secondaryBorder,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.76 : 1,
                },
              ]}
            >
              <AppSymbol
                name="pencil"
                size={13}
                color={theme.button.secondaryText}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.editRoutineLabel,
                  { color: theme.button.secondaryText },
                ]}
              >
                Modifica
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onStart(routine)}
              accessibilityRole="button"
              accessibilityLabel={`Avvia seduta ${routine.name}`}
              style={({ pressed }) => [
                styles.startRoutineButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.86 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <AppSymbol
                name="play.fill"
                size={14}
                color={theme.button.primaryText}
                weight="bold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.body,
                  styles.startRoutineLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Avvia seduta
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </SurfaceCard>
  );
}

export interface CollapsibleFolderSectionProps {
  readonly folder: RoutineFolder;
  readonly routinesCount: number;
  readonly expanded: boolean;
  readonly hapticsEnabled: boolean;
  readonly onToggleExpanded: (folderId: string) => void;
  readonly onAddRoutine: (folderId: string) => void;
  readonly onOpenMenu: () => void;
  readonly children: ReactNode;
}

export function CollapsibleFolderSection({
  folder,
  routinesCount,
  expanded,
  hapticsEnabled,
  onToggleExpanded,
  onAddRoutine,
  onOpenMenu,
  children,
}: CollapsibleFolderSectionProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const chevronRotation = useSharedValue(expanded ? 90 : 0);

  useEffect(() => {
    const targetDeg = expanded ? 90 : 0;
    if (reduceMotion) {
      chevronRotation.value = targetDeg;
    } else {
      chevronRotation.value = withTiming(targetDeg, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [expanded, reduceMotion, chevronRotation]);

  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRotation.value}deg` }],
  }));

  const handleToggle = () => {
    triggerSelectionHaptic(hapticsEnabled);
    animateCollapseLayout(Boolean(reduceMotion));
    onToggleExpanded(folder.id);
  };

  return (
    <View style={styles.folderSection}>
      <View style={styles.folderHeaderRow}>
        <Pressable
          onPress={handleToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`Scheda ${folder.name}, ${routinesCount} ${routinesCount === 1 ? 'seduta' : 'sedute'}. Tocca per ${expanded ? 'ridurre' : 'espandere'}`}
          style={({ pressed }) => [
            styles.folderHeaderLeft,
            { opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <Animated.View style={[styles.folderChevronWrap, chevronAnimatedStyle]}>
            <AppSymbol
              name="chevron.right"
              size={13}
              color={expanded ? theme.brand.primary : theme.text.secondary}
              weight="semibold"
            />
          </Animated.View>

          <View
            style={[
              styles.folderIconBox,
              { backgroundColor: theme.surface.cardSubtle },
            ]}
          >
            <AppSymbol
              name="folder.fill"
              size={15}
              color={theme.text.primary}
              weight="semibold"
            />
          </View>

          <View style={styles.folderTitleGroup}>
            <View style={styles.folderTitleLine}>
              <Text
                numberOfLines={1}
                style={[
                  typography.h2,
                  styles.folderNameText,
                  { color: theme.text.primary },
                ]}
              >
                {folder.name}
              </Text>
              <MonoText variant="micro" color={theme.text.muted}>
                ({routinesCount})
              </MonoText>
            </View>
            {folder.description ? (
              <Text
                numberOfLines={1}
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                {folder.description}
              </Text>
            ) : null}
          </View>
        </Pressable>

        <View style={styles.folderHeaderActions}>
          <Pressable
            onPress={() => onAddRoutine(folder.id)}
            accessibilityRole="button"
            accessibilityLabel={`Aggiungi seduta a ${folder.name}`}
            style={({ pressed }) => [
              styles.folderIconAction,
              {
                backgroundColor: theme.accent.positiveSoft,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="plus"
              size={15}
              color={theme.accent.positive}
              weight="bold"
            />
          </Pressable>

          <Pressable
            onPress={onOpenMenu}
            accessibilityRole="button"
            accessibilityLabel={`Gestisci scheda ${folder.name}`}
            style={({ pressed }) => [
              styles.folderIconAction,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="ellipsis"
              size={15}
              color={theme.text.secondary}
              weight="semibold"
            />
          </Pressable>
        </View>
      </View>

      {expanded ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  routineCard: {
    width: '100%',
  },
  headerContainer: {
    minHeight: touchTargets.sessionControl + 8,
    paddingLeft: layoutMetrics.cardPadding,
    paddingRight: spacing.sm + 4,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerToggleArea: {
    flex: 1,
    minWidth: 0,
    minHeight: touchTargets.min,
    justifyContent: 'center',
  },
  titleBlock: {
    gap: 2,
  },
  compactMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  lastPerformedText: {
    flexShrink: 1,
  },
  headerRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  compactStartButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  compactStartLabel: {
    fontWeight: '700',
  },
  headerMenuButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronHitArea: {
    width: 34,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedBody: {
    paddingHorizontal: layoutMetrics.cardPadding,
    paddingTop: spacing.sm + 4,
    paddingBottom: layoutMetrics.cardPadding,
    gap: spacing.sm + 2,
  },
  exercisePreviewList: {
    gap: 4,
  },
  previewLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  previewIndexBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 6,
    ...continuousCurve,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewIndexText: {
    fontWeight: '700',
  },
  previewExerciseText: {
    flex: 1,
  },
  moreExercisesText: {
    marginTop: 2,
    marginLeft: 28,
  },
  emptyRoutineHint: {
    paddingVertical: 2,
  },
  musclesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  muscleChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  cardFooterRow: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  editRoutineButton: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  editRoutineLabel: {
    fontWeight: '600',
  },
  startRoutineButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
  },
  startRoutineLabel: {
    fontWeight: '700',
  },
  folderSection: {
    gap: spacing.sm + 2,
  },
  folderHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  folderHeaderLeft: {
    flex: 1,
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  folderChevronWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTitleGroup: {
    flex: 1,
    gap: 1,
  },
  folderTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  folderNameText: {
    flexShrink: 1,
  },
  folderHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  folderIconAction: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
