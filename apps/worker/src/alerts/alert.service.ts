import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkerEnvironment } from '@movie-platform/config';
import { sentAlerts, sql } from '@movie-platform/db';
import { createTransport } from 'nodemailer';
import { DatabaseService } from '../database/database.service';
import {
  buildDigest,
  type PendingChange,
  type PendingRelease,
  renderEmail,
} from './alert-digest';

const CHANNEL = 'EMAIL';

@Injectable()
export class AlertService {
  private readonly logger = new Logger(AlertService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService<WorkerEnvironment, true>,
  ) {}

  async sendPending(now = new Date()) {
    const today = now.toISOString().slice(0, 10);
    const [changes, releases] = await Promise.all([
      this.pendingChanges(),
      this.pendingReleases(today),
    ]);
    const digest = buildDigest(changes, releases, today);

    if (digest.lines.length) {
      await this.sendEmail(
        renderEmail(
          digest.lines,
          this.config.get('WEB_ORIGIN', { infer: true }),
        ),
      );
    }
    // Recorded only after sending succeeds, so a failed email is retried on the
    // next run instead of being lost.
    if (digest.keys.length) {
      await this.database.db
        .insert(sentAlerts)
        .values(
          digest.keys.map(({ key }) => ({
            channel: CHANNEL,
            alertKey: key,
            sentAt: now,
          })),
        )
        .onConflictDoNothing();
    }
    this.logger.log(`Alerts: ${digest.lines.length} updates sent`);
    return { updates: digest.lines.length };
  }

  private async pendingChanges() {
    const result = await this.database.db.execute<
      PendingChange & Record<string, unknown>
    >(sql`
      select dc.id, w.slug, w.canonical_title as title,
        dc.season_number as "seasonNumber", dc.kind,
        dc.previous_date::text as "previousDate", dc.new_date::text as "newDate",
        (dc.detected_at at time zone 'UTC')::date::text as "detectedOn"
      from follows f
      join works w on w.id = f.work_id
      join date_changes dc on dc.work_id = f.work_id
        and dc.detected_at >= f.created_at
      where dc.scope in ('PRIMARY', 'SEASON')
        and coalesce(dc.season_number, 1) > 0
        and not exists (
          select 1 from sent_alerts sa
          where sa.channel = ${CHANNEL} and sa.alert_key = 'change:' || dc.id
        )
      order by dc.detected_at, w.canonical_title, dc.season_number`);
    return result.rows;
  }

  /** Looks back two days so a missed daily run does not lose a release. */
  private async pendingReleases(today: string) {
    const result = await this.database.db.execute<
      PendingRelease & Record<string, unknown>
    >(sql`
      select items.* from (
        select w.slug, w.canonical_title as title,
          null::int as "seasonNumber", w.first_known_date::text as date,
          f.created_at
        from follows f join works w on w.id = f.work_id
        where w.type = 'MOVIE'
        union all
        select w.slug, w.canonical_title, s.season_number, s.air_date::text,
          f.created_at
        from follows f join works w on w.id = f.work_id
        join seasons s on s.work_id = w.id and s.season_number > 0
        where w.type = 'SERIES'
      ) items
      where items.date::date between ${today}::date - 2 and ${today}::date
        and items.date::date > (items.created_at at time zone 'UTC')::date
        and not exists (
          select 1 from sent_alerts sa
          where sa.channel = ${CHANNEL} and sa.alert_key =
            'release:' || items.slug || ':' ||
            coalesce(items."seasonNumber"::text, 'movie') || ':' || items.date
        )
      order by items.date, items.title`);
    return result.rows;
  }

  private async sendEmail(message: {
    subject: string;
    text: string;
    html: string;
  }) {
    const get = <K extends keyof WorkerEnvironment>(key: K) =>
      this.config.get(key, { infer: true });
    const host = get('SMTP_HOST');
    const port = get('SMTP_PORT');
    const user = get('SMTP_USER');
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    const transport = createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: !isLocal && port !== 465,
      connectionTimeout: 15_000,
      socketTimeout: 30_000,
      ...(user ? { auth: { user, pass: get('SMTP_PASS') ?? '' } } : {}),
    });
    try {
      await transport.sendMail({
        from: { name: 'Reel Atlas', address: get('EMAIL_FROM') },
        to: get('ALERT_EMAIL_TO'),
        ...message,
      });
    } finally {
      transport.close();
    }
  }
}
