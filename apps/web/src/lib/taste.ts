import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";
import { GENRE_GROUPS } from "./genre-groups";

export const TASTE_COOKIE = "taste";

const tasteSchema = z.object({
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(30),
  languages: z.array(z.string().regex(/^[a-z]{2,3}$/)).max(30),
  genres: z
    .array(z.string())
    .transform((values) =>
      values.filter((value) => GENRE_GROUPS.some(({ id }) => id === value)),
    ),
});

export type Taste = z.infer<typeof tasteSchema>;

export function parseTaste(value: unknown): Taste | null {
  const result = tasteSchema.safeParse(value);
  if (!result.success) return null;
  const { countries, languages, genres } = result.data;
  return countries.length || languages.length || genres.length
    ? result.data
    : null;
}

export async function getTaste(): Promise<Taste | null> {
  const value = (await cookies()).get(TASTE_COOKIE)?.value;
  if (!value) return null;
  try {
    return parseTaste(JSON.parse(value));
  } catch {
    return null;
  }
}

export function tasteParameters(taste: Taste | null) {
  if (!taste) return {};
  return {
    country: taste.countries.join(",") || undefined,
    language: taste.languages.join(",") || undefined,
    genre:
      GENRE_GROUPS.filter(({ id }) => taste.genres.includes(id))
        .flatMap(({ slugs }) => slugs)
        .join(",") || undefined,
  };
}
