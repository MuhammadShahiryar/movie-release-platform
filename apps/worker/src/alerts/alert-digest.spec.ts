import {
  addNews,
  buildDigest,
  type PendingChange,
  type PendingRelease,
  renderEmail,
} from './alert-digest';

const today = '2027-01-05';
const change = (overrides: Partial<PendingChange> = {}): PendingChange => ({
  id: '1',
  slug: 'jackal',
  title: 'The Day of the Jackal',
  seasonNumber: 2,
  kind: 'DATE_SET',
  previousDate: null,
  newDate: '2027-03-11',
  detectedOn: today,
  ...overrides,
});
const release: PendingRelease = {
  slug: 'jackal',
  title: 'The Day of the Jackal',
  seasonNumber: 2,
  date: today,
};
const texts = (changes: PendingChange[], releases: PendingRelease[] = []) =>
  buildDigest(changes, releases, today).lines.map((line) => line.text);

describe('alert digest', () => {
  it('announces a first date', () => {
    expect(texts([change()])).toEqual([
      'Season 2 now has a date: March 11, 2027',
    ]);
  });

  it('describes a new season with and without a date', () => {
    expect(texts([change({ kind: 'ADDED', newDate: null })])).toEqual([
      'Season 2 announced, no date yet',
    ]);
    expect(texts([change({ kind: 'ADDED' })])).toEqual([
      'Season 2 announced for March 11, 2027',
    ]);
  });

  it('merges several moves of one season into a single line', () => {
    const digest = buildDigest(
      [
        change({
          id: 'a',
          kind: 'DATE_CHANGED',
          previousDate: '2027-03-11',
          newDate: '2027-03-18',
        }),
        change({
          id: 'b',
          kind: 'DATE_CHANGED',
          previousDate: '2027-03-18',
          newDate: '2027-04-01',
        }),
      ],
      [],
      today,
    );
    expect(digest.lines.map((line) => line.text)).toEqual([
      'Season 2 moved from March 11, 2027 to April 1, 2027',
    ]);
    expect(digest.keys.map(({ key }) => key)).toEqual(['change:a', 'change:b']);
  });

  it('stays quiet when a date moves and moves back', () => {
    expect(
      texts([
        change({
          kind: 'DATE_CHANGED',
          previousDate: '2027-03-11',
          newDate: '2027-03-18',
        }),
        change({
          kind: 'DATE_CHANGED',
          previousDate: '2027-03-18',
          newDate: '2027-03-11',
        }),
      ]),
    ).toEqual([]);
  });

  it('settles corrections to past dates without mentioning them', () => {
    const digest = buildDigest(
      [
        change({
          seasonNumber: 1,
          kind: 'DATE_CHANGED',
          previousDate: '2024-11-07',
          newDate: '2024-11-08',
        }),
      ],
      [],
      today,
    );
    expect(digest.lines).toEqual([]);
    expect(digest.keys).toHaveLength(1);
  });

  it('reports a cancelled date', () => {
    expect(
      texts([
        change({
          kind: 'DATE_REMOVED',
          previousDate: '2027-03-11',
          newDate: null,
        }),
      ]),
    ).toEqual(['Season 2 no longer has a date (it was March 11, 2027)']);
  });

  it('prefers the release over a date change for the same season', () => {
    expect(texts([change({ newDate: today })], [release])).toEqual([
      'Season 2 is out today',
    ]);
    expect(texts([], [{ ...release, date: '2027-01-04' }])).toEqual([
      'Season 2 came out on January 4, 2027',
    ]);
  });

  it('escapes titles and keeps the subject on one line', () => {
    const email = renderEmail(
      [{ slug: 'x', title: '<b>Tom</b>\r\nBcc: a', text: 'is out' }],
      'http://localhost:3000',
    );
    expect(email.html).toContain('&lt;b&gt;Tom');
    expect(email.html).not.toContain('<b>Tom');
    expect(email.subject).toBe('<b>Tom</b> Bcc: a: is out');
    expect(email.text).toContain('http://localhost:3000/title/x');
  });

  it('adds suggested dates and headlines with their own links', () => {
    const digest = addNews(
      { lines: [], keys: [] },
      [
        {
          id: 's1',
          slug: 'jackal',
          title: 'Jackal',
          seasonNumber: 2,
          date: '2027-03-01',
          precision: 'MONTH',
          origin: 'WIKIPEDIA',
        },
      ],
      [
        {
          slug: 'jackal',
          title: 'Jackal',
          url: 'https://deadline.com/x',
          source: 'DEADLINE',
          headline: 'Season 2 Teaser',
        },
      ],
    );
    expect(digest.lines.map((line) => line.text)).toEqual([
      'Season 2 may arrive in March 2027, says Wikipedia. Confirm it under Following.',
      'Deadline: Season 2 Teaser',
    ]);
    expect(digest.keys.map(({ key }) => key)).toEqual([
      'suggestion:s1',
      'news:jackal:https://deadline.com/x',
    ]);
    expect(renderEmail(digest.lines, 'http://localhost:3000').text).toContain(
      'https://deadline.com/x',
    );
  });
});
