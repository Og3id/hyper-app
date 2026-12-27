import { describe, expect, it } from 'vitest';

import {
  buildOsmTagsFromNominatim,
  deduplicateAndSortGyms,
  formatDistanceItalian,
  formatOsmAddress,
  haversineDistanceMeters,
  HOME_GYM_PRESET,
  isHomeGymName,
  isValidGymPlace,
  normalizeGymKey,
  resolveGymCategory,
  type GymPlace,
} from '@/domain/gymFilter';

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
