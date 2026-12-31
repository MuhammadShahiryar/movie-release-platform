/**
 * TMDb names movie and series genres differently ("Action" and "Action &
 * Adventure"), so one choice here covers both.
 */
export const GENRE_GROUPS = [
  {
    id: "action",
    label: "Action & adventure",
    slugs: ["action", "adventure", "action-adventure"],
  },
  { id: "comedy", label: "Comedy", slugs: ["comedy"] },
  { id: "crime", label: "Crime", slugs: ["crime"] },
  { id: "drama", label: "Drama", slugs: ["drama", "soap"] },
  { id: "thriller", label: "Thriller", slugs: ["thriller"] },
  { id: "mystery", label: "Mystery", slugs: ["mystery"] },
  { id: "horror", label: "Horror", slugs: ["horror"] },
  { id: "romance", label: "Romance", slugs: ["romance"] },
  {
    id: "scifi",
    label: "Sci-fi & fantasy",
    slugs: ["science-fiction", "fantasy", "sci-fi-fantasy"],
  },
  {
    id: "history",
    label: "History & war",
    slugs: ["history", "war", "war-politics", "western"],
  },
  { id: "family", label: "Family & kids", slugs: ["family", "kids"] },
  { id: "animation", label: "Animation", slugs: ["animation"] },
  { id: "music", label: "Music", slugs: ["music"] },
  { id: "documentary", label: "Documentary", slugs: ["documentary"] },
] as const;
