import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  countries,
  desc,
  eq,
  episodes,
  genres,
  inArray,
  isNull,
  max,
  min,
  type SQL,
  releaseEvents,
  seasons,
  sourceRatings,
  sourceRecords,
  watchProviders,
  workCountries,
  workGenres,
  works,
  workWatchOffers,
  sql,
} from '@movie-platform/db';
import { DatabaseService } from '../database/database.service';
import {
  announcedDateIsNeeded,
  parseTasteFilters,
  type RawCatalogQuery,
  singleQueryValue,
  type TasteFilters,
  tasteConditions,
  visibleWork,
} from './catalog.query';

const listSorts = [
  'popularity',
  'rating',
  'release_date',
  'title',
  'recently_added',
] as const;
type ListSort = (typeof listSorts)[number];

export interface ParsedCatalogQuery extends TasteFilters {
  type: 'all' | 'movie' | 'tv';
  q?: string;
  year?: number;
  sort: ListSort;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

function parsePositiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new BadRequestException(
      `${name} must be a positive safe integer; received ${value}`,
    );
  }
  return parsed;
}

function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function parseCatalogQuery(query: RawCatalogQuery): ParsedCatalogQuery {
  const type = singleQueryValue(query.type, 'type') ?? 'all';
  if (!['all', 'movie', 'tv'].includes(type)) {
    throw new BadRequestException('type must be all, movie, or tv');
  }
  const sort = singleQueryValue(query.sort, 'sort') ?? 'popularity';
  if (!listSorts.includes(sort as ListSort)) {
    throw new BadRequestException(`Unsupported sort: ${sort}`);
  }
  const order =
    singleQueryValue(query.order, 'order') ??
    (sort === 'title' ? 'asc' : 'desc');
  if (order !== 'asc' && order !== 'desc') {
    throw new BadRequestException('order must be asc or desc');
  }
  const yearValue = singleQueryValue(query.year, 'year');
  const year = yearValue
    ? parsePositiveInteger(yearValue, 0, 'year')
    : undefined;
  if (year && (year < 1870 || year > 2200)) {
    throw new BadRequestException('year must be between 1870 and 2200');
  }

  const q = singleQueryValue(query.q, 'q')?.trim() || undefined;
  if (q && q.length > 120) {
    throw new BadRequestException('q must not exceed 120 characters');
  }

  const page = parsePositiveInteger(
    singleQueryValue(query.page, 'page'),
    1,
    'page',
  );
  if (page > 1_000_000) {
    throw new BadRequestException('page must not exceed 1000000');
  }

  return {
    type: type as ParsedCatalogQuery['type'],
    q,
    ...parseTasteFilters(query),
    year,
    sort: sort as ListSort,
    order,
    page,
    limit: Math.min(
      parsePositiveInteger(singleQueryValue(query.limit, 'limit'), 24, 'limit'),
      50,
    ),
  };
}

function numberOrNull(value: string | number | null) {
  return value === null ? null : Number(value);
}

const regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });

function displayCountryName(code: string, storedName: string) {
  if (storedName !== code) return storedName;
  try {
    return regionDisplayNames.of(code) ?? storedName;
  } catch {
    return storedName;
  }
}

@Injectable()
export class CatalogService {
  constructor(private readonly database: DatabaseService) {}

  async stats() {
    const publishedWork = visibleWork();
    const [workCounts, [dateRange], [seasonCount], [episodeCount]] =
      await Promise.all([
        this.database.db
          .select({ type: works.type, total: count() })
          .from(works)
          .where(publishedWork)
          .groupBy(works.type),
        this.database.db
          .select({
            earliest: min(works.firstKnownDate),
            latest: max(works.firstKnownDate),
          })
          .from(works)
          .where(publishedWork),
        this.database.db
          .select({ total: count() })
          .from(seasons)
          .innerJoin(works, eq(works.id, seasons.workId))
          .where(publishedWork),
        this.database.db
          .select({ total: count() })
          .from(episodes)
          .innerJoin(seasons, eq(seasons.id, episodes.seasonId))
          .innerJoin(works, eq(works.id, seasons.workId))
          .where(publishedWork),
      ]);

    const countFor = (type: 'MOVIE' | 'SERIES') =>
      Number(workCounts.find((row) => row.type === type)?.total ?? 0);

    return {
      data: {
        movies: countFor('MOVIE'),
        tv: countFor('SERIES'),
        seasons: Number(seasonCount.total),
        episodes: Number(episodeCount.total),
        earliestDate: dateRange.earliest,
        latestDate: dateRange.latest,
      },
    };
  }

