import * as Location from 'expo-location';

import {
  buildOsmTagsFromNominatim,
  buildOsmTagsFromPhoton,
  deduplicateAndSortGyms,
  formatOsmAddress,
  hasRealGymName,
  isHomeGymName,
  isValidGymPlace,
  normalizeGymKey,
  resolveGymCategory,
  type GeoCoords,
  type GymPlace,
} from '@/domain/gymFilter';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
] as const;

const PHOTON_SEARCH_URL = 'https://photon.komoot.io/api/';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const REQUEST_TIMEOUT_MS = 9000;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_RECENT_GYMS = 8;

interface CacheEntry<T> {
  readonly expiresAtMs: number;
  readonly value: T;
}

const nearbyCache = new Map<string, CacheEntry<GymPlace[]>>();
const queryCache = new Map<string, CacheEntry<GymQuerySearchResult>>();
let recentVerifiedGyms: GymPlace[] = [];

export interface GymQuerySearchResult {
  readonly gyms: readonly GymPlace[];
  readonly centerCoords: GeoCoords | null;
}

export type GymLocationResult =
  | {
      readonly status: 'granted';
      readonly coords: GeoCoords;
    }
  | {
      readonly status: 'denied';
      readonly message: string;
    }
  | {
      readonly status: 'unavailable';
      readonly message: string;
    };

interface OverpassElement {
  readonly type: 'node' | 'way' | 'relation';
  readonly id: number;
  readonly lat?: number;
  readonly lon?: number;
  readonly center?: {
    readonly lat?: number;
    readonly lon?: number;
  };
  readonly tags?: Record<string, unknown>;
}

interface OverpassResponse {
  readonly elements?: readonly OverpassElement[];
}

interface PhotonFeatureProperties {
  readonly osm_id?: number;
  readonly osm_type?: string;
  readonly osm_key?: string;
  readonly osm_value?: string;
  readonly type?: string;
  readonly name?: string;
  readonly street?: string;
  readonly housenumber?: string;
  readonly city?: string;
  readonly town?: string;
  readonly village?: string;
  readonly locality?: string;
  readonly county?: string;
  readonly state?: string;
}

interface PhotonFeature {
  readonly geometry?: {
    readonly coordinates?: readonly [number, number];
  };
  readonly properties?: PhotonFeatureProperties;
}

interface PhotonResponse {
  readonly features?: readonly PhotonFeature[];
}

interface NominatimAddress {
  readonly road?: string;
  readonly pedestrian?: string;
  readonly house_number?: string;
  readonly city?: string;
  readonly town?: string;
  readonly village?: string;
  readonly municipality?: string;
  readonly suburb?: string;
}

interface NominatimItem {
  readonly place_id?: number;
  readonly osm_type?: string;
  readonly osm_id?: number;
  readonly lat?: string;
  readonly lon?: string;
  readonly class?: string;
  readonly category?: string;
  readonly type?: string;
  readonly name?: string;
  readonly display_name?: string;
  readonly address?: NominatimAddress;
  readonly extratags?: Record<string, unknown> | null;
  readonly namedetails?: Record<string, unknown> | null;
}

function getCachedValue<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
): T | null {
  const entry = map.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAtMs) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedValue<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
): void {
  if (map.size > 40) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, {
    expiresAtMs: Date.now() + CACHE_TTL_MS,
    value,
  });
}

function escapeOverpassRegex(raw: string): string {
  return raw.replace(/[\\^$.*+?()[\]{}|"]/g, '\\$&');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function queryOverpassElements(
  overpassQl: string,
): Promise<readonly OverpassElement[]> {
  let lastError: unknown = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            Accept: 'application/json',
          },
          body: `data=${encodeURIComponent(overpassQl)}`,
        },
        REQUEST_TIMEOUT_MS,
      );

      if (!response.ok) {
        lastError = new Error(`Overpass HTTP ${response.status}`);
        continue;
      }

      const json = (await response.json()) as OverpassResponse;
      return Array.isArray(json.elements) ? json.elements : [];
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Impossibile caricare le palestre reali. Controlla la connessione e riprova.');
}

