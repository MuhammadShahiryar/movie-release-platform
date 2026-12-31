import {
  diffPrimaryDate,
  diffReleaseDates,
  diffSeasonDates,
} from './date-changes';

const release = (
  releaseDate: string | null,
  countryCode = 'PK',
  releaseType = 'THEATRICAL',
) => ({ countryCode, releaseType, releaseDate });

describe('date changes', () => {
  it('reports a season receiving its first date', () => {
    expect(
      diffSeasonDates(
        [{ seasonNumber: 2, airDate: null }],
        [{ seasonNumber: 2, airDate: '2027-03-11' }],
      ),
    ).toEqual([
      expect.objectContaining({
        kind: 'DATE_SET',
        seasonNumber: 2,
        previousDate: null,
        newDate: '2027-03-11',
      }),
    ]);
  });

  it('reports a newly listed season even without a date', () => {
    expect(
      diffSeasonDates(
        [{ seasonNumber: 1, airDate: '2024-11-07' }],
        [
          { seasonNumber: 1, airDate: '2024-11-07' },
          { seasonNumber: 2, airDate: null },
        ],
      ),
    ).toEqual([expect.objectContaining({ kind: 'ADDED', seasonNumber: 2 })]);
  });

  it('reports a dated season that disappears', () => {
    expect(
      diffSeasonDates([{ seasonNumber: 2, airDate: '2027-03-11' }], []),
    ).toEqual([
      expect.objectContaining({ kind: 'DATE_REMOVED', seasonNumber: 2 }),
    ]);
  });

  it('reports a moved release once', () => {
    expect(
      diffReleaseDates([release('2027-01-01')], [release('2027-02-01')]),
    ).toEqual([
      expect.objectContaining({
        kind: 'DATE_CHANGED',
        countryCode: 'PK',
        previousDate: '2027-01-01',
        newDate: '2027-02-01',
      }),
    ]);
  });

  it('does not mistake reordering or an inserted date for a moved date', () => {
    const first = release('2027-01-01');
    const second = release('2027-02-01');
    expect(diffReleaseDates([first, second], [second, first])).toEqual([]);
    expect(
      diffReleaseDates([first, second], [release('2026-12-01'), first, second]),
    ).toEqual([
      expect.objectContaining({ kind: 'DATE_SET', newDate: '2026-12-01' }),
    ]);
  });

  it('keeps countries and release types separate', () => {
    expect(
      diffReleaseDates(
        [release('2027-01-01', 'PK')],
        [release('2027-01-01', 'PK'), release('2027-01-01', 'IN')],
      ),
    ).toEqual([
      expect.objectContaining({ kind: 'DATE_SET', countryCode: 'IN' }),
    ]);
  });

  it('ignores an unchanged primary date', () => {
    expect(diffPrimaryDate('2027-01-01', '2027-01-01')).toEqual([]);
    expect(diffPrimaryDate('2027-01-01', null)[0]?.kind).toBe('DATE_REMOVED');
  });
});
