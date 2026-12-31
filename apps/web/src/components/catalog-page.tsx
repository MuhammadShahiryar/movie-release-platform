import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { CatalogGrid } from "./catalog-grid";
import { getCatalog, getFacets } from "@/lib/api";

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

function FilterSelect({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value: string | undefined;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label>
      <span>{label}</span>
      <select name={name} defaultValue={value ?? ""}>
        <option value="">Any</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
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
    language: first(raw.language),
    sort: first(raw.sort) ?? "popularity",
    order: first(raw.order),
    page: first(raw.page) ?? "1",
    limit: "24",
  };
  const [catalog, facets] = await Promise.all([
    getCatalog(parameters),
    getFacets(),
  ]);
  if (catalog.meta.total > 0 && catalog.meta.page > catalog.meta.totalPages) {
    redirect(paginationHref(pathname, parameters, catalog.meta.totalPages));
  }

  return (
    <div className="page-container catalog-page">
      <div className="page-title">
        <span className="eyebrow">Browse</span>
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
        <FilterSelect
          label="Cinema"
          name="country"
          value={parameters.country}
          options={facets.data.countries.map(({ code, name }) => ({
            value: code,
            label: name,
          }))}
        />
        <FilterSelect
          label="Language"
          name="language"
          value={parameters.language}
          options={facets.data.languages.map(({ code, name }) => ({
            value: code,
            label: name,
          }))}
        />
        <FilterSelect
          label="Genre"
          name="genre"
          value={parameters.genre}
          options={facets.data.genres.map(({ slug, name }) => ({
            value: slug,
            label: name,
          }))}
        />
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
