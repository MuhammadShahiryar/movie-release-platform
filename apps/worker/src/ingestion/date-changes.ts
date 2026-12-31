export type DateChangeKind =
  'ADDED' | 'DATE_SET' | 'DATE_CHANGED' | 'DATE_REMOVED';

export interface DateChange {
  scope: 'PRIMARY' | 'RELEASE' | 'SEASON';
  kind: DateChangeKind;
  seasonNumber: number | null;
  countryCode: string | null;
  releaseType: string | null;
  previousDate: string | null;
  newDate: string | null;
}

interface ReleaseFact {
  countryCode: string | null;
  releaseType: string;
  releaseDate: string | null;
}

interface SeasonFact {
  seasonNumber: number;
  airDate: string | null;
}

function changeKind(
  previousDate: string | null,
  newDate: string | null,
): DateChangeKind | null {
  if (previousDate === newDate) return null;
  if (previousDate === null) return 'DATE_SET';
  if (newDate === null) return 'DATE_REMOVED';
  return 'DATE_CHANGED';
}

export function diffPrimaryDate(
  previousDate: string | null,
  newDate: string | null,
): DateChange[] {
  const kind = changeKind(previousDate, newDate);
  return kind
    ? [
        {
          scope: 'PRIMARY',
          kind,
          seasonNumber: null,
          countryCode: null,
          releaseType: null,
          previousDate,
          newDate,
        },
      ]
    : [];
}

export function diffSeasonDates(
  previous: SeasonFact[],
  next: SeasonFact[],
): DateChange[] {
  const previousByNumber = new Map(
    previous.map((season) => [season.seasonNumber, season.airDate]),
  );
  const nextNumbers = new Set(next.map((season) => season.seasonNumber));
  const changes: DateChange[] = [];

  for (const season of next) {
    const isNew = !previousByNumber.has(season.seasonNumber);
    const previousDate = previousByNumber.get(season.seasonNumber) ?? null;
    const kind = isNew ? 'ADDED' : changeKind(previousDate, season.airDate);
    if (!kind) continue;
    changes.push({
      scope: 'SEASON',
      kind,
      seasonNumber: season.seasonNumber,
      countryCode: null,
      releaseType: null,
      previousDate,
      newDate: season.airDate,
    });
  }

  for (const season of previous) {
    if (nextNumbers.has(season.seasonNumber) || !season.airDate) continue;
    changes.push({
      scope: 'SEASON',
      kind: 'DATE_REMOVED',
      seasonNumber: season.seasonNumber,
      countryCode: null,
      releaseType: null,
      previousDate: season.airDate,
      newDate: null,
    });
  }

  return changes;
}

function datesByCountryAndType(releases: ReleaseFact[]) {
  const groups = new Map<
    string,
    { countryCode: string | null; releaseType: string; dates: Set<string> }
  >();
  for (const { countryCode, releaseType, releaseDate } of releases) {
    if (!releaseDate) continue;
    const key = `${countryCode ?? ''}:${releaseType}`;
    const group = groups.get(key) ?? {
      countryCode,
      releaseType,
      dates: new Set<string>(),
    };
    group.dates.add(releaseDate);
    groups.set(key, group);
  }
  return groups;
}

/**
 * Compares the set of dates per country and release type, so reordering or
 * inserting provider entries is not mistaken for a moved date.
 */
export function diffReleaseDates(
  previous: ReleaseFact[],
  next: ReleaseFact[],
): DateChange[] {
  const previousGroups = datesByCountryAndType(previous);
  const nextGroups = datesByCountryAndType(next);
  const changes: DateChange[] = [];

  for (const key of new Set([...previousGroups.keys(), ...nextGroups.keys()])) {
    const before = previousGroups.get(key);
    const after = nextGroups.get(key);
    const { countryCode, releaseType } = (after ?? before)!;
    const removed = [...(before?.dates ?? [])]
      .filter((date) => !after?.dates.has(date))
      .sort();
    const added = [...(after?.dates ?? [])]
      .filter((date) => !before?.dates.has(date))
      .sort();

    for (
      let index = 0;
      index < Math.max(removed.length, added.length);
      index += 1
    ) {
      const previousDate = removed[index] ?? null;
      const newDate = added[index] ?? null;
      const kind = changeKind(previousDate, newDate);
      if (!kind) continue;
      changes.push({
        scope: 'RELEASE',
        kind,
        seasonNumber: null,
        countryCode,
        releaseType,
        previousDate,
        newDate,
      });
    }
  }

  return changes;
}