function mapOverpassElementToGym(element: OverpassElement): GymPlace | null {
  const tags = element.tags;
  if (!tags || !isValidGymPlace(tags)) {
    return null;
  }

  const rawName = typeof tags.name === 'string' ? tags.name.trim() : '';
  if (!hasRealGymName(rawName)) {
    return null;
  }

  const latitude =
    typeof element.lat === 'number'
      ? element.lat
      : typeof element.center?.lat === 'number'
        ? element.center.lat
        : undefined;
  const longitude =
    typeof element.lon === 'number'
      ? element.lon
      : typeof element.center?.lon === 'number'
        ? element.center.lon
        : undefined;

  return {
    id: `osm_${element.type}_${element.id}`,
    name: rawName.replace(/\s+/g, ' '),
    category: resolveGymCategory(tags),
    address: formatOsmAddress(tags),
    latitude,
    longitude,
    isVerifiedGym: true,
  };
}

function formatNominatimAddress(item: NominatimItem): string {
  const addr = item.address;
  if (addr) {
    const street = (addr.road ?? addr.pedestrian ?? '').trim();
    const num = (addr.house_number ?? '').trim();
    const city = (
      addr.city ??
      addr.town ??
      addr.village ??
      addr.municipality ??
      addr.suburb ??
      ''
    ).trim();
    const streetPart = street && num ? `${street} ${num}` : street;
    if (streetPart && city) {
      return `${streetPart}, ${city}`;
    }
    if (streetPart) {
      return streetPart;
    }
    if (city) {
      return city;
    }
  }
  if (typeof item.display_name === 'string') {
    const parts = item.display_name
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (parts.length >= 2) {
      return parts.slice(1, 3).join(', ');
    }
  }
  return 'Palestra verificata';
}

function isNominatimLocality(item: NominatimItem): boolean {
  const osmClass = (item.class ?? item.category ?? '').trim().toLowerCase();
  const osmType = (item.type ?? '').trim().toLowerCase();
  if (osmClass === 'boundary' && osmType === 'administrative') {
    return true;
  }
  if (
    osmClass === 'place' &&
    (osmType === 'city' ||
      osmType === 'town' ||
      osmType === 'village' ||
      osmType === 'municipality' ||
      osmType === 'suburb' ||
      osmType === 'borough' ||
      osmType === 'quarter')
  ) {
    return true;
  }
  return false;
}

function isPhotonLocality(props: PhotonFeatureProperties): boolean {
  const key = (props.osm_key ?? '').trim().toLowerCase();
  const value = (props.osm_value ?? '').trim().toLowerCase();
  const type = (props.type ?? '').trim().toLowerCase();
  if (key === 'boundary' && value === 'administrative') {
    return true;
  }
  if (
    key === 'place' ||
    type === 'city' ||
    type === 'town' ||
    type === 'village' ||
    type === 'municipality' ||
    type === 'district' ||
    type === 'locality' ||
    type === 'county'
  ) {
    return true;
  }
  return false;
}

function resolveNominatimName(item: NominatimItem): string {
  const fromNameDetails =
    item.namedetails && typeof item.namedetails.name === 'string'
      ? item.namedetails.name
      : '';
  const candidate =
    (typeof item.name === 'string' && item.name.trim().length > 0
      ? item.name
      : fromNameDetails.trim().length > 0
        ? fromNameDetails
        : item.display_name?.split(',')[0] ?? '');
  return candidate.trim().replace(/\s+/g, ' ');
}

/**
 * Searches OpenStreetMap Overpass (3 mirrors in sequence) exclusively for real,
 * named, verified gyms/fitness centres (`node`, `way`, `relation`) around
 * `(lat, lon)` within `radiusMeters` (default 5 km), cached for 5 min.
 * Never returns hardcoded or invented fallback gyms.
 */
export async function searchNearbyGyms(
  lat: number,
  lon: number,
  radiusMeters: number = 5000,
): Promise<GymPlace[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return [];
  }
  const safeRadius = Math.max(500, Math.min(25000, Math.round(radiusMeters)));
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${Math.round(safeRadius / 250)}`;
  const cached = getCachedValue(nearbyCache, cacheKey);
  if (cached) {
    return cached;
  }

  const ql = `[out:json][timeout:8];
