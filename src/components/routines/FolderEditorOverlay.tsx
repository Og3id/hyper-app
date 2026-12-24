import * as Haptics from 'expo-haptics';
import { type ComponentRef, memo, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

const FOCUS_DEFER_MS = 140;

export interface FolderEditorOverlayProps {
  visible: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  initialDescription?: string | null;
  onCancel: () => void;
  onSubmit: (name: string, description: string | null) => void;
}

interface FolderEditorContentProps {
  mode: 'create' | 'rename';
  initialName: string;
  initialDescription: string | null;
  onCancel: () => void;
  onSubmit: (name: string, description: string | null) => void;
}

function FolderEditorContent({
  mode,
  initialName,
  initialDescription,
  onCancel,
  onSubmit,
}: FolderEditorContentProps) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();
  const nameInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [errorText, setErrorText] = useState<string | null>(null);

  // Defer input focus past the opening slide frames so the sheet enters at 60/120fps
  // without frame-0 contention with the native iOS keyboard presentation.
  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        nameInputRef.current?.focus();
      }, FOCUS_DEFER_MS);
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, []);

  const handleDismiss = () => {
    Keyboard.dismiss();
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onCancel();
  };

  const handleConfirm = () => {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setErrorText('Inserisci un nome per la scheda.');
      return;
    }
    Keyboard.dismiss();
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    }
    const normalizedDesc =
      description.trim().length > 0 ? description.trim() : null;
    onSubmit(trimmed, normalizedDesc);
  };

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding = Math.max(insets.bottom, 12);

  return (
    <View style={[styles.sheetInner, { paddingBottom: bottomPadding }]}>
      <RootSheetDragHeader
        onDismiss={handleDismiss}
        style={[styles.dragHeaderArea, { backgroundColor: sheetBg }]}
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
          <View style={styles.titleBlock}>
            <Text style={[typography.micro, { color: theme.accent.rest }]}>
              {mode === 'create' ? 'NUOVA SCHEDA' : 'MODIFICA SCHEDA'}
            </Text>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              {mode === 'create' ? 'Crea una nuova scheda' : 'Rinomina scheda'}
            </Text>
          </View>

          <LiquidGlassButton
            variant="circle"
            size="md"
            tone="neutral"
            icon="xmark"
            iconSize={15}
            iconWeight="bold"
            accessibilityLabel="Annulla"
            onPress={handleDismiss}
          />
        </View>
      </RootSheetDragHeader>

      <View style={styles.bodyContent}>
        <View style={styles.fieldsStack}>
          <View style={styles.fieldGroup}>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Nome scheda
            </Text>
            <TextInput
              ref={nameInputRef}
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (errorText) {
                  setErrorText(null);
                }
              }}
              placeholder="es. Upper / Lower, Push Pull Legs..."
              placeholderTextColor={theme.text.muted}
              maxLength={60}
              returnKeyType="done"
              onSubmitEditing={handleConfirm}
              accessibilityLabel="Nome scheda"
              style={[
                typography.body,
                styles.textInput,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: errorText
                    ? theme.accent.danger
                    : theme.surface.border,
                  color: theme.text.primary,
                },
              ]}
            />
            {errorText ? (
              <Text style={[typography.caption, { color: theme.accent.danger }]}>
                {errorText}
              </Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Descrizione (opzionale)
            </Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="es. 4 giorni · Focus ipertrofia"
              placeholderTextColor={theme.text.muted}
              maxLength={120}
              returnKeyType="done"
              onSubmitEditing={handleConfirm}
              accessibilityLabel="Descrizione scheda"
              style={[
                typography.body,
                styles.textInput,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  color: theme.text.primary,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            onPress={handleDismiss}
            accessibilityRole="button"
            accessibilityLabel="Annulla"
            style={({ pressed }) => [
              styles.secondaryButton,
              {
                backgroundColor: theme.button.secondaryBg,
                borderColor: theme.button.secondaryBorder,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text
              style={[
                typography.body,
                styles.buttonLabel,
                { color: theme.button.secondaryText },
              ]}
            >
              Annulla
            </Text>
          </Pressable>

          <Pressable
            onPress={handleConfirm}
            accessibilityRole="button"
            accessibilityLabel={
              mode === 'create' ? 'Crea scheda' : 'Salva nome scheda'
            }
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <AppSymbol
              name="checkmark"
              size={15}
              color={theme.button.primaryText}
              weight="bold"
            />
            <Text
              style={[
                typography.body,
                styles.buttonLabelStrong,
                { color: theme.button.primaryText },
              ]}
            >
              {mode === 'create' ? 'Crea' : 'Salva'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/**
 * Memoized bottom sheet for creating / renaming a workout folder ("Nuova Scheda").
 * Form state is isolated inside `FolderEditorContent` so typing never re-renders
 * the parent `RoutinesScreen` or `RoutineEditorScreen`.
 */
export const FolderEditorOverlay = memo(function FolderEditorOverlay({
  visible,
  mode,
  initialName = '',
  initialDescription = null,
  onCancel,
  onSubmit,
}: FolderEditorOverlayProps) {
  const handleRequestClose = () => {
    Keyboard.dismiss();
    onCancel();
  };

  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      avoidKeyboard
      onRequestClose={handleRequestClose}
      backdropAccessibilityLabel="Chiudi finestra scheda"
      zIndex={75}
    >
      {visible ? (
        <FolderEditorContent
          key={`${mode}:${initialName}:${initialDescription ?? ''}`}
          mode={mode}
          initialName={initialName}
          initialDescription={initialDescription}
          onCancel={onCancel}
          onSubmit={onSubmit}
        />
      ) : null}
    </RootSheetPortal>
  );
});

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
  },
  dragHeaderArea: {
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
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  bodyContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
  },
  fieldsStack: {
    gap: spacing.md,
  },
  fieldGroup: {
    gap: spacing.xs + 2,
  },
  textInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  secondaryButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  primaryButton: {
    flex: 1.2,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
  },
  buttonLabel: {
    fontWeight: '600',
  },
  buttonLabelStrong: {
    fontWeight: '700',
  },
});
