export interface PendingChange {
  id: string;
  slug: string;
  title: string;
  seasonNumber: number | null;
  kind: 'ADDED' | 'DATE_SET' | 'DATE_CHANGED' | 'DATE_REMOVED';
  previousDate: string | null;
  newDate: string | null;
  /** UTC day the change was found. */
  detectedOn: string;
}

export interface PendingRelease {
  slug: string;
  title: string;
  seasonNumber: number | null;
  date: string;
}

export interface AlertLine {
  slug: string;
  title: string;
  text: string;
}

export interface AlertDigest {
  lines: AlertLine[];
  /** Everything this digest settles, including changes not worth a line. */
  keys: Array<{ key: string; slug: string }>;
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

function subjectOf(item: { slug: string; seasonNumber: number | null }) {
  return `${item.slug}:${item.seasonNumber ?? 'movie'}`;
}

/** Corrections to dates that already passed are not news. */
function isNews(change: PendingChange) {
  const isAhead = (date: string | null) =>
    date !== null && date >= change.detectedOn;
  return (
    isAhead(change.newDate) ||
    isAhead(change.previousDate) ||
    (change.kind === 'ADDED' && change.newDate === null)
  );
}

function changeText(first: PendingChange, last: PendingChange) {
  const name = last.seasonNumber
    ? `Season ${last.seasonNumber}`
    : 'The release';
  if (first.kind === 'ADDED') {
    return last.newDate
      ? `${name} announced for ${displayDate(last.newDate)}`
      : `${name} announced, no date yet`;
  }
  if (first.previousDate === last.newDate) return null;
  if (last.newDate === null) {
    return `${name} no longer has a date (it was ${displayDate(first.previousDate!)})`;
  }
  return first.previousDate
    ? `${name} moved from ${displayDate(first.previousDate)} to ${displayDate(last.newDate)}`
    : `${name} now has a date: ${displayDate(last.newDate)}`;
}

/** Expects changes in the order they were detected. */
export function buildDigest(
  changes: PendingChange[],
  releases: PendingRelease[],
  today: string,
): AlertDigest {
  const lines: AlertLine[] = [];
  const keys: AlertDigest['keys'] = [];
  const released = new Set(releases.map(subjectOf));

  for (const release of releases) {
    const name = release.seasonNumber
      ? `Season ${release.seasonNumber}`
      : 'The movie';
    lines.push({
      slug: release.slug,
      title: release.title,
      text:
        release.date === today
          ? `${name} is out today`
          : `${name} came out on ${displayDate(release.date)}`,
    });
    keys.push({
      key: `release:${subjectOf(release)}:${release.date}`,
      slug: release.slug,
    });
  }

  const bySubject = new Map<string, PendingChange[]>();
  for (const change of changes) {
    keys.push({ key: `change:${change.id}`, slug: change.slug });
    if (!isNews(change)) continue;
    const subject = subjectOf(change);
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), change]);
  }
  for (const [subject, group] of bySubject) {
    if (released.has(subject)) continue;
    const last = group[group.length - 1];
    const text = changeText(group[0], last);
    if (text) lines.push({ slug: last.slug, title: last.title, text });
  }

  return { lines, keys };
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderEmail(lines: AlertLine[], webOrigin: string) {
  const link = (line: AlertLine) =>
    new URL(`/title/${encodeURIComponent(line.slug)}`, webOrigin).toString();
  const subject =
    lines.length === 1
      ? `${lines[0].title}: ${lines[0].text}`
      : `${lines.length} updates on titles you follow`;
  return {
    subject: subject.replace(/\s+/g, ' '),
    text: [
      ...lines.map((line) => `${line.title}\n${line.text}\n${link(line)}`),
      `Manage what you follow: ${new URL('/following', webOrigin).toString()}`,
    ].join('\n\n'),
    html: `<div style="font-family:sans-serif;line-height:1.5;color:#101820">${lines
      .map(
        (line) =>
          `<p><a href="${escapeHtml(link(line))}" style="color:#0a6b68;font-weight:bold">${escapeHtml(line.title)}</a><br>${escapeHtml(line.text)}</p>`,
      )
      .join(
        '',
      )}<p style="font-size:13px"><a href="${escapeHtml(new URL('/following', webOrigin).toString())}" style="color:#68737d">Manage what you follow</a></p></div>`,
  };
}
