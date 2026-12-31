import {
  findArticleDates,
  findReleaseDates,
  isReleaseNews,
  normalizeTitle,
  seasonMentions,
} from './date-finder';

const today = '2026-12-31';
const dates = (text: string, season: number | null, published?: string) =>
  findReleaseDates(text, season, today, published ?? null).map(
    ({ date, precision }) => `${date} ${precision}`,
  );

describe('finding release dates', () => {
  it('reads real Wikipedia wording', () => {
    expect(
      dates(
        'The first series premiered on Sky Atlantic on 7 November 2024. That same month, it was renewed for a second series, which will premiere in 2027.',
        2,
      ),
    ).toEqual(['2027-01-01 YEAR']);
    expect(
      dates('The fifth and final season is scheduled to premiere in 2027.', 5),
    ).toEqual(['2027-01-01 YEAR']);
  });

  it.each([
    ['Season 2 premieres 11 March 2027 on Sky.', '2027-03-11 DAY'],
    ['Season 2 premieres on March 11, 2027.', '2027-03-11 DAY'],
    ['Season 2 Sets March 2027 Release', '2027-03-01 MONTH'],
    ['Series two will air in May 2027.', '2027-05-01 MONTH'],
  ])('reads %s', (text, expected) => {
    expect(dates(text, 2)).toEqual([expected]);
  });

  it('works out a missing year from the publication date', () => {
    expect(
      dates('Drops teaser, sets Season 2 premiere in March', 2, '2026-11-19'),
    ).toEqual(['2027-03-01 MONTH']);
    expect(dates('Season 2 returns Jan. 5', 2, '2026-12-20')).toEqual([
      '2027-01-05 DAY',
    ]);
    expect(dates('Season 2 premiere may slip', 2, '2026-12-20')).toEqual([]);
  });

  it('keeps only the most precise statement of the same date', () => {
    expect(
      dates(
        'Season 2 will premiere in 2027. Season 2 premieres on 11 March 2027.',
        2,
      ),
    ).toEqual(['2027-03-11 DAY']);
  });

  it('ignores production dates, old plans and past dates', () => {
    expect(
      dates('Production of the second season is set to begin in 2027.', 2),
    ).toEqual([]);
    expect(
      dates('Season 2 was originally scheduled to premiere in March 2027.', 2),
    ).toEqual([]);
    expect(dates('Season 2 premiered on 11 March 2025.', 2)).toEqual([]);
    expect(dates('Season 2 premieres on 31 February 2027.', 2)).toEqual([]);
  });

  it('does not give one season the date of another', () => {
    const text =
      'The fourth season will premiere in January 2027, and the show was renewed for a fifth season.';
    expect(dates(text, 5)).toEqual([]);
    expect(dates(text, 4)).toEqual(['2027-01-01 MONTH']);
    expect(dates('The show will premiere in 2027.', 2)).toEqual([]);
  });

  it('reads movie dates without a season', () => {
    expect(
      dates('The film is scheduled to be released on 26 March 2027.', null),
    ).toEqual(['2027-03-26 DAY']);
  });

  it.each([
    'The sequel, Avengers: Secret Wars, is set to be released on December 17, 2027.',
    'In June, the release dates for The Kang Dynasty and Secret Wars were pushed back to May 1, 2026, and May 7, 2027, respectively.',
    'A "special look" received more positive responses when it was released in August, after being shown at SDCC 2027.',
  ])('does not take another release for the movie: %s', (text) => {
    expect(dates(text, null)).toEqual([]);
  });

  it('prefers the opening section of an article over its history', () => {
    const history =
      '\n\n== Release ==\nThe release date was moved to June 4, 2027.';
    const read = (text: string) =>
      findArticleDates(text, null, today).map(({ date }) => date);
    expect(read(`It will be released on June 18, 2027.${history}`)).toEqual([
      '2027-06-18',
    ]);
    expect(read(`It is an upcoming film.${history}`)).toEqual(['2027-06-04']);
  });

  it('ignores filming dates and years in the story', () => {
    expect(
      dates(
        'Material was released while principal photography is scheduled to take place from January to April 2027.',
        null,
      ),
    ).toEqual([]);
    expect(dates('Spider-Man 2099 returns in the film.', null)).toEqual([]);
  });

  it('recognises season wording', () => {
    expect(
      seasonMentions('Season 2, series three and the 14th season').map(
        ({ season }) => season,
      ),
    ).toEqual([2, 3, 14]);
  });
});

describe('release news', () => {
  const title = 'The Day of the Jackal';
  it.each([
    ['‘The Day Of The Jackal’ Season 2 Teaser: Eddie Redmayne Leaps', true],
    ['Eddie Redmayne Jumps in New ‘Day of the Jackal’ Season 2 Teaser', true],
    ['‘The Day of the Jackal’ Renewed at Peacock', true],
    ['Matt Bomer Joins ‘The Day Of The Jackal’ Season 2', false],
    ['‘SNL’ On ITV? Sky Plots How To Megaphone Originals', false],
    ['‘The Day of the Jackal’ Season 1 Trailer', false],
  ])('%s', (headline, expected) => {
    expect(isReleaseNews(headline, title, 2)).toBe(expected);
  });

  it('compares titles without accents, articles or punctuation', () => {
    expect(normalizeTitle('The Café & Bar!')).toBe('cafe and bar');
  });
});
