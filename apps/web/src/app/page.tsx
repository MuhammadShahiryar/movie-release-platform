import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Clapperboard, Globe2, Sparkles } from "lucide-react";
import { CatalogGrid } from "@/components/catalog-grid";
import { CatalogSkeleton } from "@/components/catalog-skeleton";
import { getCatalog, getCatalogStats } from "@/lib/api";

async function LatestCatalog() {
  const [catalog, status] = await Promise.all([
    getCatalog({ limit: "12", sort: "popularity" }),
    getCatalogStats(),
  ]);

  return (
    <>
      <section className="stat-strip" aria-label="Catalog status">
        <div>
          <strong>{status.data.movies.toLocaleString()}</strong>
          <span>movies</span>
        </div>
        <div>
          <strong>{status.data.tv.toLocaleString()}</strong>
          <span>series</span>
        </div>
        <div>
          <strong>{status.data.seasons.toLocaleString()}</strong>
          <span>seasons mapped</span>
        </div>
        <div>
          <strong>Global</strong>
          <span>country coverage</span>
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Live from our database</span>
            <h2>Popular across the atlas</h2>
          </div>
          <Link className="text-link" href="/movies">
            Browse everything <ArrowRight size={17} />
          </Link>
        </div>
        <CatalogGrid items={catalog.data} />
      </section>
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
              Explore films, television, miniseries, release dates, and
              streaming availability from around the world—kept in sync and
              served from our own catalog.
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
              <Link className="primary-link" href="/movies">
                <Clapperboard size={18} /> Browse movies
              </Link>
              <Link className="secondary-link" href="/tv">
                <Globe2 size={18} /> Explore television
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
          <LatestCatalog />
        </Suspense>
      </div>
    </>
  );
}
