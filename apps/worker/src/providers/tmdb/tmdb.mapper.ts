import { createHash } from 'node:crypto';
import type {
  ProviderAvailabilityCandidate,
  ProviderMediaKind,
  ProviderReleaseCandidate,
  ProviderWorkCandidate,
  ReleaseType,
} from '@movie-platform/shared';
import type {
  TmdbReleaseDate,
  TmdbWatchProvider,
  TmdbWorkDetail,
} from './tmdb.types';

const movieReleaseType: Partial<Record<number, ReleaseType>> = {
  // TMDb calls type 1 "Premiere" but does not specify whether the event is a
  // festival or theatrical premiere. Preserve it without inventing semantics.
  1: 'OTHER',
  2: 'THEATRICAL',
  3: 'THEATRICAL',
  4: 'DIGITAL_PURCHASE',
  5: 'PHYSICAL',
  6: 'TV_BROADCAST',
};

const offerGroups = [
  ['flatrate', 'FLATRATE'],
  ['free', 'FREE'],
  ['ads', 'ADS'],
  ['rent', 'RENT'],
  ['buy', 'BUY'],
] as const;

function safeTmdbUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      Boolean(url.username || url.password) ||
      (url.port !== '' && url.port !== '443') ||
      (url.hostname !== 'www.themoviedb.org' &&
        url.hostname !== 'themoviedb.org')
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function mapRelease(
  countryCode: string,
  release: TmdbReleaseDate,
  index: number,
): ProviderReleaseCandidate | null {
  const releaseType = movieReleaseType[release.type];
  if (!releaseType) return null;

  return {
    countryCode,
    releaseType,
    releaseDate: release.release_date?.slice(0, 10) ?? null,
    sourceOccurrenceKey: [
      countryCode,
      release.type,
      release.release_date ?? 'unknown',
      index,
    ].join(':'),
    note: release.note || undefined,
  };
}

function mapAvailability(
  detail: TmdbWorkDetail,
): ProviderAvailabilityCandidate[] {
  const results: ProviderAvailabilityCandidate[] = [];

  for (const [countryCode, region] of Object.entries(
    detail['watch/providers']?.results ?? {},
  )) {
    for (const [group, offerType] of offerGroups) {
      for (const provider of (region[group] ?? []) as TmdbWatchProvider[]) {
        results.push({
          countryCode,
          providerExternalId: String(provider.provider_id),
          providerName: provider.provider_name,
          offerType,
          logoPath: provider.logo_path ?? null,
          destinationUrl: safeTmdbUrl(region.link),
        });
      }
    }
  }

  return results;
}

function stableHash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function mapTmdbWork(
  mediaKind: ProviderMediaKind,
  detail: TmdbWorkDetail,
  fetchedAt = new Date().toISOString(),
): ProviderWorkCandidate {
  const isMovie = mediaKind === 'movie';
  const canonicalTitle = isMovie ? detail.title : detail.name;
  if (!canonicalTitle) {
    throw new Error(`TMDb ${mediaKind} ${detail.id} has no canonical title`);
  }

  const warnings: string[] = [];
  if (!detail.overview) warnings.push('missing-overview');
  if (!detail.poster_path) warnings.push('missing-poster');
  if (!isMovie) warnings.push('country-specific-tv-air-date-unavailable');

  const hasReleaseData = isMovie && Boolean(detail.release_dates);
  if (isMovie && !hasReleaseData) warnings.push('missing-release-dates');

  const releaseEvents = isMovie
    ? (detail.release_dates?.results ?? []).flatMap((region) =>
        region.release_dates.flatMap((release, index) => {
          const mapped = mapRelease(region.iso_3166_1, release, index);
          return mapped ? [mapped] : [];
        }),
      )
    : [];

  const voteAverage = detail.vote_average ?? 0;
  const voteCount = detail.vote_count ?? 0;
  const seriesKind = isMovie
    ? null
    : detail.type === 'Miniseries'
      ? 'LIMITED'
      : detail.type
        ? 'REGULAR'
        : 'OTHER';
  const runtimeMinutes = isMovie
    ? detail.runtime && detail.runtime > 0
      ? detail.runtime
      : null
    : (detail.episode_run_time?.find((runtime) => runtime > 0) ?? null);
  const popularity =
    detail.popularity !== undefined && detail.popularity >= 0
      ? detail.popularity
      : null;
  if (detail.popularity !== undefined && detail.popularity < 0) {
    warnings.push('invalid-popularity');
  }

  return {
    source: 'TMDB',
    externalKind: mediaKind,
    externalId: String(detail.id),
    workType: isMovie ? 'MOVIE' : 'SERIES',
    seriesKind,
    canonicalTitle,
    originalTitle:
      (isMovie ? detail.original_title : detail.original_name) ?? null,
    overview: detail.overview ?? null,
    originalLanguageCode: detail.original_language ?? null,
    originCountryCodes: isMovie
      ? (detail.production_countries?.map((country) => country.iso_3166_1) ??
        [])
      : (detail.origin_country ?? []),
    primaryDate: isMovie
      ? (detail.release_date ?? null)
      : (detail.first_air_date ?? null),
    posterPath: detail.poster_path ?? null,
    backdropPath: detail.backdrop_path ?? null,
    isAdult: detail.adult ?? false,
    productionStatus: detail.status ?? null,
    runtimeMinutes,
    popularity,
    genres: (detail.genres ?? [])
      .filter((genre) => genre.name.trim())
      .map((genre) => ({
        externalId: String(genre.id),
        name: genre.name.trim(),
      })),
    seasons: isMovie
      ? []
      : (detail.seasons ?? []).map((season) => ({
          externalId: String(season.id),
          seasonNumber: season.season_number,
          name: season.name ?? null,
          overview: season.overview ?? null,
          airDate: season.air_date ?? null,
          episodeCount: season.episode_count ?? null,
          posterPath: season.poster_path ?? null,
        })),
    sourceRating:
      voteCount > 0 ? { value: voteAverage, scale: 10, voteCount } : null,
    hasReleaseData,
    releaseEvents,
    availability: mapAvailability(detail),
    warnings,
    fetchedAt,
    payloadHash: stableHash(detail),
    rawPayload: detail as unknown as Record<string, unknown>,
  };
}
