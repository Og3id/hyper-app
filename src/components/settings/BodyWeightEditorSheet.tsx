import * as Haptics from 'expo-haptics';
import { type ComponentRef, memo, useEffect, useRef, useState } from 'react';
import {
  InputAccessoryView,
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
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import { formatWeightInputDisplay } from '@/domain/sessionTools';
import type { WeightUnit } from '@/domain/units';
import {
  sanitizeDecimalInput,
  validateBodyWeightKg,
} from '@/domain/validation';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

const BODYWEIGHT_ACCESSORY_ID = 'hyper-settings-bodyweight-accessory';
const FOCUS_DEFER_MS = 140;

export interface BodyWeightEditorSheetProps {
  readonly visible: boolean;
  readonly initialBodyWeightKg: number | null;
  readonly unit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onSave: (nextBodyWeightKg: number | null) => void;
  readonly onClose: () => void;
}

interface BodyWeightSheetBodyProps {
  readonly initialDisplayValue: string;
  readonly hasExistingValue: boolean;
  readonly unit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onSave: (nextBodyWeightKg: number | null) => void;
  readonly onClose: () => void;
}

function triggerHapticIfEnabled(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function BodyWeightSheetBody({
  initialDisplayValue,
  hasExistingValue,
  unit,
  hapticsEnabled,
  onSave,
  onClose,
}: BodyWeightSheetBodyProps) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const [value, setValue] = useState(initialDisplayValue);
  const [error, setError] = useState<string | null>(null);

  // Defer keyboard focus past the initial frames of the native slide-up,
  // avoiding frame-0 jank while still popping the decimal pad promptly.
  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        inputRef.current?.focus();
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
    onClose();
  };

  const handleConfirmSave = () => {
    Keyboard.dismiss();
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      triggerHapticIfEnabled(hapticsEnabled);
      onSave(null);
      onClose();
      return;
    }

    const parsed = validateBodyWeightKg(trimmed, unit);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    triggerHapticIfEnabled(hapticsEnabled);
    onSave(parsed.value);
    onClose();
  };

  const handleClear = () => {
    Keyboard.dismiss();
    triggerHapticIfEnabled(hapticsEnabled);
    onSave(null);
    onClose();
  };

  const bottomPadding = Math.max(insets.bottom, 12);

  return (
    <View style={[styles.sheetInner, { paddingBottom: bottomPadding }]}>
      <RootSheetDragHeader
        onDismiss={handleDismiss}
        style={[
          styles.dragHeader,
          { backgroundColor: theme.overlay.sheetSurface },
        ]}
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
        <View
          style={[
            styles.toolbar,
            {
              borderBottomWidth: theme.surface.borderWidth,
              borderBottomColor: theme.surface.border,
            },
          ]}
        >
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Peso corporeo
          </Text>
          <Pressable
            onPress={handleDismiss}
            accessibilityRole="button"
            accessibilityLabel="Chiudi"
            style={({ pressed }) => [
              styles.closeButton,
              { opacity: pressed ? 0.68 : 1 },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={15}
              color={theme.text.secondary}
              weight="bold"
            />
          </Pressable>
        </View>
      </RootSheetDragHeader>

      <View style={styles.body}>
        <Text style={[typography.caption, { color: theme.text.secondary }]}>
          Inserito nel calcolo automatico di volume e 1RM per trazioni, dip ed
          esercizi a corpo libero (anche assistiti).
        </Text>

        <View
          style={[
            styles.inputRow,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: error ? theme.accent.danger : theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(text) => {
              setValue(sanitizeDecimalInput(text, { maxDecimals: 2 }));
              if (error) {
                setError(null);
              }
            }}
            placeholder={unit === 'lb' ? 'Es. 170,5' : 'Es. 77,5'}
            placeholderTextColor={theme.text.muted}
            keyboardType="decimal-pad"
            inputAccessoryViewID={
              Platform.OS === 'ios' ? BODYWEIGHT_ACCESSORY_ID : undefined
            }
            onSubmitEditing={handleConfirmSave}
            style={[
              styles.textInput,
              {
                color: theme.text.primary,
                fontVariant: ['tabular-nums'],
              },
            ]}
            accessibilityLabel={`Peso corporeo in ${unit}`}
          />
          <MonoText variant="body" color={theme.text.secondary}>
            {unit}
          </MonoText>
        </View>

        {Platform.OS === 'ios' ? (
          <InputAccessoryView nativeID={BODYWEIGHT_ACCESSORY_ID}>
            <View
              style={[
                styles.keyboardAccessoryBar,
                {
                  backgroundColor: theme.overlay.sheetSurface,
                  borderTopColor: theme.surface.border,
                },
              ]}
            >
              <Pressable
                onPress={() => Keyboard.dismiss()}
                accessibilityRole="button"
                accessibilityLabel="Chiudi tastiera"
                style={({ pressed }) => [
                  styles.keyboardAccessoryDoneBtn,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    styles.keyboardAccessoryDoneLabel,
                    { color: theme.text.primary },
                  ]}
                >
                  Fatto
                </Text>
              </Pressable>
            </View>
          </InputAccessoryView>
        ) : null}

        {error ? (
          <Text style={[typography.caption, { color: theme.accent.danger }]}>
            {error}
          </Text>
        ) : null}

        <View style={styles.actionsRow}>
          {hasExistingValue ? (
            <Pressable
              onPress={handleClear}
              accessibilityRole="button"
              accessibilityLabel="Rimuovi peso corporeo salvato"
              style={({ pressed }) => [
                styles.secondaryButton,
                {
                  backgroundColor: theme.button.secondaryBg,
                  borderColor: theme.button.secondaryBorder,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Text style={[typography.body, { color: theme.accent.danger }]}>
                Rimuovi
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleConfirmSave}
            accessibilityRole="button"
            accessibilityLabel="Salva peso corporeo"
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text
              style={[
                typography.body,
                styles.primaryLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Salva
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/**
 * Isolated memoized sheet for editing user body weight in Settings.
 * Form typing state lives strictly inside this component so `SettingsScreen`
 * never re-renders on keystrokes or keyboard transitions.
 */
export const BodyWeightEditorSheet = memo(function BodyWeightEditorSheet({
  visible,
  initialBodyWeightKg,
  unit,
  hapticsEnabled,
  onSave,
  onClose,
}: BodyWeightEditorSheetProps) {
  const initialDisplayValue =
    initialBodyWeightKg !== null
      ? formatWeightInputDisplay(initialBodyWeightKg, unit).replace('.', ',')
      : '';

  const handleRequestClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      avoidKeyboard
      onRequestClose={handleRequestClose}
      backdropAccessibilityLabel="Chiudi inserimento peso corporeo"
      zIndex={70}
    >
      {visible ? (
        <BodyWeightSheetBody
          key={`${unit}:${initialDisplayValue}`}
          initialDisplayValue={initialDisplayValue}
          hasExistingValue={initialBodyWeightKg !== null}
          unit={unit}
          hapticsEnabled={hapticsEnabled}
          onSave={onSave}
          onClose={onClose}
        />
      ) : null}
    </RootSheetPortal>
  );
});

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
  },
  dragHeader: {
    minHeight: 76,
    width: '100%',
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
  toolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  closeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  inputRow: {
    minHeight: 54,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  textInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    paddingVertical: spacing.sm,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  secondaryButton: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: {
    fontWeight: '700',
  },
  keyboardAccessoryBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderTopWidth: 0.5,
  },
  keyboardAccessoryDoneBtn: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardAccessoryDoneLabel: {
    fontWeight: '700',
  },
});
