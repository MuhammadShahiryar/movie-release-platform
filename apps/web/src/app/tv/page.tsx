import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogPage } from "@/components/catalog-page";
import { CatalogSkeleton } from "@/components/catalog-skeleton";

export const metadata: Metadata = { title: "Television" };

export default function TelevisionPage({ searchParams }: PageProps<"/tv">) {
  return (
    <Suspense
      fallback={
        <div className="page-container catalog-page">
          <CatalogSkeleton />
        </div>
      }
    >
      <CatalogPage
        heading="Television, mapped globally"
        description="Explore ongoing series, completed shows, web series, and miniseries from every available origin."
        type="tv"
        pathname="/tv"
        searchParams={searchParams}
      />
    </Suspense>
  );
}
