import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  IOSWheelPicker,
  type WheelPickerOption,
} from '@/components/ui/IOSWheelPicker';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
  type RootSheetVariant,
} from '@/components/ui/RootSheetPortal';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface MultiSelectOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly sfSymbol?: SFSymbol;
}

interface BasePickerDrawerProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  variant?: RootSheetVariant;
  onClose: () => void;
  extraBottomPadding?: number;
}

export interface WheelPickerDrawerProps<T extends string | number = string>
  extends BasePickerDrawerProps {
  mode: 'wheel';
  options: readonly WheelPickerOption<T>[];
  selectedValue: T;
  onValueChange: (value: T) => void;
  mono?: boolean;
}

export interface MultiSelectPickerDrawerProps<T extends string = string>
  extends BasePickerDrawerProps {
  mode: 'multiSelect';
  options: readonly MultiSelectOption<T>[];
  selectedValues: readonly T[];
  onToggleValue: (value: T) => void;
  onClearAll: () => void;
}

export type PickerDrawerProps<T extends string | number = string> =
  | WheelPickerDrawerProps<T>
  | MultiSelectPickerDrawerProps<Extract<T, string>>;

/** Soglia verticale intenzionale (pt) per chiudere con swipe-down dalla fascia superiore. */
export const DRAWER_DISMISS_DISTANCE_PT = 60;
/** Velocità minima (pt/s) verso il basso per chiudere con un flick deciso. */
export const DRAWER_DISMISS_VELOCITY = 600;

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function triggerSelectionHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

export function PickerDrawer<T extends string | number = string>(
  props: PickerDrawerProps<T>,
) {
  const {
    visible,
    title,
    subtitle,
    variant = 'sheet',
    onClose,
    extraBottomPadding = 0,
  } = props;
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  // Local draft value for wheel mode: initialized ONLY when the drawer opens
  // (visible transitions false -> true) and committed to parent ONLY on "Fine".
  const [draftWheelValue, setDraftWheelValue] = useState<T | undefined>(() =>
    props.mode === 'wheel' ? props.selectedValue : undefined,
  );
  const wasVisibleRef = useRef(visible);

  useEffect(() => {
    const justOpened = visible && !wasVisibleRef.current;
    wasVisibleRef.current = visible;
    if (justOpened && props.mode === 'wheel') {
      setDraftWheelValue(props.selectedValue);
    }
  }, [visible, props]);

  const handleClose = () => {
    triggerLightHaptic();
    onClose();
  };

  const handleConfirm = () => {
    triggerLightHaptic();
    if (
      props.mode === 'wheel' &&
      draftWheelValue !== undefined &&
      draftWheelValue !== props.selectedValue
    ) {
      props.onValueChange(draftWheelValue);
    }
    onClose();
  };

  const isCentered = variant === 'center';
  const sheetBg = theme.overlay.sheetSurface;
  const drawerBottomPadding = isCentered
    ? spacing.md
    : Math.max(insets.bottom, 12) + extraBottomPadding;

  const toolbarContent = (
    <View
      style={[
        styles.toolbar,
        isCentered && styles.toolbarCentered,
        {
          borderBottomWidth: theme.surface.borderWidth,
          borderBottomColor: theme.surface.border,
        },
      ]}
    >
      <View style={styles.toolbarTitleGroup}>
        <View style={styles.toolbarTitleStack}>
          <Text
            numberOfLines={1}
            style={[
              typography.h2,
              styles.toolbarTitle,
              { color: theme.text.primary },
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {props.mode === 'multiSelect' && props.selectedValues.length > 0 ? (
          <View
            style={[
              styles.selectedCountPill,
              { backgroundColor: theme.accent.positiveSoft },
            ]}
          >
            <MonoText variant="micro" color={theme.accent.positive}>
              {props.selectedValues.length}
            </MonoText>
          </View>
        ) : null}
      </View>

      <View style={styles.toolbarActions}>
        {props.mode === 'multiSelect' && props.selectedValues.length > 0 ? (
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              props.onClearAll();
            }}
            accessibilityRole="button"
            accessibilityLabel="Azzera selezione"
            style={({ pressed }) => [
              styles.clearActionButton,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Text style={[typography.caption, { color: theme.accent.danger }]}>
              Azzera
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={handleConfirm}
          accessibilityRole="button"
          accessibilityLabel="Conferma e chiudi selettore"
          style={({ pressed }) => [
            styles.doneButton,
            {
              backgroundColor: theme.button.primaryBg,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              styles.doneLabel,
              { color: theme.button.primaryText },
            ]}
          >
            Fine
          </Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <RootSheetPortal
      visible={visible}
      variant={variant}
      onRequestClose={handleClose}
      backdropAccessibilityLabel="Chiudi pannello di selezione"
      zIndex={60}
      maxWidth={380}
    >
      {visible ? (
        <View
          style={[
            styles.innerContainer,
            {
              paddingBottom: drawerBottomPadding,
            },
          ]}
        >
          {isCentered ? (
            <View style={{ backgroundColor: sheetBg }}>{toolbarContent}</View>
          ) : (
            <RootSheetDragHeader
              onDismiss={handleClose}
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
              {toolbarContent}
            </RootSheetDragHeader>
          )}

          {/* Body */}
          {props.mode === 'wheel' ? (
            <View style={styles.wheelBody}>
              <IOSWheelPicker
                options={props.options}
                selectedValue={draftWheelValue ?? props.selectedValue}
                onValueChange={setDraftWheelValue}
                mono={props.mono}
                fadeBaseColor={sheetBg}
              />
            </View>
          ) : (
            <FlatList
              data={props.options}
              keyExtractor={(item) => item.value}
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              style={styles.multiList}
              contentContainerStyle={styles.multiListContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              ItemSeparatorComponent={() => (
                <View
                  style={[
                    styles.rowSeparator,
                    { backgroundColor: theme.surface.border },
                  ]}
                />
              )}
              renderItem={({ item }) => {
                const isSelected = props.selectedValues.includes(item.value);
                return (
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      props.onToggleValue(item.value);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={item.label}
                    style={({ pressed }) => [
                      styles.multiRow,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <View style={styles.multiRowLeft}>
                      {item.sfSymbol ? (
                        <AppSymbol
                          name={item.sfSymbol}
                          size={16}
                          color={
                            isSelected
                              ? theme.accent.positive
                              : theme.text.secondary
                          }
                          weight="semibold"
                        />
                      ) : null}
                      <Text
                        style={[
                          typography.body,
                          isSelected && styles.multiRowTextSelected,
                          {
                            color: isSelected
                              ? theme.text.primary
                              : theme.text.secondary,
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </View>

                    <AppSymbol
                      name={isSelected ? 'checkmark.circle.fill' : 'circle'}
                      size={20}
                      color={
                        isSelected ? theme.accent.positive : theme.text.muted
                      }
                      weight="semibold"
                    />
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  innerContainer: {
    width: '100%',
  },
  dragHeaderArea: {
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
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  toolbarCentered: {
    minHeight: 62,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  toolbarTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  toolbarTitleStack: {
    flex: 1,
    gap: 1,
  },
  toolbarTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  selectedCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  clearActionButton: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    minHeight: touchTargets.min,
    minWidth: 68,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: {
    fontWeight: '700',
  },
  wheelBody: {
    paddingVertical: spacing.sm,
  },
  multiList: {
    maxHeight: 290,
  },
  multiListContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  multiRow: {
    minHeight: touchTargets.sessionControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  multiRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  multiRowTextSelected: {
    fontWeight: '600',
  },
  rowSeparator: {
    height: 0.5,
  },
});
