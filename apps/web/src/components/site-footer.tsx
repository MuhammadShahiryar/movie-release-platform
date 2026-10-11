import Link from "next/link";

export function SiteFooter() {
  const showDevelopmentStatus = process.env.NODE_ENV !== "production";

  return (
    <footer className="site-footer">
      <div className="page-container footer-inner">
        <div>
          <div className="brand footer-brand">
            <span className="brand-mark">RA</span>
            <span>Reel Atlas</span>
          </div>
          <p>International movie and television release discovery.</p>
        </div>
        <div className="footer-links">
          <Link href="/movies">Movies</Link>
          <Link href="/tv">Television</Link>
          {showDevelopmentStatus ? (
            <Link href="/dev/sync">Data status</Link>
          ) : null}
          <Link href="/credits">Credits</Link>
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noreferrer"
          >
            TMDb
          </a>
        </div>
      </div>
      <div className="page-container attribution">
        This product uses the TMDB API but is not endorsed or certified by TMDB.
        Watch-provider availability is supplied by JustWatch through TMDB.
      </div>
    </footer>
  );
}
