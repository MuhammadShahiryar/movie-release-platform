import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogPage } from "@/components/catalog-page";
import { CatalogSkeleton } from "@/components/catalog-skeleton";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <Suspense
      fallback={
        <div className="page-container catalog-page">
          <CatalogSkeleton />
        </div>
      }
    >
      <CatalogPage
        heading="Search the atlas"
        description="Search movies and television already synchronized into the application database."
        pathname="/search"
        searchParams={searchParams}
      />
    </Suspense>
  );
}
