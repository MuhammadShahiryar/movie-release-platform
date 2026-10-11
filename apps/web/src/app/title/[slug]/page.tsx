import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CalendarDays, Clock3, ExternalLink, Globe2, Star } from "lucide-react";
import { ApiRequestError, getCatalogDetail, imageUrl } from "@/lib/api";

function displayDate(value: string | null) {
  if (!value) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

async function getTitleOrNotFound(slug: string) {
  try {
    return await getCatalogDetail(slug);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  }
}

async function TitleDetail({ slug }: { slug: string }) {
  const response = await getTitleOrNotFound(slug);
  const title = response.data;
  const poster = imageUrl(title.posterPath, "w780");
  const backdrop = imageUrl(title.backdropPath, "original");

  return (
    <>
      <section className="detail-hero">
        {backdrop ? (
          <Image src={backdrop} alt="" fill priority sizes="100vw" />
        ) : null}
        <div className="detail-overlay" />
        <div className="page-container detail-hero-content">
          <div className="detail-poster">
            {poster ? (
              <Image
                src={poster}
                alt={`${title.title} poster`}
                fill
                sizes="280px"
                priority
              />
            ) : (
              <div className="poster-placeholder">Artwork unavailable</div>
            )}
          </div>
          <div className="detail-copy">
            <span className="eyebrow light">
              {title.type === "MOVIE"
                ? "Movie"
                : title.seriesKind === "LIMITED"
                  ? "Miniseries"
                  : "Series"}
              {title.isAdult ? " · Adult" : ""}
            </span>
            <h1>{title.title}</h1>
            {title.originalTitle && title.originalTitle !== title.title ? (
              <p className="original-title">{title.originalTitle}</p>
            ) : null}
            <div className="detail-facts">
              <span>
                <CalendarDays size={16} /> {displayDate(title.firstKnownDate)}
              </span>
              {title.runtimeMinutes ? (
                <span>
                  <Clock3 size={16} /> {title.runtimeMinutes} min
                </span>
              ) : null}
              {title.rating ? (
                <span>
                  <Star size={16} fill="currentColor" />{" "}
                  {title.rating.value.toFixed(1)} / {title.rating.scale}
                </span>
              ) : null}
              {title.productionStatus ? (
                <span>{title.productionStatus}</span>
              ) : null}
            </div>
            <div className="chip-row">
              {title.genres.map((genre) => (
                <span className="chip" key={genre.slug}>
                  {genre.name}
                </span>
              ))}
            </div>
            <p className="detail-overview">
              {title.overview ||
                "No overview is currently available from the source."}
            </p>
            {title.sources[0]?.sourceUrl ? (
              <a
                className="source-link"
                href={title.sources[0].sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                View source on TMDb <ExternalLink size={15} />
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <div className="page-container detail-body">
        {title.countries.length ? (
          <section className="detail-section">
            <div className="section-heading compact">
              <div>
                <span className="eyebrow">Origins</span>
                <h2>Countries</h2>
              </div>
            </div>
            <div className="chip-row">
              {title.countries.map((country) => (
                <span
                  className="chip accent"
                  key={`${country.code}-${country.relationType}`}
                >
                  <Globe2 size={14} /> {country.name} ({country.code})
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {title.seasons.length ? (
          <section className="detail-section">
            <div className="section-heading compact">
              <div>
                <span className="eyebrow">Episode guide</span>
                <h2>{title.seasons.length} seasons</h2>
              </div>
            </div>
            <div className="season-grid">
              {title.seasons.map((season) => (
                <article className="season-card" key={season.id}>
                  <span>Season {season.seasonNumber}</span>
                  <h3>{season.name || `Season ${season.seasonNumber}`}</h3>
                  <p>
                    {season.episodeCount ?? "Unknown"} episodes ·{" "}
                    {season.airDate?.slice(0, 4) ?? "TBA"}
                  </p>
                  {season.overview ? <small>{season.overview}</small> : null}
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {title.releases.length ? (
          <section className="detail-section">
            <div className="section-heading compact">
              <div>
                <span className="eyebrow">Release map</span>
                <h2>Regional dates</h2>
              </div>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th>Type</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {title.releases.map((release) => (
                    <tr key={release.id}>
                      <td>{release.countryCode ?? "Global"}</td>
                      <td>{release.releaseType.replaceAll("_", " ")}</td>
                      <td>{displayDate(release.releaseDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {title.releaseCount > title.releases.length ? (
              <p className="data-note">
                Showing {title.releases.length} of{" "}
                {title.releaseCount.toLocaleString()} regional release entries.
              </p>
            ) : null}
          </section>
        ) : null}

        {title.offers.length ? (
          <section className="detail-section">
            <div className="section-heading compact">
              <div>
                <span className="eyebrow">Availability</span>
                <h2>Watch providers</h2>
              </div>
            </div>
            <div className="offer-grid">
              {title.offers.map((offer, index) => {
                const content = (
                  <>
                    <strong>{offer.providerName}</strong>
                    <span>
                      {offer.countryCode} · {offer.offerType}
                    </span>
                  </>
                );
                const key = `${offer.countryCode}-${offer.providerName}-${offer.offerType}-${index}`;
                return offer.destinationUrl ? (
                  <a
                    className="offer-card"
                    href={offer.destinationUrl}
                    target="_blank"
                    rel="noreferrer"
                    key={key}
                  >
                    {content}
                  </a>
                ) : (
                  <div className="offer-card" key={key}>
                    {content}
                  </div>
                );
              })}
            </div>
            {title.offerCount > title.offers.length ? (
              <p className="data-note">
                Showing {title.offers.length} of{" "}
                {title.offerCount.toLocaleString()} provider entries.
              </p>
            ) : null}
            <p className="data-note">
              Availability information is supplied by JustWatch through TMDb and
              can change over time.
            </p>
          </section>
        ) : null}

        <Link
          className="text-link"
          href={title.type === "MOVIE" ? "/movies" : "/tv"}
        >
          ← Back to catalog
        </Link>
      </div>
    </>
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/title/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { data: title } = await getTitleOrNotFound(slug);
  const description =
    title.overview ||
    `Release information and availability for ${title.title}.`;
  const poster = imageUrl(title.posterPath, "w780");

  return {
    title: title.title,
    description,
    openGraph: {
      title: title.title,
      description,
      type: "video.movie",
      images: poster ? [{ url: poster, alt: `${title.title} poster` }] : [],
    },
  };
}

export default function TitlePage({ params }: PageProps<"/title/[slug]">) {
  return (
    <Suspense
      fallback={
        <div className="page-container detail-loading">
          Loading title details…
        </div>
      }
    >
      {params.then(({ slug }) => (
        <TitleDetail slug={slug} />
      ))}
    </Suspense>
  );
}
