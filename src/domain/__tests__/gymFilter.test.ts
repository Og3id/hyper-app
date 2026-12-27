import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: vi.fn(),
  getLastKnownPositionAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
}));

import * as gymFilterModule from '@/domain/gymFilter';
import {
  buildOsmTagsFromNominatim,
  buildOsmTagsFromPhoton,
  deduplicateAndSortGyms,
  formatDistanceItalian,
  formatOsmAddress,
  hasRealGymName,
  haversineDistanceMeters,
  HOME_GYM_PRESET,
  isHomeGymName,
  isValidGymPlace,
  normalizeGymKey,
  resolveGymCategory,
  type GymPlace,
} from '@/domain/gymFilter';
import * as gymSearchServiceModule from '@/services/gymSearchService';

describe('HOME_GYM_PRESET', () => {
  it('exposes the canonical Palestra da casa preset', () => {
    expect(HOME_GYM_PRESET).toEqual({
      id: 'home_gym',
      name: 'Palestra da casa',
      category: 'home',
      address: 'Allenamento in casa',
      isVerifiedGym: true,
    });
    expect(isHomeGymName('Palestra da casa')).toBe(true);
    expect(isHomeGymName('  palestra   da casa  ')).toBe(true);
    expect(isHomeGymName('Home Gym')).toBe(true);
    expect(isHomeGymName('Virgin Active')).toBe(false);
    expect(isHomeGymName(null)).toBe(false);
  });
});

