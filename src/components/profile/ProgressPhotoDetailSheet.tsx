import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import {
  formatProgressPhotoWeight,
  formatTakenDateDisplay,
  formatTakenDateShort,
  getLocalIsoDate,
  getProgressPhotoPoseLabel,
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import type { WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface ProgressPhotoDetailSheetProps {
  readonly photo: ProgressPhoto | null;
  readonly displayWeightKg?: number | null;
  readonly checkInNote?: string | null;
  readonly canCompare: boolean;
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly onClose: () => void;
  readonly onPressCompare: (pose: ProgressPhotoPose, photoId: string) => void;
  readonly onPressShare?: () => void;
  readonly onDelete: (id: string) => void;
}

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function ProgressPhotoDetailSheetContent({
  photo,
  displayWeightKg,
  checkInNote,
  canCompare,
  weightUnit,
  hapticsEnabled,
  onClose,
  onPressCompare,
  onPressShare,
  onDelete,
}: Omit<ProgressPhotoDetailSheetProps, 'photo'> & {
  readonly photo: ProgressPhoto;
}) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();
  const [todayIso] = useState<string>(() => getLocalIsoDate());

  const handleClose = () => {
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleCompare = () => {
    if (!canCompare) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    const targetPose = photo.pose;
    const targetPhotoId = photo.id;
    onClose();
    onPressCompare(targetPose, targetPhotoId);
  };

  const handleConfirmDelete = () => {
    triggerLightHaptic(hapticsEnabled);
    Alert.alert(
      'Elimina foto',
      `Vuoi eliminare definitivamente la foto "${getProgressPhotoPoseLabel(photo.pose)}" del ${formatTakenDateShort(photo.taken_date)}?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            onDelete(photo.id);
            onClose();
          },
        },
      ],
    );
  };

  const sheetBg = theme.overlay.sheetSurface;
  const poseLabel = getProgressPhotoPoseLabel(photo.pose);
  const dateDisplay = formatTakenDateDisplay(photo.taken_date, todayIso);
  const resolvedWeightKg =
    displayWeightKg !== undefined && displayWeightKg !== null
      ? displayWeightKg
      : photo.weight_kg;
  const resolvedNote = photo.notes ?? checkInNote ?? null;

  return (
    <View style={styles.sheetInner}>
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
              {`Posa ${poseLabel}`}
                    </Text>
                    <MonoText variant="caption" color={theme.text.secondary}>
                      {dateDisplay}
                    </MonoText>
                  </View>

                  <View style={styles.toolbarActionsGroup}>
                    {onPressShare ? (
                      <Pressable
                        onPress={() => {
                          triggerLightHaptic(hapticsEnabled);
                          onPressShare();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Condividi foto check-in"
                        style={({ pressed }) => [
                          styles.closeCircleButton,
                          {
                            backgroundColor: theme.brand.soft,
                            borderColor: theme.brand.border,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed ? 0.72 : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name="square.and.arrow.up"
                          size={15}
                          color={theme.brand.accentText}
                          weight="semibold"
                        />
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={handleClose}
                      accessibilityRole="button"
                      accessibilityLabel="Chiudi dettaglio foto"
                      style={({ pressed }) => [
                        styles.closeCircleButton,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed ? 0.72 : 1,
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
                </View>
      </RootSheetDragHeader>

            <ScrollView
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              style={styles.detailScroll}
              contentContainerStyle={[
                styles.detailContent,
                { paddingBottom: Math.max(insets.bottom, 16) + spacing.sm },
              ]}
              showsVerticalScrollIndicator={false}
            >
              <View
                style={[
                  styles.detailPhotoFrame,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <ProgressPhotoImage
                  uri={photo.file_uri}
                  style={styles.detailPhotoImage}
                />
              </View>

              <View style={styles.detailMetaRow}>
                <View
                  style={[
                    styles.detailMetaPill,
                    {
                      backgroundColor: theme.brand.soft,
                      borderColor: theme.brand.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[typography.micro, { color: theme.brand.accentText }]}
                  >
                    {poseLabel.toUpperCase()}
                  </Text>
                </View>

                <View
                  style={[
                    styles.detailMetaPill,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <AppSymbol
                    name="calendar"
                    size={13}
                    color={theme.text.secondary}
                    weight="medium"
                  />
                  <MonoText variant="caption" color={theme.text.primary}>
                    {formatTakenDateShort(photo.taken_date)}
                  </MonoText>
                </View>

                {resolvedWeightKg !== null ? (
                  <View
                    style={[
                      styles.detailMetaPill,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="scalemass"
                      size={13}
                      color={theme.brand.primary}
                      weight="medium"
                    />
                    <MonoText variant="caption" color={theme.text.primary}>
                      {formatProgressPhotoWeight(resolvedWeightKg, weightUnit)}
                    </MonoText>
                  </View>
                ) : null}
              </View>

              {resolvedNote ? (
                <View
                  style={[
                    styles.detailNoteBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    NOTA
                  </Text>
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    {resolvedNote}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actionsRow}>
                <Pressable
                  onPress={handleCompare}
                  disabled={!canCompare}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canCompare }}
                  accessibilityLabel="Confronta foto Prima e Dopo"
                  style={({ pressed }) => [
                    styles.actionButton,
                    {
                      backgroundColor: canCompare
                        ? theme.brand.primary
                        : theme.surface.cardSubtle,
                      borderColor: canCompare
                        ? theme.brand.primary
                        : theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: !canCompare ? 0.42 : pressed ? 0.82 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="rectangle.split.2x1"
                    size={15}
                    color={
                      canCompare ? theme.brand.onPrimary : theme.text.muted
                    }
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.actionButtonLabel,
                      {
                        color: canCompare
                          ? theme.brand.onPrimary
                          : theme.text.muted,
                      },
                    ]}
                  >
                    Confronta
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleConfirmDelete}
                  accessibilityRole="button"
                  accessibilityLabel="Elimina foto progressi"
                  style={({ pressed }) => [
                    styles.actionButton,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.accent.danger,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="trash"
                    size={15}
                    color={theme.accent.danger}
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      styles.actionButtonLabel,
                      { color: theme.accent.danger },
                    ]}
                  >
                    Elimina foto
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
    </View>
  );
}

export function ProgressPhotoDetailSheet({
  photo,
  displayWeightKg,
  checkInNote,
  canCompare,
  weightUnit,
  hapticsEnabled,
  onClose,
  onPressCompare,
  onPressShare,
  onDelete,
}: ProgressPhotoDetailSheetProps) {
  return (
    <RootSheetPortal
      visible={photo !== null}
      variant="sheet"
      onRequestClose={onClose}
      backdropAccessibilityLabel="Chiudi dettaglio foto"
      zIndex={66}
      maxHeight="90%"
    >
      {photo ? (
        <ProgressPhotoDetailSheetContent
          key={photo.id}
          photo={photo}
          displayWeightKg={displayWeightKg}
          checkInNote={checkInNote}
          canCompare={canCompare}
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          onClose={onClose}
          onPressCompare={onPressCompare}
          onPressShare={onPressShare}
          onDelete={onDelete}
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
  toolbarTitleStack: {
    flex: 1,
    gap: 1,
  },
  toolbarTitle: {
    fontSize: 17,
    lineHeight: 22,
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
  detailScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  detailContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  detailPhotoFrame: {
    width: '100%',
    maxWidth: 320,
    alignSelf: 'center',
    aspectRatio: 3 / 4,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  detailPhotoImage: {
    width: '100%',
    height: '100%',
  },
  detailMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  detailMetaPill: {
    minHeight: 30,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  detailNoteBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionButtonLabel: {
    fontWeight: '700',
  },
});
