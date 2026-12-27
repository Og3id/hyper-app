import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import { DraggableFramedPhoto } from '@/components/share/DraggableFramedPhoto';
import {
  ShareCardPreviewSheet,
  type ShareCardPayload,
} from '@/components/share/ShareCardPreviewSheet';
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
  buildComparisonPair,
  filterAndSortProgressPhotos,
  formatProgressPhotoWeight,
  formatTakenDateShort,
  getProgressPhotoPoseLabel,
  PROGRESS_PHOTO_POSE_OPTIONS,
  PROGRESS_PHOTO_POSES,
  resolveInitialComparisonIds,
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import {
  clampPhotoOffsetRatio,
  clampPhotoScale,
  COMPARE_DEFAULT_PHOTO_SCALE,
  COMPARE_MAX_PHOTO_SCALE,
  COMPARE_ZOOM_STEP,
  createDefaultCompareFramingState,
  DEFAULT_PHOTO_COMPARE_LAYOUT,
  formatPhotoZoomLabel,
  isCompareSlotFramingModified,
  MIN_PHOTO_FRAME_SCALE,
  resetCompareSlotFraming,
  type ComparePhotoFramingState,
  type ComparePhotoSlot,
  type PhotoCompareLayout,
  type PhotoFrameOffset,
} from '@/domain/shareCardFormat';
import type { WeightUnit } from '@/domain/units';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface ProgressPhotoCompareSheetProps {
  readonly visible: boolean;
  readonly photos: readonly ProgressPhoto[];
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly initialPose?: ProgressPhotoPose;
  readonly initialPhotoId?: string | null;
  readonly onClose: () => void;
}

type ActiveSlotPicker = 'left' | 'right' | null;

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

function resolveInitialComparePose(
  photos: readonly ProgressPhoto[],
  preferred?: ProgressPhotoPose,
): ProgressPhotoPose {
  if (preferred) {
    const count = photos.filter((p) => p.pose === preferred).length;
    if (count >= 2) {
      return preferred;
    }
  }
  for (const pose of PROGRESS_PHOTO_POSES) {
    if (photos.filter((p) => p.pose === pose).length >= 2) {
      return pose;
    }
  }
  return preferred ?? 'front';
}

