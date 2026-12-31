import { Injectable, NotFoundException } from '@nestjs/common';
import {
  and,
  announcedDates,
  type Database,
  eq,
  follows,
  inArray,
  sql,
  works,
} from '@movie-platform/db';
import { announcedDateIsNeeded, visibleWork } from '../catalog/catalog.query';
import { DatabaseService } from '../database/database.service';
import { parseAnnouncedDate } from './announced-date';

@Injectable()
export class FollowsService {
  constructor(private readonly database: DatabaseService) {}

  /** Titles with a date come first, soonest first. */
  async list() {
    const result = await this.database.db.execute(sql`
      select works.slug, works.type, works.canonical_title as title,
        works.poster_path as "posterPath",
        works.production_status as "productionStatus",
        next.season_number as "nextSeasonNumber", next.date as "nextDate",
        (select min(s.season_number) from seasons s
          where s.work_id = works.id and s.season_number > 0
            and s.air_date is null) as "undatedSeasonNumber",
        (select max(s.season_number) from seasons s
          where s.work_id = works.id) as "latestSeasonNumber",
        (select json_build_object('seasonNumber', ad.season_number,
            'date', ad.date, 'precision', ad.precision)
          from announced_dates ad
          where ad.work_id = works.id and ad.status = 'APPROVED'
            and ${announcedDateIsNeeded}
          order by ad.date limit 1) as announced,
        coalesce((select json_agg(json_build_object('id', ad.id,
            'seasonNumber', ad.season_number, 'date', ad.date,
            'precision', ad.precision, 'origin', ad.origin, 'url', ad.url,
            'quote', ad.quote) order by ad.date)
          from announced_dates ad
          where ad.work_id = works.id and ad.status = 'PENDING'
            and ${announcedDateIsNeeded}), '[]') as suggestions,
        coalesce((select json_agg(n) from (
          select n.url, n.source, n.headline, n.published_at as "publishedAt"
          from title_news n
          where n.work_id = works.id
            and n.published_at > now() - interval '180 days'
          order by n.published_at desc limit 3) n), '[]') as news
      from follows f
      join works on works.id = f.work_id
      left join lateral (
        select s.season_number, s.air_date::text as date
        from seasons s
        where works.type = 'SERIES' and s.work_id = works.id
          and s.season_number > 0 and s.air_date >= current_date
        union all
        select null, works.first_known_date::text
        where works.type = 'MOVIE' and works.first_known_date >= current_date
        order by date limit 1
      ) next on true
      where ${visibleWork()}
      order by next.date asc nulls last, works.canonical_title`);
    return { data: result.rows };
  }

  async state(slug: string) {
    const workId = await this.workId(slug);
    const [follow] = await this.database.db
      .select({ workId: follows.workId })
      .from(follows)
      .where(eq(follows.workId, workId));
    return { data: { following: Boolean(follow) } };
  }

  async follow(slug: string) {
    const workId = await this.workId(slug);
    await this.database.db
      .insert(follows)
      .values({ workId })
      .onConflictDoNothing();
    return { data: { following: true } };
  }

  async unfollow(slug: string) {
    const workId = await this.workId(slug);
    await this.database.db.delete(follows).where(eq(follows.workId, workId));
    return { data: { following: false } };
  }

  /** Settles every other date for the same season, so one answer remains. */
  async approve(slug: string, id: string) {
    const workId = await this.workId(slug);
    await this.database.db.transaction(async (transaction) => {
      const [chosen] = await transaction
        .select()
        .from(announcedDates)
        .where(
          and(eq(announcedDates.id, id), eq(announcedDates.workId, workId)),
        )
        .for('update');
      if (!chosen) throw new NotFoundException('Suggested date not found');
      await this.supersede(transaction, workId, chosen.seasonNumber);
      await transaction
        .update(announcedDates)
        .set({ status: 'APPROVED', reviewedAt: new Date() })
        .where(eq(announcedDates.id, id));
    });
    return { data: { approved: true } };
  }

  async reject(slug: string, id: string) {
    const workId = await this.workId(slug);
    const rejected = await this.database.db
      .update(announcedDates)
      .set({ status: 'REJECTED', reviewedAt: new Date() })
      .where(and(eq(announcedDates.id, id), eq(announcedDates.workId, workId)))
      .returning({ id: announcedDates.id });
    if (!rejected.length) {
      throw new NotFoundException('Suggested date not found');
    }
    return { data: { rejected: true } };
  }

  async setDate(slug: string, body: unknown) {
    const workId = await this.workId(slug);
    const value = parseAnnouncedDate(body);
    await this.database.db.transaction(async (transaction) => {
      await this.supersede(transaction, workId, value.seasonNumber);
      const reviewedAt = new Date();
      await transaction
        .insert(announcedDates)
        .values({
          ...value,
          workId,
          origin: 'MANUAL',
          status: 'APPROVED',
          reviewedAt,
        })
        .onConflictDoUpdate({
          target: [
            announcedDates.workId,
            announcedDates.seasonNumber,
            announcedDates.date,
            announcedDates.precision,
          ],
          set: { status: 'APPROVED', reviewedAt },
        });
    });
    return { data: { saved: true } };
  }

  async clearDates(slug: string) {
    const workId = await this.workId(slug);
    await this.database.db
      .update(announcedDates)
      .set({ status: 'REJECTED', reviewedAt: new Date() })
      .where(
        and(
          eq(announcedDates.workId, workId),
          eq(announcedDates.status, 'APPROVED'),
        ),
      );
    return { data: { cleared: true } };
  }

  private async supersede(
    transaction: Pick<Database, 'update'>,
    workId: string,
    seasonNumber: number | null,
  ) {
    await transaction
      .update(announcedDates)
      .set({ status: 'SUPERSEDED', reviewedAt: new Date() })
      .where(
        and(
          eq(announcedDates.workId, workId),
          sql`${announcedDates.seasonNumber} is not distinct from ${seasonNumber}::int`,
          inArray(announcedDates.status, ['PENDING', 'APPROVED']),
        ),
      );
  }

  private async workId(slug: string) {
    const [work] = await this.database.db
      .select({ id: works.id })
      .from(works)
      .where(and(eq(works.slug, slug), visibleWork()))
      .limit(1);
    if (!work) throw new NotFoundException('Catalog title not found');
    return work.id;
  }
}
