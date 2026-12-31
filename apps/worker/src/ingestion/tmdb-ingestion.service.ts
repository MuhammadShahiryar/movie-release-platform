import { Injectable } from '@nestjs/common';
import {
  and,
  eq,
  inArray,
  fieldProvenance,
  genres,
  ingestionJobs,
  languages,
  manualOverrides,
  outboxEvents,
  releaseEvents,
  seasons,
  sourcePayloads,
  sourceRatings,
  sourceRecords,
  watchProviders,
  workCountries,
  workGenres,
  works,
  workWatchOffers,
  countries,
  dateChanges,
  notInArray,
} from '@movie-platform/db';
import {
  WATCH_REGIONS,
  type ProviderMediaKind,
  type ProviderWorkCandidate,
} from '@movie-platform/shared';
import { DatabaseService } from '../database/database.service';
import { TmdbClient } from '../providers/tmdb/tmdb.client';
import {
  type DateChange,
  diffPrimaryDate,
  diffReleaseDates,
  diffSeasonDates,
} from './date-changes';

export interface IngestTmdbWorkInput {
  mediaKind: ProviderMediaKind;
  externalId: string;
  idempotencyKey: string;
}

export interface IngestTmdbWorkResult {
  jobId: string;
  status:
    | 'PENDING'
    | 'RUNNING'
    | 'SUCCEEDED'
    | 'FAILED'
    | 'DEAD_LETTER'
    | 'CANCELLED';
  replayed: boolean;
  workId: string | null;
  recordsCreated: number;
  recordsUpdated: number;
}

interface PersistResult {
  workId: string;
  created: boolean;
  updated: boolean;
}

const workProvenanceFields = [
  'seriesKind',
  'canonicalTitle',
  'originalTitle',
  'overview',
  'originalLanguageCode',
  'firstKnownDate',
  'posterPath',
  'backdropPath',
  'isAdult',
  'productionStatus',
  'runtimeMinutes',
  'popularity',
] as const;

const regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
const languageDisplayNames = new Intl.DisplayNames(['en'], {
  type: 'language',
});
const retryableDatabaseCodes = new Set(['40001', '40P01', '55P03']);

function normalizedDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? value
    : null;
}

