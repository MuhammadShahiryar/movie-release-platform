import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkerEnvironment } from '@movie-platform/config';
import type {
  DiscoverProviderInput,
  ProviderAdapter,
  ProviderMediaKind,
} from '@movie-platform/shared';
import { mapTmdbWork } from './tmdb.mapper';
import type { TmdbDiscoverResponse, TmdbWorkDetail } from './tmdb.types';

const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const MAX_ATTEMPTS = 3;

function retryDelayMilliseconds(retryAfter: string | null, attempt: number) {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;

    const retryAt = Date.parse(retryAfter);
    if (!Number.isNaN(retryAt)) return Math.max(0, retryAt - Date.now());
  }

  return Math.min(4_000, 250 * 2 ** (attempt - 1));
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class TmdbHttpError extends Error {
  constructor(
    path: string,
    readonly status: number,
  ) {
    super(`TMDb ${path} returned HTTP ${status}`);
    this.name = 'TmdbHttpError';
  }
}

@Injectable()
export class TmdbClient implements ProviderAdapter {
  readonly name = 'TMDB' as const;

  constructor(
    private readonly config: ConfigService<WorkerEnvironment, true>,
  ) {}

  async verifyAccess() {
    await this.request('/configuration');
  }

  async discover(input: DiscoverProviderInput) {
    const datePrefix =
      input.mediaKind === 'movie' ? 'primary_release_date' : 'air_date';
    const response = await this.request<TmdbDiscoverResponse>(
      `/discover/${input.mediaKind}`,
      {
        ...(input.mediaKind === 'movie' && input.region
          ? { region: input.region }
          : {}),
        ...(input.region ? { watch_region: input.region } : {}),
        ...(input.startDate ? { [`${datePrefix}.gte`]: input.startDate } : {}),
        ...(input.endDate ? { [`${datePrefix}.lte`]: input.endDate } : {}),
        include_adult: String(input.includeAdult ?? true),
        include_null_first_air_dates: 'false',
        sort_by: 'popularity.desc',
        page: String(input.page ?? 1),
      },
    );
    return {
      externalIds: response.results.map((candidate) => String(candidate.id)),
      page: response.page,
      totalPages: response.total_pages,
      totalResults: response.total_results,
    };
  }

  async discoverPage(
    mediaKind: ProviderMediaKind,
    parameters: Record<string, string>,
    page: number,
  ) {
    const response = await this.request<TmdbDiscoverResponse>(
      `/discover/${mediaKind}`,
      { ...parameters, include_adult: 'false', page: String(page) },
    );
    return {
      externalIds: response.results.map((candidate) => String(candidate.id)),
      totalPages: response.total_pages,
    };
  }

  async fetchWork(mediaKind: ProviderMediaKind, externalId: string) {
    if (!/^[1-9]\d*$/.test(externalId)) {
      throw new Error('TMDb external ID must be a positive integer');
    }
    const append =
      mediaKind === 'movie'
        ? 'release_dates,watch/providers,external_ids'
        : 'content_ratings,watch/providers,external_ids';
    const detail = await this.request<TmdbWorkDetail>(
      `/${mediaKind}/${externalId}`,
      { append_to_response: append },
    );
    return mapTmdbWork(mediaKind, detail);
  }

  private async request<T = unknown>(
    path: string,
    parameters: Record<string, string> = {},
  ): Promise<T> {
    const url = new URL(`${TMDB_API_BASE}${path}`);
    for (const [key, value] of Object.entries(parameters)) {
      url.searchParams.set(key, value);
    }

    const bearerToken = this.config.get('TMDB_BEARER_TOKEN', { infer: true });
    const apiKey = this.config.get('TMDB_API_KEY', { infer: true });
    if (!bearerToken && apiKey) url.searchParams.set('api_key', apiKey);
    if (!bearerToken && !apiKey) {
      throw new Error('TMDb credentials are not configured');
    }

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(url, {
          headers: {
            accept: 'application/json',
            ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
          },
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        if (attempt < MAX_ATTEMPTS) {
          await wait(retryDelayMilliseconds(null, attempt));
          continue;
        }
        throw new Error(
          `TMDb ${path} request failed after ${MAX_ATTEMPTS} attempts`,
          { cause: error },
        );
      }

      if (response.ok) {
        try {
          return (await response.json()) as T;
        } catch (error) {
          if (attempt < MAX_ATTEMPTS) {
            await wait(retryDelayMilliseconds(null, attempt));
            continue;
          }
          throw new Error(`TMDb ${path} returned invalid JSON`, {
            cause: error,
          });
        }
      }

      if (
        attempt < MAX_ATTEMPTS &&
        (response.status === 429 || response.status >= 500)
      ) {
        await wait(
          retryDelayMilliseconds(response.headers.get('retry-after'), attempt),
        );
        continue;
      }
      throw new TmdbHttpError(path, response.status);
    }

    throw new Error(`TMDb ${path} failed after retries`);
  }
}
