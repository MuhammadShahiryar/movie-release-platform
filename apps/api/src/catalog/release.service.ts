import { BadRequestException, Injectable } from '@nestjs/common';
import {
  count,
  countries,
  desc,
  genres,
  inArray,
  languages,
  type SQL,
  sql,
  workCountries,
  workGenres,
  works,
  and,
  eq,
} from '@movie-platform/db';
import { CATALOG_COUNTRIES } from '@movie-platform/shared';
import { DatabaseService } from '../database/database.service';
import {
  announcedDateIsNeeded,
  parseTasteFilters,
  type RawCatalogQuery,
  singleQueryValue,
  tasteConditions,
  visibleWork,
} from './catalog.query';

const DAY = 86_400_000;

export interface ReleaseRow extends Record<string, unknown> {
  slug: string;
  type: 'MOVIE' | 'SERIES';
  title: string;
  posterPath: string | null;
  languageCode: string | null;
  popularity: string | null;
  seasonNumber: number | null;
  date: string | null;
  precision: 'DAY' | 'MONTH' | 'YEAR';
  genres: string[];
  countries: string[];
}

function isoDate(value: string | undefined, fallback: string, name: string) {
  if (!value) return fallback;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(`${name} must be a YYYY-MM-DD date`);
  }
  return value;
}

export function parseReleaseQuery(query: RawCatalogQuery, now = new Date()) {
  const status = singleQueryValue(query.status, 'status') ?? 'dated';
  if (status !== 'dated' && status !== 'tba') {
    throw new BadRequestException('status must be dated or tba');
  }
  const type = singleQueryValue(query.type, 'type') ?? 'all';
  if (!['all', 'movie', 'tv'].includes(type)) {
    throw new BadRequestException('type must be all, movie, or tv');
  }
  const order = singleQueryValue(query.order, 'order') ?? 'asc';
  if (order !== 'asc' && order !== 'desc') {
    throw new BadRequestException('order must be asc or desc');
  }
  const from = isoDate(
    singleQueryValue(query.from, 'from'),
    now.toISOString().slice(0, 10),
    'from',
  );
  const to = isoDate(
    singleQueryValue(query.to, 'to'),
    new Date(now.getTime() + 180 * DAY).toISOString().slice(0, 10),
    'to',
  );
  if (from > to) throw new BadRequestException('from must not be after to');

  const limitValue = singleQueryValue(query.limit, 'limit') ?? '60';
  const limit = Number(limitValue);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new BadRequestException('limit must be between 1 and 200');
  }
  return {
    ...parseTasteFilters(query),
    status: status as 'dated' | 'tba',
    type: type as 'all' | 'movie' | 'tv',
    order: order as 'asc' | 'desc',
    from,
    to,
    limit,
  };
}

function hasAnnouncedDate(seasonNumber: SQL) {
  return sql`exists (
    select 1 from announced_dates ad
    where ad.work_id = works.id and ad.status = 'APPROVED'
      and ad.season_number is not distinct from ${seasonNumber}
      and ${announcedDateIsNeeded}
  )`;
}

const workSummary = sql`
  works.slug, works.type, works.canonical_title as title,
  works.poster_path as "posterPath",
  works.original_language_code as "languageCode", works.popularity,
  coalesce((select array_agg(g.name order by g.name) from work_genres wg
    join genres g on g.id = wg.genre_id where wg.work_id = works.id), '{}') as genres,
  coalesce((select array_agg(c.name order by c.name) from work_countries wc
    join countries c on c.code = wc.country_code
    where wc.work_id = works.id and wc.relation_type = 'PRODUCTION'), '{}') as countries`;

@Injectable()
export class ReleaseService {
  constructor(private readonly database: DatabaseService) {}

