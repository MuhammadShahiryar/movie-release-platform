import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = { title: "Credits and data sources" };

export default function CreditsPage() {
  return (
    <div className="page-container credits-page">
      <div className="page-title">
        <span className="eyebrow">Credits and data sources</span>
        <h1>Built with trusted catalog sources.</h1>
        <p>
          Reel Atlas maintains its own application database while preserving
          source identity and attribution for imported records.
        </p>
      </div>

      <section className="credit-card">
        <a
          href="https://www.themoviedb.org/"
          target="_blank"
          rel="noreferrer"
          aria-label="Visit The Movie Database"
        >
          <Image
            src="/tmdb-logo.svg"
            alt="The Movie Database (TMDB)"
            width={273}
            height={36}
          />
        </a>
        <p>
          This product uses the TMDB API but is not endorsed or certified by
          TMDB.
        </p>
        <p>
          Movie and television metadata, artwork, release information, ratings,
          and source identifiers are supplied by TMDB.
        </p>
      </section>

      <section className="credit-card">
        <h2>Watch availability</h2>
        <p>
          Watch-provider availability is supplied by JustWatch through TMDB.
          Availability is regional, can change over time, and may not include a
          direct provider deep link.
        </p>
      </section>
    </div>
  );
}
