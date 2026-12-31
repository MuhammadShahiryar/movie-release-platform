import Link from "next/link";
import { Database, Heart, Menu, Search } from "lucide-react";

export function SiteHeader() {
  const showDevelopmentStatus = process.env.NODE_ENV !== "production";

  return (
    <header className="site-header">
      <div className="page-container header-inner">
        <Link href="/" className="brand" aria-label="Reel Atlas home">
          <span className="brand-mark">RA</span>
          <span>
            Reel <strong>Atlas</strong>
          </span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/upcoming">Upcoming</Link>
          <Link href="/movies">Movies</Link>
          <Link href="/tv">Series</Link>
          <Link href="/following">Following</Link>
          <Link href="/search">Search</Link>
          {showDevelopmentStatus ? (
            <Link href="/dev/sync">Sync status</Link>
          ) : null}
        </nav>
        <details className="mobile-menu">
          <summary aria-label="Open navigation menu">
            <Menu size={18} /> <span>Menu</span>
          </summary>
          <nav aria-label="Mobile navigation">
            <Link href="/upcoming">Upcoming</Link>
            <Link href="/movies">Movies</Link>
            <Link href="/tv">Series</Link>
            <Link href="/taste">My taste</Link>
            <Link href="/following">Following</Link>
            <Link href="/search">Search</Link>
            <Link href="/credits">Credits</Link>
            {showDevelopmentStatus ? (
              <Link href="/dev/sync">Sync status</Link>
            ) : null}
          </nav>
        </details>
        <div className="header-actions">
          <Link
            className="icon-link"
            href="/search"
            aria-label="Search catalog"
          >
            <Search size={18} />
          </Link>
          <Link className="catalog-pill" href="/taste">
            <Heart size={17} /> My taste
          </Link>
          {showDevelopmentStatus ? (
            <Link
              className="sync-icon"
              href="/dev/sync"
              aria-label="Data synchronization status"
            >
              <Database size={18} />
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
