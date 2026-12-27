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
  isPhotoOffsetMoved,
  SHARE_CARD_FORMAT_OPTIONS,
  ZERO_PHOTO_OFFSET,
  type CheckInShareCardInput,
  type PhotoCompareShareCardInput,
  type PhotoFrameOffset,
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

function hasFinitePositiveNumber(value: number | null | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

interface ShareToggleChipProps {
  readonly label: string;
  readonly icon:
    | 'calendar'
    | 'scalemass'
    | 'photo'
    | 'mappin.and.ellipse';
  readonly active: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

function ShareToggleChip({
  label,
  icon,
  active,
  disabled,
  onPress,
}: ShareToggleChipProps) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="switch"
      accessibilityLabel={`Mostra ${label}`}
      accessibilityState={{ checked: active, disabled }}
      style={({ pressed }) => [
        styles.toggleChip,
        {
          backgroundColor: active
            ? theme.brand.soft
            : theme.surface.cardSubtle,
          borderColor: active ? theme.brand.border : theme.surface.border,
          borderWidth: theme.surface.borderWidth,
          opacity: pressed || disabled ? 0.72 : 1,
        },
      ]}
    >
      <AppSymbol
        name={icon}
        size={13}
        color={active ? theme.brand.accentText : theme.text.muted}
        weight="semibold"
      />
      <Text
        numberOfLines={1}
        style={[
          typography.caption,
          styles.toggleChipLabel,
          { color: active ? theme.brand.accentText : theme.text.secondary },
        ]}
      >
        {label}
      </Text>
      <AppSymbol
        name={active ? 'checkmark.circle.fill' : 'circle'}
        size={13}
        color={active ? theme.brand.accentText : theme.text.muted}
        weight="semibold"
      />
    </Pressable>
  );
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
  const [showDate, setShowDate] = useState(true);
  const [showWeight, setShowWeight] = useState(true);
  const [showPhoto, setShowPhoto] = useState(true);
  const [showGym, setShowGym] = useState(true);
  const [photoOffset, setPhotoOffset] =
    useState<PhotoFrameOffset>(ZERO_PHOTO_OFFSET);
  const [beforeOffset, setBeforeOffset] =
    useState<PhotoFrameOffset>(ZERO_PHOTO_OFFSET);
  const [afterOffset, setAfterOffset] =
    useState<PhotoFrameOffset>(ZERO_PHOTO_OFFSET);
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

  const hasCheckInWeight =
    payload.kind === 'checkin' &&
    hasFinitePositiveNumber(payload.data.weightKg);
  const hasCompareWeight =
    payload.kind === 'compare' &&
    (hasFinitePositiveNumber(payload.data.beforeWeightKg) ||
      hasFinitePositiveNumber(payload.data.afterWeightKg));
  const hasWorkoutPhoto =
    payload.kind === 'workout' &&
    typeof payload.data.photoUri === 'string' &&
    payload.data.photoUri.trim().length > 0;
  const hasWorkoutGym =
    payload.kind === 'workout' &&
    typeof payload.data.gymName === 'string' &&
    payload.data.gymName.trim().length > 0;

  const hasVisibleDraggablePhoto =
    payload.kind === 'compare' ||
    (payload.kind === 'checkin' &&
      typeof payload.data.photoUri === 'string' &&
      payload.data.photoUri.trim().length > 0) ||
    (payload.kind === 'workout' && hasWorkoutPhoto && showPhoto);

  const hasAnyPhotoMoved =
    payload.kind === 'compare'
      ? isPhotoOffsetMoved(beforeOffset) || isPhotoOffsetMoved(afterOffset)
      : hasVisibleDraggablePhoto && isPhotoOffsetMoved(photoOffset);

  const handleResetPhotoOffsets = () => {
    if (isExporting) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    setPhotoOffset(ZERO_PHOTO_OFFSET);
    setBeforeOffset(ZERO_PHOTO_OFFSET);
    setAfterOffset(ZERO_PHOTO_OFFSET);
  };

  // Responsive preview slot fitting cleanly above the controls and action buttons
  const maxPreviewWidth = Math.min(windowWidth - spacing.lg * 2, 344);
  const maxPreviewHeight = Math.max(
    220,
    Math.min(
      windowHeight * (hasVisibleDraggablePhoto ? 0.45 : 0.48),
      hasVisibleDraggablePhoto ? 380 : 405,
    ),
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

        {/* Visibility Toggles Row */}
        <View style={styles.toggleRow}>
          {payload.kind === 'workout' ? (
            <>
              {hasWorkoutPhoto ? (
                <ShareToggleChip
                  label="Foto"
                  icon="photo"
                  active={showPhoto}
                  disabled={isExporting}
                  onPress={() => {
                    triggerLightHaptic(hapticsEnabled);
                    setShowPhoto((prev) => !prev);
                  }}
                />
              ) : null}
              <ShareToggleChip
                label="Data"
                icon="calendar"
                active={showDate}
                disabled={isExporting}
                onPress={() => {
                  triggerLightHaptic(hapticsEnabled);
                  setShowDate((prev) => !prev);
                }}
              />
              {hasWorkoutGym ? (
                <ShareToggleChip
                  label="Palestra"
                  icon="mappin.and.ellipse"
                  active={showGym}
                  disabled={isExporting}
                  onPress={() => {
                    triggerLightHaptic(hapticsEnabled);
                    setShowGym((prev) => !prev);
                  }}
                />
              ) : null}
            </>
          ) : (
            <>
              <ShareToggleChip
                label="Data"
                icon="calendar"
                active={showDate}
                disabled={isExporting}
                onPress={() => {
                  triggerLightHaptic(hapticsEnabled);
                  setShowDate((prev) => !prev);
                }}
              />
              {hasCheckInWeight || hasCompareWeight ? (
                <ShareToggleChip
                  label="Peso"
                  icon="scalemass"
                  active={showWeight}
                  disabled={isExporting}
                  onPress={() => {
                    triggerLightHaptic(hapticsEnabled);
                    setShowWeight((prev) => !prev);
                  }}
                />
              ) : null}
            </>
          )}
        </View>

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
                  <WorkoutShareCard
                    data={{
                      ...payload.data,
                      showDate,
                      showGym,
                      showPhoto,
                    }}
                    format={format}
                    photoOffset={photoOffset}
                    onPhotoOffsetChange={setPhotoOffset}
                    previewScale={scale}
                    interactive={!isExporting}
                  />
                ) : payload.kind === 'checkin' ? (
                  <CheckInShareCard
                    data={{
                      ...payload.data,
                      showDate,
                      showWeight,
                    }}
                    format={format}
                    photoOffset={photoOffset}
                    onPhotoOffsetChange={setPhotoOffset}
                    previewScale={scale}
                    interactive={!isExporting}
                  />
                ) : (
                  <PhotoCompareShareCard
                    data={{
                      ...payload.data,
                      showDate,
                      showWeight,
                    }}
                    format={format}
                    beforeOffset={beforeOffset}
                    afterOffset={afterOffset}
                    onBeforeOffsetChange={setBeforeOffset}
                    onAfterOffsetChange={setAfterOffset}
                    previewScale={scale}
                    interactive={!isExporting}
                  />
                )}
              </View>
            </View>
          </View>
        </View>

        {/* Photo Framing Hint + Reset Button (strictly OUTSIDE captureViewRef) */}
        {hasVisibleDraggablePhoto ? (
          <View style={styles.panHintRow}>
            <View style={styles.panHintLeft}>
              <AppSymbol
                name="hand.draw"
                size={12}
                color={theme.text.muted}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.microSubtle,
                  styles.panHintText,
                  { color: theme.text.muted },
                ]}
              >
                Trascina la foto per inquadrarla
              </Text>
            </View>

            {hasAnyPhotoMoved ? (
              <Pressable
                onPress={handleResetPhotoOffsets}
                disabled={isExporting}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Centra inquadratura foto"
                style={({ pressed }) => [
                  styles.recenterButton,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed || isExporting ? 0.68 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="arrow.counterclockwise"
                  size={11}
                  color={theme.text.primary}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.micro,
                    styles.recenterLabel,
                    { color: theme.text.primary },
                  ]}
                >
                  Centra
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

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
    gap: spacing.sm + 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  toggleChip: {
    minHeight: 36,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toggleChipLabel: {
    fontWeight: '600',
  },
  previewStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  panHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 28,
    paddingHorizontal: 2,
  },
  panHintLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  panHintText: {
    flexShrink: 1,
  },
  recenterButton: {
    minHeight: 28,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  recenterLabel: {
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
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
