import "server-only";

import { redirect } from "next/navigation";
import type { AnnouncedPeriod } from "./dates";
import { isOwner } from "./owner";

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
  languageCode: string | null;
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
    genres: string[];
    countries: string[];
    languages: string[];
    year?: number;
    sort: string;
    order: string;
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AnnouncedDate extends AnnouncedPeriod {
  seasonNumber: number | null;
}

export interface CatalogDetail extends Omit<
  CatalogItem,
  "countries" | "rating"
> {
  createdAt: string;
  updatedAt: string;
  announcedDates: AnnouncedDate[];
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

export interface ReleaseItem {
  slug: string;
  type: "MOVIE" | "SERIES";
  title: string;
  posterPath: string | null;
  languageCode: string | null;
  seasonNumber: number | null;
  date: string | null;
  precision: AnnouncedPeriod["precision"];
  genres: string[];
  countries: string[];
}

export interface DateNewsItem extends Omit<ReleaseItem, "date" | "precision"> {
  kind: "ADDED" | "DATE_SET" | "DATE_CHANGED" | "DATE_REMOVED";
  previousDate: string | null;
  newDate: string | null;
  detectedAt: string;
}

export interface FacetsResponse {
  data: {
    countries: Array<{ code: string; name: string; total: number }>;
    languages: Array<{ code: string; name: string; total: number }>;
    genres: Array<{ slug: string; name: string; total: number }>;
  };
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
    /** The API's own explanation, for errors the visitor can fix. */
    readonly detail?: string,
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

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      cache: "no-store",
      headers: {
        accept: "application/json",
        ...(process.env.OWNER_API_TOKEN
          ? { authorization: `Bearer ${process.env.OWNER_API_TOKEN}` }
          : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new Error(`Catalog API request failed for ${path}`, {
      cause: error,
    });
  }
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      message?: unknown;
    } | null;
    throw new ApiRequestError(
      response.status,
      path,
      response.url,
      typeof problem?.message === "string" ? problem.message : undefined,
    );
  }
  return response.json() as Promise<T>;
}

type QueryParameters = Record<string, string | undefined>;

function queryString(parameters: QueryParameters) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(parameters)) {
    if (value) search.set(key, value);
  }
  return search.toString();
}

export function getCatalog(parameters: QueryParameters) {
  return request<CatalogResponse>(`/catalog?${queryString(parameters)}`);
}

export function getReleases(parameters: QueryParameters) {
  return request<{ data: ReleaseItem[] }>(
    `/catalog/releases?${queryString(parameters)}`,
  );
}

export function getDateNews(parameters: QueryParameters) {
  return request<{ data: DateNewsItem[] }>(
    `/catalog/date-news?${queryString(parameters)}`,
  );
}

export interface FollowedTitle {
  slug: string;
  type: "MOVIE" | "SERIES";
  title: string;
  posterPath: string | null;
  productionStatus: string | null;
  nextSeasonNumber: number | null;
  nextDate: string | null;
  undatedSeasonNumber: number | null;
  latestSeasonNumber: number | null;
  announced: AnnouncedDate | null;
  suggestions: Array<
    AnnouncedDate & {
      id: string;
      origin: string;
      url: string | null;
      quote: string | null;
    }
  >;
  news: Array<{
    url: string;
    source: string;
    headline: string;
    publishedAt: string;
  }>;
}

/** Null when this deployment does not offer following. */
async function followRequest<T>(path: string): Promise<T | null> {
  if (!(await isOwner())) return null;
  try {
    return await request<T>(path);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

/** Every change to follows goes through here, so none can skip the check. */
async function changeFollows(path: string, method: string, body?: unknown) {
  if (!(await isOwner())) redirect("/following");
  await request(path, method, body);
}

export function getFollows() {
  return followRequest<{ data: FollowedTitle[] }>("/follows");
}

export function getFollowState(slug: string) {
  return followRequest<{ data: { following: boolean } }>(
    `/follows/${encodeURIComponent(slug)}`,
  );
}

export function setFollowing(slug: string, following: boolean) {
  return changeFollows(
    `/follows/${encodeURIComponent(slug)}`,
    following ? "PUT" : "DELETE",
  );
}

export function reviewSuggestion(slug: string, id: string, accept: boolean) {
  return changeFollows(
    `/follows/${encodeURIComponent(slug)}/suggestions/${encodeURIComponent(id)}`,
    accept ? "PUT" : "DELETE",
  );
}

export function setAnnouncedDate(
  slug: string,
  value: Record<"year" | "month" | "day" | "seasonNumber", number | undefined>,
) {
  return changeFollows(
    `/follows/${encodeURIComponent(slug)}/date`,
    "PUT",
    value,
  );
}

export function clearAnnouncedDate(slug: string) {
  return changeFollows(`/follows/${encodeURIComponent(slug)}/date`, "DELETE");
}

export function getFacets() {
  return request<FacetsResponse>("/catalog/facets");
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
