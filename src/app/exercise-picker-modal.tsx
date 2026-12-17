import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExerciseCatalogView } from '@/components/exercises/ExerciseCatalogView';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useRoutineStore } from '@/store/routineStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export default function ExercisePickerModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{ target?: string }>();
  const isRoutineTarget = params.target === 'routine-editor';

  const session = useActiveSessionStore((state) => state.session);
  const addExercises = useActiveSessionStore((state) => state.addExercises);
  const editorExistingExerciseIds = useRoutineStore(
    (state) => state.editorExistingExerciseIds,
  );
  const submitPickedExercisesForEditor = useRoutineStore(
    (state) => state.submitPickedExercisesForEditor,
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const alreadyInSessionIds = isRoutineTarget
    ? editorExistingExerciseIds
    : (session?.exercises.map((item) => item.exerciseId) ?? []);

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleConfirm = () => {
    if (selectedIds.length === 0) {
      return;
    }
    if (isRoutineTarget) {
      submitPickedExercisesForEditor(selectedIds);
    } else {
      addExercises(selectedIds);
    }
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    }
    router.back();
  };

  const handleCreateCustom = () => {
    router.push('/exercise-form-modal');
  };

  const handleClose = () => {
    router.back();
  };

  const footerBottomPadding = Math.max(insets.bottom, spacing.lg);
  const listBottomPadding = footerBottomPadding + 88;

  return (
    <ScreenBackground glowPlacement="none">
      <View style={styles.root}>
        <View style={styles.topHeader}>
          <View style={styles.titleBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              CATALOGO ESERCIZI
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Aggiungi Esercizi
            </Text>
          </View>

          <View style={styles.headerActions}>
            <LiquidGlassButton
              variant="circle"
              tone="success"
              icon="plus"
              iconWeight="bold"
              accessibilityLabel="Crea esercizio personalizzato"
              onPress={handleCreateCustom}
            />
            <LiquidGlassButton
              variant="circle"
              tone="neutral"
              icon="xmark"
              iconSize={16}
              iconWeight="bold"
              accessibilityLabel="Chiudi selettore esercizi"
              onPress={handleClose}
            />
          </View>
        </View>

        <ExerciseCatalogView
          mode="picker"
          selectedIds={selectedIds}
          alreadyInSessionIds={alreadyInSessionIds}
          onToggleSelect={handleToggleSelect}
          onSelectExercise={handleToggleSelect}
          onCreateCustom={handleCreateCustom}
          bottomPadding={listBottomPadding}
        />

        <View
          style={[
            styles.footerBar,
            {
              paddingBottom: footerBottomPadding,
              backgroundColor: theme.bg.canvas,
              borderTopColor: theme.surface.border,
              borderTopWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <Pressable
            onPress={handleConfirm}
            disabled={selectedIds.length === 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: selectedIds.length === 0 }}
            accessibilityLabel={
              selectedIds.length > 0
                ? isRoutineTarget
                  ? `Aggiungi ${selectedIds.length} esercizi alla scheda`
                  : `Aggiungi ${selectedIds.length} esercizi alla sessione`
                : 'Seleziona almeno un esercizio'
            }
            style={({ pressed }) => [
              styles.confirmButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity:
                  selectedIds.length === 0 ? 0.35 : pressed ? 0.86 : 1,
                transform: [
                  {
                    scale: pressed && selectedIds.length > 0 ? 0.985 : 1,
                  },
                ],
              },
            ]}
          >
            <AppSymbol
              name="plus"
              size={15}
              color={theme.button.primaryText}
              weight="bold"
            />
            <Text
              style={[
                typography.body,
                styles.confirmLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Aggiungi
            </Text>
            {selectedIds.length > 0 ? (
              <MonoText
                variant="body"
                color={theme.button.primaryText}
                style={styles.confirmLabel}
              >
                ({selectedIds.length})
              </MonoText>
            ) : null}
          </Pressable>
        </View>
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  footerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  confirmButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
  },
  confirmLabel: {
    fontWeight: '700',
  },
});
