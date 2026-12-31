import { BadRequestException } from '@nestjs/common';
import {
  and,
  eq,
  inArray,
  isNull,
  type SQL,
  sql,
  works,
} from '@movie-platform/db';
import { EXCLUDED_LANGUAGES } from '@movie-platform/shared';

type RawQueryValue = string | string[] | undefined;
export type RawCatalogQuery = Record<string, RawQueryValue>;

const MAX_VALUES = 30;

export interface TasteFilters {
  genres: string[];
  countries: string[];
  languages: string[];
}

export function singleQueryValue(value: RawQueryValue, name: string) {
  if (Array.isArray(value)) {
    throw new BadRequestException(`${name} must be provided at most once`);
  }
  if (value !== undefined && typeof value !== 'string') {
    throw new BadRequestException(`${name} must be a string`);
  }
  return value;
}

function normalizedGenreSlug(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function listValue(value: RawQueryValue, name: string) {
  const values = (singleQueryValue(value, name) ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (values.length > MAX_VALUES) {
    throw new BadRequestException(
      `${name} accepts at most ${MAX_VALUES} values`,
    );
  }
  return values;
}

/** Comma-separated values match any of the values; fields combine with AND. */
export function parseTasteFilters(query: RawCatalogQuery): TasteFilters {
  const countries = listValue(query.country, 'country');
  if (countries.some((value) => !/^[a-z]{2}$/i.test(value))) {
    throw new BadRequestException(
      'country must contain two-letter ISO 3166-1 codes',
    );
  }
  const languages = listValue(query.language, 'language');
  if (languages.some((value) => !/^[a-z]{2,3}$/i.test(value))) {
    throw new BadRequestException('language must contain ISO 639 codes');
  }
  const genres = listValue(query.genre, 'genre');
  if (genres.some((value) => value.length > 80)) {
    throw new BadRequestException('genre must not exceed 80 characters');
  }
  return {
    genres: genres.map(normalizedGenreSlug),
    countries: countries.map((value) => value.toUpperCase()),
    languages: languages.map((value) => value.toLowerCase()),
  };
}

export function visibleWork() {
  return and(
    isNull(works.deletedAt),
    eq(works.publicationStatus, 'PUBLISHED'),
    eq(works.isAdult, false),
    sql`coalesce(${works.originalLanguageCode}, '') not in (${sql.join(
      EXCLUDED_LANGUAGES.map((code) => sql`${code}`),
      sql`, `,
    )})`,
  )!;
}

function valueList(values: string[]) {
  return sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );
}

export function tasteConditions(filters: TasteFilters): SQL[] {
  const conditions: SQL[] = [];
  if (filters.languages.length) {
    conditions.push(inArray(works.originalLanguageCode, filters.languages));
  }
  if (filters.countries.length) {
    conditions.push(sql`exists (
      select 1 from work_countries wc
      where wc.work_id = "works"."id"
        and wc.country_code in (${valueList(filters.countries)})
    )`);
  }
  if (filters.genres.length) {
    conditions.push(sql`exists (
      select 1 from work_genres wg
      inner join genres g on g.id = wg.genre_id
      where wg.work_id = "works"."id" and g.slug in (${valueList(filters.genres)})
    )`);
  }
  return conditions;
}

/**
 * Whether announced date "ad" still adds something: its period has not passed
 * and the provider has no date of its own for that season or movie.
 */
export const announcedDateIsNeeded = sql`(
  case ad.precision
    when 'YEAR' then ad.date + interval '1 year' - interval '1 day'
    when 'MONTH' then ad.date + interval '1 month' - interval '1 day'
    else ad.date
  end >= current_date
  and not exists (
    select 1 from seasons known
    where known.work_id = ad.work_id
      and known.season_number = ad.season_number and known.air_date is not null
  )
  and (ad.season_number is not null or works.first_known_date is null)
)`;
