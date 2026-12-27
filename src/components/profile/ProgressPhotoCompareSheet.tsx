import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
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
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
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
  onClose,
}: Omit<ProgressPhotoCompareSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();

  const [selectedPose, setSelectedPose] = useState<ProgressPhotoPose>(() =>
    resolveInitialComparePose(photos, initialPose),
  );
  const [leftId, setLeftId] = useState<string | null>(null);
  const [rightId, setRightId] = useState<string | null>(null);
  const [activeSlotPicker, setActiveSlotPicker] =
    useState<ActiveSlotPicker>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

  const posePhotos = filterAndSortProgressPhotos(photos, selectedPose);
  const comparison = buildComparisonPair(
    photos,
    selectedPose,
    leftId,
    rightId,
    weightUnit,
  );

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
  };

  const handleSelectPhotoForSlot = (photoId: string) => {
    triggerSelectionHaptic(hapticsEnabled);
    if (activeSlotPicker === 'left') {
      setLeftId(photoId);
    } else if (activeSlotPicker === 'right') {
      setRightId(photoId);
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
                  {/* Due riquadri affiancati 3:4 identici */}
                  <View style={styles.sideBySideRow}>
                    {/* Slot Sinistra: PRIMA */}
                    <View style={styles.compareColumn}>
                      <View style={[styles.comparePhotoFrame, subtleBoxStyle]}>
                        <ProgressPhotoImage
                          uri={comparison.left.file_uri}
                          style={styles.comparePhotoImage}
                        />
                        <View style={styles.slotCornerBadge}>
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
                            {formatTakenDateShort(comparison.left.taken_date)}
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
                    </View>

                    {/* Slot Destra: DOPO */}
                    <View style={styles.compareColumn}>
                      <View style={[styles.comparePhotoFrame, subtleBoxStyle]}>
                        <ProgressPhotoImage
                          uri={comparison.right.file_uri}
                          style={styles.comparePhotoImage}
                        />
                        <View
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
                            {formatTakenDateShort(comparison.right.taken_date)}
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
            {/* Ultra-compact top bar: Pose + Delta + Close/Reduce */}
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

            {/* Maximized side-by-side Prima | Dopo photos (uncropped, edge-to-edge) */}
            <View style={styles.fullscreenPhotosRow}>
              <View style={styles.fullscreenPhotoPane}>
                <ProgressPhotoImage
                  uri={comparison.left.file_uri}
                  resizeMode="contain"
                  style={styles.fullscreenPhotoImage}
                />
              </View>
              <View style={styles.fullscreenPhotoPane}>
                <ProgressPhotoImage
                  uri={comparison.right.file_uri}
                  resizeMode="contain"
                  style={styles.fullscreenPhotoImage}
                />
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
                  poseLabel: getProgressPhotoPoseLabel(selectedPose),
                  beforePhotoUri: comparison.left.file_uri,
                  beforeDate: comparison.left.taken_date,
                  beforeWeightKg: comparison.left.weight_kg,
                  afterPhotoUri: comparison.right.file_uri,
                  afterDate: comparison.right.taken_date,
                  afterWeightKg: comparison.right.weight_kg,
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
          photos={photos}
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          initialPose={initialPose}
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
    gap: spacing.md,
  },
  sideBySideRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  compareColumn: {
    flex: 1,
    gap: spacing.xs,
  },
  comparePhotoFrame: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  comparePhotoImage: {
    width: '100%',
    height: '100%',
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
  fullscreenPhotoPane: {
    flex: 1,
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  fullscreenPhotoImage: {
    width: '100%',
    height: '100%',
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
