import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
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
  type CheckInCalendarMonth,
} from '@/domain/bodyCheckIn';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface InlineDatePickerProps {
  readonly value: string;
  readonly todayIso: string;
  readonly onChange: (nextDateIso: string) => void;
  readonly hapticsEnabled: boolean;
  readonly disabled?: boolean;
  readonly variant?: 'default' | 'compact';
  readonly resolveMarkedDates?: () => ReadonlySet<string>;
  readonly accessibilityDateLabelPrefix?: string;
  readonly closeOnKeyboardShow?: boolean;
  readonly dismissKeyboardOnShift?: boolean;
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

export function InlineDatePicker({
  value,
  todayIso,
  onChange,
  hapticsEnabled,
  disabled = false,
  variant = 'default',
  resolveMarkedDates,
  accessibilityDateLabelPrefix = 'Data',
  closeOnKeyboardShow = false,
  dismissKeyboardOnShift = false,
}: InlineDatePickerProps) {
  const { theme } = useAppTheme();
  const isCompact = variant === 'compact';

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<CheckInCalendarMonth>(
    () => {
      const initialParts =
        parseIsoDateParts(value) ?? parseIsoDateParts(todayIso);
      if (initialParts) {
        return { year: initialParts.year, month: initialParts.month };
      }
      const fallbackDate = new Date();
      return {
        year: fallbackDate.getFullYear(),
        month: fallbackDate.getMonth() + 1,
      };
    },
  );

  useEffect(() => {
    if (!closeOnKeyboardShow) {
      return;
    }
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const showSub = Keyboard.addListener(showEvent, () => {
      setCalendarOpen(false);
    });
    return () => {
      showSub.remove();
    };
  }, [closeOnKeyboardShow]);

  const canGoNextDay = canNavigateToNextDay(value, todayIso);
  const canGoNextMonth = canNavigateToNextMonth(
    calendarMonth.year,
    calendarMonth.month,
    todayIso,
  );

  const formattedDate = formatItalianCheckInDate(value);
  const formattedCalendarHeader = formatItalianMonthYear(
    calendarMonth.year,
    calendarMonth.month,
  );

  const calendarWeeks: CheckInCalendarCell[][] = [];
  if (calendarOpen) {
    const checkInDates = resolveMarkedDates ? resolveMarkedDates() : undefined;
    const gridCells = buildCheckInCalendarGrid({
      year: calendarMonth.year,
      month: calendarMonth.month,
      todayIso,
      selectedDate: value,
      checkInDates,
    });
    for (let i = 0; i < gridCells.length; i += 7) {
      calendarWeeks.push(gridCells.slice(i, i + 7));
    }
  }

  const handleShiftDay = (deltaDays: number) => {
    if (disabled || (deltaDays > 0 && !canGoNextDay)) {
      return;
    }
    if (dismissKeyboardOnShift) {
      Keyboard.dismiss();
    }
    const nextDate = shiftDateByDays(value, deltaDays, todayIso);
    if (nextDate === value) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    onChange(nextDate);
    const nextParts = parseIsoDateParts(nextDate);
    if (nextParts) {
      setCalendarMonth({ year: nextParts.year, month: nextParts.month });
    }
  };

  const handleToggleCalendar = () => {
    if (disabled) {
      return;
    }
    if (dismissKeyboardOnShift) {
      Keyboard.dismiss();
    }
    triggerSelectionHaptic(hapticsEnabled);
    if (!calendarOpen) {
      if (!dismissKeyboardOnShift) {
        Keyboard.dismiss();
      }
      const parts = parseIsoDateParts(value);
      if (parts) {
        setCalendarMonth({ year: parts.year, month: parts.month });
      }
      setCalendarOpen(true);
    } else {
      setCalendarOpen(false);
    }
  };

  const handleShiftCalendarMonth = (deltaMonths: number) => {
    if (disabled || (deltaMonths > 0 && !canGoNextMonth)) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setCalendarMonth((prev) =>
      shiftCheckInCalendarMonth(prev.year, prev.month, deltaMonths, todayIso),
    );
  };

  const handleSelectCalendarDate = (candidateIso: string) => {
    if (disabled) {
      return;
    }
    const resolvedDate = selectCheckInCalendarDate(
      candidateIso,
      value,
      todayIso,
    );
    if (resolvedDate !== candidateIso) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    onChange(resolvedDate);
    setCalendarOpen(false);
  };

  return (
    <>
      <View
        style={[
          isCompact ? styles.datePickerBarCompact : styles.datePickerBarDefault,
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
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Giorno precedente"
          style={({ pressed }) => [
            isCompact
              ? styles.dateStepButtonCompact
              : styles.dateStepButtonDefault,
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
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ expanded: calendarOpen }}
          accessibilityLabel={`${accessibilityDateLabelPrefix} ${formattedDate}. Tocca per ${calendarOpen ? 'chiudere' : 'aprire'} il calendario`}
          style={({ pressed }) => [
            isCompact
              ? styles.dateCenterTriggerCompact
              : styles.dateCenterTriggerDefault,
            calendarOpen && { backgroundColor: theme.brand.soft },
            { opacity: pressed ? 0.76 : 1 },
          ]}
        >
          <AppSymbol
            name="calendar"
            size={isCompact ? 15 : 16}
            color={calendarOpen ? theme.brand.accentText : theme.text.secondary}
            weight="semibold"
          />
          <MonoText
            variant="body"
            color={calendarOpen ? theme.brand.accentText : theme.text.primary}
            style={
              isCompact
                ? styles.datePickerValueCompact
                : styles.datePickerValueDefault
            }
          >
            {formattedDate}
          </MonoText>
        </Pressable>

        <Pressable
          onPress={() => handleShiftDay(1)}
          disabled={!canGoNextDay || disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canGoNextDay || disabled }}
          accessibilityLabel="Giorno successivo"
          style={({ pressed }) => [
            isCompact
              ? styles.dateStepButtonCompact
              : styles.dateStepButtonDefault,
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
            isCompact
              ? styles.inlineCalendarCardCompact
              : styles.inlineCalendarCardDefault,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <View
            style={
              isCompact
                ? styles.calendarMonthHeaderCompact
                : styles.calendarMonthHeaderDefault
            }
          >
            <Pressable
              onPress={() => handleShiftCalendarMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Mese precedente"
              style={({ pressed }) => [
                isCompact
                  ? styles.calendarNavButtonCompact
                  : styles.calendarNavButtonDefault,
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
                isCompact
                  ? styles.calendarNavButtonCompact
                  : styles.calendarNavButtonDefault,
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

          <View
            style={
              isCompact
                ? styles.calendarWeekdaysRowCompact
                : styles.calendarWeekdaysRowDefault
            }
          >
            {CHECKIN_CALENDAR_WEEKDAY_LABELS.map((label, idx) => (
              <View
                key={`${label}-${idx}`}
                style={
                  isCompact
                    ? styles.calendarWeekdayCellCompact
                    : styles.calendarWeekdayCellDefault
                }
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

          <View
            style={
              isCompact
                ? styles.calendarWeeksStackCompact
                : styles.calendarWeeksStackDefault
            }
          >
            {calendarWeeks.map((week) => (
              <View
                key={week[0]?.date ?? 'week'}
                style={
                  isCompact
                    ? styles.calendarWeekRowCompact
                    : styles.calendarWeekRowDefault
                }
              >
                {week.map((cell) => {
                  if (!cell.inCurrentMonth) {
                    return (
                      <View
                        key={cell.date}
                        style={
                          isCompact
                            ? styles.calendarDayCellSpacerCompact
                            : styles.calendarDayCellSpacerDefault
                        }
                      />
                    );
                  }

                  if (isCompact) {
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
                        accessibilityLabel={formatItalianCheckInDate(cell.date)}
                        accessibilityState={{
                          selected: cell.isSelected,
                          disabled: cell.isFuture,
                        }}
                        style={({ pressed }) => [
                          styles.calendarDayCellCompact,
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
                              ? styles.calendarDayTextStrong
                              : undefined
                          }
                        >
                          {String(cell.dayOfMonth)}
                        </MonoText>
                      </Pressable>
                    );
                  }

                  const dayTextColor = cell.isSelected
                    ? theme.brand.onPrimary
                    : cell.isToday
                      ? theme.brand.primary
                      : cell.isFuture
                        ? theme.text.muted
                        : theme.text.primary;

                  return (
                    <Pressable
                      key={cell.date}
                      onPress={() => handleSelectCalendarDate(cell.date)}
                      disabled={cell.isFuture}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: cell.isSelected,
                        disabled: cell.isFuture,
                      }}
                      accessibilityLabel={`${formatItalianCheckInDate(cell.date)}${cell.isToday ? ', oggi' : ''}${cell.hasCheckIn ? ', check-in registrato' : ''}`}
                      style={({ pressed }) => [
                        styles.calendarDayCellDefault,
                        {
                          opacity: cell.isFuture ? 0.32 : pressed ? 0.68 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.calendarDayCircle,
                          {
                            backgroundColor: cell.isSelected
                              ? theme.brand.primary
                              : cell.isToday
                                ? theme.brand.soft
                                : 'transparent',
                            borderColor:
                              cell.isSelected || cell.isToday
                                ? theme.brand.primary
                                : 'transparent',
                          },
                        ]}
                      >
                        <MonoText
                          variant="caption"
                          color={dayTextColor}
                          style={
                            cell.isSelected || cell.isToday
                              ? styles.calendarDayTextStrong
                              : styles.calendarDayText
                          }
                        >
                          {String(cell.dayOfMonth)}
                        </MonoText>
                      </View>

                      <View style={styles.calendarDotSlot}>
                        {cell.hasCheckIn ? (
                          <View
                            style={[
                              styles.calendarCheckInDot,
                              {
                                backgroundColor: theme.brand.primary,
                              },
                            ]}
                          />
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  datePickerBarDefault: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    gap: spacing.xs,
  },
  datePickerBarCompact: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  dateStepButtonDefault: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateStepButtonCompact: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenterTriggerDefault: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.cardCompact - 4,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    gap: spacing.xs + 2,
  },
  dateCenterTriggerCompact: {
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
  datePickerValueDefault: {
    fontWeight: '600',
  },
  datePickerValueCompact: {
    fontWeight: '700',
  },
  inlineCalendarCardDefault: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  inlineCalendarCardCompact: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.sm + 2,
    gap: spacing.xs + 2,
    marginTop: 2,
  },
  calendarMonthHeaderDefault: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calendarMonthHeaderCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calendarNavButtonDefault: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarNavButtonCompact: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthTitle: {
    fontWeight: '700',
  },
  calendarWeekdaysRowDefault: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 2,
  },
  calendarWeekdaysRowCompact: {
    flexDirection: 'row',
  },
  calendarWeekdayCellDefault: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarWeekdayCellCompact: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 2,
  },
  calendarWeekdayLabel: {
    fontWeight: '700',
  },
  calendarWeeksStackDefault: {
    gap: 2,
  },
  calendarWeeksStackCompact: {
    gap: 4,
  },
  calendarWeekRowDefault: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  calendarWeekRowCompact: {
    flexDirection: 'row',
    gap: 4,
  },
  calendarDayCellSpacerDefault: {
    flex: 1,
    minHeight: touchTargets.min,
  },
  calendarDayCellSpacerCompact: {
    flex: 1,
    height: 34,
  },
  calendarDayCellDefault: {
    flex: 1,
    minHeight: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    gap: 2,
  },
  calendarDayCellCompact: {
    flex: 1,
    height: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayCircle: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayText: {
    fontWeight: '500',
  },
  calendarDayTextStrong: {
    fontWeight: '700',
  },
  calendarDotSlot: {
    height: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarCheckInDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
