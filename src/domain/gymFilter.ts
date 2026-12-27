/**
 * Pure domain logic for verified gym filtering, deduplication, and distance
 * formatting. Strictly rejects non-gym places (shops, supermarkets, restaurants,
 * offices, tourism, pharmacies, etc.) and provides the canonical Home Gym preset.
 */

export type GymCategory = 'home' | 'fitness_centre' | 'gym' | 'sports_centre';

export interface GymPlace {
  readonly id: string;
  readonly name: string;
  readonly category: GymCategory;
  readonly address: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly distanceMeters?: number | null;
  readonly isVerifiedGym: boolean;
}

export interface GeoCoords {
  readonly latitude: number;
  readonly longitude: number;
}

export const HOME_GYM_PRESET: GymPlace = {
  id: 'home_gym',
  name: 'Palestra da casa',
  category: 'home',
  address: 'Allenamento in casa',
  isVerifiedGym: true,
} as const;

export const GYM_DEDUP_RADIUS_METERS = 80;

const ALLOWED_FITNESS_SPORTS = new Set<string>([
  'fitness',
  'weightlifting',
  'bodybuilding',
  'crossfit',
  'powerlifting',
  'calisthenics',
  'gym',
  'workout',
  'functional_fitness',
]);

const DISALLOWED_LEISURE_VALUES = new Set<string>([
  'playground',
  'pitch',
  'park',
  'garden',
  'marina',
  'golf_course',
  'swimming_pool',
  'water_park',
  'amusement_arcade',
  'bowling_alley',
  'escape_game',
  'miniature_golf',
  'dog_park',
  'nature_reserve',
  'stadium',
  'track',
  'bleachers',
  'picnic_table',
  'fishing',
  'slipway',
  'ice_rink',
  'horse_riding',
  'sauna',
  'tanning_salon',
  'adult_gaming_centre',
  'dance',
  'hackerspace',
  'resort',
  'summer_camp',
]);

const GYM_NAME_HINT_REGEX =
  /\b(palestr[ae]|fitness|gym|crossfit|bodybuilding|powerlifting|calisthenics|weightlifting|barbell|club)\b/i;

