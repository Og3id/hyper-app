import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { SetType } from '@/types/domain';

interface SetTypeOptionMeta {
  readonly type: SetType;
  readonly name: string;
  readonly description: string;
}

const SET_TYPE_META: readonly SetTypeOptionMeta[] = [
  {
    type: 'N',
    name: 'Normale',
    description:
      'Serie allenante standard. Contata in volume totale, serie allenanti settimanali e calcolo PR / 1RM.',
  },
  {
    type: 'W',
    name: 'Riscaldamento',
    description:
      'Serie di avvicinamento al carico. Esclusa da volume, serie allenanti settimanali e PR / 1RM.',
  },
  {
    type: 'D',
    name: 'Drop-set',
    description:
      'Serie consecutiva a carico ridotto senza pausa. Esclusa dalle serie settimanali (estende la serie madre), inclusa nel volume.',
  },
  {
    type: 'M',
    name: 'Myo-reps',
    description:
      'Serie ad alta densità con micro-recupero dedicato (15s). Inclusa nel volume; le mini-serie collegate restano sotto la madre.',
  },
  {
    type: 'F',
    name: 'Cedimento',
    description:
      'Serie portata al cedimento muscolare (RIR 0). Contata in volume, serie allenanti settimanali e PR / 1RM.',
  },
];

export interface SetTypeSheetProps {
  readonly visible: boolean;
  readonly exerciseName: string;
  readonly currentSetType: SetType;
  readonly canAddDropSet: boolean;
  readonly canAddMyoRep: boolean;
  readonly onSelectSetType: (setType: SetType) => void;
  readonly onAddDropSet: () => void;
  readonly onAddMyoRep: () => void;
  readonly onClose: () => void;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export function SetTypeSheet({
  visible,
  exerciseName,
  currentSetType,
  canAddDropSet,
  canAddMyoRep,
  onSelectSetType,
  onAddDropSet,
  onAddMyoRep,
  onClose,
}: SetTypeSheetProps) {
  const { theme } = useAppTheme();
  const [expandedHelpState, setExpandedHelpState] = useState<{
    readonly contextKey: string;
    readonly type: SetType | null;
  }>({ contextKey: '', type: null });

  const activeContextKey = `${exerciseName}:${currentSetType}`;
  const expandedHelpType =
    visible && expandedHelpState.contextKey === activeContextKey
      ? expandedHelpState.type
      : null;

  const handleDismiss = () => {
    triggerLightHaptic();
    onClose();
  };

  return (
    <RootSheetPortal
      visible={visible}
      variant="center"
      onRequestClose={handleDismiss}
      backdropAccessibilityLabel="Chiudi selezione tipo serie"
      zIndex={70}
      maxWidth={400}
    >
      {visible ? (
        <View style={styles.cardBody}>
          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                TIPO DI SERIE
              </Text>
              <Text
                numberOfLines={1}
                style={[typography.h2, { color: theme.text.primary }]}
              >
                {exerciseName}
              </Text>
            </View>

            <LiquidGlassButton
              variant="circle"
              size="md"
              tone="neutral"
              icon="xmark"
              iconSize={15}
              iconWeight="bold"
              accessibilityLabel="Chiudi finestra tipo serie"
              onPress={handleDismiss}
            />
          </View>

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
            alwaysBounceVertical={false}
            overScrollMode="never"
          >
            {SET_TYPE_META.map((option) => {
              const isSelected = option.type === currentSetType;
              const isHelpOpen = expandedHelpType === option.type;
              const badge = theme.setBadges[option.type];

              return (
                <View
                  key={option.type}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: isSelected
                        ? theme.isDark
                          ? 'rgba(255, 255, 255, 0.08)'
                          : theme.accent.positiveSoft
                        : theme.surface.cardSubtle,
                      borderColor: isSelected
                        ? theme.accent.positive
                        : theme.surface.border,
                    },
                  ]}
                >
                  <View style={styles.optionRow}>
                    <Pressable
                      onPress={() => {
                        triggerLightHaptic();
                        onSelectSetType(option.type);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                      accessibilityLabel={`Seleziona ${option.name} (${option.type})`}
                      style={({ pressed }) => [
                        styles.optionSelectArea,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <View
                        style={[
                          styles.typeBadge,
                          { backgroundColor: badge.bg },
                        ]}
                      >
                        <MonoText variant="micro" color={badge.text}>
                          {option.type}
                        </MonoText>
                      </View>

                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.optionName,
                          { color: theme.text.primary },
                        ]}
                      >
                        {option.name}
                      </Text>

                      {isSelected ? (
                        <AppSymbol
                          name="checkmark.circle.fill"
                          size={19}
                          color={theme.accent.positive}
                          weight="semibold"
                        />
                      ) : null}
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerLightHaptic();
                        setExpandedHelpState((prev) => {
                          const currentType =
                            prev.contextKey === activeContextKey
                              ? prev.type
                              : null;
                          return {
                            contextKey: activeContextKey,
                            type:
                              currentType === option.type ? null : option.type,
                          };
                        });
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isHelpOpen }}
                      accessibilityLabel={`Informazioni su ${option.name}`}
                      style={({ pressed }) => [
                        styles.helpButton,
                        {
                          backgroundColor: isHelpOpen
                            ? theme.accent.restSoft
                            : 'transparent',
                          opacity: pressed ? 0.68 : 1,
                        },
                      ]}
                    >
                      <AppSymbol
                        name={
                          isHelpOpen
                            ? 'questionmark.circle.fill'
                            : 'questionmark.circle'
                        }
                        size={19}
                        color={
                          isHelpOpen ? theme.accent.rest : theme.text.secondary
                        }
                        weight="semibold"
                      />
                    </Pressable>
                  </View>

                  {isHelpOpen ? (
                    <View
                      style={[
                        styles.helpBox,
                        { borderTopColor: theme.surface.border },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.helpText,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {option.description}
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })}

            {canAddDropSet || canAddMyoRep ? (
              <View
                style={[
                  styles.quickActionsSection,
                  { borderTopColor: theme.surface.border },
                ]}
              >
                {canAddDropSet ? (
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      onAddDropSet();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi drop-set collegato"
                    style={({ pressed }) => [
                      styles.quickActionButton,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="plus.circle.fill"
                      size={16}
                      color={theme.setBadges.D.text}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.quickActionLabel,
                        { color: theme.text.primary },
                      ]}
                    >
                      Aggiungi Drop-set
                    </Text>
                  </Pressable>
                ) : null}

                {canAddMyoRep ? (
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      onAddMyoRep();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi mini-serie Myo-rep"
                    style={({ pressed }) => [
                      styles.quickActionButton,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="plus.circle.fill"
                      size={16}
                      color={theme.setBadges.M.text}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.quickActionLabel,
                        { color: theme.text.primary },
                      ]}
                    >
                      Aggiungi Myo-rep
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </View>
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  cardBody: {
    width: '100%',
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2,
  },
  listScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 440,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  optionCard: {
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    overflow: 'hidden',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTargets.sessionControl,
    paddingRight: spacing.xs,
  },
  optionSelectArea: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  typeBadge: {
    width: 30,
    height: 30,
    borderRadius: radii.badge,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionName: {
    flex: 1,
    fontWeight: '600',
  },
  helpButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpBox: {
    borderTopWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  helpText: {
    lineHeight: 18,
  },
  quickActionsSection: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 0.5,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickActionButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickActionLabel: {
    fontWeight: '600',
  },
});