(
  node["leisure"="fitness_centre"]["name"](around:${safeRadius},${lat},${lon});
  way["leisure"="fitness_centre"]["name"](around:${safeRadius},${lat},${lon});
  relation["leisure"="fitness_centre"]["name"](around:${safeRadius},${lat},${lon});
  node["amenity"="gym"]["name"](around:${safeRadius},${lat},${lon});
  way["amenity"="gym"]["name"](around:${safeRadius},${lat},${lon});
  relation["amenity"="gym"]["name"](around:${safeRadius},${lat},${lon});
  node["sport"~"fitness|weightlifting|bodybuilding|crossfit|powerlifting|calisthenics",i]["name"](around:${safeRadius},${lat},${lon});
  way["sport"~"fitness|weightlifting|bodybuilding|crossfit|powerlifting|calisthenics",i]["name"](around:${safeRadius},${lat},${lon});
  relation["sport"~"fitness|weightlifting|bodybuilding|crossfit|powerlifting|calisthenics",i]["name"](around:${safeRadius},${lat},${lon});
);
out center tags 80;`;

  const elements = await queryOverpassElements(ql);
  const mapped: GymPlace[] = [];
  for (const el of elements) {
    const place = mapOverpassElementToGym(el);
    if (place) {
      mapped.push(place);
    }
  }

  const sorted = deduplicateAndSortGyms(mapped, {
    latitude: lat,
    longitude: lon,
  });
  setCachedValue(nearbyCache, cacheKey, sorted);
  return sorted;
}

async function searchOverpassGymsByNameNear(
  query: string,
  nearCoords: GeoCoords,
): Promise<GymPlace[]> {
  const escaped = escapeOverpassRegex(query);
  const radius = 25000;
  const ql = `[out:json][timeout:8];
(
  node["leisure"="fitness_centre"]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  way["leisure"="fitness_centre"]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  relation["leisure"="fitness_centre"]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  node["amenity"="gym"]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  way["amenity"="gym"]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  relation["amenity"="gym"]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  node["sport"~"fitness|weightlifting|bodybuilding|crossfit|powerlifting|calisthenics",i]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  way["sport"~"fitness|weightlifting|bodybuilding|crossfit|powerlifting|calisthenics",i]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
  relation["sport"~"fitness|weightlifting|bodybuilding|crossfit|powerlifting|calisthenics",i]["name"~"${escaped}",i](around:${radius},${nearCoords.latitude},${nearCoords.longitude});
);
out center tags 40;`;

  const elements = await queryOverpassElements(ql);
  const mapped: GymPlace[] = [];
  for (const el of elements) {
    const place = mapOverpassElementToGym(el);
    if (place) {
      mapped.push(place);
    }
  }
  return mapped;
}

async function queryPhotonRaw(
  query: string,
  nearCoords?: GeoCoords | null,
): Promise<readonly PhotonFeature[]> {
  const params = new URLSearchParams({
    q: query,
    limit: '15',
  });

  if (nearCoords) {
    params.set('lat', nearCoords.latitude.toFixed(4));
    params.set('lon', nearCoords.longitude.toFixed(4));
  }

  const response = await fetchWithTimeout(
    `${PHOTON_SEARCH_URL}?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    REQUEST_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw new Error(`Photon HTTP ${response.status}`);
  }

  const json = (await response.json()) as PhotonResponse;
  return Array.isArray(json.features) ? json.features : [];
}

