export type DatePrecision = 'DAY' | 'MONTH' | 'YEAR';

export interface FoundDate {
  /** First day of the stated period. */
  date: string;
  precision: DatePrecision;
  quote: string;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTH = `(${MONTHS.join('|')}|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?)`;
const YEAR = '(20\\d{2})';

const RELEASE_WORDS =
  /\b(premier\w*|releas\w*|debut\w*|air(?:s|ed|ing)?|arriv\w*|launch\w*|returns?|returning|scheduled|slated|due|coming|drops?|sets?)\b/i;
const PRODUCTION =
  /\b(film(?:ing|ed)|production|shoot(?:ing)?|photography|casting|writing)\b[^.]*\b(begin\w*|began|start\w*|commenc\w*|resum\w*|wrap\w*|take place|took place)\b/i;
const OUTDATED =
  /\b(originally|previously|initially|delayed from|moved from|pushed from)\b/i;

/** Film pages also state dates for related films and for promotion. */
const OTHER_RELEASE =
  /\b(sequels?|prequels?|follow-?up|spin-?offs?|respectively|(?:next|another|second|third|fourth|untitled) (?:film|movie|instal?lment))\b/i;
const PROMOTION =
  /\b(trailers?|teasers?|special look|first look|footage|posters?|soundtrack|album|songs?|singles?|novel\w*|books?|comics?|video games?|merchandise|toys?)\b/i;

const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
];
const CARDINALS = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];

interface Mention {
  season: number;
  index: number;
}

/** Finds "season 2", "series two", "second season" and "fifth and final season". */
export function seasonMentions(text: string): Mention[] {
  const mentions: Mention[] = [];
  const numbered = new RegExp(
    `\\b(?:season|series)\\s+(\\d{1,2}|${CARDINALS.join('|')})\\b`,
    'gi',
  );
  for (const match of text.matchAll(numbered)) {
    const value = match[1].toLowerCase();
    mentions.push({
      season: Number(value) || CARDINALS.indexOf(value) + 1,
      index: match.index,
    });
  }
  const ordinal = new RegExp(
    `\\b(${ORDINALS.join('|')}|(\\d{1,2})(?:st|nd|rd|th))\\s+(?:and\\s+)?(?:final\\s+|last\\s+)?(?:season|series)\\b`,
    'gi',
  );
  for (const match of text.matchAll(ordinal)) {
    mentions.push({
      season: Number(match[2]) || ORDINALS.indexOf(match[1].toLowerCase()) + 1,
      index: match.index,
    });
  }
  return mentions;
}

function monthNumber(name: string) {
  return (
    MONTHS.findIndex((month) =>
      month.toLowerCase().startsWith(name.toLowerCase().slice(0, 3)),
    ) + 1
  );
}

function isoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
}

export function periodEnd(date: string, precision: DatePrecision) {
  const [year, month] = date.split('-').map(Number);
  if (precision === 'YEAR') return `${year}-12-31`;
  if (precision === 'MONTH') {
    return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  }
  return date;
}

interface DateMatch {
  date: string;
  precision: DatePrecision;
  index: number;
}

function datesIn(sentence: string, publishedOn: string | null): DateMatch[] {
  const matches: DateMatch[] = [];
  let remaining = sentence;
  const collect = (
    pattern: RegExp,
    read: (match: RegExpMatchArray) => [string | null, DatePrecision],
  ) => {
    remaining = remaining.replace(pattern, (...values: unknown[]) => {
      const match = values.filter(
        (value) => typeof value === 'string' || value === undefined,
      ) as RegExpMatchArray;
      const index = values.find((value) => typeof value === 'number') as number;
      const [date, precision] = read(match);
      if (date) matches.push({ date, precision, index });
      // Blank out the match so "11 March 2027" is not also read as "2027".
      return ' '.repeat(match[0].length);
    });
  };

  collect(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${MONTH},? ${YEAR}\\b`, 'g'),
    ([, day, month, year]) => [
      isoDate(Number(year), monthNumber(month), Number(day)),
      'DAY',
    ],
  );
  collect(
    new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? ${YEAR}\\b`, 'g'),
    ([, month, day, year]) => [
      isoDate(Number(year), monthNumber(month), Number(day)),
      'DAY',
    ],
  );
  collect(new RegExp(`\\b${MONTH},? ${YEAR}\\b`, 'g'), ([, month, year]) => [
    isoDate(Number(year), monthNumber(month), 1),
    'MONTH',
  ]);
  if (publishedOn) {
    // Headlines often omit the year: "Sets March Premiere", "on Jan. 5".
    const nextOccurrence = (month: number, day: number) => {
      const year = Number(publishedOn.slice(0, 4));
      const candidate = isoDate(year, month, day);
      const floor = day === 1 ? `${publishedOn.slice(0, 7)}-01` : publishedOn;
      return candidate && candidate >= floor
        ? candidate
        : isoDate(year + 1, month, day);
    };
    collect(
      new RegExp(`\\b${MONTH} (\\d{1,2})\\b(?!\\d|,? 20)`, 'g'),
      ([, month, day]) => [
        nextOccurrence(monthNumber(month), Number(day)),
        'DAY',
      ],
    );
    collect(
      new RegExp(`\\b(?:in|for|[Ss]ets?|this) ${MONTH}(?=[\\s,.;:)]|$)`, 'g'),
      ([, month]) => [nextOccurrence(monthNumber(month), 1), 'MONTH'],
    );
  }
  collect(new RegExp(`\\b${YEAR}\\b`, 'g'), ([, year]) => [
    `${year}-01-01`,
    'YEAR',
  ]);
  return matches;
}

