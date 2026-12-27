import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  GymHelpButton,
  GymInfoDialog,
  GymPickerSheet,
} from '@/components/common/GymPickerSheet';
import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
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
  buildCheckInCalendarGrid,
  canNavigateToNextDay,
  canNavigateToNextMonth,
  CHECKIN_CALENDAR_WEEKDAY_LABELS,
  formatItalianCheckInDate,
  formatItalianMonthYear,
  parseIsoDateParts,
  selectCheckInCalendarDate,
  shiftCheckInCalendarMonth,
  shiftDateByDays,
  type CheckInCalendarCell,
} from '@/domain/bodyCheckIn';
import { moderateText } from '@/domain/contentModeration';
import { isHomeGymName } from '@/domain/gymFilter';
import { getLocalIsoDate } from '@/domain/progressPhotos';
import {
  getSessionVisibilityCaption,
  normalizeGymName,
  SESSION_VISIBILITY_OPTIONS,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  persistWorkoutPhotoFile,
  pickWorkoutPhotoFromSource,
  promptWorkoutPhotoSource,
} from '@/services/workoutPhotoStorage';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface FinishSessionConfirmPayload {
  readonly removeIncompleteSets: boolean;
  readonly sessionDateIso: string;
  readonly gymName: string | null;
  readonly visibility: SessionVisibility;
  readonly publishToFeed: boolean;
  readonly photoUri: string | null;
}

export interface FinishSessionInitialValues {
  readonly sessionDateIso: string;
  readonly gymName: string | null;
  readonly visibility: SessionVisibility;
  readonly publishToFeed: boolean;
  readonly photoUri: string | null;
}

export interface FinishSessionModalProps {
  readonly visible: boolean;
  readonly sessionId: string | null;
  readonly sessionTitle?: string | null;
  readonly sessionNotes?: string | null;
  readonly completedCount: number;
  readonly incompleteCount: number;
  readonly hapticsEnabled?: boolean;
  readonly mode?: 'finish' | 'edit';
  readonly zIndex?: number;
  readonly initialValues?: FinishSessionInitialValues | null;
  readonly onClose: () => void;
  readonly onDiscard: () => void;
  readonly onConfirmSave: (payload: FinishSessionConfirmPayload) => void;
}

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

const VISIBILITY_SEGMENT_OPTIONS: readonly SlidingSegmentedOption<SessionVisibility>[] =
  SESSION_VISIBILITY_OPTIONS.map((opt) => ({
    value: opt.value,
    label: opt.label,
    accessibilityLabel: opt.accessibilityLabel,
  }));

