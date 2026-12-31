import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CatalogSkeleton } from "@/components/catalog-skeleton";
import { ReleaseGrid } from "@/components/release-grid";
import { getReleases, type ReleaseItem } from "@/lib/api";
import { displayMonth } from "@/lib/dates";
import { getTaste, tasteParameters } from "@/lib/taste";

export const metadata: Metadata = { title: "Upcoming" };

const LIMIT = 200;
const types = [
  { value: "all", label: "Everything" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
] as const;

function byMonth(items: ReleaseItem[]) {
  const months = new Map<string, ReleaseItem[]>();
  for (const item of items) {
    if (!item.date) continue;
    const month = item.date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), item]);
  }
  return [...months];
}

async function UpcomingReleases({
  searchParams,
}: Pick<PageProps<"/upcoming">, "searchParams">) {
  const [raw, taste] = await Promise.all([searchParams, getTaste()]);
  const type = types.find(({ value }) => value === raw.type)?.value ?? "all";
  const everyone = raw.scope === "all" || !taste;
  const filters = { ...(everyone ? {} : tasteParameters(taste)), type };
  const [dated, undated] = await Promise.all([
    getReleases({ ...filters, limit: String(LIMIT) }),
    getReleases({ ...filters, status: "tba", limit: "24" }),
  ]);
  const href = (nextType: string, all: boolean) =>
    `/upcoming?type=${nextType}${all ? "&scope=all" : ""}`;

  return (
    <>
      <div className="tab-row">
        <nav aria-label="Type of release">
          {types.map(({ value, label }) => (
            <Link
              key={value}
              href={href(value, everyone)}
              aria-current={value === type ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
        {taste ? (
          <Link className="text-link" href={href(type, !everyone)}>
            {everyone ? "Show only my taste" : "Show every cinema"}
          </Link>
        ) : (
          <Link className="text-link" href="/taste">
            Choose my taste
          </Link>
        )}
      </div>

      {dated.data.length ? (
        byMonth(dated.data).map(([month, items]) => (
          <section className="section-block" key={month}>
            <div className="section-heading compact">
              <h2>{displayMonth(month)}</h2>
            </div>
            <ReleaseGrid items={items} />
          </section>
        ))
      ) : (
        <div className="empty-panel">
          <span>No dates announced for this choice yet.</span>
          <p>Try every cinema, or add more to your taste.</p>
        </div>
      )}
      {dated.data.length === LIMIT ? (
        <p className="data-note">
          Showing the next {LIMIT} releases. Pick a type or taste to see further
          ahead.
        </p>
      ) : null}

      {undated.data.length ? (
        <section className="section-block">
          <div className="section-heading compact">
            <div>
              <span className="eyebrow">Announced</span>
              <h2>Waiting for a date</h2>
            </div>
          </div>
          <ReleaseGrid items={undated.data} />
        </section>
      ) : null}
    </>
  );
}

export default function UpcomingPage({ searchParams }: PageProps<"/upcoming">) {
  return (
    <div className="page-container catalog-page">
      <div className="page-title">
        <span className="eyebrow">Next six months</span>
        <h1>Coming up</h1>
        <p>Movies and new seasons, in the order they arrive.</p>
      </div>
      <Suspense fallback={<CatalogSkeleton count={12} />}>
        <UpcomingReleases searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
