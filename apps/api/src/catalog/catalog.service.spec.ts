import { BadRequestException } from '@nestjs/common';
import { parseCatalogQuery } from './catalog.service';

describe('catalog query parsing', () => {
  it('normalizes human-readable filters and applies stable defaults', () => {
    expect(
      parseCatalogQuery({
        genre: '  Science Fiction  ',
        country: 'pk',
      }),
    ).toEqual({
      type: 'all',
      q: undefined,
      genre: 'science-fiction',
      country: 'PK',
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
