import { Injectable, Logger } from '@nestjs/common';
import type { ProviderMediaKind } from '@movie-platform/shared';
import { TmdbClient } from '../providers/tmdb/tmdb.client';
import { TmdbIngestionService } from './tmdb-ingestion.service';

interface SampleInput {
  movies: number;
  tv: number;
  concurrency: number;
}

interface SampleFailure {
  mediaKind: ProviderMediaKind;
  externalId: string;
  error: string;
}

@Injectable()
export class TmdbSampleService {
  private readonly logger = new Logger(TmdbSampleService.name);

  constructor(
    private readonly tmdb: TmdbClient,
    private readonly ingestion: TmdbIngestionService,
  ) {}

  async ingest(input: SampleInput) {
    if (
      !Number.isInteger(input.movies) ||
      !Number.isInteger(input.tv) ||
      input.movies < 0 ||
      input.tv < 0 ||
      !Number.isInteger(input.concurrency) ||
      input.concurrency < 1 ||
      input.concurrency > 20
    ) {
      throw new Error(
        'Sample counts must be non-negative integers and concurrency must be between 1 and 20',
      );
    }
    await this.tmdb.verifyAccess();
    const sampleRunDate = new Date().toISOString().slice(0, 10);
    const candidates = [
      ...(await this.discover('movie', input.movies)),
      ...(await this.discover('tv', input.tv)),
    ];
    const failures: SampleFailure[] = [];
    let succeeded = 0;

    for (let index = 0; index < candidates.length; index += input.concurrency) {
      const batch = candidates.slice(index, index + input.concurrency);
      const results = await Promise.allSettled(
        batch.map(({ mediaKind, externalId }) =>
          this.ingestion.ingestWork({
            mediaKind,
            externalId,
            idempotencyKey: `tmdb:sample:v2:${sampleRunDate}:${mediaKind}:${externalId}`,
          }),
        ),
      );

      results.forEach((result, resultIndex) => {
        const candidate = batch[resultIndex];
        if (result.status === 'fulfilled') {
          succeeded += 1;
          this.logger.log(
            `Imported ${candidate.mediaKind} ${candidate.externalId}`,
          );
          return;
        }
        failures.push({
          ...candidate,
          error:
            result.reason instanceof Error
              ? result.reason.message
              : 'Unknown ingestion error',
        });
      });
    }

    return {
      requested: candidates.length,
      succeeded,
      failed: failures.length,
      failures,
    };
  }

  private async discover(mediaKind: ProviderMediaKind, requested: number) {
    const candidates: Array<{
      mediaKind: ProviderMediaKind;
      externalId: string;
    }> = [];
    const seenExternalIds = new Set<string>();

    for (let page = 1; candidates.length < requested; page += 1) {
      const result = await this.tmdb.discover({
        mediaKind,
        includeAdult: false,
        page,
      });
      for (const externalId of result.externalIds) {
        if (!seenExternalIds.has(externalId)) {
          seenExternalIds.add(externalId);
          candidates.push({ mediaKind, externalId });
        }
      }
      if (page >= result.totalPages || result.externalIds.length === 0) break;
    }

    return candidates.slice(0, requested);
  }
}