function ProgressPhotoCompareSheetContent({
  photos,
  weightUnit,
  hapticsEnabled,
  initialPose,
  initialPhotoId,
  onClose,
}: Omit<ProgressPhotoCompareSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { theme, isHighContrast } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();

  const compareStageHeight = Math.round(
    Math.min(Math.max(windowHeight * 0.36, 250), 330),
  );
  const verticalStageHeight = Math.round(
    Math.min(Math.max(windowHeight * 0.42, 300), 370),
  );

  const [initialSelection] = useState(() => {
    const resolvedPose = resolveInitialComparePose(photos, initialPose);
    const resolvedIds = resolveInitialComparisonIds(
      photos,
      resolvedPose,
      initialPhotoId,
    );
    return {
      pose: resolvedPose,
      leftId: resolvedIds.leftId,
      rightId: resolvedIds.rightId,
    };
  });

  const [selectedPose, setSelectedPose] = useState<ProgressPhotoPose>(
    initialSelection.pose,
  );
  const [leftId, setLeftId] = useState<string | null>(initialSelection.leftId);
  const [rightId, setRightId] = useState<string | null>(
    initialSelection.rightId,
  );
  const [activeSlotPicker, setActiveSlotPicker] =
    useState<ActiveSlotPicker>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [compareLayout, setCompareLayout] = useState<PhotoCompareLayout>(
    DEFAULT_PHOTO_COMPARE_LAYOUT,
  );
  const [activeCompareSlot, setActiveCompareSlot] =
    useState<ComparePhotoSlot>('before');
  const [compareFraming, setCompareFraming] =
    useState<ComparePhotoFramingState>(() =>
      createDefaultCompareFramingState(
        COMPARE_DEFAULT_PHOTO_SCALE,
        COMPARE_MAX_PHOTO_SCALE,
      ),
    );

  const posePhotos = filterAndSortProgressPhotos(photos, selectedPose);
  const comparison = buildComparisonPair(
    photos,
    selectedPose,
    leftId,
    rightId,
    weightUnit,
  );

  const activeScale =
    activeCompareSlot === 'before'
      ? compareFraming.before.scale
      : compareFraming.after.scale;
  const canZoomOut = activeScale > MIN_PHOTO_FRAME_SCALE + 0.005;
  const canZoomIn = activeScale < COMPARE_MAX_PHOTO_SCALE - 0.005;
  const isActiveSlotModified = isCompareSlotFramingModified(
    compareFraming,
    activeCompareSlot,
    COMPARE_DEFAULT_PHOTO_SCALE,
    COMPARE_MAX_PHOTO_SCALE,
  );

  const updateSlotOffsetRatio = (
    slot: ComparePhotoSlot,
    nextRatio: PhotoFrameOffset,
  ) => {
    setCompareFraming((prev) => {
      const current = slot === 'before' ? prev.before : prev.after;
      const clamped = clampPhotoOffsetRatio({
        offsetXRatio: nextRatio.x,
        offsetYRatio: nextRatio.y,
        scale: current.scale,
        maxScale: COMPARE_MAX_PHOTO_SCALE,
      });
      if (slot === 'before') {
        return {
          before: { ...prev.before, offsetRatio: clamped },
          after: prev.after,
        };
      }
      return {
        before: prev.before,
        after: { ...prev.after, offsetRatio: clamped },
      };
    });
  };

  const updateSlotScale = (slot: ComparePhotoSlot, nextRawScale: number) => {
    const nextScale = clampPhotoScale(nextRawScale, COMPARE_MAX_PHOTO_SCALE);
    setCompareFraming((prev) => {
      const current = slot === 'before' ? prev.before : prev.after;
      const clampedRatio = clampPhotoOffsetRatio({
        offsetXRatio: current.offsetRatio.x,
        offsetYRatio: current.offsetRatio.y,
        scale: nextScale,
        maxScale: COMPARE_MAX_PHOTO_SCALE,
      });
      if (slot === 'before') {
        return {
          before: { offsetRatio: clampedRatio, scale: nextScale },
          after: prev.after,
        };
      }
      return {
        before: prev.before,
        after: { offsetRatio: clampedRatio, scale: nextScale },
      };
    });
  };

  const handleStepZoom = (delta: number) => {
    triggerSelectionHaptic(hapticsEnabled);
    updateSlotScale(activeCompareSlot, activeScale + delta);
  };

  const handleRecenterActiveSlot = () => {
    triggerLightHaptic(hapticsEnabled);
    setCompareFraming((prev) =>
      resetCompareSlotFraming(
        prev,
        activeCompareSlot,
        COMPARE_DEFAULT_PHOTO_SCALE,
        COMPARE_MAX_PHOTO_SCALE,
      ),
    );
  };

  const handleSelectLayout = (nextLayout: PhotoCompareLayout) => {
    if (nextLayout === compareLayout) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setCompareLayout(nextLayout);
    setCompareFraming((prev) => ({
      before: {
        scale: prev.before.scale,
        offsetRatio: clampPhotoOffsetRatio({
          offsetXRatio: prev.before.offsetRatio.x,
          offsetYRatio: prev.before.offsetRatio.y,
          scale: prev.before.scale,
          maxScale: COMPARE_MAX_PHOTO_SCALE,
        }),
      },
      after: {
        scale: prev.after.scale,
        offsetRatio: clampPhotoOffsetRatio({
          offsetXRatio: prev.after.offsetRatio.x,
          offsetYRatio: prev.after.offsetRatio.y,
          scale: prev.after.scale,
          maxScale: COMPARE_MAX_PHOTO_SCALE,
        }),
      },
    }));
  };

  const handleClose = () => {
    setIsFullscreen(false);
    setShareSheetOpen(false);
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleOpenShare = () => {
    if (!comparison) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    setActiveSlotPicker(null);
    setShareSheetOpen(true);
  };

  const handleOpenFullscreen = () => {
    if (!comparison) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    setActiveSlotPicker(null);
    setIsFullscreen(true);
  };

  const handleCloseFullscreen = () => {
    triggerLightHaptic(hapticsEnabled);
    setIsFullscreen(false);
  };

  const handleSelectPose = (pose: ProgressPhotoPose) => {
    if (pose === selectedPose) {
      return;
    }
    setSelectedPose(pose);
    setLeftId(null);
    setRightId(null);
    setActiveSlotPicker(null);
    setActiveCompareSlot('before');
    setCompareFraming(
      createDefaultCompareFramingState(
        COMPARE_DEFAULT_PHOTO_SCALE,
        COMPARE_MAX_PHOTO_SCALE,
      ),
    );
  };

  const handleSelectPhotoForSlot = (photoId: string) => {
    triggerSelectionHaptic(hapticsEnabled);
    if (activeSlotPicker === 'left') {
      setLeftId(photoId);
      setCompareFraming((prev) =>
        resetCompareSlotFraming(
          prev,
          'before',
          COMPARE_DEFAULT_PHOTO_SCALE,
          COMPARE_MAX_PHOTO_SCALE,
        ),
      );
    } else if (activeSlotPicker === 'right') {
      setRightId(photoId);
      setCompareFraming((prev) =>
        resetCompareSlotFraming(
          prev,
          'after',
          COMPARE_DEFAULT_PHOTO_SCALE,
          COMPARE_MAX_PHOTO_SCALE,
        ),
      );
    }
    setActiveSlotPicker(null);
  };

  const sheetBg = theme.overlay.sheetSurface;
  const subtleBoxStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
  };

  const poseCounts: Record<ProgressPhotoPose, number> = {
    front: photos.filter((p) => p.pose === 'front').length,
    side: photos.filter((p) => p.pose === 'side').length,
    back: photos.filter((p) => p.pose === 'back').length,
  };

  return (
    <View style={styles.sheetInner}>
      {/* 1 solo grabber + drag header */}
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
              Confronto Prima / Dopo
            </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Tocca le date per scegliere qualsiasi scatto
                    </Text>
                  </View>

                  <View style={styles.toolbarActionsGroup}>
                    <Pressable
                      onPress={handleOpenShare}
                      disabled={comparison === null}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: comparison === null }}
                      accessibilityLabel="Condividi confronto Prima e Dopo"
                      style={({ pressed }) => [
                        styles.closeCircleButton,
                        {
                          backgroundColor:
                            comparison !== null
                              ? theme.brand.soft
                              : theme.surface.cardSubtle,
                          borderColor:
                            comparison !== null
                              ? theme.brand.border
                              : theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity:
                            comparison === null ? 0.42 : pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="square.and.arrow.up"
                        size={15}
                        color={
                          comparison !== null
                            ? theme.brand.accentText
                            : theme.text.muted
                        }
                        weight="semibold"
                      />
                    </Pressable>

                    <Pressable
                      onPress={handleClose}
                      accessibilityRole="button"
                      accessibilityLabel="Chiudi confronto"
                      style={({ pressed }) => [
                        styles.closeCircleButton,
                        subtleBoxStyle,
                        { opacity: pressed ? 0.72 : 1 },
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
                </View>
      </RootSheetDragHeader>

            <ScrollView
              scrollEnabled={!isSegmentedInteracting}
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              style={styles.bodyScroll}
              contentContainerStyle={[
                styles.bodyContent,
                { paddingBottom: Math.max(insets.bottom, 16) + spacing.sm },
              ]}
              showsVerticalScrollIndicator={false}
            >
              {/* Filtro posa rapido in testa: Fronte | Lato | Schiena */}
              <SlidingSegmentedControl
                options={PROGRESS_PHOTO_POSE_OPTIONS.map(
                  (option): SlidingSegmentedOption<ProgressPhotoPose> => {
                    const count = poseCounts[option.key];
                    return {
                      value: option.key,
                      label: option.label,
                      badge: count,
                      badgeStyle: 'plain',
                      accessibilityLabel: `Confronta posa ${option.label}, ${count} foto`,
                    };
                  },
                )}
                value={selectedPose}
                onChange={handleSelectPose}
                size="md"
                surface="subtle"
                hapticsEnabled={hapticsEnabled}
                accessibilityRole="tablist"
                itemAccessibilityRole="tab"
              />

              {comparison === null ? (
                <View style={[styles.emptyPoseBox, subtleBoxStyle]}>
                  <AppSymbol
                    name="rectangle.split.2x1"
                    size={24}
                    color={theme.text.muted}
                    weight="medium"
                  />
                  <Text
                    style={[
                      typography.body,
                      styles.emptyPoseTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    {`Servono almeno 2 foto "${getProgressPhotoPoseLabel(selectedPose)}"`}
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.emptyPoseSubtitle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Aggiungi un altro scatto con la stessa posa per confrontare
                    Prima e Dopo fianco a fianco.
                  </Text>
                </View>
              ) : (
                <View style={styles.compareStack}>
                  {/* Selettore compatto orientamento: Orizzontale | Verticale */}
                  <View style={styles.layoutToggleRow}>
                    <View style={[styles.layoutTogglePill, subtleBoxStyle]}>
                      <Pressable
                        onPress={() => handleSelectLayout('horizontal')}
                        accessibilityRole="tab"
                        accessibilityState={{
                          selected: compareLayout === 'horizontal',
                        }}
                        accessibilityLabel="Layout orizzontale affiancato"
                        style={[
                          styles.layoutToggleOption,
                          compareLayout === 'horizontal' && {
                            backgroundColor: theme.brand.soft,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="rectangle.split.2x1"
                          size={13}
                          color={
                            compareLayout === 'horizontal'
                              ? theme.brand.accentText
                              : theme.text.secondary
                          }
                          weight="semibold"
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.micro,
                            styles.layoutToggleLabel,
                            {
                              color:
                                compareLayout === 'horizontal'
                                  ? theme.brand.accentText
                                  : theme.text.secondary,
                            },
                          ]}
                        >
                          Orizzontale
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => handleSelectLayout('vertical')}
                        accessibilityRole="tab"
                        accessibilityState={{
                          selected: compareLayout === 'vertical',
                        }}
                        accessibilityLabel="Layout verticale impilato"
                        style={[
                          styles.layoutToggleOption,
                          compareLayout === 'vertical' && {
                            backgroundColor: theme.brand.soft,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="rectangle.split.1x2"
                          size={13}
                          color={
                            compareLayout === 'vertical'
                              ? theme.brand.accentText
                              : theme.text.secondary
                          }
                          weight="semibold"
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.micro,
                            styles.layoutToggleLabel,
                            {
                              color:
                                compareLayout === 'vertical'
                                  ? theme.brand.accentText
                                  : theme.text.secondary,
                            },
                          ]}
                        >
                          Verticale
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Due riquadri zoomabili & trascinabili a dimensione bloccata (Orizzontale o Verticale) */}
                  <View
                    style={[
                      compareLayout === 'vertical'
                        ? styles.compareStageVertical
                        : styles.compareStageHorizontal,
                      {
                        height:
                          compareLayout === 'vertical'
                            ? verticalStageHeight
                            : compareStageHeight,
                      },
                    ]}
                  >
                    {/* Riquadro 1: PRIMA */}
                    <View
                      style={[
                        compareLayout === 'vertical'
                          ? styles.comparePhotoFrameVertical
                          : styles.comparePhotoFrameHorizontal,
                        subtleBoxStyle,
                      ]}
                    >
                      <DraggableFramedPhoto
                        uri={comparison.left.file_uri}
                        offsetRatio={compareFraming.before.offsetRatio}
                        onOffsetRatioChange={(next) =>
                          updateSlotOffsetRatio('before', next)
                        }
                        scale={compareFraming.before.scale}
                        maxScale={COMPARE_MAX_PHOTO_SCALE}
                        onScaleChange={(next) =>
                          updateSlotScale('before', next)
                        }
                        onInteractStart={() => setActiveCompareSlot('before')}
                        allowDownscaling={false}
                        resizeMode="cover"
                        enabled
                        accessibilityLabel="Foto Prima zoomabile e trascinabile"
                        style={StyleSheet.absoluteFill}
                      />
                      <View
                        pointerEvents="none"
                        style={styles.slotCornerBadge}
                      >
                        <Text
                          style={[
                            typography.microSubtle,
                            styles.slotCornerBadgeText,
                          ]}
                        >
                          PRIMA
                        </Text>
                      </View>
                    </View>

                    {/* Riquadro 2: DOPO */}
                    <View
                      style={[
                        compareLayout === 'vertical'
                          ? styles.comparePhotoFrameVertical
                          : styles.comparePhotoFrameHorizontal,
                        subtleBoxStyle,
                      ]}
                    >
                      <DraggableFramedPhoto
                        uri={comparison.right.file_uri}
                        offsetRatio={compareFraming.after.offsetRatio}
                        onOffsetRatioChange={(next) =>
                          updateSlotOffsetRatio('after', next)
                        }
                        scale={compareFraming.after.scale}
                        maxScale={COMPARE_MAX_PHOTO_SCALE}
                        onScaleChange={(next) => updateSlotScale('after', next)}
                        onInteractStart={() => setActiveCompareSlot('after')}
                        allowDownscaling={false}
                        resizeMode="cover"
                        enabled
                        accessibilityLabel="Foto Dopo zoomabile e trascinabile"
                        style={StyleSheet.absoluteFill}
                      />
                      <View
                        pointerEvents="none"
                        style={[
                          styles.slotCornerBadge,
                          { backgroundColor: theme.brand.primary },
                        ]}
                      >
                        <Text
                          style={[
                            typography.microSubtle,
                            styles.slotCornerBadgeText,
                            { color: theme.brand.onPrimary },
                          ]}
                        >
                          DOPO
                        </Text>
                      </View>

                      <Pressable
                        onPress={handleOpenFullscreen}
                        accessibilityRole="button"
                        accessibilityLabel="Ingrandisci confronto Prima e Dopo a tutto schermo"
                        style={({ pressed }) => [
                          styles.fullscreenTriggerButton,
                          {
                            opacity: pressed ? 0.78 : 1,
                            transform: [{ scale: pressed ? 0.94 : 1 }],
                          },
                        ]}
                      >
                        <AppSymbol
                          name="arrow.up.left.and.arrow.down.right"
                          size={16}
                          color="#FFFFFF"
                          weight="semibold"
                        />
                      </Pressable>
                    </View>
                  </View>

                  {/* Selettori compatti data/peso affiancati in un'unica riga sotto il riquadro */}
                  <View style={styles.slotSelectorsRow}>
                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setActiveSlotPicker((prev) =>
                          prev === 'left' ? null : 'left',
                        );
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Cambia foto Prima, attuale ${formatTakenDateShort(comparison.left.taken_date)}`}
                      style={({ pressed }) => [
                        styles.slotSelectorButton,
                        {
                          backgroundColor:
                            activeSlotPicker === 'left'
                              ? theme.brand.soft
                              : theme.surface.cardSubtle,
                          borderColor:
                            activeSlotPicker === 'left'
                              ? theme.brand.border
                              : theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed ? 0.74 : 1,
                        },
                      ]}
                    >
                      <View style={styles.slotSelectorText}>
                        <MonoText
                          variant="caption"
                          color={
                            activeSlotPicker === 'left'
                              ? theme.brand.primary
                              : theme.text.primary
                          }
                          numberOfLines={1}
                        >
                          {compareLayout === 'vertical'
                            ? `Prima · ${formatTakenDateShort(comparison.left.taken_date)}`
                            : formatTakenDateShort(comparison.left.taken_date)}
                        </MonoText>
                        <MonoText
                          variant="micro"
                          color={theme.text.secondary}
                          numberOfLines={1}
                        >
                          {comparison.left.weight_kg !== null
                            ? formatProgressPhotoWeight(
                                comparison.left.weight_kg,
                                weightUnit,
                              )
                            : 'Peso n/d'}
                        </MonoText>
                      </View>
                      <AppSymbol
                        name="chevron.up.chevron.down"
                        size={12}
                        color={
                          activeSlotPicker === 'left'
                            ? theme.brand.primary
                            : theme.text.muted
                        }
                        weight="semibold"
                      />
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setActiveSlotPicker((prev) =>
                          prev === 'right' ? null : 'right',
                        );
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Cambia foto Dopo, attuale ${formatTakenDateShort(comparison.right.taken_date)}`}
                      style={({ pressed }) => [
                        styles.slotSelectorButton,
                        {
                          backgroundColor:
                            activeSlotPicker === 'right'
                              ? theme.brand.soft
                              : theme.surface.cardSubtle,
                          borderColor:
                            activeSlotPicker === 'right'
                              ? theme.brand.border
                              : theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed ? 0.74 : 1,
                        },
                      ]}
                    >
                      <View style={styles.slotSelectorText}>
                        <MonoText
                          variant="caption"
                          color={
                            activeSlotPicker === 'right'
                              ? theme.brand.primary
                              : theme.text.primary
                          }
                          numberOfLines={1}
                        >
                          {compareLayout === 'vertical'
                            ? `Dopo · ${formatTakenDateShort(comparison.right.taken_date)}`
                            : formatTakenDateShort(comparison.right.taken_date)}
                        </MonoText>
                        <MonoText
                          variant="micro"
                          color={theme.text.secondary}
                          numberOfLines={1}
                        >
                          {comparison.right.weight_kg !== null
                            ? formatProgressPhotoWeight(
                                comparison.right.weight_kg,
                                weightUnit,
                              )
                            : 'Peso n/d'}
                        </MonoText>
                      </View>
                      <AppSymbol
                        name="chevron.up.chevron.down"
                        size={12}
                        color={
                          activeSlotPicker === 'right'
                            ? theme.brand.primary
                            : theme.text.muted
                        }
                        weight="semibold"
                      />
                    </Pressable>
                  </View>

                  {/* Micro-barra discreta zoom & centra indipendente: Prima | Dopo + Centra + (- 1.0x +) */}
                  <View style={styles.zoomControlsBar}>
                    <View style={[styles.compareSlotSwitch, subtleBoxStyle]}>
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic(hapticsEnabled);
                          setActiveCompareSlot('before');
                        }}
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

                    <View style={styles.zoomRightCluster}>
                      {isActiveSlotModified ? (
                        <Pressable
                          onPress={handleRecenterActiveSlot}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={
                            activeCompareSlot === 'before'
                              ? 'Centra inquadratura Foto Prima'
                              : 'Centra inquadratura Foto Dopo'
                          }
                          style={({ pressed }) => [
                            styles.recenterButton,
                            subtleBoxStyle,
                            { opacity: pressed ? 0.68 : 1 },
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

                      <View style={[styles.zoomStepperPill, subtleBoxStyle]}>
                        <Pressable
                          onPress={() => handleStepZoom(-COMPARE_ZOOM_STEP)}
                          disabled={!canZoomOut}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Riduci zoom foto"
                          accessibilityState={{ disabled: !canZoomOut }}
                          style={({ pressed }) => [
                            styles.zoomStepBtn,
                            {
                              opacity: !canZoomOut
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
                          {formatPhotoZoomLabel(
                            activeScale,
                            COMPARE_MAX_PHOTO_SCALE,
                          )}
                        </MonoText>

                        <Pressable
                          onPress={() => handleStepZoom(COMPARE_ZOOM_STEP)}
                          disabled={!canZoomIn}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Aumenta zoom foto"
                          accessibilityState={{ disabled: !canZoomIn }}
                          style={({ pressed }) => [
                            styles.zoomStepBtn,
                            {
                              opacity: !canZoomIn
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

                  {/* Pillola sintesi centrale tabular-nums */}
                  <View style={styles.summaryPillRow}>
                    <View
                      style={[
                        styles.summaryPill,
                        {
                          backgroundColor: theme.brand.soft,
                          borderColor: theme.brand.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="arrow.left.arrow.right"
                        size={13}
                        color={theme.brand.accentText}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.brand.accentText}>
                        {comparison.summaryLabel}
                      </MonoText>
                    </View>
                  </View>

                  {/* Selettore rapido foto per lo slot attivo (Prima o Dopo) */}
                  {activeSlotPicker !== null ? (
                    <View style={[styles.pickerDrawerBox, subtleBoxStyle]}>
                      <View style={styles.pickerDrawerHeader}>
                        <Text
                          style={[
                            typography.micro,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {activeSlotPicker === 'left'
                            ? 'SCEGLI FOTO PER "PRIMA"'
                            : 'SCEGLI FOTO PER "DOPO"'}
                        </Text>
                        <Pressable
                          onPress={() => setActiveSlotPicker(null)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Chiudi selezione scatto"
                        >
                          <Text
                            style={[
                              typography.micro,
                              { color: theme.brand.accentText },
                            ]}
                          >
                            Chiudi
                          </Text>
                        </Pressable>
                      </View>

                      <ScrollView
                        horizontal
                        bounces={false}
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.pickerThumbsRow}
                      >
                        {posePhotos.map((candidate) => {
                          const isSelectedForActiveSlot =
                            (activeSlotPicker === 'left' &&
                              comparison.left.id === candidate.id) ||
                            (activeSlotPicker === 'right' &&
                              comparison.right.id === candidate.id);

                          return (
                            <Pressable
                              key={candidate.id}
                              onPress={() =>
                                handleSelectPhotoForSlot(candidate.id)
                              }
                              accessibilityRole="button"
                              accessibilityState={{
                                selected: isSelectedForActiveSlot,
                              }}
                              accessibilityLabel={`Seleziona foto del ${formatTakenDateShort(candidate.taken_date)}`}
                              style={({ pressed }) => [
                                styles.pickerThumbCard,
                                {
                                  backgroundColor: isSelectedForActiveSlot
                                    ? theme.brand.soft
                                    : theme.surface.card,
                                  borderColor: isSelectedForActiveSlot
                                    ? theme.brand.primary
                                    : theme.surface.border,
                                  borderWidth: theme.surface.borderWidth,
                                  opacity: pressed ? 0.78 : 1,
                                },
                              ]}
                            >
                              <View style={styles.pickerThumbImageWrap}>
                                <ProgressPhotoImage
                                  uri={candidate.file_uri}
                                  style={styles.pickerThumbImage}
                                  fallbackCompact
                                />
                                {isSelectedForActiveSlot ? (
                                  <View
                                    style={[
                                      styles.pickerCheckBadge,
                                      { backgroundColor: theme.brand.primary },
                                    ]}
                                  >
                                    <AppSymbol
                                      name="checkmark"
                                      size={10}
                                      color={theme.brand.onPrimary}
                                      weight="bold"
                                    />
                                  </View>
                                ) : null}
                              </View>
                              <MonoText
                                variant="micro"
                                color={
                                  isSelectedForActiveSlot
                                    ? theme.brand.primary
                                    : theme.text.primary
                                }
                                numberOfLines={1}
                              >
                                {formatTakenDateShort(candidate.taken_date)}
                              </MonoText>
                              {candidate.weight_kg !== null ? (
                                <MonoText
                                  variant="micro"
                                  color={theme.text.secondary}
                                  numberOfLines={1}
                                >
                                  {formatProgressPhotoWeight(
                                    candidate.weight_kg,
                                    weightUnit,
                                  )}
                                </MonoText>
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  ) : null}
                </View>
              )}
            </ScrollView>

      {comparison !== null ? (
        <Modal
          visible={isFullscreen}
          animationType="fade"
          presentationStyle="overFullScreen"
          statusBarTranslucent
          onRequestClose={handleCloseFullscreen}
        >
          <View
            style={[
              styles.fullscreenRoot,
              {
                paddingTop: Math.max(insets.top, 12),
                paddingBottom: Math.max(insets.bottom, 12),
                paddingLeft: insets.left,
                paddingRight: insets.right,
              },
            ]}
          >
            {/* Ultra-compact top bar: Pose + Delta + Orientation Switch + Close/Reduce */}
            <View style={styles.fullscreenTopBar}>
              <View style={styles.fullscreenDeltaPill}>
                <Text
                  numberOfLines={1}
                  style={[typography.micro, styles.fullscreenPoseText]}
                >
                  {getProgressPhotoPoseLabel(selectedPose).toUpperCase()}
                </Text>
                <View style={styles.fullscreenDeltaDot} />
                <MonoText
                  variant="micro"
                  color="#FFFFFF"
                  numberOfLines={1}
                  style={styles.fullscreenDeltaText}
                >
                  {comparison.summaryLabel}
                </MonoText>
              </View>

              <View style={styles.fullscreenTopRightGroup}>
                <View style={styles.fullscreenLayoutSwitch}>
                  <Pressable
                    onPress={() => handleSelectLayout('horizontal')}
                    hitSlop={4}
                    accessibilityRole="tab"
                    accessibilityState={{
                      selected: compareLayout === 'horizontal',
                    }}
                    accessibilityLabel="Layout orizzontale"
                    style={({ pressed }) => [
                      styles.fullscreenLayoutBtn,
                      compareLayout === 'horizontal' &&
                        styles.fullscreenLayoutBtnActive,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="rectangle.split.2x1"
                      size={15}
                      color={
                        compareLayout === 'horizontal'
                          ? '#FFFFFF'
                          : 'rgba(255, 255, 255, 0.62)'
                      }
                      weight="semibold"
                    />
                  </Pressable>

                  <Pressable
                    onPress={() => handleSelectLayout('vertical')}
                    hitSlop={4}
                    accessibilityRole="tab"
                    accessibilityState={{
                      selected: compareLayout === 'vertical',
                    }}
                    accessibilityLabel="Layout verticale"
                    style={({ pressed }) => [
                      styles.fullscreenLayoutBtn,
                      compareLayout === 'vertical' &&
                        styles.fullscreenLayoutBtnActive,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="rectangle.split.1x2"
                      size={15}
                      color={
                        compareLayout === 'vertical'
                          ? '#FFFFFF'
                          : 'rgba(255, 255, 255, 0.62)'
                      }
                      weight="semibold"
                    />
                  </Pressable>
                </View>

                <Pressable
                  onPress={handleCloseFullscreen}
                  accessibilityRole="button"
                  accessibilityLabel="Riduci confronto a schermo intero"
                  style={({ pressed }) => [
                    styles.fullscreenCloseButton,
                    {
                      opacity: pressed ? 0.72 : 1,
                      transform: [{ scale: pressed ? 0.94 : 1 }],
                    },
                  ]}
                >
                  <AppSymbol
                    name="arrow.down.right.and.arrow.up.left"
                    size={17}
                    color="#FFFFFF"
                    weight="semibold"
                  />
                </Pressable>
              </View>
            </View>

            {/* Maximized zoomable & pannable Prima | Dopo photos (Horizontal or Vertical) */}
            <View
              style={
                compareLayout === 'vertical'
                  ? styles.fullscreenPhotosColumn
                  : styles.fullscreenPhotosRow
              }
            >
              <View style={styles.fullscreenPhotoPane}>
                <DraggableFramedPhoto
                  uri={comparison.left.file_uri}
                  offsetRatio={compareFraming.before.offsetRatio}
                  onOffsetRatioChange={(next) =>
                    updateSlotOffsetRatio('before', next)
                  }
                  scale={compareFraming.before.scale}
                  maxScale={COMPARE_MAX_PHOTO_SCALE}
                  onScaleChange={(next) => updateSlotScale('before', next)}
                  onInteractStart={() => setActiveCompareSlot('before')}
                  allowDownscaling={false}
                  resizeMode="contain"
                  enabled
                  accessibilityLabel="Foto Prima a schermo intero zoomabile e trascinabile"
                  style={StyleSheet.absoluteFill}
                />
                <View pointerEvents="none" style={styles.fullscreenCornerTag}>
                  <Text
                    style={[
                      typography.microSubtle,
                      styles.fullscreenMetaTagText,
                    ]}
                  >
                    PRIMA
                  </Text>
                </View>
              </View>

              <View style={styles.fullscreenPhotoPane}>
                <DraggableFramedPhoto
                  uri={comparison.right.file_uri}
                  offsetRatio={compareFraming.after.offsetRatio}
                  onOffsetRatioChange={(next) =>
                    updateSlotOffsetRatio('after', next)
                  }
                  scale={compareFraming.after.scale}
                  maxScale={COMPARE_MAX_PHOTO_SCALE}
                  onScaleChange={(next) => updateSlotScale('after', next)}
                  onInteractStart={() => setActiveCompareSlot('after')}
                  allowDownscaling={false}
                  resizeMode="contain"
                  enabled
                  accessibilityLabel="Foto Dopo a schermo intero zoomabile e trascinabile"
                  style={StyleSheet.absoluteFill}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.fullscreenCornerTag,
                    { backgroundColor: theme.brand.primary },
                  ]}
                >
                  <Text
                    style={[
                      typography.microSubtle,
                      styles.fullscreenMetaTagText,
                      { color: theme.brand.onPrimary },
                    ]}
                  >
                    DOPO
                  </Text>
                </View>
              </View>
            </View>

            {/* Compact Full-Screen Zoom + Independent Centra Bar */}
            <View style={styles.fullscreenZoomBar}>
              <View style={styles.fullscreenSlotSwitch}>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic(hapticsEnabled);
                    setActiveCompareSlot('before');
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{
                    selected: activeCompareSlot === 'before',
                  }}
                  accessibilityLabel="Seleziona Foto Prima per lo zoom"
                  style={[
                    styles.compareSlotPill,
                    activeCompareSlot === 'before' &&
                      styles.fullscreenSlotPillActive,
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
                            ? '#FFFFFF'
                            : 'rgba(255, 255, 255, 0.65)',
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
                  accessibilityRole="tab"
                  accessibilityState={{
                    selected: activeCompareSlot === 'after',
                  }}
                  accessibilityLabel="Seleziona Foto Dopo per lo zoom"
                  style={[
                    styles.compareSlotPill,
                    activeCompareSlot === 'after' &&
                      styles.fullscreenSlotPillActive,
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
                            ? '#FFFFFF'
                            : 'rgba(255, 255, 255, 0.65)',
                      },
                    ]}
                  >
                    Dopo
                  </Text>
                </Pressable>
              </View>

              <View style={styles.zoomRightCluster}>
                {isActiveSlotModified ? (
                  <Pressable
                    onPress={handleRecenterActiveSlot}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={
                      activeCompareSlot === 'before'
                        ? 'Centra inquadratura Foto Prima'
                        : 'Centra inquadratura Foto Dopo'
                    }
                    style={({ pressed }) => [
                      styles.fullscreenRecenterBtn,
                      { opacity: pressed ? 0.68 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="arrow.counterclockwise"
                      size={11}
                      color="#FFFFFF"
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.micro,
                        styles.recenterLabel,
                        { color: '#FFFFFF' },
                      ]}
                    >
                      Centra
                    </Text>
                  </Pressable>
                ) : null}

                <View style={styles.fullscreenZoomPill}>
                  <Pressable
                    onPress={() => handleStepZoom(-COMPARE_ZOOM_STEP)}
                    disabled={!canZoomOut}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Riduci zoom foto"
                    accessibilityState={{ disabled: !canZoomOut }}
                    style={({ pressed }) => [
                      styles.zoomStepBtn,
                      { opacity: !canZoomOut ? 0.3 : pressed ? 0.65 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="minus"
                      size={12}
                      color="#FFFFFF"
                      weight="bold"
                    />
                  </Pressable>

                  <MonoText
                    variant="micro"
                    color="#FFFFFF"
                    style={styles.zoomValueText}
                  >
                    {formatPhotoZoomLabel(activeScale, COMPARE_MAX_PHOTO_SCALE)}
                  </MonoText>

                  <Pressable
                    onPress={() => handleStepZoom(COMPARE_ZOOM_STEP)}
                    disabled={!canZoomIn}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Aumenta zoom foto"
                    accessibilityState={{ disabled: !canZoomIn }}
                    style={({ pressed }) => [
                      styles.zoomStepBtn,
                      { opacity: !canZoomIn ? 0.3 : pressed ? 0.65 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="plus"
                      size={12}
                      color="#FFFFFF"
                      weight="bold"
                    />
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Ultra-compact bottom caption bar outside photo area */}
            <View style={styles.fullscreenBottomBar}>
              <View style={styles.fullscreenMetaCol}>
                <View style={styles.fullscreenMetaTag}>
                  <Text
                    style={[
                      typography.microSubtle,
                      styles.fullscreenMetaTagText,
                    ]}
                  >
                    PRIMA
                  </Text>
                </View>
                <MonoText
                  variant="micro"
                  color="#FFFFFF"
                  numberOfLines={1}
                  style={styles.fullscreenMetaValue}
                >
                  {`${formatTakenDateShort(comparison.left.taken_date)}${
                    comparison.left.weight_kg !== null
                      ? ` · ${formatProgressPhotoWeight(comparison.left.weight_kg, weightUnit)}`
                      : ''
                  }`}
                </MonoText>
              </View>

              <View style={styles.fullscreenMetaCol}>
                <View
                  style={[
                    styles.fullscreenMetaTag,
                    { backgroundColor: theme.brand.primary },
                  ]}
                >
                  <Text
                    style={[
                      typography.microSubtle,
                      styles.fullscreenMetaTagText,
                      { color: theme.brand.onPrimary },
                    ]}
                  >
                    DOPO
                  </Text>
                </View>
                <MonoText
                  variant="micro"
                  color="#FFFFFF"
                  numberOfLines={1}
                  style={styles.fullscreenMetaValue}
                >
                  {`${formatTakenDateShort(comparison.right.taken_date)}${
                    comparison.right.weight_kg !== null
                      ? ` · ${formatProgressPhotoWeight(comparison.right.weight_kg, weightUnit)}`
                      : ''
                  }`}
                </MonoText>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      <ShareCardPreviewSheet
        visible={shareSheetOpen && comparison !== null}
        payload={
          comparison !== null
            ? ({
                kind: 'compare',
                data: {
                  beforePhotoUri: comparison.left.file_uri,
                  beforeDate: comparison.left.taken_date,
                  beforeWeightKg: comparison.left.weight_kg,
                  afterPhotoUri: comparison.right.file_uri,
                  afterDate: comparison.right.taken_date,
                  afterWeightKg: comparison.right.weight_kg,
                  layout: compareLayout,
                  weightUnit,
                },
              } satisfies ShareCardPayload)
            : null
        }
        hapticsEnabled={hapticsEnabled}
        onClose={() => setShareSheetOpen(false)}
      />
    </View>
  );
}

export function ProgressPhotoCompareSheet({
  visible,
  photos,
  weightUnit,
  hapticsEnabled,
  initialPose,
  initialPhotoId,
  onClose,
}: ProgressPhotoCompareSheetProps) {
  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      onRequestClose={onClose}
      backdropAccessibilityLabel="Chiudi confronto Prima e Dopo"
      zIndex={68}
      maxHeight="90%"
    >
      {visible ? (
        <ProgressPhotoCompareSheetContent
          key={`${initialPose ?? 'auto'}:${initialPhotoId ?? 'default'}`}
          photos={photos}
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          initialPose={initialPose}
          initialPhotoId={initialPhotoId}
          onClose={onClose}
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
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheetPositioner: {
    width: '100%',
    maxHeight: '92%',
  },
  sheetAnimatedWrap: {
    width: '100%',
  },
  sheetSurface: {
    borderTopLeftRadius: radii.cardLarge,
    borderTopRightRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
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
  toolbarActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  closeCircleButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    maxHeight: 590,
  },
  bodyContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  emptyPoseBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyPoseTitle: {
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyPoseSubtitle: {
    textAlign: 'center',
    lineHeight: 18,
  },
  compareStack: {
    gap: spacing.sm + 2,
  },
  layoutToggleRow: {
    alignItems: 'center',
  },
  layoutTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    gap: 3,
  },
  layoutToggleOption: {
    minHeight: 34,
    paddingHorizontal: spacing.sm + 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  layoutToggleLabel: {
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
  },
  compareStageHorizontal: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  compareStageVertical: {
    width: '100%',
    flexDirection: 'column',
    gap: spacing.sm,
  },
  comparePhotoFrameHorizontal: {
    flex: 1,
    height: '100%',
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  comparePhotoFrameVertical: {
    flex: 1,
    width: '100%',
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  slotSelectorsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  zoomControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs + 2,
    minHeight: 36,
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
    minHeight: 30,
    paddingHorizontal: 11,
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
  slotCornerBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.66)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  slotCornerBadgeText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 10,
  },
  fullscreenTriggerButton: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenRoot: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fullscreenTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  fullscreenDeltaPill: {
    flexShrink: 1,
    minHeight: 34,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fullscreenPoseText: {
    color: 'rgba(255, 255, 255, 0.76)',
    fontWeight: '700',
  },
  fullscreenDeltaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  fullscreenDeltaText: {
    flexShrink: 1,
    fontWeight: '600',
  },
  fullscreenTopRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  fullscreenLayoutSwitch: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    gap: 2,
  },
  fullscreenLayoutBtn: {
    width: 38,
    height: 36,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenLayoutBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  fullscreenCloseButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenPhotosRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 2,
    backgroundColor: '#000000',
  },
  fullscreenPhotosColumn: {
    flex: 1,
    flexDirection: 'column',
    gap: 2,
    backgroundColor: '#000000',
  },
  fullscreenPhotoPane: {
    flex: 1,
    alignSelf: 'stretch',
    backgroundColor: '#000000',
    overflow: 'hidden',
    position: 'relative',
  },
  fullscreenCornerTag: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(0, 0, 0, 0.66)',
  },
  fullscreenZoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs + 2,
    gap: spacing.xs + 2,
  },
  fullscreenSlotSwitch: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    gap: 2,
  },
  fullscreenSlotPillActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  fullscreenRecenterBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fullscreenZoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 3,
    gap: 2,
  },
  fullscreenBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs + 2,
    gap: spacing.sm,
  },
  fullscreenMetaCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  fullscreenMetaTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  fullscreenMetaTagText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 9,
  },
  fullscreenMetaValue: {
    flex: 1,
    fontWeight: '600',
  },
  slotSelectorButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  slotSelectorText: {
    flex: 1,
    gap: 1,
  },
  summaryPillRow: {
    alignItems: 'center',
  },
  summaryPill: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  pickerDrawerBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  pickerDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  pickerThumbsRow: {
    gap: spacing.xs,
    paddingVertical: 2,
  },
  pickerThumbCard: {
    width: 82,
    borderRadius: radii.input,
    ...continuousCurve,
    padding: 5,
    alignItems: 'center',
    gap: 3,
  },
  pickerThumbImageWrap: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radii.badge,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  pickerThumbImage: {
    width: '100%',
    height: '100%',
  },
  pickerCheckBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
