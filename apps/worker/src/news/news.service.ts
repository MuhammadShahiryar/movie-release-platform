import { Injectable, Logger } from '@nestjs/common';
import {
  announcedDates,
  eq,
  follows,
  sql,
  titleNews,
} from '@movie-platform/db';
import { DatabaseService } from '../database/database.service';
import {
  type FoundDate,
  findArticleDates,
  findReleaseDates,
  isReleaseNews,
  periodEnd,
} from './date-finder';
import {
  type Article,
  NewsClient,
  PUBLISHERS,
  SourceLimitedError,
} from './news.client';

// Wikimedia throttles anonymous scripts that ask more often than this.
const WIKIPEDIA_PAUSE = 8_000;
const LONGEST_WAIT = 90_000;
const PUBLISHER_PAUSE = 1_500;

interface Subject extends Record<string, unknown> {
  workId: string;
  title: string;
  wikidataId: string | null;
  seasonNumber: number | null;
  needsDate: boolean;
}

type Origin = 'WIKIPEDIA' | (typeof PUBLISHERS)[number];

@Injectable()
export class NewsService {
  private readonly logger = new Logger(NewsService.name);
  private readonly paused = new Set<string>();
  private readonly lastCall = new Map<string, number>();

  constructor(
    private readonly database: DatabaseService,
    private readonly client: NewsClient,
  ) {}

  async check(now = new Date()) {
    const today = now.toISOString().slice(0, 10);
    const subjects = await this.subjects(now);
    this.paused.clear();
    const pages =
      (await this.attempt('WIKIPEDIA', WIKIPEDIA_PAUSE, () =>
        this.client.wikipediaTitles(
          subjects
            .filter((subject) => subject.needsDate && subject.wikidataId)
            .map((subject) => subject.wikidataId!),
        ),
      )) ?? new Map<string, string>();

    let suggestions = 0;
    for (const subject of subjects) {
      const page = subject.wikidataId && pages.get(subject.wikidataId);
      if (subject.needsDate && page) {
        const article = await this.attempt('WIKIPEDIA', WIKIPEDIA_PAUSE, () =>
          this.client.wikipediaArticle(page),
        );
        if (article) {
          suggestions += await this.suggest(
            subject,
            'WIKIPEDIA',
            article.url,
            findArticleDates(article.text, subject.seasonNumber, today),
          );
        }
      }
      for (const publisher of PUBLISHERS) {
        const articles = await this.attempt(publisher, PUBLISHER_PAUSE, () =>
          this.client.articles(publisher, subject.title),
        );
        suggestions += await this.saveArticles(
          subject,
          publisher,
          articles ?? [],
          today,
          now,
        );
      }
      // A title is only marked as checked when no source had to be skipped, so
      // the rest go first on the next run.
      if (!this.paused.size) {
        await this.database.db
          .update(follows)
          .set({ newsCheckedAt: now })
          .where(eq(follows.workId, subject.workId));
      }
    }
    this.logger.log(
      `News: checked ${subjects.length} titles, ${suggestions} new suggested dates`,
    );
    return { checked: subjects.length, suggestions };
  }

  /** One source being slow, blocked or broken must not stop the others. */
  private async attempt<T>(
    source: Origin,
    pause: number,
    task: () => Promise<T>,
  ): Promise<T | null> {
    if (this.paused.has(source)) return null;
    const waitFor = (this.lastCall.get(source) ?? 0) + pause - Date.now();
    if (waitFor > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitFor));
    }
    try {
      try {
        return await task();
      } catch (error) {
        const wait =
          error instanceof SourceLimitedError ? error.retryAfterMs : null;
        if (wait === null || wait > LONGEST_WAIT) throw error;
        // Wait exactly as long as the source asked, once.
        await new Promise((resolve) => setTimeout(resolve, wait + 1_000));
        return await task();
      }
    } catch (error) {
      if (error instanceof SourceLimitedError) this.paused.add(source);
      this.logger.warn(
        `${source}: ${error instanceof Error ? error.message : 'failed'}`,
      );
      return null;
    } finally {
      this.lastCall.set(source, Date.now());
    }
  }

  private async subjects(now: Date) {
    const result = await this.database.db.execute<Subject>(sql`
      select w.id as "workId", w.canonical_title as title,
        (select sp.payload->'external_ids'->>'wikidata_id'
          from source_records sr
          join source_payloads sp on sp.source_record_id = sr.id
          where sr.canonical_entity_id = w.id
          order by sp.fetched_at desc limit 1) as "wikidataId",
        case when w.type = 'SERIES' then
          coalesce(s.dated, s.undated, s.latest + 1, 1) end as "seasonNumber",
        case when w.type = 'SERIES' then s.dated is null
          else w.first_known_date is null end as "needsDate"
      from follows f
      join works w on w.id = f.work_id
      left join lateral (
        select min(season_number) filter (where air_date >= current_date) as dated,
          min(season_number) filter (where air_date is null) as undated,
          max(season_number) as latest
        from seasons where work_id = w.id and season_number > 0
      ) s on true
      where coalesce(w.production_status, '') not in ('Ended', 'Canceled')
        and (w.type = 'SERIES' or w.first_known_date is null
          or w.first_known_date >= current_date)
        and (f.news_checked_at is null
          or f.news_checked_at < ${new Date(now.getTime() - 20 * 3_600_000)})
      order by f.news_checked_at asc nulls first, f.created_at`);
    return result.rows;
  }

  private async saveArticles(
    subject: Subject,
    publisher: Origin,
    articles: Article[],
    today: string,
    now: Date,
  ) {
    let suggestions = 0;
    for (const article of articles) {
      if (!isReleaseNews(article.headline, subject.title, subject.seasonNumber))
        continue;
      await this.database.db
        .insert(titleNews)
        .values({
          workId: subject.workId,
          url: article.url,
          source: publisher,
          headline: article.headline,
          publishedAt: article.publishedAt,
          foundAt: now,
        })
        .onConflictDoNothing();
      if (subject.needsDate) {
        suggestions += await this.suggest(
          subject,
          publisher,
          article.url,
          findReleaseDates(
            `${article.headline}\n${article.summary}`,
            subject.seasonNumber,
            today,
            article.publishedAt.toISOString().slice(0, 10),
          ),
        );
      }
    }
    return suggestions;
  }

  private async suggest(
    subject: Subject,
    origin: Origin,
    url: string,
    dates: FoundDate[],
  ) {
    let added = 0;
    for (const { date, precision, quote } of dates) {
      // Nothing to ask when an approved date already says this more precisely.
      const result = await this.database.db.execute(sql`
        insert into ${announcedDates}
          (work_id, season_number, date, precision, origin, url, quote)
        select ${subject.workId}::uuid, ${subject.seasonNumber}::int,
          ${date}::date, ${precision}::date_precision, ${origin}, ${url}, ${quote}
        where not exists (
          select 1 from ${announcedDates} known
          where known.work_id = ${subject.workId}::uuid
            and known.season_number is not distinct from ${subject.seasonNumber}::int
            and known.status = 'APPROVED'
            and known.date between ${date}::date
              and ${periodEnd(date, precision)}::date
        )
        on conflict do nothing`);
      added += result.rowCount ?? 0;
    }
    return added;
  }
}
