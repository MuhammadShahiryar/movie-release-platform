import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { CatalogGrid } from "./catalog-grid";
import { getCatalog } from "@/lib/api";

type SearchParameters = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function paginationHref(
  pathname: string,
  parameters: Record<string, string | undefined>,
  page: number,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(parameters)) {
    if (value && key !== "page") search.set(key, value);
  }
  search.set("page", String(page));
  return `${pathname}?${search.toString()}`;
}

export async function CatalogPage({
  heading,
  description,
  type,
  pathname,
  searchParams,
}: {
  heading: string;
  description: string;
  type?: "movie" | "tv";
  pathname: string;
  searchParams: Promise<SearchParameters>;
}) {
  const raw = await searchParams;
  const parameters = {
    type,
    q: first(raw.q),
    year: first(raw.year),
    country: first(raw.country),
    genre: first(raw.genre),
    sort: first(raw.sort) ?? "popularity",
    order: first(raw.order),
    page: first(raw.page) ?? "1",
    limit: "24",
  };
  const catalog = await getCatalog(parameters);
  if (catalog.meta.total > 0 && catalog.meta.page > catalog.meta.totalPages) {
    redirect(paginationHref(pathname, parameters, catalog.meta.totalPages));
  }

  return (
    <div className="page-container catalog-page">
      <div className="page-title">
        <span className="eyebrow">Database catalog</span>
        <h1>{heading}</h1>
        <p>{description}</p>
      </div>

      <form className="filter-bar" action={pathname}>
        <label className="filter-search">
          <Search size={17} />
          <span className="sr-only">Search titles</span>
          <input
            name="q"
            defaultValue={parameters.q}
            placeholder="Search titles…"
            maxLength={120}
          />
        </label>
        <label>
          <span>Year</span>
          <input
            name="year"
            type="number"
            min={1870}
            max={2200}
            step={1}
            defaultValue={parameters.year}
            placeholder="Any"
          />
        </label>
        <label>
          <span>Country</span>
          <input
            name="country"
            defaultValue={parameters.country}
            placeholder="Any"
            maxLength={2}
            pattern="[A-Za-z]{2}"
            title="Two-letter country code, for example US or PK"
          />
        </label>
        <label>
          <span>Genre</span>
          <input
            name="genre"
            defaultValue={parameters.genre}
            placeholder="e.g. Science fiction"
            maxLength={80}
          />
        </label>
        <label>
          <span>Sort</span>
          <select name="sort" defaultValue={parameters.sort}>
            <option value="popularity">Popularity</option>
            <option value="rating">Rating</option>
            <option value="release_date">Release date</option>
            <option value="title">Title</option>
            <option value="recently_added">Recently added</option>
          </select>
        </label>
        <label>
          <span>Direction</span>
          <select name="order" defaultValue={parameters.order ?? ""}>
            <option value="">Default</option>
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </label>
        <button type="submit">Apply</button>
      </form>

      <div className="results-heading">
        <p>
          <strong>{catalog.meta.total.toLocaleString()}</strong> titles found
        </p>
        <span>
          Page {catalog.meta.page} of {catalog.meta.totalPages}
        </span>
      </div>

      <CatalogGrid items={catalog.data} />

      {catalog.meta.totalPages > 1 ? (
        <nav className="pagination" aria-label="Catalog pagination">
          {catalog.meta.page > 1 ? (
            <Link
              href={paginationHref(pathname, parameters, catalog.meta.page - 1)}
            >
              Previous
            </Link>
          ) : (
            <span aria-disabled="true">Previous</span>
          )}
          <strong>{catalog.meta.page}</strong>
          {catalog.meta.page < catalog.meta.totalPages ? (
            <Link
              href={paginationHref(pathname, parameters, catalog.meta.page + 1)}
            >
              Next
            </Link>
          ) : (
            <span aria-disabled="true">Next</span>
          )}
        </nav>
      ) : null}
    </div>
  );
}
