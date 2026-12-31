export interface CatalogCountry {
  code: string;
  name: string;
  /** Pages of all-time favourites to import per media kind (20 per page). */
  favouritePages: { movie: number; tv: number };
}

/** The cinemas this catalog follows. Everything else is out of scope. */
export const CATALOG_COUNTRIES: readonly CatalogCountry[] = [
  { code: "PK", name: "Pakistan", favouritePages: { movie: 5, tv: 15 } },
  { code: "IN", name: "India", favouritePages: { movie: 4, tv: 3 } },
  { code: "KR", name: "South Korea", favouritePages: { movie: 5, tv: 8 } },
  { code: "TR", name: "Turkey", favouritePages: { movie: 4, tv: 6 } },
  { code: "US", name: "United States", favouritePages: { movie: 8, tv: 8 } },
  { code: "GB", name: "United Kingdom", favouritePages: { movie: 4, tv: 6 } },
  { code: "ES", name: "Spain", favouritePages: { movie: 3, tv: 4 } },
  { code: "DE", name: "Germany", favouritePages: { movie: 3, tv: 3 } },
  { code: "FR", name: "France", favouritePages: { movie: 3, tv: 3 } },
  { code: "SE", name: "Sweden", favouritePages: { movie: 2, tv: 2 } },
  { code: "AU", name: "Australia", favouritePages: { movie: 2, tv: 2 } },
  { code: "RU", name: "Russia", favouritePages: { movie: 3, tv: 3 } },
];

/** India is imported per language so no single industry crowds out the rest. */
export const INDIAN_LANGUAGES = [
  "hi",
  "te",
  "ta",
  "kn",
  "ml",
  "pa",
  "bn",
  "mr",
] as const;

export const EXCLUDED_LANGUAGES = ["ja", "zh", "cn"] as const;

/** Streaming availability is stored only for these countries. */
export const WATCH_REGIONS: readonly string[] = [
  ...CATALOG_COUNTRIES.map((country) => country.code),
  "AE",
  "CA",
  "DK",
  "SA",
];
