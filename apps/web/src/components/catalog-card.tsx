import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Film, Star, Tv } from "lucide-react";
import type { CatalogItem } from "@/lib/api";
import { imageUrl } from "@/lib/api";

/** Below this, an average says more about one fan than about the title. */
const MIN_VOTES = 5;

export function CatalogCard({ item }: { item: CatalogItem }) {
  const poster = imageUrl(item.posterPath);
  const year = item.firstKnownDate?.slice(0, 4) ?? "TBA";

  return (
    <article className="catalog-card">
      <Link href={`/title/${item.slug}`} className="poster-frame">
        {poster ? (
          <Image
            src={poster}
            alt={`${item.title} poster`}
            fill
            sizes="(max-width: 640px) 45vw, (max-width: 1100px) 25vw, 16vw"
          />
        ) : (
          <div className="poster-placeholder">
            {item.type === "MOVIE" ? <Film /> : <Tv />}
            <span>Artwork unavailable</span>
          </div>
        )}
        <span className="media-badge">
          {item.type === "MOVIE"
            ? "Movie"
            : item.seriesKind === "LIMITED"
              ? "Miniseries"
              : "Series"}
        </span>
        {item.isAdult ? <span className="adult-badge">18+</span> : null}
      </Link>
      <div className="card-copy">
        <Link href={`/title/${item.slug}`}>
          <h3>{item.title}</h3>
        </Link>
        <div className="card-meta">
          <span>
            <CalendarDays size={14} /> {year}
          </span>
          {item.rating !== null && (item.voteCount ?? 0) >= MIN_VOTES ? (
            <span className="rating">
              <Star size={14} fill="currentColor" /> {item.rating.toFixed(1)}
            </span>
          ) : (
            <span>Few votes</span>
          )}
        </div>
        {item.genres.length ? (
          <p className="genre-line">
            {item.genres
              .slice(0, 2)
              .map((genre) => genre.name)
              .join(" · ")}
          </p>
        ) : null}
      </div>
    </article>
  );
}
