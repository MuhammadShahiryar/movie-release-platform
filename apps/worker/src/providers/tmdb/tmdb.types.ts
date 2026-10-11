export interface TmdbDiscoverResponse {
  page: number;
  results: Array<{ id: number }>;
  total_pages: number;
  total_results: number;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbSeasonSummary {
  id: number;
  season_number: number;
  name?: string | null;
  overview?: string | null;
  air_date?: string | null;
  episode_count?: number | null;
  poster_path?: string | null;
}

export interface TmdbReleaseDate {
  certification?: string;
  iso_639_1?: string;
  note?: string;
  release_date?: string;
  type: number;
}

export interface TmdbWatchProvider {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
}

export interface TmdbWatchRegion {
  link?: string;
  flatrate?: TmdbWatchProvider[];
  free?: TmdbWatchProvider[];
  ads?: TmdbWatchProvider[];
  rent?: TmdbWatchProvider[];
  buy?: TmdbWatchProvider[];
}

export interface TmdbWorkDetail {
  id: number;
  adult?: boolean;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  overview?: string | null;
  original_language?: string | null;
  origin_country?: string[];
  production_countries?: Array<{ iso_3166_1: string }>;
  release_date?: string | null;
  first_air_date?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  status?: string | null;
  runtime?: number | null;
  episode_run_time?: number[];
  type?: string | null;
  genres?: TmdbGenre[];
  seasons?: TmdbSeasonSummary[];
  release_dates?: {
    results: Array<{
      iso_3166_1: string;
      release_dates: TmdbReleaseDate[];
    }>;
  };
  'watch/providers'?: {
    results: Record<string, TmdbWatchRegion>;
  };
}