describe('isValidGymPlace', () => {
  it('accepts verified fitness centres, gyms, and CrossFit/weightlifting boxes', () => {
    expect(
      isValidGymPlace({ leisure: 'fitness_centre', name: 'Virgin Active' }),
    ).toBe(true);
    expect(isValidGymPlace({ amenity: 'gym', name: 'Iron Lab' })).toBe(true);
    expect(
      isValidGymPlace({
        leisure: 'sports_centre',
        sport: 'crossfit',
        name: 'Box Milano',
      }),
    ).toBe(true);
    expect(
      isValidGymPlace({
        leisure: 'sports_centre',
        sport: 'fitness;weightlifting',
        name: 'Officina Forza',
      }),
    ).toBe(true);
    expect(
      isValidGymPlace({
        sport: 'powerlifting',
        name: 'Barbell Club Torino',
      }),
    ).toBe(true);
    expect(
      isValidGymPlace({
        sport: 'calisthenics',
        name: 'Calisthenics Lab',
      }),
    ).toBe(true);
    expect(
      isValidGymPlace({
        leisure: 'sports_centre',
        name: 'Palestra Olimpia Club',
      }),
    ).toBe(true);
  });

  it('strictly rejects supermarkets, shops, bars, restaurants, pharmacies, banks, offices, and tourism', () => {
    // Supermarkets & generic shops (even with deceptive names)
    expect(
      isValidGymPlace({ shop: 'supermarket', name: 'Esselunga' }),
    ).toBe(false);
    expect(isValidGymPlace({ shop: 'supermarket', name: 'Conad' })).toBe(false);
    expect(isValidGymPlace({ shop: 'supermarket', name: 'Coop' })).toBe(false);
    expect(
      isValidGymPlace({
        shop: 'sports',
        sport: 'fitness',
        name: 'Decathlon Fitness Store',
      }),
    ).toBe(false);
    expect(
      isValidGymPlace({
        shop: 'convenience',
        leisure: 'fitness_centre',
        name: 'Fitness Market',
      }),
    ).toBe(false);
    expect(isValidGymPlace({ shop: 'mall', name: 'Centro Fitness Mall' })).toBe(
      false,
    );
    expect(
      isValidGymPlace({ shop: 'bakery', name: 'Panificio Palestra' }),
    ).toBe(false);

    // Non-gym amenities
    expect(
      isValidGymPlace({ amenity: 'restaurant', name: 'Trattoria Gym' }),
    ).toBe(false);
    expect(isValidGymPlace({ amenity: 'cafe', name: 'Bar Fitness' })).toBe(
      false,
    );
    expect(isValidGymPlace({ amenity: 'bar', name: 'Gym Bar' })).toBe(false);
    expect(
      isValidGymPlace({ amenity: 'pharmacy', name: 'Farmacia Sport' }),
    ).toBe(false);
    expect(isValidGymPlace({ amenity: 'bank', name: 'Banca Popolare' })).toBe(
      false,
    );
    expect(
      isValidGymPlace({ amenity: 'school', name: 'Scuola Media Palestra' }),
    ).toBe(false);
    expect(
      isValidGymPlace({ amenity: 'hospital', name: 'Ospedale San Raffaele' }),
    ).toBe(false);
    expect(
      isValidGymPlace({ amenity: 'parking', name: 'Parcheggio Palestra' }),
    ).toBe(false);
    expect(isValidGymPlace({ amenity: 'fuel', name: 'Q8' })).toBe(false);

    // Tourism & office
    expect(
      isValidGymPlace({
        tourism: 'hotel',
        leisure: 'fitness_centre',
        name: 'Grand Hotel & Gym',
      }),
    ).toBe(false);
    expect(
      isValidGymPlace({
        office: 'company',
        sport: 'fitness',
        name: 'Fitness Corp HQ',
      }),
    ).toBe(false);

    // Non-gym sports centres / pitches
    expect(
      isValidGymPlace({
        leisure: 'sports_centre',
        sport: 'tennis',
        name: 'Tennis Club Milano',
      }),
    ).toBe(false);
    expect(
      isValidGymPlace({
        leisure: 'sports_centre',
        name: 'Circolo Tennis Club',
      }),
    ).toBe(false);
    expect(
      isValidGymPlace({
        leisure: 'pitch',
        sport: 'soccer',
        name: 'Campo Sportivo',
      }),
    ).toBe(false);

    // Empty / invalid inputs
    expect(isValidGymPlace(null)).toBe(false);
    expect(isValidGymPlace(undefined)).toBe(false);
    expect(isValidGymPlace({})).toBe(false);
  });

  it('strictly rejects elements without a real gym name (missing, empty, or generic placeholder)', () => {
    expect(hasRealGymName(null)).toBe(false);
    expect(hasRealGymName(undefined)).toBe(false);
    expect(hasRealGymName('')).toBe(false);
    expect(hasRealGymName('   ')).toBe(false);
    expect(hasRealGymName('A')).toBe(false);
    expect(hasRealGymName('12345')).toBe(false);
    expect(hasRealGymName('Palestra')).toBe(false);
    expect(hasRealGymName('gym')).toBe(false);
    expect(hasRealGymName('Fitness')).toBe(false);
    expect(hasRealGymName('Fitness Centre')).toBe(false);
    expect(hasRealGymName('Centro Fitness')).toBe(false);
    expect(hasRealGymName('Centro Sportivo')).toBe(false);
    expect(hasRealGymName('Unnamed')).toBe(false);
    expect(hasRealGymName('Palestra Comunale')).toBe(false);

    // Valid OSM gym tags MUST still be rejected when name is missing/blank/generic
    expect(isValidGymPlace({ leisure: 'fitness_centre' })).toBe(false);
    expect(isValidGymPlace({ leisure: 'fitness_centre', name: '' })).toBe(false);
    expect(isValidGymPlace({ leisure: 'fitness_centre', name: '   ' })).toBe(
      false,
    );
    expect(isValidGymPlace({ leisure: 'fitness_centre', name: 'Palestra' })).toBe(
      false,
    );
    expect(isValidGymPlace({ amenity: 'gym', name: 'Gym' })).toBe(false);
    expect(isValidGymPlace({ amenity: 'gym', name: 'Fitness Centre' })).toBe(
      false,
    );
    expect(
      isValidGymPlace({ sport: 'crossfit', name: 'Centro Fitness' }),
    ).toBe(false);
    expect(
      isValidGymPlace({ leisure: 'fitness_centre', name: 'Senza nome' }),
    ).toBe(false);

    // Photon feature mapping enforces the exact same real-name + whitelist rules
    const photonGym = buildOsmTagsFromPhoton({
      osm_key: 'leisure',
      osm_value: 'fitness_centre',
      name: 'Palestra Athena',
      street: 'Via Garibaldi',
      housenumber: '10',
      city: 'Bologna',
    });
    expect(isValidGymPlace(photonGym)).toBe(true);
    expect(formatOsmAddress(photonGym)).toBe('Via Garibaldi 10, Bologna');

    const photonGeneric = buildOsmTagsFromPhoton({
      osm_key: 'leisure',
      osm_value: 'fitness_centre',
      name: 'Fitness',
    });
    expect(isValidGymPlace(photonGeneric)).toBe(false);

    const photonSupermarket = buildOsmTagsFromPhoton({
      osm_key: 'shop',
      osm_value: 'supermarket',
      name: 'Conad Superstore',
    });
    expect(isValidGymPlace(photonSupermarket)).toBe(false);
  });

  it('rejects Nominatim supermarkets while accepting Nominatim fitness centres', () => {
    const esselungaTags = buildOsmTagsFromNominatim({
      class: 'shop',
      type: 'supermarket',
      name: 'Esselunga',
    });
    expect(isValidGymPlace(esselungaTags)).toBe(false);

    const gymTags = buildOsmTagsFromNominatim({
      class: 'leisure',
      type: 'fitness_centre',
      name: 'McFIT Milano',
    });
    expect(isValidGymPlace(gymTags)).toBe(true);
    expect(resolveGymCategory(gymTags)).toBe('fitness_centre');
  });
});

