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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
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
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [errorText, setErrorText] = useState<string | null>(null);
  const translateY = useSharedValue(0);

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
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleDismiss = () => {
    Keyboard.dismiss();
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onCancel();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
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

  const topPanGesture = Gesture.Pan()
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

  const sheetDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding = keyboardVisible ? 12 : Math.max(insets.bottom, 12);

  return (
    <View
      accessibilityViewIsModal
      pointerEvents="box-none"
      style={styles.overlayRoot}
    >
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
        exiting={reduceMotion ? undefined : FadeOut.duration(130)}
        style={[styles.backdrop, { backgroundColor: theme.overlay.scrim }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel="Chiudi finestra scheda"
        />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={styles.keyboardAvoiding}
      >
        <Animated.View
          entering={
            reduceMotion
              ? undefined
              : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
          }
          exiting={reduceMotion ? undefined : SlideOutDown.duration(180)}
          style={styles.sheetPositioner}
        >
          <Animated.View style={sheetDragStyle}>
            <View
              style={[
                styles.sheetSurface,
                {
                  backgroundColor: sheetBg,
                  borderColor: theme.overlay.sheetBorder,
                  borderTopWidth: theme.surface.borderWidth,
                  borderLeftWidth: theme.surface.borderWidth,
                  borderRightWidth: theme.surface.borderWidth,
                  borderBottomWidth: 0,
                  paddingBottom: bottomPadding,
                },
              ]}
            >
              <GestureDetector gesture={topPanGesture}>
                <View
                  collapsable={false}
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
                      <Text
                        style={[typography.micro, { color: theme.accent.rest }]}
                      >
                        {mode === 'create' ? 'NUOVA SCHEDA' : 'MODIFICA SCHEDA'}
                      </Text>
                      <Text
                        style={[typography.h2, { color: theme.text.primary }]}
                      >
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
                      onPress={handleDismiss}
                    />
                  </View>
                </View>
              </GestureDetector>

              <View style={styles.bodyContent}>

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
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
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
  return (
    <RootSheetPortal visible={visible} onRequestClose={onCancel}>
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
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 75,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  keyboardAvoiding: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPositioner: {
    width: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetSurface: {
    width: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
    ...continuousCurve,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 20,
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
