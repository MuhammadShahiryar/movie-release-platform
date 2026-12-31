import {
  CATALOG_COUNTRIES,
  INDIAN_LANGUAGES,
  type ProviderMediaKind,
} from '@movie-platform/shared';

export interface DiscoverSlice {
  label: string;
  mediaKind: ProviderMediaKind;
  parameters: Record<string, string>;
  pages: number;
}

export interface KnownTitle {
  mediaKind: ProviderMediaKind;
  externalId: string;
  fetchedAt: Date;
  productionStatus: string | null;
  firstKnownDate: string | null;
  isFollowed: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NON_FICTION_TV = ['10763', '10764', '10767']; // news, reality, talk
const SOAP_TV = '10766';

export function dateOffset(now: Date, days: number) {
  return new Date(now.getTime() + days * DAY).toISOString().slice(0, 10);
}

export function buildDiscoverSlices(now: Date): DiscoverSlice[] {
  const today = dateOffset(now, 0);
  const horizon = dateOffset(now, 540);
  const slices: DiscoverSlice[] = [];

  for (const country of CATALOG_COUNTRIES) {
    const variants =
      country.code === 'IN'
        ? INDIAN_LANGUAGES.map((language) => ({
            label: `IN-${language}`,
            filter: {
              with_origin_country: 'IN',
              with_original_language: language,
            } as Record<string, string>,
          }))
        : [
            {
              label: country.code,
              filter: { with_origin_country: country.code } as Record<
                string,
                string
              >,
            },
          ];

    for (const { label, filter } of variants) {
      const tvFilter = {
        ...filter,
        // Indian daily soaps are out of scope; Indian web series are not.
        without_genres: [
          ...NON_FICTION_TV,
          ...(country.code === 'IN' ? [SOAP_TV] : []),
        ].join(','),
      };
      slices.push(
        {
          label: `${label}:movie:upcoming`,
          mediaKind: 'movie',
          pages: 4,
          parameters: {
            ...filter,
            sort_by: 'popularity.desc',
            'primary_release_date.gte': dateOffset(now, -45),
            'primary_release_date.lte': horizon,
          },
        },
        {
          label: `${label}:tv:airing`,
          mediaKind: 'tv',
          pages: 4,
          parameters: {
            ...tvFilter,
            sort_by: 'popularity.desc',
            'air_date.gte': dateOffset(now, -30),
            'air_date.lte': dateOffset(now, 180),
          },
        },
        {
          label: `${label}:tv:premiering`,
          mediaKind: 'tv',
          pages: 2,
          parameters: {
            ...tvFilter,
            sort_by: 'popularity.desc',
            'first_air_date.gte': today,
            'first_air_date.lte': horizon,
          },
        },
        {
          label: `${label}:movie:favourites`,
          mediaKind: 'movie',
          pages: country.favouritePages.movie,
          parameters: {
            ...filter,
            sort_by: 'vote_count.desc',
            'primary_release_date.lte': today,
          },
        },
        {
          label: `${label}:tv:favourites`,
          mediaKind: 'tv',
          pages: country.favouritePages.tv,
          parameters: {
            ...tvFilter,
            sort_by: 'vote_count.desc',
            'first_air_date.lte': today,
          },
        },
      );
    }
  }

  return slices;
}

/**
 * Followed titles and those whose dates can still move are checked daily,
 * finished ones monthly.
 */
export function isDue(title: KnownTitle, now: Date) {
  const age = now.getTime() - title.fetchedAt.getTime();
  const isFinished =
    title.mediaKind === 'movie'
      ? title.productionStatus === 'Canceled' ||
        (title.productionStatus === 'Released' &&
          title.firstKnownDate !== null &&
          title.firstKnownDate < dateOffset(now, -60))
      : title.productionStatus === 'Ended' ||
        title.productionStatus === 'Canceled';
  return age >= (isFinished && !title.isFollowed ? 30 * DAY : 20 * HOUR);
}
