import { buildDiscoverSlices, isDue, type KnownTitle } from './refresh-plan';

const now = new Date('2027-01-01T06:00:00Z');
const title = (overrides: Partial<KnownTitle>): KnownTitle => ({
  mediaKind: 'tv',
  externalId: '1',
  fetchedAt: new Date('2026-12-31T06:00:00Z'),
  productionStatus: 'Returning Series',
  firstKnownDate: '2024-11-07',
  isFollowed: false,
  ...overrides,
});

describe('refresh plan', () => {
  it('covers each chosen cinema and never asks for China or Japan', () => {
    const slices = buildDiscoverSlices(now);
    const countries = new Set(
      slices.map((slice) => slice.parameters.with_origin_country),
    );
    expect([...countries].sort()).toEqual(
      'AU DE ES FR GB IN KR PK RU SE TR US'.split(' '),
    );
  });

  it('excludes soaps for Indian television only', () => {
    const tv = buildDiscoverSlices(now).filter(
      (slice) => slice.mediaKind === 'tv',
    );
    for (const slice of tv) {
      expect(slice.parameters.without_genres.includes('10766')).toBe(
        slice.parameters.with_origin_country === 'IN',
      );
    }
  });

  it('checks returning series daily and finished ones monthly', () => {
    expect(isDue(title({}), now)).toBe(true);
    expect(
      isDue(title({ fetchedAt: new Date('2027-01-01T01:00:00Z') }), now),
    ).toBe(false);
    expect(isDue(title({ productionStatus: 'Ended' }), now)).toBe(false);
    expect(
      isDue(title({ productionStatus: 'Ended', isFollowed: true }), now),
    ).toBe(true);
    expect(
      isDue(
        title({
          productionStatus: 'Ended',
          fetchedAt: new Date('2026-11-30T06:00:00Z'),
        }),
        now,
      ),
    ).toBe(true);
  });

  it('keeps checking movies that are new or have no date yet', () => {
    const movie = { mediaKind: 'movie', productionStatus: 'Released' } as const;
    expect(isDue(title({ ...movie, firstKnownDate: '2026-12-20' }), now)).toBe(
      true,
    );
    expect(isDue(title({ ...movie, firstKnownDate: null }), now)).toBe(true);
    expect(isDue(title({ ...movie, firstKnownDate: '2020-01-01' }), now)).toBe(
      false,
    );
  });
});