function splitSentences(text: string) {
  return text
    .split(/\n+|(?<=[a-z0-9)”"’'][.!?])\s+(?=[A-Z“"‘'])/)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Finds stated future release dates. For a series, the date must sit closer to
 * a mention of the wanted season than to any other season.
 */
export function findReleaseDates(
  text: string,
  seasonNumber: number | null,
  today: string,
  publishedOn: string | null = null,
): FoundDate[] {
  const found = new Map<string, FoundDate>();

  for (const sentence of splitSentences(text)) {
    if (
      !RELEASE_WORDS.test(sentence) ||
      PRODUCTION.test(sentence) ||
      OUTDATED.test(sentence) ||
      (seasonNumber === null &&
        (OTHER_RELEASE.test(sentence) ||
          (!publishedOn && PROMOTION.test(sentence))))
    ) {
      continue;
    }
    const mentions = seasonNumber === null ? [] : seasonMentions(sentence);
    for (const { date, precision, index } of datesIn(sentence, publishedOn)) {
      if (periodEnd(date, precision) < today) continue;
      // Further ahead is a story's setting ("Spider-Man 2099"), not a plan.
      if (Number(date.slice(0, 4)) > Number(today.slice(0, 4)) + 6) continue;
      if (seasonNumber !== null) {
        const nearest = mentions.reduce<Mention | null>(
          (best, mention) =>
            !best ||
            Math.abs(mention.index - index) < Math.abs(best.index - index)
              ? mention
              : best,
          null,
        );
        if (nearest?.season !== seasonNumber) continue;
      }
      const key = `${date}:${precision}`;
      if (!found.has(key)) {
        found.set(key, { date, precision, quote: sentence.slice(0, 400) });
      }
    }
  }

  const all = [...found.values()];
  return all.filter(
    (item) =>
      !all.some(
        (other) =>
          other !== item &&
          other.precision !== item.precision &&
          other.date >= item.date &&
          periodEnd(other.date, other.precision) <=
            periodEnd(item.date, item.precision),
      ),
  );
}

/**
 * An article's opening section states the current plan; later sections retell
 * earlier ones, so they are only used when the opening gives no date.
 */
export function findArticleDates(
  text: string,
  seasonNumber: number | null,
  today: string,
) {
  const opening = text.split(/\n==+ /, 1)[0];
  const stated = findReleaseDates(opening, seasonNumber, today);
  return stated.length ? stated : findReleaseDates(text, seasonNumber, today);
}

const NEWS_WORDS =
  /\b(teasers?|trailers?|premier\w*|releas\w*|debut\w*|first look|dates?|returns?|returning|delay\w*|postpon\w*)\b/i;

export function normalizeTitle(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /, '');
}

/** Whether a headline is about the wanted season or movie, not just related. */
export function isReleaseNews(
  headline: string,
  title: string,
  seasonNumber: number | null,
) {
  if (!` ${normalizeTitle(headline)} `.includes(` ${normalizeTitle(title)} `)) {
    return false;
  }
  if (/\b(renew(?:s|ed|al)|cancel(?:s|l?ed|lation))\b/i.test(headline)) {
    return true;
  }
  return (
    NEWS_WORDS.test(headline) &&
    (seasonNumber === null ||
      seasonMentions(headline).some(({ season }) => season === seasonNumber))
  );
}
