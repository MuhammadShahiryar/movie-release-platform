import "server-only";

export interface CatalogItem {
  id: string;
  slug: string;
  type: "MOVIE" | "SERIES";
  seriesKind: string | null;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  firstKnownDate: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  isAdult: boolean;
  productionStatus: string | null;
  runtimeMinutes: number | null;
  popularity: number | null;
  rating: number | null;
  voteCount: number | null;
  genres: Array<{ slug: string; name: string }>;
  countries: Array<{ code: string; name: string }>;
}

export interface CatalogResponse {
  data: CatalogItem[];
  meta: {
    type: string;
    q?: string;
    genre?: string;
    country?: string;
    year?: number;
    sort: string;
    order: string;
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CatalogDetail extends Omit<
  CatalogItem,
  "countries" | "rating"
> {
  createdAt: string;
  updatedAt: string;
  releases: Array<{
    id: string;
    countryCode: string | null;
    releaseType: string;
    releaseDate: string | null;
    datePrecision: string;
    notes: string | null;
  }>;
  releaseCount: number;
  offers: Array<{
    countryCode: string;
    offerType: string;
    providerName: string;
    logoPath: string | null;
    destinationUrl: string | null;
  }>;
  offerCount: number;
  seasons: Array<{
    id: string;
    seasonNumber: number;
    name: string | null;
    overview: string | null;
    airDate: string | null;
    episodeCount: number | null;
    posterPath: string | null;
    persistedEpisodes: number;
  }>;
  sources: Array<{
    source: string;
    externalId: string;
    sourceUrl: string | null;
    fetchedAt: string;
  }>;
  rating: {
    value: number;
    scale: number;
    voteCount: number | null;
    measuredAt: string;
  } | null;
  countries: Array<{
    code: string;
    name: string;
    relationType: string;
  }>;
}

export interface SyncStatusResponse {
  data: {
    catalog: {
      movies: number;
      tv: number;
      seasons: number;
      episodes: number;
      earliestDate: string | null;
      latestDate: string | null;
    };
    jobs: Record<string, number>;
    recentJobs: Array<{
      id: string;
      status: string;
      jobType: string;
      recordsCreated: number;
      recordsUpdated: number;
      warningCount: number;
      errorSummary: string | null;
      startedAt: string | null;
      finishedAt: string | null;
      metadata: Record<string, unknown>;
    }>;
    scheduler: {
      mode: string;
      historicalBackfillEnabled: boolean;
      message: string;
    };
  };
}

export interface CatalogStatsResponse {
  data: SyncStatusResponse["data"]["catalog"];
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    readonly requestUrl?: string,
  ) {
    super(
      `Catalog API returned ${status} for ${requestUrl ? new URL(requestUrl).pathname : path}`,
    );
    this.name = "ApiRequestError";
  }
}

function apiBaseUrl() {
  const explicitBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const configuredOrigin =
    process.env.API_ORIGIN?.trim() || "http://localhost:4000";
  const url = new URL(explicitBase || configuredOrigin);

  if (!/^https?:$/.test(url.protocol)) {
    throw new Error("Catalog API URL must use HTTP or HTTPS");
  }
  url.search = "";
  url.hash = "";
  const normalizedPathname = url.pathname.replace(/\/+$/, "");
  url.pathname =
    !explicitBase && !normalizedPathname.endsWith("/api")
      ? `${normalizedPathname}/api`
      : normalizedPathname || "/";
  return url.toString().replace(/\/$/, "");
}

async function request<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new Error(`Catalog API request failed for ${path}`, {
      cause: error,
    });
  }
  if (!response.ok) {
    throw new ApiRequestError(response.status, path, response.url);
  }
  return response.json() as Promise<T>;
}

export function getCatalog(parameters: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(parameters)) {
    if (value) search.set(key, value);
  }
  return request<CatalogResponse>(`/catalog?${search.toString()}`);
}

export function getCatalogDetail(slug: string) {
  return request<{ data: CatalogDetail }>(
    `/catalog/${encodeURIComponent(slug)}`,
  );
}

export function getCatalogStats() {
  return request<CatalogStatsResponse>("/catalog/stats");
}

export function getSyncStatus() {
  return request<SyncStatusResponse>("/sync/status");
}

type TmdbImageSize = "w500" | "w780" | "original";

export function imageUrl(path: string | null, size: TmdbImageSize = "w500") {
  if (!path || !/^\/[A-Za-z0-9._/-]+$/.test(path)) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}
