import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';

import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  InfoHintButton,
  type InfoHintPoint,
} from '@/components/ui/InfoHintButton';
import {
  KeyboardAwareScrollView,
  KeyboardAwareTextInput,
} from '@/components/ui/KeyboardAwareScrollView';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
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
  formatDistanceItalian,
  HOME_GYM_PRESET,
  isHomeGymName,
  normalizeGymKey,
  type GeoCoords,
  type GymPlace,
} from '@/domain/gymFilter';
import {
  getRecentGymsList,
  rememberRecentGym,
  requestCurrentLocationForGyms,
  searchGymsByQuery,
  searchNearbyGyms,
} from '@/services/gymSearchService';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

type GymPickerMode = 'list' | 'map';

const MODE_OPTIONS: readonly SlidingSegmentedOption<GymPickerMode>[] = [
  {
    value: 'list',
    label: 'Lista',
    accessibilityLabel: 'Modalità Lista palestre',
  },
  {
    value: 'map',
    label: 'Mappa',
    accessibilityLabel: 'Modalità Mappa palestre',
  },
] as const;

const DEFAULT_ITALY_REGION: Region = {
  latitude: 45.4642,
  longitude: 9.19,
  latitudeDelta: 0.06,
  longitudeDelta: 0.06,
};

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

function computeSearchRadiusFromRegion(region: Region): number {
  // Approximate half-height of visible region in meters, clamped to 1.5km..15km
  const halfHeightMeters = (region.latitudeDelta * 111_320) / 2;
  return Math.max(1500, Math.min(15000, Math.round(halfHeightMeters)));
}

export const GYM_INFO_HINT_POINTS: readonly InfoHintPoint[] = [
  {
    icon: 'checkmark.seal.fill',
    tone: 'positive',
    text: 'Puoi selezionare solo palestre reali verificate nelle vicinanze o sulla mappa, oppure Palestra da casa.',
  },
  {
    icon: 'lock.shield.fill',
    tone: 'neutral',
    text: 'La tua palestra è privata di default e viene mostrata online solo se scegli di condividerla in un post o seduta pubblica.',
  },
  {
    icon: 'trophy.fill',
    tone: 'brand',
    text: 'Servirà per le future funzioni community come classifiche locali, sfide e amici nella tua stessa palestra.',
  },
] as const;

export interface GymPickerSheetProps {
  readonly visible: boolean;
  readonly selectedGymName: string | null;
  readonly hapticsEnabled?: boolean;
  readonly zIndex?: number;
  readonly onSelectGym: (gymName: string | null) => void;
  readonly onClose: () => void;
}

interface GymPickerSheetContentProps {
  readonly selectedGymName: string | null;
  readonly hapticsEnabled: boolean;
  readonly zIndex: number;
  readonly onSelectGym: (gymName: string | null) => void;
  readonly onClose: () => void;
}

