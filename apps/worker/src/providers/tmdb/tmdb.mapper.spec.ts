import { mapTmdbWork } from './tmdb.mapper';

describe('mapTmdbWork', () => {
  it('preserves explicit country and release type for movies', () => {
    const result = mapTmdbWork(
      'movie',
      {
        id: 42,
        title: 'Example Film',
        original_title: 'Example Film',
        overview: 'Overview',
        original_language: 'ur',
        production_countries: [{ iso_3166_1: 'PK' }],
        release_date: '2026-10-01',
        poster_path: '/poster.jpg',
        vote_average: 8.1,
        vote_count: 120,
        release_dates: {
          results: [
            {
              iso_3166_1: 'PK',
              release_dates: [
                { type: 3, release_date: '2026-10-01T00:00:00.000Z' },
                { type: 4, release_date: '2026-11-01T00:00:00.000Z' },
              ],
            },
          ],
        },
        'watch/providers': {
          results: {
            PK: {
              link: 'https://www.themoviedb.org/movie/42/watch',
              flatrate: [
                {
                  provider_id: 10,
                  provider_name: 'Example Stream',
                  logo_path: '/logo.jpg',
                },
              ],
            },
          },
        },
      },
      '2026-10-10T00:00:00.000Z',
    );

    expect(result.releaseEvents).toEqual([
      expect.objectContaining({
        countryCode: 'PK',
        releaseType: 'THEATRICAL',
        releaseDate: '2026-10-01',
      }),
      expect.objectContaining({
        countryCode: 'PK',
        releaseType: 'DIGITAL_PURCHASE',
        releaseDate: '2026-11-01',
      }),
    ]);
    expect(result.availability[0]).toEqual(
      expect.objectContaining({
        countryCode: 'PK',
        offerType: 'FLATRATE',
        destinationUrl: 'https://www.themoviedb.org/movie/42/watch',
      }),
    );
  });

  it('does not mislabel an unspecified TMDb premiere as a festival', () => {
    const result = mapTmdbWork('movie', {
      id: 43,
      title: 'Premiere Example',
      release_dates: {
        results: [
          {
            iso_3166_1: 'US',
            release_dates: [
              { type: 1, release_date: '2026-01-01T00:00:00.000Z' },
            ],
          },
        ],
      },
    });

    expect(result.releaseEvents[0]?.releaseType).toBe('OTHER');
  });

  it('drops provider destinations outside the trusted TMDb origin', () => {
    const result = mapTmdbWork('movie', {
      id: 44,
      title: 'Unsafe Provider Link Example',
      'watch/providers': {
        results: {
          US: {
            link: 'javascript:alert(1)',
            rent: [
              {
                provider_id: 7,
                provider_name: 'Example Provider',
              },
            ],
          },
        },
      },
    });

    expect(result.availability[0]?.destinationUrl).toBeNull();
  });

  it('does not invent a country-specific TV release date', () => {
    const result = mapTmdbWork('tv', {
      id: 7,
      name: 'Example Series',
      original_name: 'Example Series',
      first_air_date: '2026-01-01',
      origin_country: ['PK'],
    });

    expect(result.releaseEvents).toEqual([]);
    expect(result.warnings).toContain(
      'country-specific-tv-air-date-unavailable',
    );
  });
});