describe('formatDistanceItalian, deduplication, and proximity sorting', () => {
  it('formats distances in Italian compact notation', () => {
    expect(formatDistanceItalian(350)).toBe('350 m');
    expect(formatDistanceItalian(0)).toBe('0 m');
    expect(formatDistanceItalian(995)).toBe('995 m');
    expect(formatDistanceItalian(1400)).toBe('1,4 km');
    expect(formatDistanceItalian(2750)).toBe('2,8 km');
    expect(formatDistanceItalian(null)).toBe('');
    expect(formatDistanceItalian(-10)).toBe('');
  });

  it('deduplicates same-name gyms within <= 80m, keeps distinct branches > 80m apart, and sorts by proximity', () => {
    const origin = { latitude: 45.4642, longitude: 9.19 };

    // Two OSM entries (node + way) for the same Virgin Active ~30m apart
    const gyms: GymPlace[] = [
      {
        id: 'far_1',
        name: 'FitActive Duomo',
        category: 'fitness_centre',
        address: 'Via Torino 20, Milano',
        latitude: 45.475,
        longitude: 9.19,
        isVerifiedGym: true,
      },
      {
        id: 'dup_node',
        name: 'Virgin Active   Milano',
        category: 'fitness_centre',
        address: 'Palestra verificata',
        latitude: 45.465,
        longitude: 9.19,
        isVerifiedGym: true,
      },
      {
        id: 'dup_way',
        name: 'virgin active milano',
        category: 'fitness_centre',
        address: 'Corso Como 15, Milano',
        latitude: 45.4652,
        longitude: 9.1901,
        isVerifiedGym: true,
      },
      {
        id: 'branch_2',
        name: 'Virgin Active Milano',
        category: 'fitness_centre',
        address: 'Via Tocqueville 8, Milano',
        latitude: 45.482,
        longitude: 9.188,
        isVerifiedGym: true,
      },
      {
        id: 'unverified',
        name: 'Negozio Fake',
        category: 'gym',
        address: 'Via Fake 1',
        latitude: 45.4643,
        longitude: 9.19,
        isVerifiedGym: false,
      },
    ];

    const separationDup = haversineDistanceMeters(
      45.465,
      9.19,
      45.4652,
      9.1901,
    );
    expect(separationDup).toBeLessThanOrEqual(80);

    const result = deduplicateAndSortGyms(gyms, origin);
    expect(result).toHaveLength(3);
    // Closest first
    expect(normalizeGymKey(result[0].name)).toBe('virgin active milano');
    // Richer address preserved after dedup
    expect(result[0].address).toBe('Corso Como 15, Milano');
    expect(result[1].name).toBe('FitActive Duomo');
    expect(result[2].address).toBe('Via Tocqueville 8, Milano');
    expect(result[0].distanceMeters!).toBeLessThan(result[1].distanceMeters!);
    expect(result[1].distanceMeters!).toBeLessThan(result[2].distanceMeters!);
  });

  it('formats OSM addresses cleanly', () => {
    expect(
      formatOsmAddress({
        'addr:street': 'Via Roma',
        'addr:housenumber': '12',
        'addr:city': 'Milano',
      }),
    ).toBe('Via Roma 12, Milano');
    expect(formatOsmAddress({ 'addr:city': 'Torino' })).toBe('Torino');
    expect(formatOsmAddress({})).toBe('Palestra verificata');
  });
});

