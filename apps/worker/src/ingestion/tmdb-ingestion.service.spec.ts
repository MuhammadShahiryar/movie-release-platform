import type { ProviderWorkCandidate } from '@movie-platform/shared';
import {
  buildTmdbWorkSlug,
  TmdbIngestionService,
} from './tmdb-ingestion.service';

function candidate(
  overrides: Partial<ProviderWorkCandidate> = {},
): ProviderWorkCandidate {
  return {
    source: 'TMDB',
    externalKind: 'movie',
    externalId: '550',
    workType: 'MOVIE',
    seriesKind: null,
    canonicalTitle: 'Amélie',
    originalTitle: 'Le Fabuleux Destin d’Amélie Poulain',
    overview: null,
    originalLanguageCode: 'fr',
    originCountryCodes: ['FR'],
    primaryDate: '2001-04-25',
    posterPath: null,
    backdropPath: null,
    isAdult: false,
    productionStatus: 'Released',
    runtimeMinutes: 122,
    popularity: 12.5,
    genres: [],
    seasons: [],
    sourceRating: null,
    hasReleaseData: true,
    releaseEvents: [],
    availability: [],
    warnings: [],
    fetchedAt: '2026-10-10T00:00:00.000Z',
    payloadHash: 'hash',
    rawPayload: {},
    ...overrides,
  };
}

describe('TMDb ingestion helpers', () => {
  it('builds a stable provider-qualified slug', () => {
    expect(buildTmdbWorkSlug(candidate())).toBe('amelie-2001-tmdb-movie-550');
  });

  it('falls back safely when the title has no ASCII characters', () => {
    expect(
      buildTmdbWorkSlug(
        candidate({
          canonicalTitle: '괴물',
          externalKind: 'tv',
          externalId: '123',
          primaryDate: null,
        }),
      ),
    ).toBe('work-tmdb-tv-123');
  });

  it.each(['0', '01', '-1', '1.5', '../550'])(
    'rejects invalid external ID %s before accessing dependencies',
    async (externalId) => {
      const service = new TmdbIngestionService({} as never, {} as never);
      await expect(
        service.ingestWork({
          mediaKind: 'movie',
          externalId,
          idempotencyKey: `test:${externalId}`,
        }),
      ).rejects.toThrow('positive 32-bit integer');
    },
  );
});
