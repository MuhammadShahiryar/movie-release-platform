import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, follows, sql, works } from '@movie-platform/db';
import { visibleWork } from '../catalog/catalog.query';
import { DatabaseService } from '../database/database.service';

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
            and s.air_date is null) as "undatedSeasonNumber"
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