  async list(rawQuery: RawCatalogQuery) {
    const query = parseCatalogQuery(rawQuery);
    const conditions: SQL[] = [visibleWork(), ...tasteConditions(query)];

    if (query.type !== 'all') {
      conditions.push(
        eq(works.type, query.type === 'movie' ? 'MOVIE' : 'SERIES'),
      );
    }
    if (query.q) {
      const pattern = `%${escapeLikePattern(query.q)}%`;
      conditions.push(
        sql`(${works.canonicalTitle} ilike ${pattern} escape '\\' or ${works.originalTitle} ilike ${pattern} escape '\\')`,
      );
    }
    if (query.year) {
      conditions.push(
        sql`${works.firstKnownDate} >= ${`${query.year}-01-01`} and ${works.firstKnownDate} <= ${`${query.year}-12-31`}`,
      );
    }
    const where = and(...conditions);
    const latestRating = sql<number | null>`(
      select sr.rating_value from ${sourceRatings} sr
      where sr.work_id = "works"."id"
      order by sr.measured_at desc limit 1
    )`;
    const latestVoteCount = sql<number | null>`(
      select sr.vote_count from ${sourceRatings} sr
      where sr.work_id = "works"."id"
      order by sr.measured_at desc limit 1
    )`;

    let sortExpression: SQL = sql`${works.popularity}`;
    // Weighted towards an average score until a title has enough votes, so one
    // enthusiastic vote cannot outrank a widely loved title.
    if (query.sort === 'rating')
      sortExpression = sql`(
        coalesce(${latestRating} * ${latestVoteCount}, 0) + 6.5 * 50
      ) / (coalesce(${latestVoteCount}, 0) + 50)`;
    if (query.sort === 'release_date')
      sortExpression = sql`${works.firstKnownDate}`;
    if (query.sort === 'title') sortExpression = sql`${works.canonicalTitle}`;
    if (query.sort === 'recently_added')
      sortExpression = sql`${works.createdAt}`;
    const sortOrder =
      query.order === 'asc'
        ? sql`${sortExpression} asc nulls last`
        : sql`${sortExpression} desc nulls last`;

    const [[totalRow], rows] = await Promise.all([
      this.database.db.select({ value: count() }).from(works).where(where),
      this.database.db
        .select({
          id: works.id,
          slug: works.slug,
          type: works.type,
          seriesKind: works.seriesKind,
          title: works.canonicalTitle,
          originalTitle: works.originalTitle,
          overview: works.overview,
          firstKnownDate: works.firstKnownDate,
          posterPath: works.posterPath,
          backdropPath: works.backdropPath,
          isAdult: works.isAdult,
          languageCode: works.originalLanguageCode,
          productionStatus: works.productionStatus,
          runtimeMinutes: works.runtimeMinutes,
          popularity: works.popularity,
          rating: latestRating,
          voteCount: latestVoteCount,
        })
        .from(works)
        .where(where)
        .orderBy(sortOrder, asc(works.id))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit),
    ]);

    const workIds = rows.map((row) => row.id);
    const [genreRows, countryRows] = await Promise.all([
      workIds.length
        ? this.database.db
            .select({
              workId: workGenres.workId,
              slug: genres.slug,
              name: genres.name,
            })
            .from(workGenres)
            .innerJoin(genres, eq(genres.id, workGenres.genreId))
            .where(inArray(workGenres.workId, workIds))
        : [],
      workIds.length
        ? this.database.db
            .select({
              workId: workCountries.workId,
              code: countries.code,
              name: countries.name,
            })
            .from(workCountries)
            .innerJoin(countries, eq(countries.code, workCountries.countryCode))
            .where(inArray(workCountries.workId, workIds))
        : [],
    ]);

    const genresByWork = new Map<
      string,
      Array<{ slug: string; name: string }>
    >();
    for (const genre of genreRows) {
      const values = genresByWork.get(genre.workId) ?? [];
      values.push({ slug: genre.slug, name: genre.name });
      genresByWork.set(genre.workId, values);
    }
    const countriesByWork = new Map<
      string,
      Array<{ code: string; name: string }>
    >();
    for (const country of countryRows) {
      const values = countriesByWork.get(country.workId) ?? [];
      values.push({
        code: country.code,
        name: displayCountryName(country.code, country.name),
      });
      countriesByWork.set(country.workId, values);
    }