function FinishSessionSheetContent({
  sessionId,
  sessionTitle,
  sessionNotes,
  completedCount,
  incompleteCount,
  hapticsEnabled,
  mode,
  zIndex,
  initialValues,
  onClose,
  onConfirmSave,
}: {
  readonly sessionId: string;
  readonly sessionTitle: string | null;
  readonly sessionNotes: string | null;
  readonly completedCount: number;
  readonly incompleteCount: number;
  readonly hapticsEnabled: boolean;
  readonly mode: 'finish' | 'edit';
  readonly zIndex: number;
  readonly initialValues: FinishSessionInitialValues | null;
  readonly onClose: () => void;
  readonly onConfirmSave: (payload: FinishSessionConfirmPayload) => void;
}) {
  const { theme, isHighContrast } = useAppTheme();
  const insets = useSafeAreaInsets();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const lastGymName = useSettingsStore((state) => state.settings.last_gym_name);
  const setLastGymName = useSettingsStore((state) => state.setLastGymName);

  const isEditMode = mode === 'edit';
  const todayIso = getLocalIsoDate(Date.now());
  const initialDateIso = initialValues?.sessionDateIso || todayIso;
  const initialDateParts = parseIsoDateParts(initialDateIso) ??
    parseIsoDateParts(todayIso) ?? {
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      day: new Date().getDate(),
    };

  const [sessionDateIso, setSessionDateIso] = useState<string>(initialDateIso);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<{
    readonly year: number;
    readonly month: number;
  }>({ year: initialDateParts.year, month: initialDateParts.month });
  const [gymInput, setGymInput] = useState<string>(
    initialValues?.gymName ?? '',
  );
  const [visibility, setVisibility] = useState<SessionVisibility>(
    initialValues?.visibility ?? 'private',
  );
  const [publishToFeed, setPublishToFeed] = useState<boolean>(
    initialValues ? initialValues.publishToFeed : true,
  );
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(
    initialValues?.photoUri ?? null,
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [gymPickerOpen, setGymPickerOpen] = useState(false);
  const [gymInfoOpen, setGymInfoOpen] = useState(false);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const canGoNextDay = canNavigateToNextDay(sessionDateIso, todayIso);
  const canGoNextMonth = canNavigateToNextMonth(
    calendarMonth.year,
    calendarMonth.month,
    todayIso,
  );
  const formattedSessionDate = formatItalianCheckInDate(sessionDateIso);
  const formattedCalendarHeader = formatItalianMonthYear(
    calendarMonth.year,
    calendarMonth.month,
  );

  const calendarCells = buildCheckInCalendarGrid({
    year: calendarMonth.year,
    month: calendarMonth.month,
    todayIso,
    selectedDate: sessionDateIso,
  });

  const calendarWeeks: CheckInCalendarCell[][] = [];
  for (let i = 0; i < calendarCells.length; i += 7) {
    calendarWeeks.push(calendarCells.slice(i, i + 7));
  }

  const handleShiftDay = (deltaDays: number) => {
    if (isSaving || (deltaDays > 0 && !canGoNextDay)) {
      return;
    }
    Keyboard.dismiss();
    const nextDate = shiftDateByDays(sessionDateIso, deltaDays, todayIso);
    if (nextDate === sessionDateIso) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setSessionDateIso(nextDate);
    const nextParts = parseIsoDateParts(nextDate);
    if (nextParts) {
      setCalendarMonth({ year: nextParts.year, month: nextParts.month });
    }
  };

  const handleToggleCalendar = () => {
    if (isSaving) {
      return;
    }
    Keyboard.dismiss();
    triggerSelectionHaptic(hapticsEnabled);
    if (!calendarOpen) {
      const parts = parseIsoDateParts(sessionDateIso);
      if (parts) {
        setCalendarMonth({ year: parts.year, month: parts.month });
      }
      setCalendarOpen(true);
    } else {
      setCalendarOpen(false);
    }
  };

  const handleShiftCalendarMonth = (deltaMonths: number) => {
    if (isSaving || (deltaMonths > 0 && !canGoNextMonth)) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setCalendarMonth((prev) =>
      shiftCheckInCalendarMonth(prev.year, prev.month, deltaMonths, todayIso),
    );
  };

  const handleSelectCalendarDate = (candidateIso: string) => {
    if (isSaving) {
      return;
    }
    const resolved = selectCheckInCalendarDate(
      candidateIso,
      sessionDateIso,
      todayIso,
    );
    if (resolved !== candidateIso) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setSessionDateIso(resolved);
    setCalendarOpen(false);
  };

  const handlePickPhoto = () => {
    if (isPickingPhoto || isSaving) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    setPhotoError(null);

    promptWorkoutPhotoSource((source) => {
      setIsPickingPhoto(true);
      void pickWorkoutPhotoFromSource(source)
        .then((result) => {
          if (result.status === 'picked') {
            setPendingPhotoUri(result.uri);
            setPhotoError(null);
          } else if (result.status === 'denied' || result.status === 'error') {
            setPhotoError(result.message);
          }
        })
        .finally(() => {
          setIsPickingPhoto(false);
        });
    });
  };

  const handleRemovePhoto = () => {
    if (isSaving) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    setPendingPhotoUri(null);
    setPhotoError(null);
  };

  const checkOnlineContentModeration = (
    targetVisibility: SessionVisibility,
  ): string | null => {
    if (targetVisibility === 'private') {
      return null;
    }
    const titleResult = moderateText(sessionTitle, 'session_title');
    if (!titleResult.ok) {
      return 'Il titolo della seduta contiene termini non consentiti online. Puoi salvarla come Privata oppure modificare il titolo.';
    }
    const notesResult = moderateText(sessionNotes, 'session_notes');
    if (!notesResult.ok) {
      return 'Le note della seduta contengono termini non consentiti online. Puoi salvarla come Privata oppure modificare le note.';
    }
    return null;
  };

  const handleConfirmSavePress = async (forcePrivate: boolean = false) => {
    if (isSaving || isPickingPhoto) {
      return;
    }
    Keyboard.dismiss();

    const effectiveVisibility: SessionVisibility = forcePrivate
      ? 'private'
      : visibility;
    const effectivePublishToFeed =
      !forcePrivate && effectiveVisibility !== 'private' && publishToFeed;

    const blockedMessage = checkOnlineContentModeration(effectiveVisibility);
    if (blockedMessage) {
      setModerationError(blockedMessage);
      if (hapticsEnabled && Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
      }
      return;
    }

    triggerLightHaptic(hapticsEnabled);
    setModerationError(null);
    setIsSaving(true);
    setPhotoError(null);

    try {
      let persistedPhotoUri: string | null = null;
      if (pendingPhotoUri) {
        if (
          isEditMode &&
          initialValues?.photoUri &&
          pendingPhotoUri === initialValues.photoUri
        ) {
          persistedPhotoUri = pendingPhotoUri;
        } else {
          persistedPhotoUri = await persistWorkoutPhotoFile(
            pendingPhotoUri,
            sessionId,
          );
        }
      }

      const normalizedGym = normalizeGymName(gymInput);
      if (normalizedGym) {
        setLastGymName(normalizedGym);
      }

      onConfirmSave({
        removeIncompleteSets: incompleteCount > 0,
        sessionDateIso,
        gymName: normalizedGym,
        visibility: effectiveVisibility,
        publishToFeed: effectivePublishToFeed,
        photoUri: persistedPhotoUri,
      });
    } catch {
      setPhotoError(
        'Impossibile salvare la foto allenamento. Riprova o rimuovila.',
      );
      setIsSaving(false);
    }
  };

  const sheetBg = theme.overlay.sheetSurface;
  const normalizedGymDraft = normalizeGymName(gymInput);
  const showLastGymSuggestion =
    Boolean(lastGymName) && normalizedGymDraft === null;

  return (
    <View style={styles.sheetInner}>
      <RootSheetDragHeader
        onDismiss={() => {
          if (!isSaving && !isPickingPhoto) {
            Keyboard.dismiss();
            onClose();
          }
        }}
        enabled={!isSaving && !isPickingPhoto}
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

        <Pressable
          accessible={false}
          onPress={Keyboard.dismiss}
          style={styles.sheetHeaderRow}
        >
          <View
            style={[
              styles.confirmIconCircle,
              {
                backgroundColor: isEditMode
                  ? theme.brand.soft
                  : incompleteCount > 0
                    ? theme.accent.warningSoft
                    : theme.accent.positiveSoft,
              },
            ]}
          >
            <AppSymbol
              name={
                isEditMode
                  ? 'pencil'
                  : incompleteCount > 0
                    ? 'exclamationmark.circle.fill'
                    : 'checkmark.circle.fill'
              }
              size={isEditMode ? 18 : 22}
              color={
                isEditMode
                  ? theme.brand.accentText
                  : incompleteCount > 0
                    ? theme.accent.warning
                    : theme.accent.positive
              }
              weight="semibold"
            />
          </View>

          <View style={styles.sheetHeaderTitleWrap}>
            <Text
              numberOfLines={1}
              style={[
                typography.h2,
                styles.confirmTitle,
                { color: theme.text.primary },
              ]}
            >
              {isEditMode ? 'Modifica dettagli' : 'Termina allenamento'}
            </Text>
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              {isEditMode
                ? 'Aggiorna data, palestra, visibilità o foto della seduta'
                : incompleteCount > 0
                  ? `${completedCount} serie completate · ${incompleteCount} non spuntate escluse`
                  : `${completedCount} serie completate e pronte per il salvataggio`}
            </Text>
          </View>
        </Pressable>
      </RootSheetDragHeader>

      <ScrollView
        scrollEnabled={!isSegmentedInteracting}
        bounces={false}
        alwaysBounceVertical={false}
        overScrollMode="never"
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessible={false}
          onPress={Keyboard.dismiss}
          style={styles.sectionHeaderRow}
        >
          <AppSymbol
            name="slider.horizontal.3"
            size={12}
            color={theme.text.secondary}
            weight="semibold"
          />
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            DETTAGLI SEDUTA
          </Text>
        </Pressable>

        {/* 1. Data */}
        <View style={styles.fieldBlock}>
          <Text
            style={[
              typography.microSubtle,
              styles.fieldLabel,
              { color: theme.text.secondary },
            ]}
          >
            Data
          </Text>
          <View
            style={[
              styles.datePickerBar,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: calendarOpen
                  ? theme.brand.border
                  : theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <Pressable
              onPress={() => handleShiftDay(-1)}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel="Giorno precedente"
              style={({ pressed }) => [
                styles.dateStepButton,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <AppSymbol
                name="chevron.left"
                size={16}
                color={theme.text.primary}
                weight="semibold"
              />
            </Pressable>

            <Pressable
              onPress={handleToggleCalendar}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityState={{ expanded: calendarOpen }}
              accessibilityLabel={`Data allenamento ${formattedSessionDate}. Tocca per ${calendarOpen ? 'chiudere' : 'aprire'} il calendario`}
              style={({ pressed }) => [
                styles.dateCenterTrigger,
                calendarOpen && { backgroundColor: theme.brand.soft },
                { opacity: pressed ? 0.76 : 1 },
              ]}
            >
              <AppSymbol
                name="calendar"
                size={15}
                color={
                  calendarOpen ? theme.brand.accentText : theme.text.secondary
                }
                weight="semibold"
              />
              <MonoText
                variant="body"
                color={
                  calendarOpen ? theme.brand.accentText : theme.text.primary
                }
                style={styles.datePickerValue}
              >
                {formattedSessionDate}
              </MonoText>
            </Pressable>

            <Pressable
              onPress={() => handleShiftDay(1)}
              disabled={!canGoNextDay || isSaving}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canGoNextDay || isSaving }}
              accessibilityLabel="Giorno successivo"
              style={({ pressed }) => [
                styles.dateStepButton,
                {
                  opacity: !canGoNextDay ? 0.28 : pressed ? 0.65 : 1,
                },
              ]}
            >
              <AppSymbol
                name="chevron.right"
                size={16}
                color={theme.text.primary}
                weight="semibold"
              />
            </Pressable>
          </View>

          {calendarOpen ? (
            <View
              style={[
                styles.inlineCalendarCard,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View style={styles.calendarMonthHeader}>
                <Pressable
                  onPress={() => handleShiftCalendarMonth(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Mese precedente"
                  style={({ pressed }) => [
                    styles.calendarNavButton,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <AppSymbol
                    name="chevron.left"
                    size={15}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                </Pressable>

                <MonoText
                  variant="body"
                  color={theme.text.primary}
                  style={styles.calendarMonthTitle}
                >
                  {formattedCalendarHeader}
                </MonoText>

                <Pressable
                  onPress={() => handleShiftCalendarMonth(1)}
                  disabled={!canGoNextMonth}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canGoNextMonth }}
                  accessibilityLabel="Mese successivo"
                  style={({ pressed }) => [
                    styles.calendarNavButton,
                    {
                      opacity: !canGoNextMonth ? 0.28 : pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="chevron.right"
                    size={15}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                </Pressable>
              </View>

              <View style={styles.calendarWeekdaysRow}>
                {CHECKIN_CALENDAR_WEEKDAY_LABELS.map((label, idx) => (
                  <View
                    key={`${label}-${idx}`}
                    style={styles.calendarWeekdayCell}
                  >
                    <Text
                      style={[
                        typography.microSubtle,
                        styles.calendarWeekdayLabel,
                        { color: theme.text.muted },
                      ]}
                    >
                      {label}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.calendarWeeksStack}>
                {calendarWeeks.map((week) => (
                  <View
                    key={week[0]?.date ?? 'week'}
                    style={styles.calendarWeekRow}
                  >
                    {week.map((cell) => {
                      if (!cell.inCurrentMonth) {
                        return (
                          <View
                            key={cell.date}
                            style={styles.calendarDayCellSpacer}
                          />
                        );
                      }

                      const dayTextColor = cell.isSelected
                        ? theme.brand.onPrimary
                        : cell.isToday
                          ? theme.brand.accentText
                          : cell.isFuture
                            ? theme.text.muted
                            : theme.text.primary;

                      return (
                        <Pressable
                          key={cell.date}
                          disabled={cell.isFuture}
                          onPress={() => handleSelectCalendarDate(cell.date)}
                          accessibilityRole="button"
                          accessibilityLabel={formatItalianCheckInDate(
                            cell.date,
                          )}
                          accessibilityState={{
                            selected: cell.isSelected,
                            disabled: cell.isFuture,
                          }}
                          style={({ pressed }) => [
                            styles.calendarDayCell,
                            cell.isSelected && {
                              backgroundColor: theme.brand.primary,
                            },
                            !cell.isSelected &&
                              cell.isToday && {
                                backgroundColor: theme.brand.soft,
                                borderColor: theme.brand.border,
                                borderWidth: theme.surface.borderWidth,
                              },
                            {
                              opacity: cell.isFuture
                                ? 0.3
                                : pressed
                                  ? 0.72
                                  : 1,
                            },
                          ]}
                        >
                          <MonoText
                            variant="caption"
                            color={dayTextColor}
                            style={
                              cell.isSelected || cell.isToday
                                ? styles.calendarDaySelectedText
                                : undefined
                            }
                          >
                            {String(cell.dayOfMonth)}
                          </MonoText>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>

        {/* 2. Palestra */}
        <View style={styles.fieldBlock}>
          <View style={styles.fieldLabelWithHelp}>
            <Text
              style={[
                typography.microSubtle,
                styles.fieldLabel,
                { color: theme.text.secondary },
              ]}
            >
              Palestra
            </Text>
            <GymHelpButton
              onPress={() => {
                Keyboard.dismiss();
                triggerLightHaptic(hapticsEnabled);
                setGymInfoOpen(true);
              }}
            />
          </View>

          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              triggerLightHaptic(hapticsEnabled);
              setGymPickerOpen(true);
            }}
            disabled={isSaving}
            accessibilityRole="button"
            accessibilityLabel={
              normalizedGymDraft
                ? `Palestra ${normalizedGymDraft}. Tocca per cambiare`
                : 'Seleziona palestra verificata o Palestra da casa'
            }
            style={({ pressed }) => [
              styles.gymInputWrap,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <AppSymbol
              name={
                isHomeGymName(normalizedGymDraft)
                  ? 'house.fill'
                  : 'mappin.and.ellipse'
              }
              size={15}
              color={
                normalizedGymDraft
                  ? theme.brand.accentText
                  : theme.text.secondary
              }
              weight="semibold"
            />
            <Text
              numberOfLines={1}
              style={[
                typography.body,
                styles.gymPickerValue,
                {
                  color: normalizedGymDraft
                    ? theme.text.primary
                    : theme.text.muted,
                },
              ]}
            >
              {normalizedGymDraft ?? 'Seleziona palestra o Palestra da casa'}
            </Text>
            <AppSymbol
              name="chevron.right"
              size={13}
              color={theme.text.muted}
              weight="semibold"
            />
          </Pressable>

          {showLastGymSuggestion && lastGymName ? (
            <View style={styles.suggestionRow}>
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic(hapticsEnabled);
                  setGymInput(lastGymName);
                }}
                disabled={isSaving}
                accessibilityRole="button"
                accessibilityLabel={`Usa ultima palestra ${lastGymName}`}
                style={({ pressed }) => [
                  styles.gymSuggestionChip,
                  {
                    backgroundColor: theme.brand.soft,
                    borderColor: theme.brand.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name={
                    isHomeGymName(lastGymName)
                      ? 'house.fill'
                      : 'clock.arrow.circlepath'
                  }
                  size={12}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.gymSuggestionText,
                    { color: theme.brand.accentText },
                  ]}
                >
                  {lastGymName}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* 3. Visibilità */}
        <View style={styles.fieldBlock}>
          <Text
            style={[
              typography.microSubtle,
              styles.fieldLabel,
              { color: theme.text.secondary },
            ]}
          >
            Visibilità
          </Text>
          <SlidingSegmentedControl
            options={VISIBILITY_SEGMENT_OPTIONS}
            value={visibility}
            onChange={(nextVisibility) => {
              Keyboard.dismiss();
              setModerationError(null);
              setVisibility((prevVisibility) => {
                if (prevVisibility === 'private' && nextVisibility !== 'private') {
                  setPublishToFeed(true);
                }
                return nextVisibility;
              });
            }}
            size="md"
            surface="subtle"
            disabled={isSaving}
            hapticsEnabled={hapticsEnabled}
            accessibilityRole="radiogroup"
            itemAccessibilityRole="radio"
          />
          <Text
            style={[
              typography.microSubtle,
              styles.visibilityCaption,
              { color: theme.text.muted },
            ]}
          >
            {getSessionVisibilityCaption(visibility)}
          </Text>

          {visibility !== 'private' ? (
            <View
              style={[
                styles.publishFeedRow,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View style={styles.publishFeedTextCol}>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.publishFeedTitle,
                    { color: theme.text.primary },
                  ]}
                >
                  Pubblica anche nel Feed di Esplora
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.microSubtle,
                    { color: theme.text.secondary },
                  ]}
                >
                  {visibility === 'public'
                    ? 'Post allenamento visibile come Pubblica'
                    : 'Post allenamento visibile come Amici'}
                </Text>
              </View>
              <Switch
                value={publishToFeed}
                onValueChange={(next) => {
                  triggerSelectionHaptic(hapticsEnabled);
                  setPublishToFeed(next);
                }}
                disabled={isSaving}
                trackColor={{
                  false: theme.surface.borderHighlight,
                  true: theme.brand.primary,
                }}
                thumbColor={theme.brand.onPrimary}
                accessibilityLabel="Pubblica anche nel Feed di Esplora"
              />
            </View>
          ) : null}

          {moderationError ? (
            <View
              style={[
                styles.moderationErrorCard,
                {
                  backgroundColor: theme.accent.dangerSoft,
                  borderColor: theme.accent.danger,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View style={styles.moderationErrorHeader}>
                <AppSymbol
                  name="exclamationmark.circle.fill"
                  size={15}
                  color={theme.accent.danger}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.moderationErrorText,
                    { color: theme.accent.danger },
                  ]}
                >
                  {moderationError}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setVisibility('private');
                  setPublishToFeed(false);
                  void handleConfirmSavePress(true);
                }}
                disabled={isSaving}
                accessibilityRole="button"
                accessibilityLabel="Salva seduta come Privata"
                style={({ pressed }) => [
                  styles.savePrivateFallbackBtn,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="lock.fill"
                  size={13}
                  color={theme.text.primary}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.savePrivateFallbackText,
                    { color: theme.text.primary },
                  ]}
                >
                  Salva come Privata
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* 4. Foto allenamento */}
        <View style={styles.fieldBlock}>
          <Text
            style={[
              typography.microSubtle,
              styles.fieldLabel,
              { color: theme.text.secondary },
            ]}
          >
            Foto allenamento
          </Text>

          {pendingPhotoUri ? (
            <View
              style={[
                styles.photoPreviewRow,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View style={styles.photoThumbWrap}>
                <ProgressPhotoImage
                  uri={pendingPhotoUri}
                  resizeMode="cover"
                  fallbackCompact
                  style={styles.photoThumb}
                />
              </View>

              <View style={styles.photoMetaCol}>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.photoReadyTitle,
                    { color: theme.text.primary },
                  ]}
                >
                  Foto pronta
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.microSubtle,
                    { color: theme.text.secondary },
                  ]}
                >
                  Condivisibile nella card finale
                </Text>
              </View>

              <View style={styles.photoActionsGroup}>
                <Pressable
                  onPress={handlePickPhoto}
                  disabled={isPickingPhoto || isSaving}
                  accessibilityRole="button"
                  accessibilityLabel="Cambia foto allenamento"
                  style={({ pressed }) => [
                    styles.photoSmallAction,
                    {
                      backgroundColor: theme.button.secondaryBg,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.photoSmallActionText,
                      { color: theme.text.primary },
                    ]}
                  >
                    Cambia
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleRemovePhoto}
                  disabled={isSaving}
                  accessibilityRole="button"
                  accessibilityLabel="Rimuovi foto allenamento"
                  style={({ pressed }) => [
                    styles.photoSmallIconAction,
                    {
                      backgroundColor: theme.surface.card,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="trash"
                    size={14}
                    color={theme.accent.danger}
                    weight="semibold"
                  />
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              onPress={handlePickPhoto}
              disabled={isPickingPhoto || isSaving}
              accessibilityRole="button"
              accessibilityLabel="Aggiungi foto allenamento"
              style={({ pressed }) => [
                styles.addPhotoButton,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed || isPickingPhoto ? 0.74 : 1,
                },
              ]}
            >
              {isPickingPhoto ? (
                <ActivityIndicator size="small" color={theme.text.primary} />
              ) : (
                <AppSymbol
                  name="camera.fill"
                  size={15}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
              )}
              <Text
                style={[
                  typography.caption,
                  styles.addPhotoLabel,
                  { color: theme.text.primary },
                ]}
              >
                {isPickingPhoto ? 'Apertura...' : 'Aggiungi foto'}
              </Text>
            </Pressable>
          )}

          {photoError ? (
            <View
              style={[
                styles.photoErrorBanner,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.accent.warning,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <AppSymbol
                name="exclamationmark.circle.fill"
                size={13}
                color={theme.accent.warning}
                weight="semibold"
              />
              <Text
                style={[
                  typography.microSubtle,
                  styles.photoErrorText,
                  { color: theme.text.secondary },
                ]}
              >
                {photoError}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View
        style={[
          styles.sheetFooter,
          { paddingBottom: Math.max(insets.bottom, 16) + spacing.xs },
        ]}
      >
        <View style={styles.confirmButtonsRow}>
          <Pressable
            onPress={() => {
              if (isSaving) {
                return;
              }
              Keyboard.dismiss();
              onClose();
            }}
            disabled={isSaving}
            accessibilityRole="button"
            accessibilityLabel={
              isEditMode ? 'Annulla modifiche dettagli' : 'Continua allenamento'
            }
            style={({ pressed }) => [
              styles.confirmActionButton,
              {
                backgroundColor: theme.button.secondaryBg,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed || isSaving ? 0.72 : 1,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.confirmActionText,
                { color: theme.button.secondaryText },
              ]}
            >
              {isEditMode ? 'Annulla' : 'Continua'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleConfirmSavePress()}
            disabled={isSaving || isPickingPhoto}
            accessibilityRole="button"
            accessibilityLabel={
              isEditMode
                ? 'Salva modifiche dettagli seduta'
                : 'Termina e salva allenamento'
            }
            accessibilityState={{ disabled: isSaving || isPickingPhoto, busy: isSaving }}
            style={({ pressed }) => [
              styles.confirmPrimaryButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed || isSaving ? 0.84 : 1,
                transform: [{ scale: pressed && !isSaving ? 0.985 : 1 }],
              },
            ]}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color={theme.button.primaryText} />
            ) : null}
            <Text
              style={[
                typography.body,
                styles.confirmPrimaryText,
                { color: theme.button.primaryText },
              ]}
            >
              {isSaving
                ? 'Salvataggio...'
                : isEditMode
                  ? 'Salva modifiche'
                  : 'Termina e salva'}
            </Text>
          </Pressable>
        </View>
      </View>

      <GymPickerSheet
        visible={gymPickerOpen}
        selectedGymName={normalizedGymDraft}
        hapticsEnabled={hapticsEnabled}
        zIndex={zIndex + 10}
        onSelectGym={(nextGym) => {
          setGymInput(nextGym ?? '');
        }}
        onClose={() => setGymPickerOpen(false)}
      />

      <GymInfoDialog
        visible={gymInfoOpen}
        zIndex={zIndex + 22}
        onClose={() => setGymInfoOpen(false)}
      />
    </View>
  );
}

export function FinishSessionModal({
  visible,
  sessionId,
  sessionTitle = null,
  sessionNotes = null,
  completedCount,
  incompleteCount,
  hapticsEnabled = true,
  mode = 'finish',
  zIndex = 75,
  initialValues = null,
  onClose,
  onDiscard,
  onConfirmSave,
}: FinishSessionModalProps) {
  const { theme } = useAppTheme();

  useEffect(() => {
    if (visible) {
      Keyboard.dismiss();
    }
  }, [visible]);

  const isEmptySession = mode === 'finish' && visible && completedCount === 0;
  const isCompletableSession =
    visible &&
    sessionId !== null &&
    (mode === 'edit' || completedCount > 0);

  return (
    <>
      {/* 0 completed sets: compact centered warning dialog (with thin dialog border) */}
      <RootSheetPortal
        visible={isEmptySession}
        variant="center"
        onRequestClose={onClose}
        backdropAccessibilityLabel="Chiudi conferma chiusura sessione"
        zIndex={zIndex}
        maxWidth={390}
      >
        {isEmptySession ? (
          <View style={styles.confirmCardBody}>
            <View style={styles.confirmHeaderRow}>
              <View
                style={[
                  styles.confirmIconCircle,
                  { backgroundColor: theme.accent.warningSoft },
                ]}
              >
                <AppSymbol
                  name="exclamationmark.circle.fill"
                  size={22}
                  color={theme.accent.warning}
                  weight="semibold"
                />
              </View>

              <Text
                style={[
                  typography.h2,
                  styles.confirmTitle,
                  { color: theme.text.primary },
                ]}
              >
                Nessuna serie completata
              </Text>
            </View>

            <Text
              style={[
                typography.body,
                styles.confirmDescription,
                { color: theme.text.secondary },
              ]}
            >
              Spunta almeno una serie prima di salvare, oppure scarta questa
              sessione.
            </Text>

            <View style={styles.confirmButtonsRow}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Continua allenamento"
                style={({ pressed }) => [
                  styles.confirmActionButton,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.confirmActionText,
                    { color: theme.button.secondaryText },
                  ]}
                >
                  Continua
                </Text>
              </Pressable>

              <Pressable
                onPress={onDiscard}
                accessibilityRole="button"
                accessibilityLabel="Scarta allenamento"
                style={({ pressed }) => [
                  styles.confirmActionButton,
                  {
                    backgroundColor: theme.accent.danger,
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.confirmActionText,
                    { color: '#FFFFFF' },
                  ]}
                >
                  Scarta
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </RootSheetPortal>

      {/* >= 1 completed sets (or edit mode): scrollable sheet with Date, Gym, Visibility & Photo */}
      <RootSheetPortal
        visible={isCompletableSession}
        variant="sheet"
        avoidKeyboard
        onRequestClose={onClose}
        backdropAccessibilityLabel={
          mode === 'edit'
            ? 'Chiudi modifica dettagli seduta'
            : 'Chiudi dettagli chiusura allenamento'
        }
        backdropStrength="strong"
        zIndex={zIndex}
        maxHeight="92%"
      >
        {isCompletableSession && sessionId ? (
          <FinishSessionSheetContent
            sessionId={sessionId}
            sessionTitle={sessionTitle}
            sessionNotes={sessionNotes}
            completedCount={completedCount}
            incompleteCount={incompleteCount}
            hapticsEnabled={hapticsEnabled}
            mode={mode}
            zIndex={zIndex}
            initialValues={initialValues}
            onClose={onClose}
            onConfirmSave={onConfirmSave}
          />
        ) : null}
      </RootSheetPortal>
    </>
  );
}

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
    maxHeight: '100%',
  },
  dragHeaderArea: {
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm + 2,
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
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingTop: 2,
  },
  sheetHeaderTitleWrap: {
    flex: 1,
    gap: 2,
  },
  scrollArea: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fieldBlock: {
    gap: 6,
  },
  fieldLabel: {
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  datePickerBar: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  dateStepButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenterTrigger: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: spacing.sm,
  },
  datePickerValue: {
    fontWeight: '700',
  },
  inlineCalendarCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.sm + 2,
    gap: spacing.xs + 2,
    marginTop: 2,
  },
  calendarMonthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calendarNavButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthTitle: {
    fontWeight: '700',
  },
  calendarWeekdaysRow: {
    flexDirection: 'row',
  },
  calendarWeekdayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 2,
  },
  calendarWeekdayLabel: {
    fontWeight: '700',
  },
  calendarWeeksStack: {
    gap: 4,
  },
  calendarWeekRow: {
    flexDirection: 'row',
    gap: 4,
  },
  calendarDayCellSpacer: {
    flex: 1,
    height: 34,
  },
  calendarDayCell: {
    flex: 1,
    height: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDaySelectedText: {
    fontWeight: '700',
  },
  gymInputWrap: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  fieldLabelWithHelp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  gymPickerValue: {
    flex: 1,
  },
  moderationErrorCard: {
    marginTop: spacing.xs,
    borderRadius: radii.input,
    ...continuousCurve,
    padding: spacing.md,
    gap: spacing.sm,
  },
  moderationErrorHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  moderationErrorText: {
    flex: 1,
    lineHeight: 18,
  },
  savePrivateFallbackBtn: {
    alignSelf: 'flex-start',
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  savePrivateFallbackText: {
    fontWeight: '600',
  },
  suggestionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  gymSuggestionChip: {
    minHeight: 34,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  gymSuggestionText: {
    fontWeight: '600',
    flexShrink: 1,
  },
  visibilityCaption: {
    paddingHorizontal: 2,
    lineHeight: 16,
  },
  publishFeedRow: {
    marginTop: spacing.xs,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  publishFeedTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  publishFeedTitle: {
    fontWeight: '600',
  },
  addPhotoButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
  },
  addPhotoLabel: {
    fontWeight: '600',
  },
  photoPreviewRow: {
    borderRadius: radii.input,
    ...continuousCurve,
    padding: spacing.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  photoThumbWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.badge + 2,
    ...continuousCurve,
    overflow: 'hidden',
    flexShrink: 0,
  },
  photoThumb: {
    width: '100%',
    height: '100%',
  },
  photoMetaCol: {
    flex: 1,
    gap: 1,
    minWidth: 0,
  },
  photoReadyTitle: {
    fontWeight: '600',
  },
  photoActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  photoSmallAction: {
    minHeight: 36,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoSmallActionText: {
    fontWeight: '600',
  },
  photoSmallIconAction: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
  },
  photoErrorText: {
    flex: 1,
  },
  sheetFooter: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  // Centered empty-session dialog styles
  confirmCardBody: {
    width: '100%',
    padding: spacing.xl,
    gap: spacing.md,
  },
  confirmHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  confirmIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  confirmTitle: {
    flex: 1,
  },
  confirmDescription: {
    lineHeight: 19,
  },
  confirmButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  confirmActionButton: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmActionText: {
    fontWeight: '600',
  },
  confirmPrimaryButton: {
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
  confirmPrimaryText: {
    fontWeight: '700',
  },
});
