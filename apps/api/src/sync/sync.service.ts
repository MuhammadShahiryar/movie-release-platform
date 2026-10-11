import { Injectable } from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  episodes,
  ingestionJobs,
  isNull,
  max,
  min,
  seasons,
  works,
} from '@movie-platform/db';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class SyncService {
  constructor(private readonly database: DatabaseService) {}

  async status() {
    const publishedWork = and(
      isNull(works.deletedAt),
      eq(works.publicationStatus, 'PUBLISHED'),
    );
    const [
      workCounts,
      jobCounts,
      [dateRange],
      [seasonCount],
      [episodeCount],
      recentJobs,
    ] = await Promise.all([
      this.database.db
        .select({ type: works.type, total: count() })
        .from(works)
        .where(publishedWork)
        .groupBy(works.type),
      this.database.db
        .select({ status: ingestionJobs.status, total: count() })
        .from(ingestionJobs)
        .groupBy(ingestionJobs.status),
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
      this.database.db
        .select({
          id: ingestionJobs.id,
          status: ingestionJobs.status,
          jobType: ingestionJobs.jobType,
          recordsCreated: ingestionJobs.recordsCreated,
          recordsUpdated: ingestionJobs.recordsUpdated,
          warningCount: ingestionJobs.warningCount,
          errorSummary: ingestionJobs.errorSummary,
          startedAt: ingestionJobs.startedAt,
          finishedAt: ingestionJobs.finishedAt,
          metadata: ingestionJobs.metadata,
        })
        .from(ingestionJobs)
        .orderBy(desc(ingestionJobs.createdAt))
        .limit(10),
    ]);

    const countFor = (type: 'MOVIE' | 'SERIES') =>
      Number(workCounts.find((row) => row.type === type)?.total ?? 0);

    return {
      data: {
        catalog: {
          movies: countFor('MOVIE'),
          tv: countFor('SERIES'),
          seasons: Number(seasonCount.total),
          episodes: Number(episodeCount.total),
          earliestDate: dateRange.earliest,
          latestDate: dateRange.latest,
        },
        jobs: Object.fromEntries(
          jobCounts.map((row) => [row.status.toLowerCase(), Number(row.total)]),
        ),
        recentJobs,
        scheduler: {
          mode: 'manual',
          historicalBackfillEnabled: false,
          message:
            'Historical queue execution remains disabled until the vertical slice is accepted.',
        },
      },
    };
  }
}