async function queryNominatimRaw(
  query: string,
  nearCoords?: GeoCoords | null,
): Promise<readonly NominatimItem[]> {
  const params = new URLSearchParams({
    q: query,
    format: 'json',
    addressdetails: '1',
    extratags: '1',
    namedetails: '1',
    limit: '15',
  });

  if (nearCoords) {
    const delta = 0.25;
    const left = (nearCoords.longitude - delta).toFixed(4);
    const right = (nearCoords.longitude + delta).toFixed(4);
    const top = (nearCoords.latitude + delta).toFixed(4);
    const bottom = (nearCoords.latitude - delta).toFixed(4);
    params.set('viewbox', `${left},${top},${right},${bottom}`);
  }

  const response = await fetchWithTimeout(
    `${NOMINATIM_SEARCH_URL}?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'it,en;q=0.8',
        'User-Agent': 'HYPER-Fitness-App/1.0',
      },
    },
    REQUEST_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw new Error(`Nominatim HTTP ${response.status}`);
  }

  const json = (await response.json()) as unknown;
  return Array.isArray(json) ? (json as NominatimItem[]) : [];
}

/**
 * Searches real, verified gyms by gym name or city name using Photon + Nominatim
 * fallback (+ Overpass local name match and city-area lookup).
 * Non-gym places (supermarkets, cafes, bars, shops, offices) and unnamed/generic
 * entries are strictly rejected by `isValidGymPlace`. Never returns fake data.
 */
export async function searchGymsByQuery(
  query: string,
  nearCoords?: GeoCoords | null,
): Promise<GymQuerySearchResult> {
  const trimmed = query.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return { gyms: [], centerCoords: null };
  }

  const nearKey = nearCoords
    ? `${nearCoords.latitude.toFixed(2)},${nearCoords.longitude.toFixed(2)}`
    : 'none';
  const cacheKey = `${trimmed.toLowerCase()}|${nearKey}`;
  const cached = getCachedValue(queryCache, cacheKey);
  if (cached) {
    return cached;
  }

  const collected: GymPlace[] = [];
  let centerCoords: GeoCoords | null = null;
  let localityMatch: GeoCoords | null = null;
  let hadAnySuccess = false;

  const hasNearCoords = Boolean(nearCoords);

  // 1. Primary text search via Photon + optional Overpass local name match in parallel
  const [photonSettled, overpassSettled] = await Promise.allSettled([
    queryPhotonRaw(trimmed, nearCoords),
    nearCoords
      ? searchOverpassGymsByNameNear(trimmed, nearCoords)
      : Promise.resolve<GymPlace[] | null>(null),
  ]);

  if (
    hasNearCoords &&
    overpassSettled.status === 'fulfilled' &&
    overpassSettled.value !== null
  ) {
    hadAnySuccess = true;
    collected.push(...overpassSettled.value);
  }

  if (photonSettled.status === 'fulfilled') {
    hadAnySuccess = true;
    for (const feature of photonSettled.value) {
      const props = feature.properties;
      if (!props) {
        continue;
      }
      const coords = feature.geometry?.coordinates;
      const lon = coords && typeof coords[0] === 'number' ? coords[0] : Number.NaN;
      const lat = coords && typeof coords[1] === 'number' ? coords[1] : Number.NaN;
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

      const osmTags = buildOsmTagsFromPhoton(props);
      if (isValidGymPlace(osmTags, props.name)) {
        const cleanName = (props.name ?? '').trim().replace(/\s+/g, ' ');
        if (hasRealGymName(cleanName)) {
          collected.push({
            id: `ph_${props.osm_type ?? 'p'}_${props.osm_id ?? cleanName}`,
            name: cleanName,
            category: resolveGymCategory(osmTags),
            address: formatOsmAddress(osmTags),
            latitude: hasCoords ? lat : undefined,
            longitude: hasCoords ? lon : undefined,
            isVerifiedGym: true,
          });
          if (!centerCoords && hasCoords) {
            centerCoords = { latitude: lat, longitude: lon };
          }
        }
      } else if (!localityMatch && hasCoords && isPhotonLocality(props)) {
        localityMatch = { latitude: lat, longitude: lon };
      }
    }
  }

  // 2. Fallback to Nominatim when Photon failed or produced no direct gym matches
  if (photonSettled.status === 'rejected' || collected.length === 0) {
    try {
      const items = await queryNominatimRaw(trimmed, nearCoords);
      hadAnySuccess = true;
      for (const item of items) {
        const cleanName = resolveNominatimName(item);
        const osmTags = buildOsmTagsFromNominatim({
          ...item,
          name: cleanName || item.name,
        });
        const lat = item.lat ? Number.parseFloat(item.lat) : Number.NaN;
        const lon = item.lon ? Number.parseFloat(item.lon) : Number.NaN;
        const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

        if (isValidGymPlace(osmTags, cleanName)) {
          if (hasRealGymName(cleanName)) {
            collected.push({
              id: `nom_${item.osm_type ?? 'p'}_${item.osm_id ?? item.place_id ?? cleanName}`,
              name: cleanName,
              category: resolveGymCategory(osmTags),
              address: formatNominatimAddress(item),
              latitude: hasCoords ? lat : undefined,
              longitude: hasCoords ? lon : undefined,
              isVerifiedGym: true,
            });
            if (!centerCoords && hasCoords) {
              centerCoords = { latitude: lat, longitude: lon };
            }
          }
        } else if (!localityMatch && hasCoords && isNominatimLocality(item)) {
          localityMatch = { latitude: lat, longitude: lon };
        }
      }
    } catch {
      // Handled below if no provider succeeded
    }
  }

  // 3. City/locality lookup: center on the city and query Overpass for real gyms inside it
  if (collected.length === 0 && localityMatch) {
    centerCoords = localityMatch;
    try {
      const cityGyms = await searchNearbyGyms(
        localityMatch.latitude,
        localityMatch.longitude,
        5000,
      );
      collected.push(...cityGyms);
    } catch (error) {
      // Surface honest network error if Overpass cannot load real gyms in that city
      throw error instanceof Error
        ? error
        : new Error('Impossibile caricare le palestre reali in questa città.');
    }
  }

  if (!hadAnySuccess && collected.length === 0) {
    throw new Error(
      'Impossibile caricare le palestre reali. Controlla la connessione e riprova.',
    );
  }

  const deduped = deduplicateAndSortGyms(collected, nearCoords ?? centerCoords);
  if (!centerCoords && deduped.length > 0) {
    const firstWithCoords = deduped.find(
      (g) =>
        typeof g.latitude === 'number' && typeof g.longitude === 'number',
    );
    if (
      firstWithCoords &&
      typeof firstWithCoords.latitude === 'number' &&
      typeof firstWithCoords.longitude === 'number'
    ) {
      centerCoords = {
        latitude: firstWithCoords.latitude,
        longitude: firstWithCoords.longitude,
      };
    }
  }

  const result: GymQuerySearchResult = {
    gyms: deduped,
    centerCoords,
  };
  setCachedValue(queryCache, cacheKey, result);
  return result;
}

/**
 * Requests foreground location permission ONLY when explicitly initiated by user tap.
 * Never throws; returns a clean status object when permission is denied or unavailable.
 */
export async function requestCurrentLocationForGyms(): Promise<GymLocationResult> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return {
        status: 'denied',
        message:
          'Permesso posizione non concesso. Puoi cercare una palestra per nome o città oppure scegliere Palestra da casa.',
      };
    }

    // Fast path: recent cached OS fix within 2 minutes
    try {
      const lastKnown = await Location.getLastKnownPositionAsync({
        maxAge: 120_000,
        requiredAccuracy: 500,
      });
      if (lastKnown?.coords) {
        return {
          status: 'granted',
          coords: {
            latitude: lastKnown.coords.latitude,
            longitude: lastKnown.coords.longitude,
          },
        };
      }
    } catch {
      // Fallback to active GPS fix below
    }

    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    return {
      status: 'granted',
      coords: {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      },
    };
  } catch {
    return {
      status: 'unavailable',
      message:
        'Posizione non disponibile al momento. Puoi cercare una palestra per nome o città oppure scegliere Palestra da casa.',
    };
  }
}

/**
 * Records a user-selected verified gym in the in-memory recent list (excluding
 * `Palestra da casa`, which is always pinned at the top of the picker).
 */
export function rememberRecentGym(place: GymPlace): void {
  if (!place.isVerifiedGym || place.category === 'home') {
    return;
  }
  const cleanName = place.name.trim().replace(/\s+/g, ' ');
  if (!hasRealGymName(cleanName) || isHomeGymName(cleanName)) {
    return;
  }
  const key = normalizeGymKey(cleanName);
  recentVerifiedGyms = [
    { ...place, name: cleanName },
    ...recentVerifiedGyms.filter((item) => normalizeGymKey(item.name) !== key),
  ].slice(0, MAX_RECENT_GYMS);
}

/**
 * Builds the deduplicated list of recent gyms by combining in-memory selections
 * with optional saved gym names (profile `homeGym`, `settings.last_gym_name`).
 */
export function getRecentGymsList(
  extraNames: readonly (string | null | undefined)[] = [],
): GymPlace[] {
  const result: GymPlace[] = [];
  const seen = new Set<string>();

  for (const item of recentVerifiedGyms) {
    const key = normalizeGymKey(item.name);
    if (!key || isHomeGymName(item.name) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }

  for (const raw of extraNames) {
    if (typeof raw !== 'string') {
      continue;
    }
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!hasRealGymName(clean) || isHomeGymName(clean)) {
      continue;
    }
    const key = normalizeGymKey(clean);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push({
      id: `recent_${key.replace(/\s+/g, '_')}`,
      name: clean,
      category: 'gym',
      address: 'Usata di recente',
      isVerifiedGym: true,
    });
  }

  return result.slice(0, MAX_RECENT_GYMS);
}
