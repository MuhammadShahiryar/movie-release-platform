import { Injectable } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import { normalizeTitle } from './date-finder';

const USER_AGENT = 'release-tracker/1.0 (personal, non-commercial)';
const MAX_BYTES = 3_000_000;

export type Publisher = 'DEADLINE' | 'VARIETY';

/** Per-title feeds. Both sites disallow search pages but not these. */
const PUBLISHER_FEEDS: Record<Publisher, { host: string }> = {
  DEADLINE: { host: 'deadline.com' },
  VARIETY: { host: 'variety.com' },
};
export const PUBLISHERS = Object.keys(PUBLISHER_FEEDS) as Publisher[];

export interface Article {
  headline: string;
  summary: string;
  url: string;
  publishedAt: Date;
}

export class SourceLimitedError extends Error {
  constructor(
    host: string,
    readonly retryAfterMs: number | null = null,
  ) {
    super(`${host} asked us to slow down`);
    this.name = 'SourceLimitedError';
  }
}

const namedEntities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
};

function decodeEntities(value: string) {
  return value.replace(
    /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi,
    (whole, hex?: string, decimal?: string, name?: string) => {
      if (name) return namedEntities[name.toLowerCase()] ?? whole;
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    },
  );
}

function plainText(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  // Feeds escape twice: once for XML and once for the HTML inside it.
  return decodeEntities(decodeEntities(String(value)).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const parser = new XMLParser({
  ignoreAttributes: true,
  processEntities: false,
  parseTagValue: false,
  isArray: (name) => name === 'item',
});

/** Returns nothing when the feed is the site's general feed, not the title's. */
export function parseTitleFeed(
  xml: string,
  title: string,
  host: string,
): Article[] {
  const channel = (
    parser.parse(xml) as {
      rss?: {
        channel?: { title?: unknown; item?: Array<Record<string, unknown>> };
      };
    }
  ).rss?.channel;
  if (
    !channel ||
    normalizeTitle(plainText(channel.title)) !== normalizeTitle(title)
  ) {
    return [];
  }
  return (channel.item ?? []).flatMap((item) => {
    const publishedAt = new Date(plainText(item.pubDate));
    const headline = plainText(item.title);
    const url = URL.parse(plainText(item.link));
    if (
      !headline ||
      Number.isNaN(publishedAt.getTime()) ||
      url?.protocol !== 'https:' ||
      (url.hostname !== host && !url.hostname.endsWith(`.${host}`))
    ) {
      return [];
    }
    return [
      {
        headline: headline.slice(0, 300),
        summary: plainText(item.description),
        url: url.toString(),
        publishedAt,
      },
    ];
  });
}

export function tagSlug(title: string) {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

@Injectable()
export class NewsClient {
  async wikipediaTitles(wikidataIds: string[]) {
    const titles = new Map<string, string>();
    for (let start = 0; start < wikidataIds.length; start += 50) {
      const url = new URL('https://www.wikidata.org/w/api.php');
      url.search = new URLSearchParams({
        action: 'wbgetentities',
        format: 'json',
        props: 'sitelinks',
        sitefilter: 'enwiki',
        ids: wikidataIds.slice(start, start + 50).join('|'),
      }).toString();
      const body = JSON.parse((await this.get(url)) ?? '{}') as {
        entities?: Record<
          string,
          { sitelinks?: { enwiki?: { title: string } } }
        >;
      };
      for (const [id, entity] of Object.entries(body.entities ?? {})) {
        const title = entity.sitelinks?.enwiki?.title;
        if (title) titles.set(id, title);
      }
    }
    return titles;
  }

  async wikipediaArticle(title: string) {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.search = new URLSearchParams({
      action: 'query',
      prop: 'extracts|info',
      inprop: 'url',
      explaintext: '1',
      redirects: '1',
      format: 'json',
      formatversion: '2',
      titles: title,
    }).toString();
    const body = JSON.parse((await this.get(url)) ?? '{}') as {
      query?: { pages?: Array<{ extract?: string; canonicalurl?: string }> };
    };
    const page = body.query?.pages?.[0];
    return page?.extract && page.canonicalurl
      ? { text: page.extract, url: page.canonicalurl }
      : null;
  }

  async articles(publisher: Publisher, title: string): Promise<Article[]> {
    const slug = tagSlug(title);
    if (!slug) return [];
    const { host } = PUBLISHER_FEEDS[publisher];
    const xml = await this.get(new URL(`https://${host}/tag/${slug}/feed/`));
    return xml ? parseTitleFeed(xml, title, host) : [];
  }

  /** Null when the page does not exist. */
  private async get(url: URL) {
    const response = await fetch(url, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 404) return null;
    if (response.status === 429 || response.status === 403) {
      const seconds = Number(response.headers.get('retry-after'));
      throw new SourceLimitedError(
        url.hostname,
        seconds > 0 ? seconds * 1000 : null,
      );
    }
    if (!response.ok) {
      throw new Error(`${url.hostname} returned HTTP ${response.status}`);
    }
    const text = await response.text();
    if (text.length > MAX_BYTES) {
      throw new Error(`${url.hostname} returned an unexpectedly large page`);
    }
    return text;
  }
}
