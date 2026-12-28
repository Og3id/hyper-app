import * as Haptics from 'expo-haptics';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { NoteTypeIcon } from '@/components/ui/NoteTypeIcon';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import type { ExerciseNoteScope } from '@/domain/exerciseNotes';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface NoteTypeSheetProps {
  readonly visible: boolean;
  readonly exerciseName: string;
  readonly currentScope: ExerciseNoteScope;
  readonly canUseTemplateScope: boolean;
  readonly allowSessionScope?: boolean;
  readonly onSelectScope: (scope: ExerciseNoteScope) => void;
  readonly onClose: () => void;
}

interface NoteTypeOptionSpec {
  readonly scope: ExerciseNoteScope;
  readonly title: string;
  readonly description: string;
}

const NOTE_TYPE_OPTIONS: readonly NoteTypeOptionSpec[] = [
  {
    scope: 'pinned',
    title: 'Nota fissa',
    description:
      "Si salva sull'esercizio e riappare in ogni allenamento futuro (settaggi, presa, cue tecnici).",
  },
  {
    scope: 'template',
    title: 'Nota di scheda',
    description:
      'Compare solo quando avvii questa specifica seduta (progressione, cadenza, RIR).',
  },
  {
    scope: 'session',
    title: 'Nota di sessione',
    description:
      'Resta nello storico di oggi e come riferimento "Ultima volta" alla prossima seduta.',
  },
];

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

/**
 * In-tree opaque sheet to choose the persistence scope of an exercise note.
 * Zero native <Modal>, swipe-down on header only, smooth open/close via RootSheetPortal.
 */
export function NoteTypeSheet({
  visible,
  exerciseName,
  currentScope,
  canUseTemplateScope,
  allowSessionScope = true,
  onSelectScope,
  onClose,
}: NoteTypeSheetProps) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const visibleOptions = allowSessionScope
    ? NOTE_TYPE_OPTIONS
    : NOTE_TYPE_OPTIONS.filter((option) => option.scope !== 'session');

  const handleDismiss = () => {
    triggerLightHaptic();
    onClose();
  };

  const opaqueSheetBg = theme.overlay.sheetSurface;
  const bottomPadding = Math.max(insets.bottom, 12);

  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      onRequestClose={handleDismiss}
      backdropAccessibilityLabel="Chiudi selettore tipo nota"
      zIndex={70}
      maxHeight="86%"
    >
      {visible ? (
        <View style={[styles.sheetBody, { paddingBottom: bottomPadding }]}>
          <RootSheetDragHeader
            onDismiss={handleDismiss}
            style={[styles.dragHeader, { backgroundColor: opaqueSheetBg }]}
          >
            <View style={styles.grabberWrap}>
              <View
                style={[
                  styles.grabber,
                  {
                    backgroundColor: isHighContrast
                      ? 'rgba(0, 0, 0, 0.28)'
                      : 'rgba(255, 255, 255, 0.36)',
                  },
                ]}
              />
            </View>

            <View style={styles.headerRow}>
              <View style={styles.headerTitleCluster}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  TIPO DI NOTA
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
                accessibilityLabel="Chiudi selettore tipo nota"
                onPress={handleDismiss}
              />
            </View>
          </RootSheetDragHeader>

          <ScrollView
            bounces={false}
            alwaysBounceVertical={false}
            overScrollMode="never"
            showsVerticalScrollIndicator={false}
            style={styles.optionsScroll}
            contentContainerStyle={styles.optionsList}
          >
            {visibleOptions.map((option) => {
              const isSelected = currentScope === option.scope;
              const isDisabled =
                option.scope === 'template' && !canUseTemplateScope;
              const subtitle = isDisabled
                ? 'Disponibile solo nelle sedute da scheda'
                : option.description;

              return (
                <Pressable
                  key={option.scope}
                  disabled={isDisabled}
                  onPress={() => {
                    triggerLightHaptic();
                    onSelectScope(option.scope);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: isSelected,
                    disabled: isDisabled,
                  }}
                  accessibilityLabel={`${option.title}. ${subtitle}`}
                  style={({ pressed }) => [
                    styles.optionRow,
                    {
                      backgroundColor: isSelected
                        ? theme.brand.soft
                        : theme.surface.cardSubtle,
                      borderColor: isSelected
                        ? theme.brand.border
                        : theme.surface.border,
                      opacity: isDisabled ? 0.45 : pressed ? 0.76 : 1,
                    },
                  ]}
                >
                  <View style={styles.optionIconWrap}>
                    <NoteTypeIcon
                      variant={option.scope}
                      size={22}
                      color={
                        isSelected
                          ? theme.brand.primary
                          : isDisabled
                            ? theme.text.muted
                            : theme.text.primary
                      }
                      surfaceTone="sheetRow"
                      cutoutColor={
                        isSelected
                          ? theme.brand.softSurfaceOpaque
                          : undefined
                      }
                    />
                  </View>

                  <View style={styles.optionTextCol}>
                    <Text
                      style={[
                        typography.body,
                        styles.optionTitle,
                        {
                          color: isDisabled
                            ? theme.text.muted
                            : theme.text.primary,
                        },
                      ]}
                    >
                      {option.title}
                    </Text>
                    <Text
                      style={[
                        typography.caption,
                        styles.optionDescription,
                        {
                          color: isDisabled
                            ? theme.text.muted
                            : theme.text.secondary,
                        },
                      ]}
                    >
                      {subtitle}
                    </Text>
                  </View>

                  <View style={styles.checkSlot}>
                    {isSelected ? (
                      <AppSymbol
                        name="checkmark"
                        size={16}
                        color={theme.accent.positive}
                        weight="bold"
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  sheetBody: {
    width: '100%',
  },
  dragHeader: {
    minHeight: 72,
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  grabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  headerTitleCluster: {
    flex: 1,
    gap: 2,
  },
  optionsScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 360,
  },
  optionsList: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  optionRow: {
    minHeight: touchTargets.sessionControl + 16,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  optionIconWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  optionTextCol: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    fontWeight: '600',
  },
  optionDescription: {
    lineHeight: 17,
  },
  checkSlot: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
