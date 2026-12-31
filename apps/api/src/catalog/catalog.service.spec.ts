import { BadRequestException } from '@nestjs/common';
import { parseCatalogQuery } from './catalog.service';
import { parseReleaseQuery } from './release.service';

describe('catalog query parsing', () => {
  it('normalizes human-readable filters and applies stable defaults', () => {
    expect(
      parseCatalogQuery({
        genre: '  Science Fiction  ',
        country: 'pk, kr',
        language: 'UR',
      }),
    ).toEqual({
      type: 'all',
      q: undefined,
      genres: ['science-fiction'],
      countries: ['PK', 'KR'],
      languages: ['ur'],
      year: undefined,
      sort: 'popularity',
      order: 'desc',
      page: 1,
      limit: 24,
    });
  });

  it('rejects duplicate scalar query parameters', () => {
    expect(() => parseCatalogQuery({ q: ['first', 'second'] })).toThrow(
      BadRequestException,
    );
  });

  it.each([
    [{ country: 'Pakistan' }, 'country'],
    [{ language: 'urdu!' }, 'language'],
    [{ country: Array(31).fill('PK').join(',') }, 'at most'],
    [{ page: '9007199254740992' }, 'page'],
    [{ page: '1000001' }, 'page'],
    [{ year: '1869' }, 'year'],
    [{ order: 'sideways' }, 'order'],
    [{ q: 'x'.repeat(121) }, 'q'],
  ])('rejects invalid input %j', (query, field) => {
    expect(() => parseCatalogQuery(query)).toThrow(field);
  });

  it('caps the page size without accepting zero or fractions', () => {
    expect(parseCatalogQuery({ limit: '100' }).limit).toBe(50);
    expect(() => parseCatalogQuery({ limit: '0' })).toThrow('limit');
    expect(() => parseCatalogQuery({ limit: '1.5' })).toThrow('limit');
  });
});

describe('release query parsing', () => {
  const now = new Date('2026-12-31T12:00:00Z');

  it('defaults to the next 180 days', () => {
    expect(parseReleaseQuery({}, now)).toEqual(
      expect.objectContaining({
        status: 'dated',
        type: 'all',
        from: '2026-12-31',
        to: '2027-06-29',
      }),
    );
  });

  it.each([
    [{ from: '2027-02-30' }, 'from'],
    [{ from: '2027-03-01', to: '2027-02-01' }, 'from'],
    [{ status: 'soon' }, 'status'],
    [{ limit: '500' }, 'limit'],
  ])('rejects %j', (query, message) => {
    expect(() => parseReleaseQuery(query, now)).toThrow(message);
  });
});
