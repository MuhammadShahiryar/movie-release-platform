import Link from "next/link";
import { io } from "next/cache";
import { Suspense } from "react";
import { ArrowRight, CalendarDays, Heart, Sparkles } from "lucide-react";
import { CatalogGrid } from "@/components/catalog-grid";
import { CatalogSkeleton } from "@/components/catalog-skeleton";
import { ReleaseGrid } from "@/components/release-grid";
import {
  type DateNewsItem,
  getCatalog,
  getDateNews,
  getReleases,
} from "@/lib/api";
import { displayDate, isoDaysFromNow } from "@/lib/dates";
import { getTaste, tasteParameters } from "@/lib/taste";

function newsText(item: DateNewsItem) {
  const subject = item.seasonNumber ? `Season ${item.seasonNumber}` : "Release";
  const date = displayDate(item.newDate, "no date yet");
  if (item.kind === "ADDED") return `${subject} announced: ${date}`;
  if (item.kind === "DATE_SET") return `${subject} now has a date: ${date}`;
  if (item.kind === "DATE_REMOVED") return `${subject} lost its date`;
  return `${subject} moved from ${displayDate(item.previousDate, "no date")} to ${date}`;
}

function SectionHeading({
  eyebrow,
  title,
  href,
  link,
}: {
  eyebrow: string;
  title: string;
  href?: string;
  link?: string;
}) {
  return (
    <div className="section-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
      </div>
      {href ? (
        <Link className="text-link" href={href}>
          {link} <ArrowRight size={17} />
        </Link>
      ) : null}
    </div>
  );
}

async function PersonalHome() {
  const taste = await getTaste();
  const filters = tasteParameters(taste);
  await io(); // The dates below must be read at request time.
  const [upcoming, recent, news, popular] = await Promise.all([
    getReleases({ ...filters, limit: "12" }),
    getReleases({
      ...filters,
      from: isoDaysFromNow(-30),
      to: isoDaysFromNow(0),
      order: "desc",
      limit: "12",
    }),
    getDateNews(filters),
    getCatalog({ ...filters, limit: "12", sort: "popularity" }),
  ]);
  const isEmpty = ![upcoming, recent, popular].some(({ data }) => data.length);

  return (
    <>
      <aside className="taste-banner">
        <p>
          {taste
            ? "This page follows your taste."
            : "Tell us which cinemas and genres you love, and this page becomes yours."}
        </p>
        <Link className="primary-link" href="/taste">
          <Heart size={17} /> {taste ? "Change my taste" : "Choose my taste"}
        </Link>
      </aside>

      {isEmpty ? (
        <div className="empty-panel">
          <span>Nothing matches this mix yet.</span>
          <p>Try fewer genres or languages in your taste.</p>
        </div>
      ) : null}

      {news.data.length ? (
        <section className="section-block">
          <SectionHeading eyebrow="Date news" title="Announced and moved" />
          <ul className="news-list">
            {news.data.slice(0, 8).map((item) => (
              <li
                key={`${item.slug}-${item.seasonNumber}-${item.kind}-${item.detectedAt}`}
              >
                <Link href={`/title/${item.slug}`}>{item.title}</Link>
                <span>{newsText(item)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {upcoming.data.length ? (
        <section className="section-block">
          <SectionHeading
            eyebrow="Next up"
            title="Coming soon"
            href="/upcoming"
            link="See the calendar"
          />
          <ReleaseGrid items={upcoming.data} />
        </section>
      ) : null}

      {recent.data.length ? (
        <section className="section-block">
          <SectionHeading eyebrow="Last 30 days" title="Just released" />
          <ReleaseGrid items={recent.data} />
        </section>
      ) : null}

      {popular.data.length ? (
        <section className="section-block">
          <SectionHeading
            eyebrow="Right now"
            title="Popular"
            href="/search"
            link="Browse everything"
          />
          <CatalogGrid items={popular.data} />
        </section>
      ) : null}
    </>
  );
}

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-glow hero-glow-one" />
        <div className="hero-glow hero-glow-two" />
        <div className="hero-content page-container">
          <div className="hero-copy">
            <span className="hero-kicker">
              <Sparkles size={16} /> One catalog. Every screen.
            </span>
            <h1>
              Stories travel.
              <span>We map where they land.</span>
            </h1>
            <p>
              Know when the next season or film arrives, from Pakistani dramas
              and South Indian cinema to Korean, Turkish, European and American
              screens.
            </p>
            <form className="hero-search" action="/search">
              <label className="sr-only" htmlFor="hero-query">
                Search titles
              </label>
              <input
                id="hero-query"
                name="q"
                placeholder="Search a movie or series…"
                autoComplete="off"
                maxLength={120}
              />
              <button type="submit">Explore</button>
            </form>
            <div className="hero-actions">
              <Link className="primary-link" href="/upcoming">
                <CalendarDays size={18} /> See what’s coming
              </Link>
              <Link className="secondary-link" href="/taste">
                <Heart size={18} /> Choose my taste
              </Link>
            </div>
          </div>
          <div className="hero-orbit" aria-hidden="true">
            <div className="orbit-ring orbit-ring-one" />
            <div className="orbit-ring orbit-ring-two" />
            <div className="orbit-core">RA</div>
            <span className="orbit-label orbit-label-one">Cinema</span>
            <span className="orbit-label orbit-label-two">Series</span>
            <span className="orbit-label orbit-label-three">Everywhere</span>
          </div>
        </div>
      </section>

      <div className="page-container home-content">
        <Suspense fallback={<CatalogSkeleton count={12} />}>
          <PersonalHome />
        </Suspense>
      </div>
    </>
  );
}
