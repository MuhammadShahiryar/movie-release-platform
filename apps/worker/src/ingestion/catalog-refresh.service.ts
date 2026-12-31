import { Injectable, Logger } from '@nestjs/common';
import {
  and,
  eq,
  follows,
  ingestionJobs,
  isNull,
  lt,
  outboxEvents,
  sourceRecords,
  works,
} from '@movie-platform/db';
import type { ProviderMediaKind } from '@movie-platform/shared';
import { DatabaseService } from '../database/database.service';
import { TmdbClient, TmdbHttpError } from '../providers/tmdb/tmdb.client';
import {
  buildDiscoverSlices,
  dateOffset,
  isDue,
  type KnownTitle,
} from './refresh-plan';
import { TmdbIngestionService } from './tmdb-ingestion.service';

interface QueueItem {
  mediaKind: ProviderMediaKind;
  externalId: string;
}

async function forEachConcurrently<T>(
  items: T[],
  concurrency: number,
  task: (item: T) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next];
        next += 1;
        await task(item);
      }
    }),
  );
}

@Injectable()
export class CatalogRefreshService {
  private readonly logger = new Logger(CatalogRefreshService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly tmdb: TmdbClient,
    private readonly ingestion: TmdbIngestionService,
  ) {}

  async refresh(concurrency: number, now = new Date()) {
    await this.tmdb.verifyAccess();
    const discovered = await this.discover(concurrency, now);
    const known = await this.knownTitles();
    const due = this.selectDue(discovered, known, now);
    this.logger.log(
      `Discovered ${discovered.length}, already known ${known.size}, refreshing ${due.length}`,
    );

    const runId = now.toISOString();
    const failures: Array<QueueItem & { error: string }> = [];
    let created = 0;
    let removed = 0;
    let finished = 0;

    await forEachConcurrently(due, concurrency, async (item) => {
      try {
        const result = await this.ingestion.ingestWork({
          ...item,
          idempotencyKey: `tmdb:refresh:${runId}:${item.mediaKind}:${item.externalId}`,
        });
        created += result.recordsCreated;
      } catch (error) {
        if (error instanceof TmdbHttpError && error.status === 404) {
          await this.markRemoved(item, now);
          removed += 1;
        } else {
          failures.push({
            ...item,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
      finished += 1;
      if (finished % 250 === 0) {
        this.logger.log(`Refreshed ${finished} of ${due.length}`);
      }
    });

    await this.pruneHistory(now);
    return {
      discovered: discovered.length,
      refreshed: due.length - failures.length - removed,
      created,
      removed,
      failed: failures.length,
      failures: failures.slice(0, 20),
    };
  }

  private async discover(concurrency: number, now: Date) {
    const found = new Map<string, QueueItem>();
    await forEachConcurrently(
      buildDiscoverSlices(now),
      concurrency,
      async (slice) => {
        for (let page = 1; page <= slice.pages; page += 1) {
          const result = await this.tmdb.discoverPage(
            slice.mediaKind,
            slice.parameters,
            page,
          );
          for (const externalId of result.externalIds) {
            found.set(`${slice.mediaKind}:${externalId}`, {
              mediaKind: slice.mediaKind,
              externalId,
            });
          }
          if (page >= result.totalPages) break;
        }
      },
    );
    return [...found.values()];
  }

  private async knownTitles() {
    const rows = await this.database.db
      .select({
        mediaKind: sourceRecords.externalKind,
        externalId: sourceRecords.externalId,
        fetchedAt: sourceRecords.fetchedAt,
        deletedAt: sourceRecords.deletedAt,
        productionStatus: works.productionStatus,
        firstKnownDate: works.firstKnownDate,
        followedAt: follows.createdAt,
      })
      .from(sourceRecords)
      .innerJoin(works, eq(works.id, sourceRecords.canonicalEntityId))
      .leftJoin(follows, eq(follows.workId, works.id))
      .where(eq(sourceRecords.source, 'TMDB'));
    return new Map(
      rows.map((row) => [
        `${row.mediaKind}:${row.externalId}`,
        {
          ...row,
          mediaKind: row.mediaKind as ProviderMediaKind,
          isFollowed: row.followedAt !== null,
        },
      ]),
    );
  }

  private selectDue(
    discovered: QueueItem[],
    known: Map<string, KnownTitle & { deletedAt: Date | null }>,
    now: Date,
  ): QueueItem[] {
    const fresh = discovered.filter(
      (item) => !known.has(`${item.mediaKind}:${item.externalId}`),
    );
    const stale = [...known.values()]
      .filter((title) => !title.deletedAt && isDue(title, now))
      .map(({ mediaKind, externalId }) => ({ mediaKind, externalId }));
    return [...fresh, ...stale];
  }

  private async markRemoved(item: QueueItem, now: Date) {
    const [source] = await this.database.db
      .update(sourceRecords)
      .set({ deletedAt: now })
      .where(
        and(
          eq(sourceRecords.source, 'TMDB'),
          eq(sourceRecords.externalKind, item.mediaKind),
          eq(sourceRecords.externalId, item.externalId),
        ),
      )
      .returning({ workId: sourceRecords.canonicalEntityId });
    if (source?.workId) {
      await this.database.db
        .update(works)
        .set({ publicationStatus: 'UNPUBLISHED', updatedAt: now })
        .where(eq(works.id, source.workId));
    }
  }

  private async pruneHistory(now: Date) {
    const cutoff = new Date(`${dateOffset(now, -14)}T00:00:00Z`);
    await this.database.db
      .delete(ingestionJobs)
      .where(lt(ingestionJobs.createdAt, cutoff));
    await this.database.db
      .delete(outboxEvents)
      .where(
        and(
          isNull(outboxEvents.publishedAt),
          lt(outboxEvents.occurredAt, cutoff),
        ),
      );
  }
}