function GymPickerSheetContent({
  selectedGymName,
  hapticsEnabled,
  zIndex,
  onSelectGym,
  onClose,
}: GymPickerSheetContentProps) {
  const { theme, isHighContrast } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const profileHomeGym = useProfileStore((state) => state.profile.homeGym);
  const lastGymName = useSettingsStore((state) => state.settings.last_gym_name);

  const mapRef = useRef<MapView | null>(null);
  const searchSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mode, setMode] = useState<GymPickerMode>('list');
  const [query, setQuery] = useState('');
  const [userCoords, setUserCoords] = useState<GeoCoords | null>(null);
  const [hasLocationPermission, setHasLocationPermission] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const [nearbyGyms, setNearbyGyms] = useState<readonly GymPlace[]>([]);
  const [isLoadingNearby, setIsLoadingNearby] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  const [searchResults, setSearchResults] = useState<readonly GymPlace[]>([]);
  const [hasSearchedQuery, setHasSearchedQuery] = useState(false);
  const [isSearchingQuery, setIsSearchingQuery] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [mapRegion, setMapRegion] = useState<Region>(DEFAULT_ITALY_REGION);
  const [mapMovedDirty, setMapMovedDirty] = useState(false);
  const [mapGyms, setMapGyms] = useState<readonly GymPlace[]>([]);
  const [isLoadingMapArea, setIsLoadingMapArea] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [selectedMapPin, setSelectedMapPin] = useState<GymPlace | null>(null);

  const recentGyms = getRecentGymsList([
    selectedGymName,
    profileHomeGym,
    lastGymName,
  ]);

  const trimmedQuery = query.trim();
  const isHomeGymSelected = isHomeGymName(selectedGymName);
  const normalizedSelectedKey = selectedGymName
    ? normalizeGymKey(selectedGymName)
    : '';

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const runQuerySearch = async (rawText: string, coords: GeoCoords | null) => {
    const clean = rawText.trim();
    if (clean.length < 2) {
      setSearchResults([]);
      setHasSearchedQuery(false);
      setIsSearchingQuery(false);
      setSearchError(null);
      return;
    }

    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    setIsSearchingQuery(true);
    setSearchError(null);

    try {
      const result = await searchGymsByQuery(clean, coords);
      if (searchSeqRef.current !== seq) {
        return;
      }
      setSearchResults(result.gyms);
      setHasSearchedQuery(true);
      if (result.gyms.length > 0) {
        setMapGyms(result.gyms);
      }
      if (result.centerCoords) {
        const nextRegion: Region = {
          latitude: result.centerCoords.latitude,
          longitude: result.centerCoords.longitude,
          latitudeDelta: 0.045,
          longitudeDelta: 0.045,
        };
        setMapRegion(nextRegion);
        setMapMovedDirty(false);
        mapRef.current?.animateToRegion(nextRegion, 320);
      }
    } catch (error) {
      if (searchSeqRef.current !== seq) {
        return;
      }
      setSearchResults([]);
      setHasSearchedQuery(true);
      setSearchError(
        error instanceof Error
          ? error.message
          : 'Impossibile completare la ricerca al momento.',
      );
    } finally {
      if (searchSeqRef.current === seq) {
        setIsSearchingQuery(false);
      }
    }
  };

  const handleChangeQuery = (text: string) => {
    setQuery(text);
    setSearchError(null);
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const clean = text.trim();
    if (clean.length < 2) {
      setSearchResults([]);
      setHasSearchedQuery(false);
      setIsSearchingQuery(false);
      return;
    }
    debounceTimerRef.current = setTimeout(() => {
      void runQuerySearch(clean, userCoords);
    }, 450);
  };

  const handleSubmitQuery = () => {
    Keyboard.dismiss();
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (trimmedQuery.length >= 2) {
      void runQuerySearch(trimmedQuery, userCoords);
    }
  };

  const handleUseCurrentLocation = async () => {
    if (isLocating || isLoadingNearby) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    setLocationNotice(null);
    setNearbyError(null);
    setMapError(null);
    setSearchError(null);
    setIsLocating(true);

    try {
      const locResult = await requestCurrentLocationForGyms();
      if (locResult.status !== 'granted') {
        setHasLocationPermission(false);
        setLocationNotice(locResult.message);
        return;
      }

      setHasLocationPermission(true);
      setUserCoords(locResult.coords);
      const nextRegion: Region = {
        latitude: locResult.coords.latitude,
        longitude: locResult.coords.longitude,
        latitudeDelta: 0.04,
        longitudeDelta: 0.04,
      };
      setMapRegion(nextRegion);
      setMapMovedDirty(false);
      mapRef.current?.animateToRegion(nextRegion, 320);

      setIsLoadingNearby(true);
      try {
        const gyms = await searchNearbyGyms(
          locResult.coords.latitude,
          locResult.coords.longitude,
          5000,
        );
        setNearbyGyms(gyms);
        setMapGyms(gyms);
        setNearbyError(null);
        if (gyms.length === 0) {
          setLocationNotice(
            'Nessuna palestra reale trovata entro 5 km. Cerca per nome o città oppure scegli Palestra da casa.',
          );
        }
      } catch {
        setNearbyGyms([]);
        setNearbyError(
          'Controlla la connessione internet e riprova, oppure seleziona Palestra da casa.',
        );
      } finally {
        setIsLoadingNearby(false);
      }
    } finally {
      setIsLocating(false);
    }
  };

  const handleRetryNearby = async () => {
    if (!userCoords) {
      await handleUseCurrentLocation();
      return;
    }
    if (isLoadingNearby) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    setNearbyError(null);
    setLocationNotice(null);
    setIsLoadingNearby(true);
    try {
      const gyms = await searchNearbyGyms(
        userCoords.latitude,
        userCoords.longitude,
        5000,
      );
      setNearbyGyms(gyms);
      setMapGyms(gyms);
      if (gyms.length === 0) {
        setLocationNotice(
          'Nessuna palestra reale trovata entro 5 km. Cerca per nome o città oppure scegli Palestra da casa.',
        );
      }
    } catch {
      setNearbyGyms([]);
      setNearbyError(
        'Controlla la connessione internet e riprova, oppure seleziona Palestra da casa.',
      );
    } finally {
      setIsLoadingNearby(false);
    }
  };

  const handleSearchVisibleMapArea = async () => {
    if (isLoadingMapArea) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    setIsLoadingMapArea(true);
    setSearchError(null);
    setMapError(null);
    setSelectedMapPin(null);

    try {
      const radius = computeSearchRadiusFromRegion(mapRegion);
      const gyms = await searchNearbyGyms(
        mapRegion.latitude,
        mapRegion.longitude,
        radius,
      );
      setMapGyms(gyms);
      setMapMovedDirty(false);
      if (gyms.length === 0) {
        setLocationNotice(
          'Nessuna palestra reale trovata in questa zona. Sposta la mappa o scegli Palestra da casa.',
        );
      } else {
        setLocationNotice(null);
      }
    } catch {
      setMapGyms([]);
      setLocationNotice(null);
      setMapError(
        'Controlla la connessione internet e riprova, oppure seleziona Palestra da casa.',
      );
    } finally {
      setIsLoadingMapArea(false);
    }
  };

  const handlePickPlace = (place: GymPlace) => {
    Keyboard.dismiss();
    triggerSelectionHaptic(hapticsEnabled);
    rememberRecentGym(place);
    onSelectGym(place.name);
    onClose();
  };

  const handlePickHomeGym = () => {
    Keyboard.dismiss();
    triggerSelectionHaptic(hapticsEnabled);
    onSelectGym(HOME_GYM_PRESET.name);
    onClose();
  };

  const handleClearGym = () => {
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    onSelectGym(null);
    onClose();
  };

  // Deduplicated gyms that have valid coordinates for Map mode
  const mappableGyms = (
    mapGyms.length > 0
      ? mapGyms
      : searchResults.length > 0
        ? searchResults
        : nearbyGyms
  ).filter(
    (g): g is GymPlace & { readonly latitude: number; readonly longitude: number } =>
      g.isVerifiedGym &&
      typeof g.latitude === 'number' &&
      Number.isFinite(g.latitude) &&
      typeof g.longitude === 'number' &&
      Number.isFinite(g.longitude),
  );

  const renderGymRow = (place: GymPlace, iconName: 'building.2.fill' | 'clock.arrow.circlepath') => {
    const isSelected =
      normalizedSelectedKey.length > 0 &&
      normalizeGymKey(place.name) === normalizedSelectedKey;
    const distanceLabel = formatDistanceItalian(place.distanceMeters);

    return (
      <Pressable
        key={place.id}
        onPress={() => handlePickPlace(place)}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`Seleziona palestra ${place.name}`}
        style={({ pressed }) => [
          styles.gymRow,
          {
            backgroundColor: isSelected
              ? theme.brand.soft
              : theme.surface.cardSubtle,
            borderColor: isSelected
              ? theme.brand.border
              : theme.surface.border,
            borderWidth: theme.surface.borderWidth,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.gymRowIconCircle,
            {
              backgroundColor: isSelected
                ? theme.brand.primary
                : theme.surface.card,
            },
          ]}
        >
          <AppSymbol
            name={iconName}
            size={15}
            color={isSelected ? theme.brand.onPrimary : theme.text.secondary}
            weight="semibold"
          />
        </View>

        <View style={styles.gymRowBody}>
          <Text
            numberOfLines={1}
            style={[
              typography.body,
              styles.gymRowTitle,
              {
                color: isSelected
                  ? theme.brand.accentText
                  : theme.text.primary,
              },
            ]}
          >
            {place.name}
          </Text>
          <Text
            numberOfLines={1}
            style={[typography.microSubtle, { color: theme.text.secondary }]}
          >
            {place.address}
          </Text>
        </View>

        {distanceLabel.length > 0 ? (
          <View
            style={[
              styles.distanceBadge,
              { backgroundColor: theme.surface.card },
            ]}
          >
            <MonoText variant="micro" color={theme.text.secondary}>
              {distanceLabel}
            </MonoText>
          </View>
        ) : null}

        {isSelected ? (
          <AppSymbol
            name="checkmark.circle.fill"
            size={18}
            color={theme.brand.primary}
            weight="semibold"
          />
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.sheetContainer}>
      {/* Drag Header */}
      <RootSheetDragHeader
        onDismiss={() => {
          Keyboard.dismiss();
          onClose();
        }}
        style={[
          styles.dragHeader,
          { backgroundColor: theme.overlay.sheetSurface },
        ]}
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

        <View style={styles.headerRow}>
          <View style={styles.headerTitleGroup}>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Seleziona palestra
            </Text>
            <InfoHintButton
              title="Come funziona la palestra"
              headerIcon="mappin.and.ellipse"
              points={GYM_INFO_HINT_POINTS}
              hapticsEnabled={hapticsEnabled}
              zIndex={zIndex + 12}
              accessibilityLabel="Come funziona la palestra"
            />
          </View>

          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              triggerLightHaptic(hapticsEnabled);
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Chiudi selettore palestra"
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={14}
              color={theme.text.secondary}
              weight="bold"
            />
          </Pressable>
        </View>

        {/* Mode Selector: Lista | Mappa */}
        <SlidingSegmentedControl
          options={MODE_OPTIONS}
          value={mode}
          onChange={(next) => {
            Keyboard.dismiss();
            setMode(next);
          }}
          size="md"
          surface="subtle"
          hapticsEnabled={hapticsEnabled}
          accessibilityRole="tablist"
          itemAccessibilityRole="tab"
        />

        {/* Always-Visible Pinned Home Gym + Remove Row */}
        <View style={styles.pinnedStrip}>
          <Pressable
            onPress={handlePickHomeGym}
            accessibilityRole="button"
            accessibilityState={{ selected: isHomeGymSelected }}
            accessibilityLabel="Seleziona Palestra da casa"
            style={({ pressed }) => [
              styles.homeGymCard,
              {
                backgroundColor: isHomeGymSelected
                  ? theme.brand.soft
                  : theme.surface.cardSubtle,
                borderColor: isHomeGymSelected
                  ? theme.brand.border
                  : theme.surface.border,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.homeGymIconCircle,
                {
                  backgroundColor: isHomeGymSelected
                    ? theme.brand.primary
                    : theme.accent.positiveSoft,
                },
              ]}
            >
              <AppSymbol
                name="house.fill"
                size={15}
                color={
                  isHomeGymSelected
                    ? theme.brand.onPrimary
                    : theme.accent.positive
                }
                weight="semibold"
              />
            </View>
            <View style={styles.homeGymMeta}>
              <Text
                numberOfLines={1}
                style={[
                  typography.body,
                  styles.gymRowTitle,
                  {
                    color: isHomeGymSelected
                      ? theme.brand.accentText
                      : theme.text.primary,
                  },
                ]}
              >
                {HOME_GYM_PRESET.name}
              </Text>
              <Text
                numberOfLines={1}
                style={[typography.microSubtle, { color: theme.text.secondary }]}
              >
                {HOME_GYM_PRESET.address}
              </Text>
            </View>
            {isHomeGymSelected ? (
              <AppSymbol
                name="checkmark.circle.fill"
                size={18}
                color={theme.brand.primary}
                weight="semibold"
              />
            ) : null}
          </Pressable>

          {selectedGymName ? (
            <Pressable
              onPress={handleClearGym}
              accessibilityRole="button"
              accessibilityLabel="Rimuovi palestra selezionata"
              style={({ pressed }) => [
                styles.removeGymPill,
                {
                  backgroundColor: theme.accent.dangerSoft,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.74 : 1,
                },
              ]}
            >
              <AppSymbol
                name="trash"
                size={14}
                color={theme.accent.danger}
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.removeGymLabel,
                  { color: theme.accent.danger },
                ]}
              >
                Rimuovi palestra
              </Text>
            </Pressable>
          ) : null}
        </View>
      </RootSheetDragHeader>

      {/* BODY: LISTA MODE */}
      {mode === 'list' ? (
        <KeyboardAwareScrollView
          scrollEnabled={!isSegmentedInteracting}
          keyboardPaddingMode="sheet"
          showsVerticalScrollIndicator={false}
          style={styles.listScroll}
          contentContainerStyle={styles.listScrollContent}
        >
          {/* Search Input */}
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="magnifyingglass"
              size={15}
              color={theme.text.secondary}
              weight="semibold"
            />
            <KeyboardAwareTextInput
              value={query}
              onChangeText={handleChangeQuery}
              onSubmitEditing={handleSubmitQuery}
              returnKeyType="search"
              placeholder="Cerca palestra o città..."
              placeholderTextColor={theme.text.muted}
              autoCorrect={false}
              accessibilityLabel="Cerca palestra o città"
              style={[
                typography.body,
                styles.searchInput,
                { color: theme.text.primary },
              ]}
            />
            {isSearchingQuery ? (
              <ActivityIndicator size="small" color={theme.brand.primary} />
            ) : query.length > 0 ? (
              <Pressable
                onPress={() => handleChangeQuery('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Cancella ricerca"
                style={styles.clearSearchBtn}
              >
                <AppSymbol
                  name="xmark.circle.fill"
                  size={16}
                  color={theme.text.muted}
                  weight="semibold"
                />
              </Pressable>
            ) : null}
          </View>

          {/* Use Current Location Quick Button */}
          <Pressable
            onPress={() => void handleUseCurrentLocation()}
            disabled={isLocating || isLoadingNearby}
            accessibilityRole="button"
            accessibilityLabel="Usa posizione attuale per cercare palestre vicine"
            style={({ pressed }) => [
              styles.locationActionBtn,
              {
                backgroundColor: theme.brand.soft,
                borderColor: theme.brand.border,
                borderWidth: theme.surface.borderWidth,
                opacity:
                  isLocating || isLoadingNearby ? 0.65 : pressed ? 0.78 : 1,
              },
            ]}
          >
            {isLocating || isLoadingNearby ? (
              <ActivityIndicator size="small" color={theme.brand.accentText} />
            ) : (
              <AppSymbol
                name="location.fill"
                size={14}
                color={theme.brand.accentText}
                weight="semibold"
              />
            )}
            <Text
              style={[
                typography.caption,
                styles.locationActionLabel,
                { color: theme.brand.accentText },
              ]}
            >
              {isLocating
                ? 'Rilevamento posizione...'
                : isLoadingNearby
                  ? 'Ricerca palestre vicine...'
                  : 'Usa posizione attuale'}
            </Text>
          </Pressable>

          {/* Permission / Network Notice */}
          {locationNotice ? (
            <View
              style={[
                styles.noticeBanner,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <AppSymbol
                name="info.circle"
                size={15}
                color={theme.text.secondary}
                weight="semibold"
              />
              <Text
                style={[
                  typography.microSubtle,
                  styles.noticeText,
                  { color: theme.text.secondary },
                ]}
              >
                {locationNotice}
              </Text>
            </View>
          ) : null}

          {/* Query Results Section */}
          {trimmedQuery.length >= 2 ? (
            <View style={styles.sectionBlock}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                RISULTATI RICERCA
              </Text>

              {isSearchingQuery && searchResults.length === 0 ? (
                <View style={styles.loadingStateBox}>
                  <ActivityIndicator size="small" color={theme.brand.primary} />
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Ricerca palestre verificate...
                  </Text>
                </View>
              ) : searchError ? (
                <View
                  style={[
                    styles.emptyStateBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <AppSymbol
                    name="wifi.exclamationmark"
                    size={22}
                    color={theme.accent.warning}
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.body,
                      styles.emptyStateTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    Impossibile caricare le palestre reali
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.emptyStateSub,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Controlla la connessione e riprova, oppure scegli Palestra da
                    casa.
                  </Text>
                  <Pressable
                    onPress={() => void runQuerySearch(trimmedQuery, userCoords)}
                    disabled={isSearchingQuery}
                    accessibilityRole="button"
                    accessibilityLabel="Riprova ricerca palestre reali"
                    style={({ pressed }) => [
                      styles.retryButton,
                      {
                        backgroundColor: theme.button.secondaryBg,
                        borderColor: theme.button.secondaryBorder,
                        borderWidth: theme.surface.borderWidth,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="arrow.counterclockwise"
                      size={13}
                      color={theme.button.secondaryText}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.retryButtonLabel,
                        { color: theme.button.secondaryText },
                      ]}
                    >
                      Riprova
                    </Text>
                  </Pressable>
                </View>
              ) : hasSearchedQuery && searchResults.length === 0 ? (
                <View
                  style={[
                    styles.emptyStateBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <AppSymbol
                    name="mappin.slash"
                    size={22}
                    color={theme.text.muted}
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.body,
                      styles.emptyStateTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    Nessuna palestra reale trovata
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.emptyStateSub,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Verifica il nome o seleziona una palestra sulla mappa.
                  </Text>
                </View>
              ) : (
                <View style={styles.rowsStack}>
                  {searchResults.map((place) =>
                    renderGymRow(place, 'building.2.fill'),
                  )}
                </View>
              )}
            </View>
          ) : null}

          {/* Nearby Network Error State (Honest — Never Shows Fake Gyms) */}
          {nearbyError ? (
            <View
              style={[
                styles.emptyStateBox,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <AppSymbol
                name="wifi.exclamationmark"
                size={22}
                color={theme.accent.warning}
                weight="semibold"
              />
              <Text
                style={[
                  typography.body,
                  styles.emptyStateTitle,
                  { color: theme.text.primary },
                ]}
              >
                Impossibile caricare le palestre reali
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptyStateSub,
                  { color: theme.text.secondary },
                ]}
              >
                {nearbyError}
              </Text>
              <Pressable
                onPress={() => void handleRetryNearby()}
                disabled={isLoadingNearby || isLocating}
                accessibilityRole="button"
                accessibilityLabel="Riprova caricamento palestre vicine"
                style={({ pressed }) => [
                  styles.retryButton,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="arrow.counterclockwise"
                  size={13}
                  color={theme.button.secondaryText}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.retryButtonLabel,
                    { color: theme.button.secondaryText },
                  ]}
                >
                  Riprova
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* Nearby Verified Gyms Section */}
          {nearbyGyms.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderInline}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  PALESTRE VICINE
                </Text>
                <MonoText variant="microSubtle" color={theme.text.muted}>
                  {nearbyGyms.length}
                </MonoText>
              </View>
              <View style={styles.rowsStack}>
                {nearbyGyms.map((place) =>
                  renderGymRow(place, 'building.2.fill'),
                )}
              </View>
            </View>
          ) : null}

          {/* Recent Gyms Section */}
          {recentGyms.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                RECENTI
              </Text>
              <View style={styles.rowsStack}>
                {recentGyms.map((place) =>
                  renderGymRow(place, 'clock.arrow.circlepath'),
                )}
              </View>
            </View>
          ) : null}
        </KeyboardAwareScrollView>
      ) : (
        /* BODY: MAPPA MODE (Filtered Exclusively to Verified Gyms) */
        <View style={styles.mapModeWrap}>
          {Platform.OS === 'web' ? (
            <View
              style={[
                styles.mapWebFallback,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <AppSymbol
                name="map"
                size={24}
                color={theme.text.muted}
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.emptyStateSub,
                  { color: theme.text.secondary },
                ]}
              >
                La mappa interattiva è disponibile su iOS e Android. Usa la
                scheda Lista per cercare palestre verificate.
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.mapCanvasWrap,
                {
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <MapView
                ref={mapRef}
                style={StyleSheet.absoluteFill}
                initialRegion={mapRegion}
                showsUserLocation={hasLocationPermission}
                showsPointsOfInterests={false}
                showsCompass={false}
                userInterfaceStyle={theme.isDark ? 'dark' : 'light'}
                onRegionChangeComplete={(nextRegion) => {
                  setMapRegion(nextRegion);
                  setMapMovedDirty(true);
                }}
              >
                {mappableGyms.map((gym) => {
                  const isPinSelected = selectedMapPin?.id === gym.id;
                  return (
                    <Marker
                      key={gym.id}
                      coordinate={{
                        latitude: gym.latitude,
                        longitude: gym.longitude,
                      }}
                      title={gym.name}
                      description={gym.address}
                      pinColor={
                        isPinSelected
                          ? theme.accent.positive
                          : theme.brand.primary
                      }
                      onPress={() => {
                        triggerSelectionHaptic(hapticsEnabled);
                        setSelectedMapPin(gym);
                      }}
                    />
                  );
                })}
              </MapView>

              {/* Floating Top Action: Search Visible Map Area */}
              <View style={styles.mapTopControls} pointerEvents="box-none">
                {mapMovedDirty || mappableGyms.length === 0 ? (
                  <Pressable
                    onPress={() => void handleSearchVisibleMapArea()}
                    disabled={isLoadingMapArea}
                    accessibilityRole="button"
                    accessibilityLabel="Cerca palestre in questa zona"
                    style={({ pressed }) => ({
                      opacity: pressed ? 0.8 : 1,
                    })}
                  >
                    <LiquidGlassSurface
                      radius={radii.pill}
                      alwaysShowBorder
                      contentStyle={styles.mapSearchPillContent}
                    >
                      {isLoadingMapArea ? (
                        <ActivityIndicator
                          size="small"
                          color={theme.text.primary}
                        />
                      ) : (
                        <AppSymbol
                          name="magnifyingglass"
                          size={13}
                          color={theme.text.primary}
                          weight="semibold"
                        />
                      )}
                      <Text
                        style={[
                          typography.caption,
                          styles.mapSearchPillText,
                          { color: theme.text.primary },
                        ]}
                      >
                        {isLoadingMapArea
                          ? 'Ricerca in corso...'
                          : 'Cerca palestre in questa zona'}
                      </Text>
                    </LiquidGlassSurface>
                  </Pressable>
                ) : (
                  <View />
                )}

                <Pressable
                  onPress={() => void handleUseCurrentLocation()}
                  disabled={isLocating}
                  accessibilityRole="button"
                  accessibilityLabel="Centra sulla tua posizione"
                  style={({ pressed }) => ({
                    opacity: pressed ? 0.78 : 1,
                  })}
                >
                  <LiquidGlassSurface
                    radius={touchTargets.min / 2}
                    alwaysShowBorder
                    style={styles.mapLocateBtn}
                    contentStyle={styles.mapLocateBtnInner}
                  >
                    {isLocating ? (
                      <ActivityIndicator
                        size="small"
                        color={theme.text.primary}
                      />
                    ) : (
                      <AppSymbol
                        name="location.fill"
                        size={16}
                        color={theme.brand.accentText}
                        weight="semibold"
                      />
                    )}
                  </LiquidGlassSurface>
                </Pressable>
              </View>

              {/* Bottom Pin Selection Confirmation Card */}
              {selectedMapPin ? (
                <View style={styles.mapConfirmCardWrap}>
                  <View
                    style={[
                      styles.mapConfirmCard,
                      {
                        backgroundColor: theme.overlay.sheetSurface,
                        borderColor: theme.surface.borderHighlight,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <View style={styles.mapConfirmHeader}>
                      <View style={styles.mapConfirmMeta}>
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.body,
                            styles.gymRowTitle,
                            { color: theme.text.primary },
                          ]}
                        >
                          {selectedMapPin.name}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.microSubtle,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {selectedMapPin.address}
                        </Text>
                      </View>
                      {formatDistanceItalian(selectedMapPin.distanceMeters)
                        .length > 0 ? (
                        <MonoText
                          variant="micro"
                          color={theme.text.secondary}
                        >
                          {formatDistanceItalian(selectedMapPin.distanceMeters)}
                        </MonoText>
                      ) : null}
                    </View>

                    <Pressable
                      onPress={() => handlePickPlace(selectedMapPin)}
                      accessibilityRole="button"
                      accessibilityLabel={`Seleziona ${selectedMapPin.name}`}
                      style={({ pressed }) => [
                        styles.mapConfirmPrimaryBtn,
                        {
                          backgroundColor: theme.button.primaryBg,
                          opacity: pressed ? 0.84 : 1,
                          transform: [{ scale: pressed ? 0.985 : 1 }],
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.mapConfirmPrimaryText,
                          { color: theme.button.primaryText },
                        ]}
                      >
                        Seleziona {selectedMapPin.name}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : mapError ? (
                <View style={styles.mapConfirmCardWrap}>
                  <View
                    style={[
                      styles.mapConfirmCard,
                      {
                        backgroundColor: theme.overlay.sheetSurface,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <View style={styles.mapErrorRow}>
                      <View style={styles.mapErrorMeta}>
                        <Text
                          style={[
                            typography.caption,
                            styles.gymRowTitle,
                            { color: theme.text.primary },
                          ]}
                        >
                          Impossibile caricare le palestre reali
                        </Text>
                        <Text
                          style={[
                            typography.microSubtle,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {mapError}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => void handleSearchVisibleMapArea()}
                        disabled={isLoadingMapArea}
                        accessibilityRole="button"
                        accessibilityLabel="Riprova ricerca sulla mappa"
                        style={({ pressed }) => [
                          styles.retryButton,
                          {
                            backgroundColor: theme.button.secondaryBg,
                            borderColor: theme.button.secondaryBorder,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed ? 0.75 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            styles.retryButtonLabel,
                            { color: theme.button.secondaryText },
                          ]}
                        >
                          Riprova
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : locationNotice ? (
                <View style={styles.mapConfirmCardWrap}>
                  <View
                    style={[
                      styles.mapConfirmCard,
                      {
                        backgroundColor: theme.overlay.sheetSurface,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {locationNotice}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

/**
 * Unified Gym Picker bottom sheet (`RootSheetPortal` `variant="sheet"`, zero
 * external borders) shared by EditProfileSheet, FinishSessionModal, and
 * CreatePostSheet.
 */
export function GymPickerSheet({
  visible,
  selectedGymName,
  hapticsEnabled = true,
  zIndex = 96,
  onSelectGym,
  onClose,
}: GymPickerSheetProps) {
  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      avoidKeyboard
      maxHeight="90%"
      zIndex={zIndex}
      onRequestClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
      backdropAccessibilityLabel="Chiudi selettore palestra"
    >
      {visible ? (
        <GymPickerSheetContent
          selectedGymName={selectedGymName}
          hapticsEnabled={hapticsEnabled}
          zIndex={zIndex}
          onSelectGym={onSelectGym}
          onClose={onClose}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  sheetContainer: {
    width: '100%',
    maxHeight: '100%',
    flexShrink: 1,
  },
  dragHeader: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm + 2,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: spacing.sm,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flexShrink: 1,
  },
  closeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinnedStrip: {
    gap: spacing.xs + 2,
  },
  homeGymCard: {
    minHeight: touchTargets.sessionControl + 6,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  homeGymIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  homeGymMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  removeGymPill: {
    alignSelf: 'flex-start',
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  removeGymLabel: {
    fontWeight: '600',
  },
  listScroll: {
    minHeight: 260,
    flexShrink: 1,
  },
  listScrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  searchBar: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: touchTargets.min,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationActionBtn: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  locationActionLabel: {
    fontWeight: '600',
  },
  noticeBanner: {
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  noticeText: {
    flex: 1,
    lineHeight: 17,
  },
  sectionBlock: {
    gap: spacing.xs + 2,
  },
  sectionHeaderInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowsStack: {
    gap: spacing.xs + 2,
  },
  gymRow: {
    minHeight: touchTargets.sessionControl + 8,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  gymRowIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  gymRowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  gymRowTitle: {
    fontWeight: '600',
  },
  distanceBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  loadingStateBox: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  emptyStateBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  emptyStateTitle: {
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyStateSub: {
    textAlign: 'center',
    lineHeight: 19,
  },
  mapModeWrap: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  mapCanvasWrap: {
    width: '100%',
    height: 390,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
    position: 'relative',
  },
  mapWebFallback: {
    width: '100%',
    height: 240,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  mapTopControls: {
    position: 'absolute',
    top: spacing.sm + 2,
    left: spacing.sm + 2,
    right: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mapSearchPillContent: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mapSearchPillText: {
    fontWeight: '600',
  },
  mapLocateBtn: {
    width: touchTargets.min,
    height: touchTargets.min,
  },
  mapLocateBtnInner: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapConfirmCardWrap: {
    position: 'absolute',
    left: spacing.sm + 2,
    right: spacing.sm + 2,
    bottom: spacing.sm + 2,
  },
  mapConfirmCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  mapConfirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mapConfirmMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  mapConfirmPrimaryBtn: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapConfirmPrimaryText: {
    fontWeight: '700',
  },
  retryButton: {
    marginTop: spacing.xs,
    minHeight: 38,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  retryButtonLabel: {
    fontWeight: '600',
  },
  mapErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mapErrorMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});
