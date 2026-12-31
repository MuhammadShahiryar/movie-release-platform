import { sql } from "drizzle-orm";
import type { Database } from "./client.js";
import { countries, languages, roles } from "./schema.js";

const roleSeeds = [
  {
    slug: "USER",
    name: "User",
    permissions: ["catalog:browse", "watchlist:manage-own"],
  },
  {
    slug: "VIEWER",
    name: "Viewer",
    permissions: [
      "catalog:browse",
      "watchlist:manage-own",
      "admin:view",
      "audit:view-scoped",
    ],
  },
  {
    slug: "EDITOR",
    name: "Editor",
    permissions: [
      "catalog:browse",
      "watchlist:manage-own",
      "admin:view",
      "work:draft-write",
      "work:submit-review",
    ],
  },
  {
    slug: "ADMIN",
    name: "Admin",
    permissions: [
      "catalog:browse",
      "watchlist:manage-own",
      "admin:view",
      "work:draft-write",
      "work:submit-review",
      "work:review-publish",
      "ingestion:run",
      "merge:review",
      "override:review",
      "user:manage-limited",
      "audit:view-scoped",
    ],
  },
  {
    slug: "SUPER_ADMIN",
    name: "Super Admin",
    permissions: [
      "catalog:browse",
      "watchlist:manage-own",
      "admin:view",
      "work:draft-write",
      "work:submit-review",
      "work:review-publish",
      "work:self-review-publish",
      "ingestion:run",
      "merge:review",
      "override:review",
      "user:manage",
      "admin-role:manage",
      "provider:manage",
      "audit:view",
    ],
  },
] as const;

const countrySeeds = [
  { code: "PK", name: "Pakistan" },
  { code: "IN", name: "India" },
  { code: "KR", name: "South Korea" },
  { code: "TR", name: "Turkey" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "ES", name: "Spain" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "SE", name: "Sweden" },
  { code: "AU", name: "Australia" },
  { code: "RU", name: "Russia" },
] as const;

const languageSeeds = [
  { code: "en", name: "English" },
  { code: "ur", name: "Urdu" },
  { code: "hi", name: "Hindi" },
  { code: "ko", name: "Korean" },
  { code: "bn", name: "Bengali" },
  { code: "pa", name: "Punjabi" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "ml", name: "Malayalam" },
  { code: "kn", name: "Kannada" },
  { code: "mr", name: "Marathi" },
  { code: "sv", name: "Swedish" },
  { code: "ru", name: "Russian" },
  { code: "ar", name: "Arabic" },
  { code: "fa", name: "Persian" },
  { code: "tr", name: "Turkish" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "pt", name: "Portuguese" },
] as const;

export async function seedDatabase(db: Database) {
  await db
    .insert(countries)
    .values(countrySeeds.map((country) => ({ ...country, isEnabled: true })))
    .onConflictDoUpdate({
      target: countries.code,
      set: {
        name: sql`excluded.name`,
        isEnabled: true,
      },
    });

  await db
    .insert(languages)
    .values(languageSeeds.map((language) => ({ ...language, isEnabled: true })))
    .onConflictDoUpdate({
      target: languages.code,
      set: {
        name: sql`excluded.name`,
        isEnabled: true,
      },
    });

  for (const role of roleSeeds) {
    await db
      .insert(roles)
      .values({ ...role, permissions: [...role.permissions] })
      .onConflictDoUpdate({
        target: roles.slug,
        set: {
          name: role.name,
          permissions: [...role.permissions],
          updatedAt: new Date(),
        },
      });
  }

  return {
    countries: countrySeeds.length,
    languages: languageSeeds.length,
    roles: roleSeeds.length,
  };
}
