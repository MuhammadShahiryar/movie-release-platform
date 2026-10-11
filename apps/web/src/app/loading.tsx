import { CatalogSkeleton } from "@/components/catalog-skeleton";

export default function Loading() {
  return (
    <div className="page-container catalog-page">
      <CatalogSkeleton count={12} />
    </div>
  );
}
