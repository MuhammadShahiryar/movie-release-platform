import { parseTitleFeed, tagSlug } from './news.client';

const feed = (channel: string, link = 'https://deadline.com/2026/11/x/') =>
  `<?xml version="1.0"?><rss><channel><title>${channel}</title><item>
  <title>&#8216;The Day Of The Jackal&#8217; Season 2 Teaser</title>
  <link>${link}</link><pubDate>Thu, 19 Nov 2026 12:00:00 +0000</pubDate>
  <description><![CDATA[<p>Sky &amp; Peacock <b>offer</b> a look</p>]]></description>
  </item></channel></rss>`;
const title = 'The Day of the Jackal';

describe('publisher feeds', () => {
  it('reads headline, plain summary, link and date', () => {
    expect(parseTitleFeed(feed(title), title, 'deadline.com')).toEqual([
      {
        headline: '‘The Day Of The Jackal’ Season 2 Teaser',
        summary: 'Sky & Peacock offer a look',
        url: 'https://deadline.com/2026/11/x/',
        publishedAt: new Date('2026-11-19T12:00:00Z'),
      },
    ]);
  });

  it('ignores the general feed a site returns for an unknown title', () => {
    expect(parseTitleFeed(feed('Deadline'), title, 'deadline.com')).toEqual([]);
  });

  it.each(['javascript:alert(1)', 'https://deadline.com.evil.test/x'])(
    'drops the unsafe link %s',
    (link) => {
      expect(parseTitleFeed(feed(title, link), title, 'deadline.com')).toEqual(
        [],
      );
    },
  );

  it('survives something that is not a feed', () => {
    expect(
      parseTitleFeed('<html><body>Hi</body></html>', title, 'x.com'),
    ).toEqual([]);
  });

  it('builds feed addresses from titles', () => {
    expect(tagSlug('Grey’s Anatomy: Été')).toBe('greys-anatomy-ete');
    expect(tagSlug('괴물')).toBe('');
  });
});
