import * as Haptics from 'expo-haptics';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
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
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import {
  clampPhotoOffsetRatio,
  clampPhotoScale,
  DEFAULT_PHOTO_COMPARE_LAYOUT,
  DEFAULT_PHOTO_FRAME_SCALE,
  formatPhotoZoomLabel,
  getPopulatedCheckInMeasurementOptions,
  hasCheckInBodyFat,
  hasCheckInLeanMass,
  isCompareSlotFramingModified,
  isPhotoFramingModified,
  MAX_PHOTO_FRAME_SCALE,
  MIN_PHOTO_FRAME_SCALE,
  PHOTO_ZOOM_STEP,
  resetCompareSlotFraming,
  resolvePhotoCompareLayout,
  SHARE_CARD_FORMAT_OPTIONS,
  ZERO_PHOTO_OFFSET,
  type CheckInMeasurementKey,
  type CheckInShareCardInput,
  type ComparePhotoSlot,
  type PhotoCompareLayout,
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
const CANONICAL_POST_HEIGHT = 450; // 4:5 -> 1080x1350 @ 3x
const CANONICAL_STORY_HEIGHT = 640; // 9:16 -> 1080x1920 @ 3x

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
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
    | 'mappin.and.ellipse'
    | 'waveform.path'
    | 'figure.strengthtraining.traditional'
    | 'ruler'
    | 'rectangle.split.2x1'
    | 'rectangle.split.1x2';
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

interface ShareCardStateSnapshot {
  readonly format: ShareCardFormat;
  readonly showDate: boolean;
  readonly showWeight: boolean;
  readonly showBodyFat: boolean;
  readonly showLeanMass: boolean;
  readonly visibleMeasurementKeys: readonly CheckInMeasurementKey[] | undefined;
  readonly showPhoto: boolean;
  readonly showGym: boolean;
  readonly compareLayout: PhotoCompareLayout;
  readonly photoOffsetRatio: PhotoFrameOffset;
  readonly photoScale: number;
  readonly beforeOffsetRatio: PhotoFrameOffset;
  readonly beforeScale: number;
  readonly afterOffsetRatio: PhotoFrameOffset;
  readonly afterScale: number;
}

function renderShareCardNode({
  payload,
  state,
  previewScale,
  interactive,
  disableFade,
  onPhotoOffsetRatioChange,
  onPhotoScaleChange,
  onBeforeOffsetRatioChange,
  onBeforeScaleChange,
  onAfterOffsetRatioChange,
  onAfterScaleChange,
  onBeforeInteractStart,
  onAfterInteractStart,
}: {
  readonly payload: ShareCardPayload;
  readonly state: ShareCardStateSnapshot;
  readonly previewScale: number;
  readonly interactive: boolean;
  readonly disableFade: boolean;
  readonly onPhotoOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  readonly onPhotoScaleChange?: (nextScale: number) => void;
  readonly onBeforeOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  readonly onBeforeScaleChange?: (nextScale: number) => void;
  readonly onAfterOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  readonly onAfterScaleChange?: (nextScale: number) => void;
  readonly onBeforeInteractStart?: () => void;
  readonly onAfterInteractStart?: () => void;
}) {
  if (payload.kind === 'workout') {
    return (
      <WorkoutShareCard
        data={{
          ...payload.data,
          showDate: state.showDate,
          showGym: state.showGym,
          showPhoto: state.showPhoto,
        }}
        format={state.format}
        photoOffsetRatio={state.photoOffsetRatio}
        onPhotoOffsetRatioChange={onPhotoOffsetRatioChange}
        photoScale={state.photoScale}
        onPhotoScaleChange={onPhotoScaleChange}
        previewScale={previewScale}
        interactive={interactive}
        disableFade={disableFade}
      />
    );
  }

  if (payload.kind === 'checkin') {
    return (
      <CheckInShareCard
        data={{
          ...payload.data,
          showDate: state.showDate,
          showWeight: state.showWeight,
          showBodyFat: state.showBodyFat,
          showLeanMass: state.showLeanMass,
          visibleMeasurementKeys: state.visibleMeasurementKeys,
        }}
        format={state.format}
        photoOffsetRatio={state.photoOffsetRatio}
        onPhotoOffsetRatioChange={onPhotoOffsetRatioChange}
        photoScale={state.photoScale}
        onPhotoScaleChange={onPhotoScaleChange}
        previewScale={previewScale}
        interactive={interactive}
        disableFade={disableFade}
      />
    );
  }

  return (
    <PhotoCompareShareCard
      data={{
        ...payload.data,
        showDate: state.showDate,
        showWeight: state.showWeight,
        layout: state.compareLayout,
      }}
      format={state.format}
      beforeOffsetRatio={state.beforeOffsetRatio}
      afterOffsetRatio={state.afterOffsetRatio}
      onBeforeOffsetRatioChange={onBeforeOffsetRatioChange}
      onAfterOffsetRatioChange={onAfterOffsetRatioChange}
      beforeScale={state.beforeScale}
      afterScale={state.afterScale}
      onBeforeScaleChange={onBeforeScaleChange}
      onAfterScaleChange={onAfterScaleChange}
      onBeforeInteractStart={onBeforeInteractStart}
      onAfterInteractStart={onAfterInteractStart}
      previewScale={previewScale}
      interactive={interactive}
      disableFade={disableFade}
    />
  );
}

export function ShareCardPreviewSheet({
  visible,
  payload,
  hapticsEnabled = true,
  onClose,
}: ShareCardPreviewSheetProps) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const isOpen = visible && payload !== null;

  const [format, setFormat] = useState<ShareCardFormat>('4:5');
  const [showDate, setShowDate] = useState(true);
  const [showWeight, setShowWeight] = useState(true);
  const [showBodyFat, setShowBodyFat] = useState(true);
  const [showLeanMass, setShowLeanMass] = useState(true);
  const [hiddenMeasurementKeys, setHiddenMeasurementKeys] = useState<
    Partial<Record<CheckInMeasurementKey, boolean>>
  >({});
  const [showPhoto, setShowPhoto] = useState(true);
  const [showGym, setShowGym] = useState(true);
  const [compareLayout, setCompareLayout] = useState<PhotoCompareLayout>(
    DEFAULT_PHOTO_COMPARE_LAYOUT,
  );

  const [photoOffsetRatio, setPhotoOffsetRatio] =
    useState<PhotoFrameOffset>(ZERO_PHOTO_OFFSET);
  const [photoScale, setPhotoScale] = useState<number>(
    DEFAULT_PHOTO_FRAME_SCALE,
  );
  const [beforeOffsetRatio, setBeforeOffsetRatio] =
    useState<PhotoFrameOffset>(ZERO_PHOTO_OFFSET);
  const [beforeScale, setBeforeScale] = useState<number>(
    DEFAULT_PHOTO_FRAME_SCALE,
  );
  const [afterOffsetRatio, setAfterOffsetRatio] =
    useState<PhotoFrameOffset>(ZERO_PHOTO_OFFSET);
  const [afterScale, setAfterScale] = useState<number>(
    DEFAULT_PHOTO_FRAME_SCALE,
  );
  const [activeCompareSlot, setActiveCompareSlot] =
    useState<ComparePhotoSlot>('before');

  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const exportViewRef = useRef<ComponentRef<typeof View> | null>(null);
  const isMountedRef = useRef(true);
  const exportingRef = useRef(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      exportingRef.current = false;
    };
  }, []);

  const initialCompareLayout =
    payload?.kind === 'compare'
      ? resolvePhotoCompareLayout(payload.data.layout)
      : DEFAULT_PHOTO_COMPARE_LAYOUT;

  // Reset controls cleanly each time the sheet opens on a fresh payload
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setFormat('4:5');
      setShowDate(true);
      setShowWeight(true);
      setShowBodyFat(true);
      setShowLeanMass(true);
      setHiddenMeasurementKeys({});
      setShowPhoto(true);
      setShowGym(true);
      setCompareLayout(initialCompareLayout);
      setPhotoOffsetRatio(ZERO_PHOTO_OFFSET);
      setPhotoScale(DEFAULT_PHOTO_FRAME_SCALE);
      setBeforeOffsetRatio(ZERO_PHOTO_OFFSET);
      setBeforeScale(DEFAULT_PHOTO_FRAME_SCALE);
      setAfterOffsetRatio(ZERO_PHOTO_OFFSET);
      setAfterScale(DEFAULT_PHOTO_FRAME_SCALE);
      setActiveCompareSlot('before');
      setErrorMessage(null);
    }
    wasOpenRef.current = isOpen;
  }, [initialCompareLayout, isOpen]);

  const canonicalHeight =
    format === '9:16' ? CANONICAL_STORY_HEIGHT : CANONICAL_POST_HEIGHT;

  const hasCheckInWeight =
    payload?.kind === 'checkin' &&
    hasFinitePositiveNumber(payload.data.weightKg);
  const hasCheckInFat =
    payload?.kind === 'checkin' && hasCheckInBodyFat(payload.data);
  const hasCheckInLean =
    payload?.kind === 'checkin' && hasCheckInLeanMass(payload.data);
  const populatedCheckInMeasurements =
    payload?.kind === 'checkin'
      ? getPopulatedCheckInMeasurementOptions(payload.data)
      : [];
  const visibleMeasurementKeys: readonly CheckInMeasurementKey[] | undefined =
    payload?.kind === 'checkin'
      ? populatedCheckInMeasurements
          .filter((opt) => !hiddenMeasurementKeys[opt.key])
          .map((opt) => opt.key)
      : undefined;

  const hasCompareWeight =
    payload?.kind === 'compare' &&
    (hasFinitePositiveNumber(payload.data.beforeWeightKg) ||
      hasFinitePositiveNumber(payload.data.afterWeightKg));
  const hasWorkoutPhoto =
    payload?.kind === 'workout' &&
    typeof payload.data.photoUri === 'string' &&
    payload.data.photoUri.trim().length > 0;
  const hasWorkoutGym =
    payload?.kind === 'workout' &&
    typeof payload.data.gymName === 'string' &&
    payload.data.gymName.trim().length > 0;

  const hasVisibleDraggablePhoto =
    payload?.kind === 'compare' ||
    (payload?.kind === 'checkin' &&
      typeof payload.data.photoUri === 'string' &&
      payload.data.photoUri.trim().length > 0) ||
    (payload?.kind === 'workout' && hasWorkoutPhoto && showPhoto);

  const compareFramingState = {
    before: { offsetRatio: beforeOffsetRatio, scale: beforeScale },
    after: { offsetRatio: afterOffsetRatio, scale: afterScale },
  };

  const isActivePhotoModified =
    payload?.kind === 'compare'
      ? isCompareSlotFramingModified(compareFramingState, activeCompareSlot)
      : hasVisibleDraggablePhoto &&
        isPhotoFramingModified(photoOffsetRatio, photoScale);

  const activeScale =
    payload?.kind === 'compare'
      ? activeCompareSlot === 'before'
        ? beforeScale
        : afterScale
      : photoScale;

  const applyPhotoScale = (nextRawScale: number) => {
    const nextScale = clampPhotoScale(nextRawScale);
    setPhotoScale(nextScale);
    setPhotoOffsetRatio((prev) =>
      clampPhotoOffsetRatio({
        offsetXRatio: prev.x,
        offsetYRatio: prev.y,
        scale: nextScale,
      }),
    );
  };

  const applyBeforeScale = (nextRawScale: number) => {
    const nextScale = clampPhotoScale(nextRawScale);
    setBeforeScale(nextScale);
    setBeforeOffsetRatio((prev) =>
      clampPhotoOffsetRatio({
        offsetXRatio: prev.x,
        offsetYRatio: prev.y,
        scale: nextScale,
      }),
    );
  };

  const applyAfterScale = (nextRawScale: number) => {
    const nextScale = clampPhotoScale(nextRawScale);
    setAfterScale(nextScale);
    setAfterOffsetRatio((prev) =>
      clampPhotoOffsetRatio({
        offsetXRatio: prev.x,
        offsetYRatio: prev.y,
        scale: nextScale,
      }),
    );
  };

  const handleStepZoom = (delta: number) => {
    if (isExporting) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    if (payload?.kind === 'compare') {
      if (activeCompareSlot === 'before') {
        applyBeforeScale(beforeScale + delta);
      } else {
        applyAfterScale(afterScale + delta);
      }
      return;
    }
    applyPhotoScale(photoScale + delta);
  };

  const handleResetPhotoFraming = () => {
    if (isExporting) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    if (payload?.kind === 'compare') {
      const next = resetCompareSlotFraming(
        compareFramingState,
        activeCompareSlot,
      );
      setBeforeOffsetRatio(next.before.offsetRatio);
      setBeforeScale(next.before.scale);
      setAfterOffsetRatio(next.after.offsetRatio);
      setAfterScale(next.after.scale);
      return;
    }
    setPhotoOffsetRatio(ZERO_PHOTO_OFFSET);
    setPhotoScale(DEFAULT_PHOTO_FRAME_SCALE);
  };

  const handleToggleMeasurementKey = (key: CheckInMeasurementKey) => {
    if (isExporting) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    setHiddenMeasurementKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleRequestClose = () => {
    if (exportingRef.current) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleSharePress = async () => {
    if (!payload || exportingRef.current) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    exportingRef.current = true;
    setIsExporting(true);
    setErrorMessage(null);

    try {
      const result = await exportAndShareCardImage({
        viewRef: exportViewRef,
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
      if (isMountedRef.current) {
        setIsExporting(false);
      }
    }
  };

  // Responsive preview slot fitting cleanly above controls and action buttons
  const maxPreviewWidth = Math.min(windowWidth - spacing.lg * 2, 344);
  const maxPreviewHeight = Math.max(
    210,
    Math.min(
      windowHeight * (hasVisibleDraggablePhoto ? 0.42 : 0.47),
      hasVisibleDraggablePhoto ? 356 : 398,
    ),
  );
  const previewScale = Math.min(
    maxPreviewWidth / CANONICAL_CARD_WIDTH,
    maxPreviewHeight / canonicalHeight,
    1,
  );
  const previewWidth = Math.round(CANONICAL_CARD_WIDTH * previewScale);
  const previewHeight = Math.round(canonicalHeight * previewScale);

  const cardStateSnapshot: ShareCardStateSnapshot = {
    format,
    showDate,
    showWeight,
    showBodyFat,
    showLeanMass,
    visibleMeasurementKeys,
    showPhoto,
    showGym,
    compareLayout,
    photoOffsetRatio,
    photoScale,
    beforeOffsetRatio,
    beforeScale,
    afterOffsetRatio,
    afterScale,
  };

  const canZoomOut = activeScale > MIN_PHOTO_FRAME_SCALE + 0.005;
  const canZoomIn = activeScale < MAX_PHOTO_FRAME_SCALE - 0.005;
  const sheetBg = theme.overlay.sheetSurface;

  return (
    <>
      {/* Dedicated Offscreen Full-Density Export Node (zero CSS scale transform,
          unclipped container, renderToHardwareTextureAndroid={false}) */}
      {isOpen && payload ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          renderToHardwareTextureAndroid={false}
          style={styles.offscreenExportHost}
        >
          <View
            ref={exportViewRef}
            collapsable={false}
            renderToHardwareTextureAndroid={false}
            style={{
              width: CANONICAL_CARD_WIDTH,
              height: canonicalHeight,
            }}
          >
            {renderShareCardNode({
              payload,
              state: cardStateSnapshot,
              previewScale: 1,
              interactive: false,
              disableFade: true,
            })}
          </View>
        </View>
      ) : null}

      <RootSheetPortal
        visible={isOpen}
        variant="sheet"
        dismissOnBackdropPress={!isExporting}
        onRequestClose={handleRequestClose}
        backdropAccessibilityLabel="Chiudi anteprima condivisione"
        backdropStrength="strong"
        zIndex={92}
        maxHeight="95%"
      >
        {isOpen && payload ? (
          <View style={styles.sheetInner}>
            <RootSheetDragHeader
              onDismiss={handleRequestClose}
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
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Esporta PNG HD ({format === '9:16' ? '1080×1920' : '1080×1350'})
                  </Text>
                </View>

                <Pressable
                  onPress={handleRequestClose}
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

              {/* Horizontally Scrollable Visibility Toggles Row */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.toggleScrollContent}
                style={styles.toggleScroll}
              >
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
                ) : payload.kind === 'checkin' ? (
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
                    {hasCheckInWeight ? (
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
                    {hasCheckInFat ? (
                      <ShareToggleChip
                        label="Massa grassa"
                        icon="waveform.path"
                        active={showBodyFat}
                        disabled={isExporting}
                        onPress={() => {
                          triggerLightHaptic(hapticsEnabled);
                          setShowBodyFat((prev) => !prev);
                        }}
                      />
                    ) : null}
                    {hasCheckInLean ? (
                      <ShareToggleChip
                        label="Massa magra"
                        icon="figure.strengthtraining.traditional"
                        active={showLeanMass}
                        disabled={isExporting}
                        onPress={() => {
                          triggerLightHaptic(hapticsEnabled);
                          setShowLeanMass((prev) => !prev);
                        }}
                      />
                    ) : null}
                    {populatedCheckInMeasurements.map((opt) => (
                      <ShareToggleChip
                        key={opt.key}
                        label={opt.label}
                        icon="ruler"
                        active={!hiddenMeasurementKeys[opt.key]}
                        disabled={isExporting}
                        onPress={() => handleToggleMeasurementKey(opt.key)}
                      />
                    ))}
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
                    {hasCompareWeight ? (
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
                    <ShareToggleChip
                      label={
                        compareLayout === 'vertical'
                          ? 'Impilate'
                          : 'Affiancate'
                      }
                      icon={
                        compareLayout === 'vertical'
                          ? 'rectangle.split.1x2'
                          : 'rectangle.split.2x1'
                      }
                      active={compareLayout === 'vertical'}
                      disabled={isExporting}
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setCompareLayout((prev) =>
                          prev === 'horizontal' ? 'vertical' : 'horizontal',
                        );
                      }}
                    />
                  </>
                )}
              </ScrollView>

              {/* Live Interactive Card Preview Stage */}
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
                        transform: [{ scale: previewScale }],
                      },
                    ]}
                  >
                    <View
                      style={{
                        width: CANONICAL_CARD_WIDTH,
                        height: canonicalHeight,
                      }}
                    >
                      {renderShareCardNode({
                        payload,
                        state: cardStateSnapshot,
                        previewScale,
                        interactive: !isExporting,
                        disableFade: false,
                        onPhotoOffsetRatioChange: setPhotoOffsetRatio,
                        onPhotoScaleChange: applyPhotoScale,
                        onBeforeOffsetRatioChange: setBeforeOffsetRatio,
                        onBeforeScaleChange: applyBeforeScale,
                        onAfterOffsetRatioChange: setAfterOffsetRatio,
                        onAfterScaleChange: applyAfterScale,
                        onBeforeInteractStart: () =>
                          setActiveCompareSlot('before'),
                        onAfterInteractStart: () =>
                          setActiveCompareSlot('after'),
                      })}
                    </View>
                  </View>
                </View>
              </View>

              {/* One-Handed Photo Zoom + Compare Slot Selector + Centra Controls
                  (strictly OUTSIDE the exported card node) */}
              {hasVisibleDraggablePhoto ? (
                <View style={styles.photoControlsBar}>
                  {payload.kind === 'compare' ? (
                    <View
                      style={[
                        styles.compareSlotSwitch,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic(hapticsEnabled);
                          setActiveCompareSlot('before');
                        }}
                        disabled={isExporting}
                        accessibilityRole="tab"
                        accessibilityState={{
                          selected: activeCompareSlot === 'before',
                        }}
                        accessibilityLabel="Seleziona Foto Prima per lo zoom"
                        style={[
                          styles.compareSlotPill,
                          activeCompareSlot === 'before' && {
                            backgroundColor: theme.brand.soft,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.micro,
                            styles.compareSlotLabel,
                            {
                              color:
                                activeCompareSlot === 'before'
                                  ? theme.brand.accentText
                                  : theme.text.secondary,
                            },
                          ]}
                        >
                          Prima
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic(hapticsEnabled);
                          setActiveCompareSlot('after');
                        }}
                        disabled={isExporting}
                        accessibilityRole="tab"
                        accessibilityState={{
                          selected: activeCompareSlot === 'after',
                        }}
                        accessibilityLabel="Seleziona Foto Dopo per lo zoom"
                        style={[
                          styles.compareSlotPill,
                          activeCompareSlot === 'after' && {
                            backgroundColor: theme.brand.soft,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.micro,
                            styles.compareSlotLabel,
                            {
                              color:
                                activeCompareSlot === 'after'
                                  ? theme.brand.accentText
                                  : theme.text.secondary,
                            },
                          ]}
                        >
                          Dopo
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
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
                        Trascina o pizzica
                      </Text>
                    </View>
                  )}

                  <View style={styles.zoomRightCluster}>
                    {isActivePhotoModified ? (
                      <Pressable
                        onPress={handleResetPhotoFraming}
                        disabled={isExporting}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={
                          payload.kind === 'compare'
                            ? activeCompareSlot === 'before'
                              ? 'Centra inquadratura Foto Prima'
                              : 'Centra inquadratura Foto Dopo'
                            : 'Centra inquadratura e ripristina zoom'
                        }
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

                    <View
                      style={[
                        styles.zoomStepperPill,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => handleStepZoom(-PHOTO_ZOOM_STEP)}
                        disabled={!canZoomOut || isExporting}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel="Riduci zoom foto"
                        accessibilityState={{
                          disabled: !canZoomOut || isExporting,
                        }}
                        style={({ pressed }) => [
                          styles.zoomStepBtn,
                          {
                            opacity:
                              !canZoomOut || isExporting
                                ? 0.3
                                : pressed
                                  ? 0.65
                                  : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="minus"
                          size={12}
                          color={theme.text.primary}
                          weight="bold"
                        />
                      </Pressable>

                      <MonoText
                        variant="micro"
                        color={theme.text.primary}
                        style={styles.zoomValueText}
                      >
                        {formatPhotoZoomLabel(activeScale)}
                      </MonoText>

                      <Pressable
                        onPress={() => handleStepZoom(PHOTO_ZOOM_STEP)}
                        disabled={!canZoomIn || isExporting}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel="Aumenta zoom foto"
                        accessibilityState={{
                          disabled: !canZoomIn || isExporting,
                        }}
                        style={({ pressed }) => [
                          styles.zoomStepBtn,
                          {
                            opacity:
                              !canZoomIn || isExporting
                                ? 0.3
                                : pressed
                                  ? 0.65
                                  : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="plus"
                          size={12}
                          color={theme.text.primary}
                          weight="bold"
                        />
                      </Pressable>
                    </View>
                  </View>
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
                  onPress={handleRequestClose}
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
                  accessibilityState={{
                    disabled: isExporting,
                    busy: isExporting,
                  }}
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
        ) : null}
      </RootSheetPortal>
    </>
  );
}

const styles = StyleSheet.create({
  offscreenExportHost: {
    position: 'absolute',
    left: -9999,
    top: 0,
    opacity: 1,
    overflow: 'visible',
  },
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
  toggleScroll: {
    flexGrow: 0,
    marginHorizontal: -spacing.lg,
  },
  toggleScrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xs + 2,
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
  },
  toggleChip: {
    minHeight: 34,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  toggleChipLabel: {
    fontWeight: '600',
  },
  previewStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  previewSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  scaleContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs + 2,
    minHeight: 36,
  },
  panHintLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  panHintText: {
    flexShrink: 1,
  },
  compareSlotSwitch: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    gap: 2,
  },
  compareSlotPill: {
    minHeight: 28,
    paddingHorizontal: 9,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareSlotLabel: {
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
  },
  zoomRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  zoomStepperPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    paddingHorizontal: 3,
    gap: 2,
  },
  zoomStepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomValueText: {
    minWidth: 38,
    textAlign: 'center',
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
  },
  recenterButton: {
    minHeight: 34,
    paddingHorizontal: 10,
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  errorText: {
    flex: 1,
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: 2,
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
