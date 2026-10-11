import type { CatalogItem } from "@/lib/api";
import { CatalogCard } from "./catalog-card";

export function CatalogGrid({ items }: { items: CatalogItem[] }) {
  if (!items.length) {
    return (
      <div className="empty-panel">
        <span>Nothing has landed here yet.</span>
        <p>Try a broader search, or run the controlled TMDb sample importer.</p>
      </div>
    );
  }
  return (
    <div className="catalog-grid">
      {items.map((item) => (
        <CatalogCard key={item.id} item={item} />
      ))}
    </div>
  );
}
