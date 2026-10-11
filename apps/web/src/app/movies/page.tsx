import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogPage } from "@/components/catalog-page";
import { CatalogSkeleton } from "@/components/catalog-skeleton";

export const metadata: Metadata = { title: "Movies" };

export default function MoviesPage({ searchParams }: PageProps<"/movies">) {
  return (
    <Suspense
      fallback={
        <div className="page-container catalog-page">
          <CatalogSkeleton />
        </div>
      }
    >
      <CatalogPage
        heading="Movies without borders"
        description="Browse films from the full synchronized catalog, with source-aware release dates and availability."
        type="movie"
        pathname="/movies"
        searchParams={searchParams}
      />
    </Suspense>
  );
}