    const total = Number(totalRow.value);
    return {
      data: rows.map((row) => ({
        ...row,
        popularity: numberOrNull(row.popularity),
        rating: numberOrNull(row.rating),
        voteCount: numberOrNull(row.voteCount),
        genres: genresByWork.get(row.id) ?? [],
        countries: countriesByWork.get(row.id) ?? [],
      })),
      meta: {
        ...query,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async detail(slug: string) {
    if (!/^[a-z0-9-]{1,160}$/.test(slug)) {
      throw new NotFoundException('Catalog title not found');
    }
    const [work] = await this.database.db
      .select()
      .from(works)
      .where(and(eq(works.slug, slug), visibleWork()))
      .limit(1);
    if (!work) throw new NotFoundException('Catalog title not found');

    const [
      genreRows,
      countryRows,
      releases,
      offers,
      seasonRows,
      sources,
      ratings,
      [releaseCount],
      [offerCount],
      announced,
    ] = await Promise.all([
      this.database.db
        .select({ slug: genres.slug, name: genres.name })
        .from(workGenres)
        .innerJoin(genres, eq(genres.id, workGenres.genreId))
        .where(eq(workGenres.workId, work.id)),
      this.database.db
        .select({
          code: countries.code,
          name: countries.name,
          relationType: workCountries.relationType,
        })
        .from(workCountries)
        .innerJoin(countries, eq(countries.code, workCountries.countryCode))
        .where(eq(workCountries.workId, work.id)),
      this.database.db
        .select({
          id: releaseEvents.id,
          countryCode: releaseEvents.countryCode,
          releaseType: releaseEvents.releaseType,
          releaseDate: releaseEvents.releaseDate,
          datePrecision: releaseEvents.datePrecision,
          notes: releaseEvents.notes,
        })
        .from(releaseEvents)
        .where(eq(releaseEvents.workId, work.id))
        .orderBy(asc(releaseEvents.countryCode), asc(releaseEvents.releaseDate))
        .limit(400),
      this.database.db
        .select({
          countryCode: workWatchOffers.countryCode,
          offerType: workWatchOffers.offerType,
          providerName: watchProviders.name,
          logoPath: watchProviders.logoPath,
          destinationUrl: workWatchOffers.destinationUrl,
        })
        .from(workWatchOffers)
        .innerJoin(
          watchProviders,
          eq(watchProviders.id, workWatchOffers.watchProviderId),
        )
        .where(
          and(
            eq(workWatchOffers.workId, work.id),
            isNull(workWatchOffers.expiresAt),
          ),
        )
        .orderBy(asc(workWatchOffers.countryCode), asc(watchProviders.name))
        .limit(500),
      this.database.db
        .select({
          id: seasons.id,
          tmdbId: seasons.tmdbId,
          seasonNumber: seasons.seasonNumber,
          name: seasons.name,
          overview: seasons.overview,
          airDate: seasons.airDate,
          episodeCount: seasons.episodeCount,
          posterPath: seasons.posterPath,
          persistedEpisodes: sql<number>`(
              select count(*) from ${episodes} e where e.season_id = "seasons"."id"
            )`,
        })
        .from(seasons)
        .where(eq(seasons.workId, work.id))
        .orderBy(asc(seasons.seasonNumber)),
      this.database.db
        .select({
          source: sourceRecords.source,
          externalId: sourceRecords.externalId,
          sourceUrl: sourceRecords.sourceUrl,
          fetchedAt: sourceRecords.fetchedAt,
        })
        .from(sourceRecords)
        .where(
          and(
            eq(sourceRecords.canonicalEntityType, 'work'),
            eq(sourceRecords.canonicalEntityId, work.id),
            isNull(sourceRecords.deletedAt),
          ),
        ),
      this.database.db
        .select({
          value: sourceRatings.ratingValue,
          scale: sourceRatings.ratingScale,
          voteCount: sourceRatings.voteCount,
          measuredAt: sourceRatings.measuredAt,
        })
        .from(sourceRatings)
        .where(eq(sourceRatings.workId, work.id))
        .orderBy(desc(sourceRatings.measuredAt))
        .limit(1),
      this.database.db
        .select({ total: count() })
        .from(releaseEvents)
        .where(eq(releaseEvents.workId, work.id)),
      this.database.db
        .select({ total: count() })
        .from(workWatchOffers)
        .where(
          and(
            eq(workWatchOffers.workId, work.id),
            isNull(workWatchOffers.expiresAt),
          ),
        ),
      this.database.db.execute(sql`
        select ad.season_number as "seasonNumber", ad.date::text as date,
          ad.precision
        from announced_dates ad join works on works.id = ad.work_id
        where works.id = ${work.id} and ad.status = 'APPROVED'
          and ${announcedDateIsNeeded}
        order by ad.date`),
    ]);

    return {
      data: {
        id: work.id,
        slug: work.slug,
        type: work.type,
        seriesKind: work.seriesKind,
        title: work.canonicalTitle,
        originalTitle: work.originalTitle,
        overview: work.overview,
        firstKnownDate: work.firstKnownDate,
        posterPath: work.posterPath,
        backdropPath: work.backdropPath,
        isAdult: work.isAdult,
        languageCode: work.originalLanguageCode,
        productionStatus: work.productionStatus,
        runtimeMinutes: work.runtimeMinutes,
        popularity: numberOrNull(work.popularity),
        createdAt: work.createdAt,
        updatedAt: work.updatedAt,
        announcedDates: announced.rows,
        genres: genreRows,
        countries: countryRows.map((country) => ({
          ...country,
          name: displayCountryName(country.code, country.name),
        })),
        releases,
        releaseCount: Number(releaseCount.total),
        offers,
        offerCount: Number(offerCount.total),
        seasons: seasonRows.map((season) => ({
          ...season,
          persistedEpisodes: Number(season.persistedEpisodes),
        })),
        sources,
        rating: ratings[0]
          ? {
              ...ratings[0],
              value: Number(ratings[0].value),
              scale: Number(ratings[0].scale),
            }
          : null,
      },
    };
  }
}
