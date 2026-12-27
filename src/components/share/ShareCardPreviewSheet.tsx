import * as Haptics from 'expo-haptics';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckInShareCard } from '@/components/share/CheckInShareCard';
import { PhotoCompareShareCard } from '@/components/share/PhotoCompareShareCard';
import { WorkoutShareCard } from '@/components/share/WorkoutShareCard';
import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import {
  SHARE_CARD_FORMAT_OPTIONS,
  type CheckInShareCardInput,
  type PhotoCompareShareCardInput,
  type ShareCardFormat,
  type WorkoutShareCardInput,
} from '@/domain/shareCardFormat';
import { exportAndShareCardImage } from '@/services/shareCardService';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export type ShareCardPayload =
  | { readonly kind: 'workout'; readonly data: WorkoutShareCardInput }
  | { readonly kind: 'checkin'; readonly data: CheckInShareCardInput }
  | { readonly kind: 'compare'; readonly data: PhotoCompareShareCardInput };

export interface ShareCardPreviewSheetProps {
  readonly visible: boolean;
  readonly payload: ShareCardPayload | null;
  readonly hapticsEnabled?: boolean;
  readonly onClose: () => void;
}

const CANONICAL_CARD_WIDTH = 360;
const CANONICAL_POST_HEIGHT = 450; // 4:5
const CANONICAL_STORY_HEIGHT = 640; // 9:16

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function ShareCardPreviewSheetContent({
  payload,
  hapticsEnabled,
  onExportingChange,
  onClose,
}: {
  readonly payload: ShareCardPayload;
  readonly hapticsEnabled: boolean;
  readonly onExportingChange: (exporting: boolean) => void;
  readonly onClose: () => void;
}) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [format, setFormat] = useState<ShareCardFormat>('4:5');
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const captureViewRef = useRef<ComponentRef<typeof View> | null>(null);
  const isMountedRef = useRef(true);
  const exportingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      exportingRef.current = false;
    };
  }, []);

  const canonicalHeight =
    format === '9:16' ? CANONICAL_STORY_HEIGHT : CANONICAL_POST_HEIGHT;

  // Responsive preview slot fitting cleanly above the action buttons on every device size
  const maxPreviewWidth = Math.min(windowWidth - spacing.lg * 2, 344);
  const maxPreviewHeight = Math.max(
    250,
    Math.min(windowHeight * 0.52, 430),
  );
  const scale = Math.min(
    maxPreviewWidth / CANONICAL_CARD_WIDTH,
    maxPreviewHeight / canonicalHeight,
    1,
  );
  const previewWidth = Math.round(CANONICAL_CARD_WIDTH * scale);
  const previewHeight = Math.round(canonicalHeight * scale);

  const handleClose = () => {
    if (exportingRef.current) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleSharePress = async () => {
    if (exportingRef.current) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    exportingRef.current = true;
    setIsExporting(true);
    onExportingChange(true);
    setErrorMessage(null);

    try {
      const result = await exportAndShareCardImage({
        viewRef: captureViewRef,
        kind: payload.kind,
        format,
        dialogTitle: 'Condividi',
      });

      if (!isMountedRef.current) {
        return;
      }

      if (result.status === 'shared') {
        if (hapticsEnabled && Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          ).catch(() => {});
        }
      } else {
        setErrorMessage(result.message);
      }
    } finally {
      exportingRef.current = false;
      onExportingChange(false);
      if (isMountedRef.current) {
        setIsExporting(false);
      }
    }
  };

  const sheetBg = theme.overlay.sheetSurface;

  return (
    <View style={styles.sheetInner}>
      <RootSheetDragHeader
        onDismiss={handleClose}
        enabled={!isExporting}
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

        <View
          style={[
            styles.toolbar,
            {
              borderBottomWidth: theme.surface.borderWidth,
              borderBottomColor: theme.surface.border,
            },
          ]}
        >
          <View style={styles.toolbarTitleStack}>
            <Text
              numberOfLines={1}
              style={[
                typography.h2,
                styles.toolbarTitle,
                { color: theme.text.primary },
              ]}
            >
              Condividi card
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              Esporta immagine PNG pronta per la condivisione
            </Text>
          </View>

          <Pressable
            onPress={handleClose}
            disabled={isExporting}
            accessibilityRole="button"
            accessibilityLabel="Chiudi anteprima condivisione"
            accessibilityState={{ disabled: isExporting }}
            style={({ pressed }) => [
              styles.closeCircleButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed || isExporting ? 0.65 : 1,
              },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={14}
              color={theme.text.primary}
              weight="semibold"
            />
          </Pressable>
        </View>
      </RootSheetDragHeader>

      <View
        style={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 16) + spacing.xs },
        ]}
      >
        {/* Format Segmented Control: Post 4:5 | Storia 9:16 */}
        <SlidingSegmentedControl
          options={SHARE_CARD_FORMAT_OPTIONS.map(
            (opt): SlidingSegmentedOption<ShareCardFormat> => ({
              value: opt.value,
              label: opt.label,
              accessibilityLabel: opt.accessibilityLabel,
            }),
          )}
          value={format}
          onChange={(nextFormat) => {
            if (isExporting) {
              return;
            }
            setFormat(nextFormat);
            setErrorMessage(null);
          }}
          size="md"
          surface="subtle"
          disabled={isExporting}
          hapticsEnabled={hapticsEnabled}
          accessibilityRole="tablist"
          itemAccessibilityRole="tab"
        />

        {/* Live Card Preview Stage */}
        <View style={styles.previewStage}>
          <View
            style={[
              styles.previewSlot,
              {
                width: previewWidth,
                height: previewHeight,
              },
            ]}
          >
            <View
              style={[
                styles.scaleContainer,
                {
                  width: CANONICAL_CARD_WIDTH,
                  height: canonicalHeight,
                  transform: [{ scale }],
                },
              ]}
            >
              <View
                ref={captureViewRef}
                collapsable={false}
                style={{
                  width: CANONICAL_CARD_WIDTH,
                  height: canonicalHeight,
                }}
              >
                {payload.kind === 'workout' ? (
                  <WorkoutShareCard data={payload.data} format={format} />
                ) : payload.kind === 'checkin' ? (
                  <CheckInShareCard data={payload.data} format={format} />
                ) : (
                  <PhotoCompareShareCard data={payload.data} format={format} />
                )}
              </View>
            </View>
          </View>
        </View>

        {errorMessage ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.accent.danger,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="exclamationmark.circle.fill"
              size={14}
              color={theme.accent.danger}
              weight="semibold"
            />
            <Text
              numberOfLines={2}
              style={[
                typography.caption,
                styles.errorText,
                { color: theme.text.primary },
              ]}
            >
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {/* Footer Actions: Chiudi + Condividi immagine */}
        <View style={styles.footerActionsRow}>
          <Pressable
            onPress={handleClose}
            disabled={isExporting}
            accessibilityRole="button"
            accessibilityLabel="Chiudi"
            accessibilityState={{ disabled: isExporting }}
            style={({ pressed }) => [
              styles.secondaryButton,
              {
                backgroundColor: theme.button.secondaryBg,
                borderColor: theme.button.secondaryBorder,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed || isExporting ? 0.68 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.secondaryLabel,
                { color: theme.button.secondaryText },
              ]}
            >
              Chiudi
            </Text>
          </Pressable>

          <Pressable
            onPress={handleSharePress}
            disabled={isExporting}
            accessibilityRole="button"
            accessibilityLabel="Condividi immagine"
            accessibilityState={{ disabled: isExporting, busy: isExporting }}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed || isExporting ? 0.84 : 1,
                transform: [{ scale: pressed && !isExporting ? 0.985 : 1 }],
              },
            ]}
          >
            {isExporting ? (
              <ActivityIndicator
                size="small"
                color={theme.button.primaryText}
              />
            ) : (
              <AppSymbol
                name="square.and.arrow.up"
                size={16}
                color={theme.button.primaryText}
                weight="semibold"
              />
            )}
            <Text
              numberOfLines={1}
              style={[
                typography.body,
                styles.primaryLabel,
                { color: theme.button.primaryText },
              ]}
            >
              {isExporting ? 'Preparazione...' : 'Condividi immagine'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function ShareCardPreviewSheet({
  visible,
  payload,
  hapticsEnabled = true,
  onClose,
}: ShareCardPreviewSheetProps) {
  const isOpen = visible && payload !== null;
  const [isExporting, setIsExporting] = useState(false);

  const handleRequestClose = () => {
    if (isExporting) {
      return;
    }
    onClose();
  };

  return (
    <RootSheetPortal
      visible={isOpen}
      variant="sheet"
      dismissOnBackdropPress={!isExporting}
      onRequestClose={handleRequestClose}
      backdropAccessibilityLabel="Chiudi anteprima condivisione"
      backdropStrength="strong"
      zIndex={92}
      maxHeight="94%"
    >
      {isOpen && payload ? (
        <ShareCardPreviewSheetContent
          payload={payload}
          hapticsEnabled={hapticsEnabled}
          onExportingChange={setIsExporting}
          onClose={handleRequestClose}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
    maxHeight: '100%',
  },
  dragHeaderArea: {
    width: '100%',
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: radii.pill,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  toolbarTitleStack: {
    flex: 1,
    gap: 2,
  },
  toolbarTitle: {
    fontWeight: '700',
  },
  closeCircleButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  previewStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  previewSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  scaleContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.input,
    ...continuousCurve,
  },
  errorText: {
    flex: 1,
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  secondaryButton: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontWeight: '600',
  },
  primaryButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  primaryLabel: {
    fontWeight: '700',
  },
});