describe('zero mock/invented gyms guarantee', () => {
  it('exports no mock or hardcoded gym lists from gymFilter.ts and allows only HOME_GYM_PRESET as static preset', () => {
    const exportedObjects = Object.entries(gymFilterModule).filter(
      ([, value]) => typeof value === 'object' && value !== null,
    );

    // No static gym arrays are exported at all
    const exportedArrays = exportedObjects.filter(([, value]) =>
      Array.isArray(value),
    );
    expect(exportedArrays).toEqual([]);

    // The ONLY static preset object exported is HOME_GYM_PRESET ("Palestra da casa")
    expect(exportedObjects.map(([key]) => key)).toEqual(['HOME_GYM_PRESET']);
    expect(HOME_GYM_PRESET.name).toBe('Palestra da casa');
    expect(HOME_GYM_PRESET.category).toBe('home');
  });

  it('exports no mock or fallback gym lists from gymSearchService.ts and returns zero default gyms', () => {
    const exportedNonFunctions = Object.entries(gymSearchServiceModule).filter(
      ([, value]) => typeof value !== 'function',
    );
    expect(exportedNonFunctions).toEqual([]);
    expect(gymSearchServiceModule.getRecentGymsList()).toEqual([]);
    expect(gymSearchServiceModule.getRecentGymsList(['Palestra', 'Gym', ''])).toEqual(
      [],
    );
  });
});

describe('searchGymsByQuery network error handling and cache hygiene', () => {
  it('throws a network error and does NOT cache an empty result when nearCoords is null and all providers fail', async () => {
    const query = 'Virgin Active Offline Probe R35';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Network request failed'));

    try {
      await expect(
        gymSearchServiceModule.searchGymsByQuery(query, null),
      ).rejects.toThrow(/Impossibile caricare le palestre reali/i);

      // Both Photon and Nominatim were attempted (no Overpass call without nearCoords)
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      // Subsequent retry once network returns MUST hit the network (not serve a stale empty cache)
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [9.19, 45.4642] },
                properties: {
                  osm_id: 9001,
                  osm_type: 'N',
                  osm_key: 'leisure',
                  osm_value: 'fitness_centre',
                  name: 'Virgin Active Corso Como',
                  street: 'Corso Como',
                  housenumber: '15',
                  city: 'Milano',
                },
              },
            ],
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

      const retried = await gymSearchServiceModule.searchGymsByQuery(query, null);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(retried.gyms).toHaveLength(1);
      expect(retried.gyms[0]?.name).toBe('Virgin Active Corso Como');
      expect(retried.centerCoords).toEqual({
        latitude: 45.4642,
        longitude: 9.19,
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('falls back to Nominatim when nearCoords is null and Photon fails', async () => {
    const query = 'McFIT Nominatim Fallback R35';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Photon timeout'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              place_id: 42,
              osm_type: 'way',
              osm_id: 4242,
              lat: '45.4720',
              lon: '9.1880',
              class: 'leisure',
              type: 'fitness_centre',
              name: 'McFIT Milano Garibaldi',
              address: {
                road: 'Viale Fulvio Testi',
                house_number: '29',
                city: 'Milano',
              },
            },
          ]),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

    try {
      const result = await gymSearchServiceModule.searchGymsByQuery(query, null);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(result.gyms).toHaveLength(1);
      expect(result.gyms[0]?.name).toBe('McFIT Milano Garibaldi');
      expect(result.gyms[0]?.address).toBe('Viale Fulvio Testi 29, Milano');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
