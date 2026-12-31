import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Film, Tv } from "lucide-react";
import { imageUrl, type ReleaseItem } from "@/lib/api";
import { displayPeriod } from "@/lib/dates";

export function ReleaseGrid({ items }: { items: ReleaseItem[] }) {
  return (
    <div className="catalog-grid">
      {items.map((item) => {
        const poster = imageUrl(item.posterPath);
        return (
          <article
            className="catalog-card"
            key={`${item.slug}-${item.seasonNumber ?? "movie"}`}
          >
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
                {item.seasonNumber ? `Season ${item.seasonNumber}` : "Movie"}
              </span>
            </Link>
            <div className="card-copy">
              <Link href={`/title/${item.slug}`}>
                <h3>{item.title}</h3>
              </Link>
              <div className="card-meta">
                <span className="release-date">
                  <CalendarDays size={14} />{" "}
                  {item.date
                    ? displayPeriod({
                        date: item.date,
                        precision: item.precision,
                      })
                    : "Date not announced"}
                </span>
              </div>
              <p className="genre-line">
                {[
                  ...item.countries.slice(0, 1),
                  ...item.genres.slice(0, 1),
                ].join(" · ")}
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