  /** Movies and individual seasons, so a returning series appears by season. */
  async releases(rawQuery: RawCatalogQuery) {
    const query = parseReleaseQuery(rawQuery);
    const where = and(visibleWork(), ...tasteConditions(query));
    const branches: SQL[] = [];

    if (query.type !== 'tv') {
      branches.push(sql`
        select ${workSummary}, null::int as "seasonNumber",
          works.first_known_date::text as date, 'DAY' as precision
        from works
        where ${where} and works.type = 'MOVIE' and ${
          query.status === 'dated'
            ? sql`works.first_known_date between ${query.from} and ${query.to}`
            : sql`works.first_known_date is null
                and works.production_status in ('Planned', 'In Production', 'Post Production')
                and not ${hasAnnouncedDate(sql`null::int`)}`
        }`);
    }
    if (query.type !== 'movie') {
      branches.push(sql`
        select ${workSummary}, s.season_number as "seasonNumber",
          s.air_date::text as date, 'DAY' as precision
        from works join seasons s on s.work_id = works.id
        where ${where} and works.type = 'SERIES' and s.season_number > 0 and ${
          query.status === 'dated'
            ? sql`s.air_date between ${query.from} and ${query.to}`
            : sql`s.air_date is null
                and works.production_status in ('Returning Series', 'Planned', 'In Production', 'Pilot')
                and not ${hasAnnouncedDate(sql`s.season_number`)}`
        }`);
    }

    // A bare year cannot be placed on a calendar, so it stays with the undated.
    branches.push(sql`
      select ${workSummary}, ad.season_number as "seasonNumber",
        ad.date::text as date, ad.precision::text as precision
      from works join announced_dates ad on ad.work_id = works.id
      where ${where} and ad.status = 'APPROVED' and ${announcedDateIsNeeded}
        and ${
          query.type === 'all'
            ? sql`true`
            : sql`works.type = ${query.type === 'tv' ? 'SERIES' : 'MOVIE'}`
        }
        and ${
          query.status === 'tba'
            ? sql`ad.precision = 'YEAR'`
            : sql`ad.precision <> 'YEAR' and ad.date <= ${query.to}::date
                and (case ad.precision when 'MONTH'
                  then (ad.date + interval '1 month' - interval '1 day')::date
                  else ad.date end) >= ${query.from}::date`
        }`);

    const orderBy =
      query.status === 'tba'
        ? sql`popularity desc nulls last, slug`
        : query.order === 'asc'
          ? sql`date asc, popularity desc nulls last, slug`
          : sql`date desc, popularity desc nulls last, slug`;
    const result = await this.database.db.execute<ReleaseRow>(sql`
      select * from (${sql.join(branches, sql` union all `)}) items
      order by ${orderBy} limit ${query.limit}`);
    return {
      data: result.rows.map(({ popularity: _popularity, ...row }) => row),
      meta: query,
    };
  }

  async dateNews(rawQuery: RawCatalogQuery) {
    const filters = parseTasteFilters(rawQuery);
    const where = and(visibleWork(), ...tasteConditions(filters));
    const result = await this.database.db.execute(sql`
      select ${workSummary}, dc.kind, dc.season_number as "seasonNumber",
        dc.previous_date::text as "previousDate", dc.new_date::text as "newDate",
        dc.detected_at as "detectedAt"
      from date_changes dc join works on works.id = dc.work_id
      where ${where} and dc.scope in ('PRIMARY', 'SEASON')
        and dc.detected_at > now() - interval '30 days'
        and (dc.new_date is null or dc.new_date >= current_date)
      order by dc.detected_at desc, works.popularity desc nulls last, dc.id
      limit 24`);
    return { data: result.rows };
  }

  async facets() {
    const total = count();
    const [countryRows, languageRows, genreRows] = await Promise.all([
      this.database.db
        .select({ code: countries.code, name: countries.name, total })
        .from(workCountries)
        .innerJoin(works, eq(works.id, workCountries.workId))
        .innerJoin(countries, eq(countries.code, workCountries.countryCode))
        .where(
          and(
            visibleWork(),
            inArray(
              countries.code,
              CATALOG_COUNTRIES.map((country) => country.code),
            ),
          ),
        )
        .groupBy(countries.code, countries.name)
        .orderBy(desc(total)),
      this.database.db
        .select({ code: languages.code, name: languages.name, total })
        .from(works)
        .innerJoin(languages, eq(languages.code, works.originalLanguageCode))
        .where(visibleWork())
        .groupBy(languages.code, languages.name)
        .having(sql`count(*) >= 5`)
        .orderBy(desc(total)),
      this.database.db
        .select({ slug: genres.slug, name: genres.name, total })
        .from(workGenres)
        .innerJoin(works, eq(works.id, workGenres.workId))
        .innerJoin(genres, eq(genres.id, workGenres.genreId))
        .where(visibleWork())
        .groupBy(genres.slug, genres.name)
        .orderBy(genres.name),
    ]);
    return {
      data: {
        countries: countryRows.map((row) => ({
          ...row,
          total: Number(row.total),
        })),
        languages: languageRows.map((row) => ({
          ...row,
          total: Number(row.total),
        })),
        genres: genreRows.map((row) => ({ ...row, total: Number(row.total) })),
      },
    };
  }
}