function countryName(code: string) {
  try {
    return regionDisplayNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function languageName(code: string) {
  try {
    return languageDisplayNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function hasRetryableDatabaseCode(
  error: unknown,
  seen = new Set<unknown>(),
): boolean {
  if (!error || typeof error !== 'object' || seen.has(error)) return false;
  seen.add(error);

  const candidate = error as {
    code?: unknown;
    cause?: unknown;
    errors?: unknown;
  };
  if (
    typeof candidate.code === 'string' &&
    retryableDatabaseCodes.has(candidate.code)
  ) {
    return true;
  }
  if (hasRetryableDatabaseCode(candidate.cause, seen)) return true;
  return (
    Array.isArray(candidate.errors) &&
    candidate.errors.some((nested) => hasRetryableDatabaseCode(nested, seen))
  );
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function normalizedSlug(value: string, fallback: string) {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  );
}

export function buildTmdbWorkSlug(candidate: ProviderWorkCandidate) {
  const title = candidate.canonicalTitle
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const year = normalizedDate(candidate.primaryDate)?.slice(0, 4);
  return [
    title || 'work',
    year,
    'tmdb',
    candidate.externalKind,
    candidate.externalId,
  ]
    .filter(Boolean)
    .join('-');
}

function resultFromJob(
  job: typeof ingestionJobs.$inferSelect,
  replayed: boolean,
): IngestTmdbWorkResult {
  const workId =
    typeof job.metadata.workId === 'string' ? job.metadata.workId : null;
  return {
    jobId: job.id,
    status: job.status,
    replayed,
    workId,
    recordsCreated: job.recordsCreated,
    recordsUpdated: job.recordsUpdated,
  };
}

@Injectable()
export class TmdbIngestionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly tmdb: TmdbClient,
  ) {}

  async ingestWork(input: IngestTmdbWorkInput): Promise<IngestTmdbWorkResult> {
    const idempotencyKey = input.idempotencyKey.trim();
    if (!idempotencyKey) throw new Error('An idempotency key is required');
    if (idempotencyKey.length > 200) {
      throw new Error('The idempotency key must not exceed 200 characters');
    }
    if (input.mediaKind !== 'movie' && input.mediaKind !== 'tv') {
      throw new Error('TMDb media kind must be movie or tv');
    }
    const externalId = Number(input.externalId);
    if (
      !/^[1-9]\d*$/.test(input.externalId) ||
      !Number.isSafeInteger(externalId) ||
      externalId < 1 ||
      externalId > 2_147_483_647
    ) {
      throw new Error('TMDb external ID must be a positive 32-bit integer');
    }

    const [createdJob] = await this.database.db
      .insert(ingestionJobs)
      .values({
        provider: 'TMDB',
        jobType: 'INGEST_WORK',
        idempotencyKey,
        metadata: {
          mediaKind: input.mediaKind,
          externalId: input.externalId,
        },
      })
      .onConflictDoNothing({ target: ingestionJobs.idempotencyKey })
      .returning();

    let activeJob = createdJob;

    if (!activeJob) {
      const [existingJob] = await this.database.db
        .select()
        .from(ingestionJobs)
        .where(eq(ingestionJobs.idempotencyKey, idempotencyKey))
        .limit(1);
      if (!existingJob) {
        throw new Error('Idempotent ingestion job could not be resolved');
      }

      if (
        existingJob.status !== 'FAILED' &&
        existingJob.status !== 'DEAD_LETTER'
      ) {
        return resultFromJob(existingJob, true);
      }

      const retryStartedAt = new Date();
      const [claimedJob] = await this.database.db
        .update(ingestionJobs)
        .set({
          status: 'RUNNING',
          startedAt: retryStartedAt,
          finishedAt: null,
          heartbeatAt: retryStartedAt,
          attemptCount: existingJob.attemptCount + 1,
          errorCode: null,
          errorSummary: null,
          updatedAt: retryStartedAt,
        })
        .where(
          and(
            eq(ingestionJobs.id, existingJob.id),
            eq(ingestionJobs.status, existingJob.status),
          ),
        )
        .returning();

      if (!claimedJob) {
        const [concurrentJob] = await this.database.db
          .select()
          .from(ingestionJobs)
          .where(eq(ingestionJobs.id, existingJob.id))
          .limit(1);
        if (!concurrentJob) {
          throw new Error('Concurrent ingestion retry could not be resolved');
        }
        return resultFromJob(concurrentJob, true);
      }
      activeJob = claimedJob;
    } else {
      const startedAt = new Date();
      const [startedJob] = await this.database.db
        .update(ingestionJobs)
        .set({
          status: 'RUNNING',
          startedAt,
          heartbeatAt: startedAt,
          attemptCount: 1,
          updatedAt: startedAt,
        })
        .where(eq(ingestionJobs.id, activeJob.id))
        .returning();
      if (!startedJob) {
        throw new Error('New ingestion job could not be started');
      }
      activeJob = startedJob;
    }

    try {
      const candidate = await this.tmdb.fetchWork(
        input.mediaKind,
        input.externalId,
      );
      const persisted = await this.persistCandidateWithRetry(
        candidate,
        idempotencyKey,
      );
      const finishedAt = new Date();
      const [finishedJob] = await this.database.db
        .update(ingestionJobs)
        .set({
          status: 'SUCCEEDED',
          finishedAt,
          heartbeatAt: finishedAt,
          recordsFound: 1,
          recordsCreated: persisted.created ? 1 : 0,
          recordsUpdated: persisted.updated ? 1 : 0,
          warningCount: candidate.warnings.length,
          metadata: {
            mediaKind: input.mediaKind,
            externalId: input.externalId,
            workId: persisted.workId,
            warnings: candidate.warnings,
          },
          updatedAt: finishedAt,
        })
        .where(eq(ingestionJobs.id, activeJob.id))
        .returning();
      return resultFromJob(finishedJob, false);
    } catch (error) {
      const finishedAt = new Date();
      const summary =
        error instanceof Error ? error.message.slice(0, 500) : 'Unknown error';
      await this.database.db
        .update(ingestionJobs)
        .set({
          status: 'FAILED',
          finishedAt,
          heartbeatAt: finishedAt,
          errorCode: 'INGEST_WORK_FAILED',
          errorSummary: summary,
          updatedAt: finishedAt,
        })
        .where(eq(ingestionJobs.id, activeJob.id));
      throw error;
    }
  }

  private async persistCandidateWithRetry(
    candidate: ProviderWorkCandidate,
    idempotencyKey: string,
  ) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        return await this.persistCandidate(candidate, idempotencyKey);
      } catch (error) {
        if (attempt === 3 || !hasRetryableDatabaseCode(error)) throw error;
        await wait(50 * 2 ** (attempt - 1));
      }
    }

    throw new Error('Candidate persistence exhausted its retry budget');
  }

  private async persistCandidate(
    candidate: ProviderWorkCandidate,
    idempotencyKey: string,
  ): Promise<PersistResult> {
    const fetchedAt = new Date(candidate.fetchedAt);
    if (Number.isNaN(fetchedAt.getTime())) {
      throw new Error('Provider returned an invalid fetchedAt timestamp');
    }

    return this.database.db.transaction(async (transaction) => {
      const countryCodes = [
        ...candidate.originCountryCodes,
        ...candidate.releaseEvents.map((event) => event.countryCode),
        ...candidate.availability.map((offer) => offer.countryCode),
      ]
        .map((code) => code.toUpperCase())
        .filter(
          (code, index, values) =>
            /^[A-Z]{2}$/.test(code) && values.indexOf(code) === index,
        );

      // Shared lookup rows are inserted once and never rewritten, so parallel
      // imports do not wait on or deadlock each other.
      if (countryCodes.length) {
        await transaction
          .insert(countries)
          .values(
            [...countryCodes].sort().map((code) => ({
              code,
              name: countryName(code),
              isEnabled: false,
            })),
          )
          .onConflictDoNothing();
      }

      const languageCode = candidate.originalLanguageCode?.toLowerCase();
      if (languageCode && /^[a-z]{2,3}(-[a-z0-9]+)*$/.test(languageCode)) {
        const name = languageName(languageCode);
        await transaction
          .insert(languages)
          .values({ code: languageCode, name, isEnabled: false })
          .onConflictDoNothing();
      }

      const [existingSource] = await transaction
        .select()
        .from(sourceRecords)
        .where(
          and(
            eq(sourceRecords.source, 'TMDB'),
            eq(sourceRecords.externalKind, candidate.externalKind),
            eq(sourceRecords.externalId, candidate.externalId),
          ),
        )
        .limit(1);

      const [existingWork] = existingSource?.canonicalEntityId
        ? await transaction
            .select()
            .from(works)
            .where(eq(works.id, existingSource.canonicalEntityId))
            .limit(1)
        : [];

      let workId: string;
      let created = false;
      const protectedFields = new Set<string>();

      if (existingWork) {
        workId = existingWork.id;
        const overrides = await transaction
          .select({ fieldName: manualOverrides.fieldName })
          .from(manualOverrides)
          .where(
            and(
              eq(manualOverrides.entityType, 'work'),
              eq(manualOverrides.entityId, workId),
              eq(manualOverrides.status, 'APPROVED'),
            ),
          );
        overrides.forEach((override) =>
          protectedFields.add(override.fieldName),
        );

        const updates: Partial<typeof works.$inferInsert> = {
          updatedAt: fetchedAt,
        };
        if (!protectedFields.has('seriesKind')) {
          updates.seriesKind = candidate.seriesKind;
        }
        if (!protectedFields.has('canonicalTitle')) {
          updates.canonicalTitle = candidate.canonicalTitle;
        }
        if (!protectedFields.has('originalTitle')) {
          updates.originalTitle = candidate.originalTitle;
        }
        if (!protectedFields.has('overview'))
          updates.overview = candidate.overview;
        if (!protectedFields.has('originalLanguageCode')) {
          updates.originalLanguageCode = languageCode ?? null;
        }
        if (!protectedFields.has('firstKnownDate')) {
          updates.firstKnownDate = normalizedDate(candidate.primaryDate);
        }
        if (!protectedFields.has('posterPath')) {
          updates.posterPath = candidate.posterPath;
        }
        if (!protectedFields.has('backdropPath')) {
          updates.backdropPath = candidate.backdropPath;
        }
        if (!protectedFields.has('isAdult')) {
          updates.isAdult = candidate.isAdult;
        }
        if (!protectedFields.has('productionStatus')) {
          updates.productionStatus = candidate.productionStatus;
        }
        if (!protectedFields.has('runtimeMinutes')) {
          updates.runtimeMinutes = candidate.runtimeMinutes;
        }
        if (!protectedFields.has('popularity')) {
          updates.popularity =
            candidate.popularity === null ? null : String(candidate.popularity);
        }
        await transaction
          .update(works)
          .set(updates)
          .where(eq(works.id, workId));
      } else {
        const [work] = await transaction
          .insert(works)
          .values({
            type: candidate.workType,
            seriesKind: candidate.seriesKind,
            canonicalTitle: candidate.canonicalTitle,
            originalTitle: candidate.originalTitle,
            slug: buildTmdbWorkSlug(candidate),
            overview: candidate.overview,
            originalLanguageCode: languageCode ?? null,
            firstKnownDate: normalizedDate(candidate.primaryDate),
            posterPath: candidate.posterPath,
            backdropPath: candidate.backdropPath,
            isAdult: candidate.isAdult,
            productionStatus: candidate.productionStatus,
            runtimeMinutes: candidate.runtimeMinutes,
            popularity:
              candidate.popularity === null
                ? null
                : String(candidate.popularity),
            publicationStatus: 'PUBLISHED',
            publishedAt: fetchedAt,
            createdAt: fetchedAt,
            updatedAt: fetchedAt,
          })
          .returning({ id: works.id });
        workId = work.id;
        created = true;
      }

      const payloadChanged =
        existingSource?.payloadHash !== candidate.payloadHash;
      const [sourceRecord] = await transaction
        .insert(sourceRecords)
        .values({
          source: 'TMDB',
          externalKind: candidate.externalKind,
          externalId: candidate.externalId,
          canonicalEntityType: 'work',
          canonicalEntityId: workId,
          sourceUrl: `https://www.themoviedb.org/${candidate.externalKind}/${candidate.externalId}`,
          payloadHash: candidate.payloadHash,
          fetchedAt,
        })
        .onConflictDoUpdate({
          target: [
            sourceRecords.source,
            sourceRecords.externalKind,
            sourceRecords.externalId,
          ],
          set: {
            canonicalEntityType: 'work',
            canonicalEntityId: workId,
            sourceUrl: `https://www.themoviedb.org/${candidate.externalKind}/${candidate.externalId}`,
            payloadHash: candidate.payloadHash,
            fetchedAt,
            deletedAt: null,
          },
        })
        .returning();

      if (payloadChanged) {
        // Only the latest copy is useful; popularity alone changes it daily.
        await transaction
          .delete(sourcePayloads)
          .where(eq(sourcePayloads.sourceRecordId, sourceRecord.id));
        await transaction.insert(sourcePayloads).values({
          sourceRecordId: sourceRecord.id,
          payload: candidate.rawPayload,
          payloadHash: candidate.payloadHash,
          fetchedAt,
        });
      }

      const provenanceFields = workProvenanceFields.filter(
        (fieldName) => !protectedFields.has(fieldName),
      );
      if (provenanceFields.length) {
        await transaction
          .insert(fieldProvenance)
          .values(
            provenanceFields.map((fieldName) => ({
              entityType: 'work',
              entityId: workId,
              fieldName,
              sourceRecordId: sourceRecord.id,
              selectedAt: fetchedAt,
            })),
          )
          .onConflictDoUpdate({
            target: [
              fieldProvenance.entityType,
              fieldProvenance.entityId,
              fieldProvenance.fieldName,
            ],
            set: {
              sourceRecordId: sourceRecord.id,
              overrideId: null,
              selectedAt: fetchedAt,
            },
          });
      }

      for (const code of candidate.originCountryCodes) {
        const normalizedCode = code.toUpperCase();
        if (!countryCodes.includes(normalizedCode)) continue;
        await transaction
          .insert(workCountries)
          .values({
            workId,
            countryCode: normalizedCode,
            relationType: 'PRODUCTION',
          })
          .onConflictDoNothing();
      }

      await transaction.delete(workGenres).where(eq(workGenres.workId, workId));
      for (const candidateGenre of candidate.genres) {
        const slug = normalizedSlug(
          candidateGenre.name,
          `tmdb-genre-${candidateGenre.externalId}`,
        );
        await transaction
          .insert(genres)
          .values({ slug, name: candidateGenre.name })
          .onConflictDoNothing();
        const [genre] = await transaction
          .select({ id: genres.id })
          .from(genres)
          .where(eq(genres.slug, slug));
        await transaction
          .insert(workGenres)
          .values({ workId, genreId: genre.id })
          .onConflictDoNothing();
      }

      const detectedChanges: DateChange[] = [];
      if (
        existingWork?.type === 'MOVIE' &&
        !protectedFields.has('firstKnownDate')
      ) {
        detectedChanges.push(
          ...diffPrimaryDate(
            existingWork.firstKnownDate,
            normalizedDate(candidate.primaryDate),
          ),
        );
      }

      if (existingWork && candidate.seasons.length) {
        const previousSeasons = await transaction
          .select({
            seasonNumber: seasons.seasonNumber,
            airDate: seasons.airDate,
          })
          .from(seasons)
          .where(eq(seasons.workId, workId));
        detectedChanges.push(
          ...diffSeasonDates(
            previousSeasons,
            candidate.seasons.map((season) => ({
              seasonNumber: season.seasonNumber,
              airDate: normalizedDate(season.airDate),
            })),
          ),
        );
        await transaction.delete(seasons).where(
          and(
            eq(seasons.workId, workId),
            notInArray(
              seasons.seasonNumber,
              candidate.seasons.map((season) => season.seasonNumber),
            ),
          ),
        );
        // Provider IDs can move between season numbers. Clear them first so the
        // unique index does not reject the upserts below.
        await transaction
          .update(seasons)
          .set({ tmdbId: null })
          .where(eq(seasons.workId, workId));
      }

      for (const season of candidate.seasons) {
        await transaction
          .insert(seasons)
          .values({
            tmdbId: season.externalId,
            workId,
            seasonNumber: season.seasonNumber,
            name: season.name,
            overview: season.overview,
            airDate: normalizedDate(season.airDate),
            episodeCount: season.episodeCount,
            posterPath: season.posterPath,
            updatedAt: fetchedAt,
          })
          .onConflictDoUpdate({
            target: [seasons.workId, seasons.seasonNumber],
            set: {
              tmdbId: season.externalId,
              name: season.name,
              overview: season.overview,
              airDate: normalizedDate(season.airDate),
              episodeCount: season.episodeCount,
              posterPath: season.posterPath,
              updatedAt: fetchedAt,
            },
          });
      }

      if (existingWork && candidate.hasReleaseData) {
        const previousReleases = await transaction
          .select({
            countryCode: releaseEvents.countryCode,
            releaseType: releaseEvents.releaseType,
            releaseDate: releaseEvents.releaseDate,
          })
          .from(releaseEvents)
          .where(eq(releaseEvents.sourceRecordId, sourceRecord.id));
        detectedChanges.push(
          ...diffReleaseDates(
            previousReleases,
            candidate.releaseEvents
              .map((event) => ({
                countryCode: event.countryCode.toUpperCase(),
                releaseType: event.releaseType,
                releaseDate: normalizedDate(event.releaseDate),
              }))
              .filter((event) => countryCodes.includes(event.countryCode)),
          ),
        );
        // The provider sends the complete list, so anything it no longer lists
        // is an outdated date rather than an additional release.
        await transaction
          .delete(releaseEvents)
          .where(eq(releaseEvents.sourceRecordId, sourceRecord.id));
      }

      if (candidate.releaseEvents.length) {
        const rows = candidate.releaseEvents
          .map((event) => {
            const releaseDate = normalizedDate(event.releaseDate);
            return {
              workId,
              countryCode: event.countryCode.toUpperCase(),
              releaseType: event.releaseType,
              releaseDate,
              datePrecision: releaseDate ? ('DAY' as const) : ('TBA' as const),
              sourceRecordId: sourceRecord.id,
              sourceOccurrenceKey: event.sourceOccurrenceKey,
              notes: event.note,
              updatedAt: fetchedAt,
            };
          })
          .filter((row) => countryCodes.includes(row.countryCode));
        if (rows.length) await transaction.insert(releaseEvents).values(rows);
      }

      await transaction
        .delete(workWatchOffers)
        .where(eq(workWatchOffers.sourceRecordId, sourceRecord.id));

      const offers = [
        ...new Map(
          candidate.availability
            .filter((offer) => WATCH_REGIONS.includes(offer.countryCode))
            .map((offer) => [
              `${offer.countryCode}:${offer.providerExternalId}:${offer.offerType}`,
              offer,
            ]),
        ).values(),
      ];
      if (offers.length) {
        const providerIds = [
          ...new Set(offers.map((offer) => offer.providerExternalId)),
        ].sort();
        await transaction
          .insert(watchProviders)
          .values(
            providerIds.map((externalId) => {
              const offer = offers.find(
                (item) => item.providerExternalId === externalId,
              )!;
              return {
                source: 'TMDB' as const,
                externalId,
                name: offer.providerName,
                logoPath: offer.logoPath,
              };
            }),
          )
          .onConflictDoNothing();
        const providers = await transaction
          .select({
            id: watchProviders.id,
            externalId: watchProviders.externalId,
          })
          .from(watchProviders)
          .where(
            and(
              eq(watchProviders.source, 'TMDB'),
              inArray(watchProviders.externalId, providerIds),
            ),
          );
        const providerIdByExternalId = new Map(
          providers.map((provider) => [provider.externalId, provider.id]),
        );
        await transaction.insert(workWatchOffers).values(
          offers.map((offer) => ({
            workId,
            watchProviderId: providerIdByExternalId.get(
              offer.providerExternalId,
            )!,
            countryCode: offer.countryCode,
            offerType: offer.offerType,
            sourceRecordId: sourceRecord.id,
            destinationUrl: offer.destinationUrl,
            observedAt: fetchedAt,
          })),
        );
      }

      await transaction
        .delete(sourceRatings)
        .where(eq(sourceRatings.sourceRecordId, sourceRecord.id));
      if (candidate.sourceRating) {
        await transaction
          .insert(sourceRatings)
          .values({
            workId,
            source: 'TMDB',
            ratingValue: String(candidate.sourceRating.value),
            ratingScale: String(candidate.sourceRating.scale),
            voteCount: candidate.sourceRating.voteCount,
            measuredAt: fetchedAt,
            sourceRecordId: sourceRecord.id,
          })
          .onConflictDoUpdate({
            target: [
              sourceRatings.workId,
              sourceRatings.source,
              sourceRatings.measuredAt,
            ],
            set: {
              ratingValue: String(candidate.sourceRating.value),
              ratingScale: String(candidate.sourceRating.scale),
              voteCount: candidate.sourceRating.voteCount,
              sourceRecordId: sourceRecord.id,
            },
          });
      }

      if (detectedChanges.length) {
        await transaction.insert(dateChanges).values(
          detectedChanges.map((change) => ({
            ...change,
            releaseType:
              change.releaseType as (typeof releaseEvents.$inferInsert)['releaseType'],
            workId,
            detectedAt: fetchedAt,
          })),
        );
      }

      await transaction
        .insert(outboxEvents)
        .values({
          eventType: 'WORK_INGESTED',
          aggregateType: 'work',
          aggregateId: workId,
          dedupeKey: `ingestion:${idempotencyKey}`,
          payload: {
            workId,
            source: 'TMDB',
            externalKind: candidate.externalKind,
            externalId: candidate.externalId,
          },
        })
        .onConflictDoNothing({ target: outboxEvents.dedupeKey });

      return {
        workId,
        created,
        updated: !created && payloadChanged,
      };
    });
  }
}
