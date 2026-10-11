export function CatalogSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="catalog-grid" aria-label="Loading catalog">
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-card" key={index}>
          <div className="skeleton-poster" />
          <div className="skeleton-line skeleton-line-wide" />
          <div className="skeleton-line" />
        </div>
      ))}
    </div>
  );
}