const NON_GYM_SPORT_NAME_REGEX =
  /\b(tennis|padel|calcio|calcetto|soccer|football|nuoto|piscina|swimming|golf|equitazione|maneggio|basket|pallacanestro|volley|pallavolo|rugby|bocce|bowling|ippica|vela|sci|pattinaggio|arrampicata|climbing|biliardo|tiro\s+con\s+l'arco|tiro\s+a\s+segno|poligono|circolo\s+tennis)\b/i;

const GENERIC_PLACEHOLDER_GYM_NAMES = new Set<string>([
  'gym',
  'palestra',
  'fitness',
  'fitness centre',
  'fitness center',
  'centro fitness',
  'centro sportivo',
  'sports centre',
  'sports center',
  'workout',
  'sala pesi',
  'area fitness',
  'palestra comunale',
  'palestra civica',
  'unnamed',
  'unknown',
  'senza nome',
  'nessun nome',
  'n a',
  'na',
  'test',
  'demo',
  'mock',
  'example',
  'sample',
]);

/**
 * Validates that a gym has a real, non-empty, non-generic display name.
 * Rejects missing/blank names, purely numeric/punctuation strings, and generic
 * OSM placeholders like "Palestra", "Gym", "Fitness Centre", or "Unnamed".
 */
export function hasRealGymName(name: string | null | undefined): boolean {
  if (typeof name !== 'string') {
    return false;
  }
  const normalized = normalizeGymKey(name);
  if (normalized.length < 2) {
    return false;
  }
  const compact = normalized.replace(/\s+/g, '');
  if (compact.length < 2 || /^\d+$/.test(compact)) {
    return false;
  }
  if (GENERIC_PLACEHOLDER_GYM_NAMES.has(normalized)) {
    return false;
  }
  return true;
}

function readTag(
  tags: Readonly<Record<string, unknown>>,
  key: string,
): string | null {
  const raw = tags[key];
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function readRawTag(
  tags: Readonly<Record<string, unknown>>,
  key: string,
): string | null {
  const raw = tags[key];
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed : null;
}

function parseSportTokens(sportTag: string | null): string[] {
  if (!sportTag) {
    return [];
  }
  return sportTag
    .split(/[;,/|]+/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
}

/**
 * Checks whether a display name matches the canonical Home Gym preset.
 */
export function isHomeGymName(name: string | null | undefined): boolean {
  if (typeof name !== 'string') {
    return false;
  }
  const normalized = normalizeGymKey(name);
  return (
    normalized === 'palestra da casa' ||
    normalized === 'home gym' ||
    normalized === 'palestra in casa'
  );
}

/**
 * Strict whitelist + blacklist validator for OpenStreetMap / Overpass / Nominatim
 * tag objects.
 *
 * ALWAYS rejects any place tagged with `shop`, `tourism`, `office`, `healthcare`,
 * or any non-gym `amenity` (supermarket, restaurant, cafe, bar, pharmacy, bank,
 * school, hospital, parking, fuel, etc.), even if the name looks fitness-related.
 *
 * ONLY accepts verified gym/fitness venues:
 * - `leisure === 'fitness_centre'`
 * - `amenity === 'gym'` (or `amenity === 'fitness_centre'`)
 * - `sport` containing fitness/weightlifting/bodybuilding/crossfit/powerlifting/calisthenics
 * - `leisure === 'sports_centre'` with a fitness sport tag OR (when no conflicting
 *   sport tag is set) a gym/fitness/club name.
 */
export function isValidGymPlace(
  osmTags: Readonly<Record<string, unknown>> | null | undefined,
  fallbackName?: string,
): boolean {
  if (!osmTags || typeof osmTags !== 'object' || Array.isArray(osmTags)) {
    return false;
  }

  // 0. Mandatory real, non-generic gym name
  const candidateName =
    readRawTag(osmTags, 'name') ??
    (typeof fallbackName === 'string' ? fallbackName.trim() : null);
  if (!hasRealGymName(candidateName)) {
    return false;
  }

  // 1. Strict BLACKLIST — never allow shops, commercial non-gym amenities, tourism, or offices
  const shop = readTag(osmTags, 'shop');
  if (shop !== null) {
    return false;
  }

  const tourism = readTag(osmTags, 'tourism');
  if (tourism !== null) {
    return false;
  }

  const office = readTag(osmTags, 'office');
  if (office !== null) {
    return false;
  }

  const healthcare = readTag(osmTags, 'healthcare');
  if (healthcare !== null) {
    return false;
  }

  const craft = readTag(osmTags, 'craft');
  if (craft !== null) {
    return false;
  }

  const amenity = readTag(osmTags, 'amenity');
  if (amenity !== null && amenity !== 'gym' && amenity !== 'fitness_centre') {
    return false;
  }

  const leisure = readTag(osmTags, 'leisure');
  if (leisure !== null && DISALLOWED_LEISURE_VALUES.has(leisure)) {
    return false;
  }

  // 2. Strict WHITELIST
  if (leisure === 'fitness_centre') {
    return true;
  }

  if (amenity === 'gym' || amenity === 'fitness_centre') {
    return true;
  }

  const sportTokens = parseSportTokens(readTag(osmTags, 'sport'));
  const hasFitnessSport = sportTokens.some((token) =>
    ALLOWED_FITNESS_SPORTS.has(token),
  );

  if (hasFitnessSport) {
    return true;
  }

  if (leisure === 'sports_centre') {
    // If an explicit non-fitness sport is tagged (e.g. tennis, soccer, swimming), reject
    if (sportTokens.length > 0) {
      return false;
    }
    if (
      candidateName !== null &&
      GYM_NAME_HINT_REGEX.test(candidateName) &&
      !NON_GYM_SPORT_NAME_REGEX.test(candidateName)
    ) {
      return true;
    }
    return false;
  }

  return false;
}

/**
 * Classifies a validated OSM tag map into a semantic GymCategory.
 */
export function resolveGymCategory(
  osmTags: Readonly<Record<string, unknown>>,
): GymCategory {
  const leisure = readTag(osmTags, 'leisure');
  const amenity = readTag(osmTags, 'amenity');
  if (leisure === 'fitness_centre') {
    return 'fitness_centre';
  }
  if (amenity === 'gym' || amenity === 'fitness_centre') {
    return 'gym';
  }
  if (leisure === 'sports_centre') {
    return 'sports_centre';
  }
  return 'gym';
}

/**
 * Converts a Nominatim JSON item (`class`, `type`, `extratags`, `name`) into an
 * OSM-compatible tag dictionary so it passes through the exact same `isValidGymPlace`
 * whitelist/blacklist filter.
 */
export function buildOsmTagsFromNominatim(item: {
  readonly class?: string;
  readonly category?: string;
  readonly type?: string;
  readonly name?: string;
  readonly display_name?: string;
  readonly extratags?: Readonly<Record<string, unknown>> | null;
}): Record<string, unknown> {
  const tags: Record<string, unknown> = {
    ...(item.extratags && typeof item.extratags === 'object'
      ? item.extratags
      : {}),
  };

  const osmClass = (item.class ?? item.category ?? '').trim().toLowerCase();
  const osmType = (item.type ?? '').trim().toLowerCase();

  if (osmClass && osmType) {
    // Always preserve the primary Nominatim classification so shop/amenity/tourism/office
    // cannot be hidden by missing extratags.
    tags[osmClass] = osmType;
  }

  if (typeof item.name === 'string' && item.name.trim().length > 0) {
    tags.name = item.name.trim();
  } else if (
    typeof item.display_name === 'string' &&
    item.display_name.trim().length > 0
  ) {
    const firstPart = item.display_name.split(',')[0]?.trim();
    if (firstPart) {
      tags.name = firstPart;
    }
  }

  return tags;
}

/**
 * Converts a Photon GeoJSON feature `properties` object into an OSM-compatible
 * tag dictionary so it passes through the exact same `isValidGymPlace` filter.
 */
export function buildOsmTagsFromPhoton(properties: {
  readonly osm_key?: string;
  readonly osm_value?: string;
  readonly name?: string;
  readonly street?: string;
  readonly housenumber?: string;
  readonly city?: string;
  readonly town?: string;
  readonly village?: string;
  readonly locality?: string;
  readonly county?: string;
}): Record<string, unknown> {
  const tags: Record<string, unknown> = {};
  const osmKey = (properties.osm_key ?? '').trim().toLowerCase();
  const osmValue = (properties.osm_value ?? '').trim().toLowerCase();

  if (osmKey && osmValue) {
    tags[osmKey] = osmValue;
  }
  if (typeof properties.name === 'string' && properties.name.trim().length > 0) {
    tags.name = properties.name.trim();
  }
  if (
    typeof properties.street === 'string' &&
    properties.street.trim().length > 0
  ) {
    tags['addr:street'] = properties.street.trim();
  }
  if (
    typeof properties.housenumber === 'string' &&
    properties.housenumber.trim().length > 0
  ) {
    tags['addr:housenumber'] = properties.housenumber.trim();
  }
  const city =
    properties.city ??
    properties.town ??
    properties.village ??
    properties.locality ??
    properties.county;
  if (typeof city === 'string' && city.trim().length > 0) {
    tags['addr:city'] = city.trim();
  }
  return tags;
}

/**
 * Builds a concise Italian street/city address from OSM tags.
 */
export function formatOsmAddress(
  tags: Readonly<Record<string, unknown>> | null | undefined,
): string {
  if (!tags || typeof tags !== 'object') {
    return 'Palestra verificata';
  }

  const street = readRawTag(tags, 'addr:street');
  const houseNumber = readRawTag(tags, 'addr:housenumber');
  const city =
    readRawTag(tags, 'addr:city') ??
    readRawTag(tags, 'addr:town') ??
    readRawTag(tags, 'addr:village') ??
    readRawTag(tags, 'addr:municipality') ??
    readRawTag(tags, 'addr:suburb');

  const streetPart =
    street && houseNumber ? `${street} ${houseNumber}` : street;

  if (streetPart && city) {
    return `${streetPart}, ${city}`;
  }
  if (streetPart) {
    return streetPart;
  }
  if (city) {
    return city;
  }
  return 'Palestra verificata';
}

/**
 * Normalizes a gym name for case-, accent-, and punctuation-insensitive deduplication.
 */
export function normalizeGymKey(name: string): string {
  if (typeof name !== 'string') {
    return '';
  }
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const EARTH_RADIUS_M = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

/**
 * Formats a distance in meters into Italian compact notation suitable for
 * `tabular-nums` display (`350 m`, `1,4 km`).
 */
export function formatDistanceItalian(
  distanceMeters: number | null | undefined,
): string {
  if (
    typeof distanceMeters !== 'number' ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters < 0
  ) {
    return '';
  }
  const rounded = Math.round(distanceMeters);
  if (rounded < 1000) {
    return `${rounded} m`;
  }
  const km = rounded / 1000;
  if (km >= 100) {
    return `${Math.round(km)} km`;
  }
  const formatted = km.toFixed(1).replace('.', ',');
  return `${formatted} km`;
}

function hasValidCoords(
  place: GymPlace,
): place is GymPlace & { readonly latitude: number; readonly longitude: number } {
  return (
    typeof place.latitude === 'number' &&
    Number.isFinite(place.latitude) &&
    typeof place.longitude === 'number' &&
    Number.isFinite(place.longitude)
  );
}

function addressRichnessScore(address: string): number {
  const trimmed = address.trim();
  if (!trimmed || trimmed === 'Palestra verificata') {
    return 0;
  }
  return trimmed.length + (trimmed.includes(',') ? 20 : 0);
}

/**
 * Filters to verified gyms only, computes proximity distances when `origin` is
 * given, deduplicates entries sharing the same normalized name within `<= 80m`,
 * and sorts by proximity ascending (then alphabetically).
 */
export function deduplicateAndSortGyms(
  gyms: readonly GymPlace[],
  origin?: GeoCoords | null,
  dedupRadiusMeters: number = GYM_DEDUP_RADIUS_METERS,
): GymPlace[] {
  const prepared: GymPlace[] = [];

  for (const gym of gyms) {
    if (!gym.isVerifiedGym) {
      continue;
    }
    const cleanName = gym.name.trim().replace(/\s+/g, ' ');
    if (gym.category !== 'home' && !hasRealGymName(cleanName)) {
      continue;
    }
    if (cleanName.length === 0) {
      continue;
    }
    let distanceMeters =
      typeof gym.distanceMeters === 'number' &&
      Number.isFinite(gym.distanceMeters)
        ? Math.max(0, Math.round(gym.distanceMeters))
        : null;

    if (origin && hasValidCoords(gym)) {
      distanceMeters = haversineDistanceMeters(
        origin.latitude,
        origin.longitude,
        gym.latitude,
        gym.longitude,
      );
    }

    prepared.push({
      ...gym,
      name: cleanName,
      distanceMeters,
    });
  }

  // Sort before deduplicating so closer & richer entries win ties consistently
  prepared.sort((a, b) => {
    const aDist = a.distanceMeters ?? Number.POSITIVE_INFINITY;
    const bDist = b.distanceMeters ?? Number.POSITIVE_INFINITY;
    if (aDist !== bDist) {
      return aDist - bDist;
    }
    const scoreDiff =
      addressRichnessScore(b.address) - addressRichnessScore(a.address);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    return a.name.localeCompare(b.name, 'it');
  });

  const deduped: GymPlace[] = [];

  for (const candidate of prepared) {
    const candidateKey = normalizeGymKey(candidate.name);
    if (!candidateKey) {
      continue;
    }

    const existingIdx = deduped.findIndex((existing) => {
      if (normalizeGymKey(existing.name) !== candidateKey) {
        return false;
      }
      if (hasValidCoords(existing) && hasValidCoords(candidate)) {
        const separation = haversineDistanceMeters(
          existing.latitude,
          existing.longitude,
          candidate.latitude,
          candidate.longitude,
        );
        return separation <= dedupRadiusMeters;
      }
      // If either lacks coordinates, treat identical normalized name as duplicate
      return true;
    });

    if (existingIdx === -1) {
      deduped.push(candidate);
    } else {
      const existing = deduped[existingIdx];
      // Upgrade address if the duplicate has richer address metadata
      if (
        addressRichnessScore(candidate.address) >
        addressRichnessScore(existing.address)
      ) {
        deduped[existingIdx] = {
          ...existing,
          address: candidate.address,
        };
      }
    }
  }

  return deduped;
}
