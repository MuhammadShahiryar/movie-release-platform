export type ProviderName = "TMDB";
export type ProviderMediaKind = "movie" | "tv";
export type WorkType = "MOVIE" | "SERIES";
export type ReleaseType =
  | "THEATRICAL"
  | "DIGITAL_PURCHASE"
  | "PHYSICAL"
  | "TV_BROADCAST"
  | "FESTIVAL"
  | "OTHER";

export interface ProviderReleaseCandidate {
  countryCode: string;
  releaseType: ReleaseType;
  releaseDate: string | null;
  sourceOccurrenceKey: string;
  note?: string;
}

export interface ProviderAvailabilityCandidate {
  countryCode: string;
  providerExternalId: string;
  providerName: string;
  offerType: "FLATRATE" | "FREE" | "ADS" | "RENT" | "BUY";
  logoPath: string | null;
  destinationUrl: string | null;
}

export interface ProviderGenreCandidate {
  externalId: string;
  name: string;
}

export interface ProviderSeasonCandidate {
  externalId: string;
  seasonNumber: number;
  name: string | null;
  overview: string | null;
  airDate: string | null;
  episodeCount: number | null;
  posterPath: string | null;
}

export interface ProviderWorkCandidate {
  source: ProviderName;
  externalKind: ProviderMediaKind;
  externalId: string;
  workType: WorkType;
  seriesKind: "REGULAR" | "LIMITED" | "OTHER" | null;
  canonicalTitle: string;
  originalTitle: string | null;
  overview: string | null;
  originalLanguageCode: string | null;
  originCountryCodes: string[];
  primaryDate: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  isAdult: boolean;
  productionStatus: string | null;
  runtimeMinutes: number | null;
  popularity: number | null;
  genres: ProviderGenreCandidate[];
  seasons: ProviderSeasonCandidate[];
  sourceRating: {
    value: number;
    scale: number;
    voteCount: number;
  } | null;
  /** False when the provider response omitted its regional release list. */
  hasReleaseData: boolean;
  releaseEvents: ProviderReleaseCandidate[];
  availability: ProviderAvailabilityCandidate[];
  warnings: string[];
  fetchedAt: string;
  payloadHash: string;
  rawPayload: Record<string, unknown>;
}

export interface DiscoverProviderInput {
  mediaKind: ProviderMediaKind;
  region?: string;
  startDate?: string;
  endDate?: string;
  includeAdult?: boolean;
  page?: number;
}

export interface ProviderDiscoverPage {
  externalIds: string[];
  page: number;
  totalPages: number;
  totalResults: number;
}

export interface ProviderAdapter {
  readonly name: ProviderName;
  verifyAccess(): Promise<void>;
  discover(input: DiscoverProviderInput): Promise<ProviderDiscoverPage>;
  fetchWork(
    mediaKind: ProviderMediaKind,
    externalId: string,
  ): Promise<ProviderWorkCandidate>;
}
