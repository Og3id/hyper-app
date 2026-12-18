import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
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
  const { theme } = useAppTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [onCancel]);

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

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(160)}
      exiting={reduceMotion ? undefined : FadeOut.duration(130)}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        styles.overlayRoot,
        {
          backgroundColor: theme.overlay.scrim,
        },
      ]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          Keyboard.dismiss();
          onCancel();
        }}
        accessibilityRole="button"
        accessibilityLabel="Chiudi finestra scheda"
      />

      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        pointerEvents="box-none"
        style={styles.safeArea}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
          style={styles.centerWrap}
        >
          <SurfaceCard
            highlighted
            style={[
              styles.card,
              {
                backgroundColor: theme.overlay.sheetSurface,
                borderColor: theme.overlay.sheetBorder,
                borderWidth: 1,
              },
            ]}
          >
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <Text style={[typography.micro, { color: theme.accent.rest }]}>
                  {mode === 'create' ? 'NUOVA SCHEDA' : 'MODIFICA SCHEDA'}
                </Text>
                <Text style={[typography.h2, { color: theme.text.primary }]}>
                  {mode === 'create'
                    ? 'Crea una nuova scheda'
                    : 'Rinomina scheda'}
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
                onPress={() => {
                  Keyboard.dismiss();
                  onCancel();
                }}
              />
            </View>

            <View style={styles.fieldsStack}>
              <View style={styles.fieldGroup}>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Nome scheda
                </Text>
                <TextInput
                  value={name}
                  onChangeText={(text) => {
                    setName(text);
                    if (errorText) {
                      setErrorText(null);
                    }
                  }}
                  placeholder="es. Upper / Lower, Push Pull Legs..."
                  placeholderTextColor={theme.text.muted}
                  autoFocus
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
                  <Text
                    style={[typography.caption, { color: theme.accent.danger }]}
                  >
                    {errorText}
                  </Text>
                ) : null}
              </View>

              <View style={styles.fieldGroup}>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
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
                onPress={() => {
                  Keyboard.dismiss();
                  onCancel();
                }}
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
          </SurfaceCard>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Animated.View>
  );
}

export function FolderEditorOverlay({
  visible,
  mode,
  initialName = '',
  initialDescription = null,
  onCancel,
  onSubmit,
}: FolderEditorOverlayProps) {
  if (!visible) {
    return null;
  }

  return (
    <FolderEditorContent
      key={`${mode}:${initialName}:${initialDescription ?? ''}`}
      mode={mode}
      initialName={initialName}
      initialDescription={initialDescription}
      onCancel={onCancel}
      onSubmit={onSubmit}
    />
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    zIndex: 75,
    elevation: 20,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  centerWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  fieldsStack: {
    gap: spacing.md,
    marginBottom: spacing.xl,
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
