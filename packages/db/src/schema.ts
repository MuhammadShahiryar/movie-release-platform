import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
};

export const workTypeEnum = pgEnum("work_type", ["MOVIE", "SERIES"]);
export const seriesKindEnum = pgEnum("series_kind", [
  "REGULAR",
  "LIMITED",
  "ANTHOLOGY",
  "SOAP",
  "WEB_SERIES",
  "OTHER",
]);
export const publicationStatusEnum = pgEnum("publication_status", [
  "DRAFT",
  "IN_REVIEW",
  "PUBLISHED",
  "UNPUBLISHED",
  "REJECTED",
]);
export const releaseTypeEnum = pgEnum("release_type", [
  "GLOBAL_THEATRICAL_PREMIERE",
  "THEATRICAL",
  "STREAMING",
  "DIGITAL_PURCHASE",
  "PHYSICAL",
  "TV_BROADCAST",
  "FESTIVAL",
  "OTHER",
]);
export const datePrecisionEnum = pgEnum("date_precision", [
  "DAY",
  "MONTH",
  "YEAR",
  "TBA",
]);
export const sourceNameEnum = pgEnum("source_name", ["TMDB", "MANUAL"]);
export const reviewStatusEnum = pgEnum("review_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "SUPERSEDED",
]);
export const jobStatusEnum = pgEnum("job_status", [
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "DEAD_LETTER",
  "CANCELLED",
]);
export const tokenPurposeEnum = pgEnum("token_purpose", [
  "EMAIL_VERIFICATION",
  "PASSWORD_RESET",
  "EMAIL_CHANGE",
]);
export const watchlistStatusEnum = pgEnum("watchlist_status", [
  "WATCHLIST",
  "WATCHING",
  "WATCHED",
  "DROPPED",
]);

export const dateChangeScopeEnum = pgEnum("date_change_scope", [
  "PRIMARY",
  "RELEASE",
  "SEASON",
]);
export const dateChangeKindEnum = pgEnum("date_change_kind", [
  "ADDED",
  "DATE_SET",
  "DATE_CHANGED",
  "DATE_REMOVED",
]);

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    permissions: jsonb("permissions")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    ...timestamps,
  },
  (table) => [uniqueIndex("roles_slug_unique").on(table.slug)],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    displayName: text("display_name"),
    preferredCountryCode: char("preferred_country_code", { length: 2 }),
    preferredLocale: text("preferred_locale"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    deletionRequestedAt: timestamp("deletion_requested_at", {
      withTimezone: true,
    }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("users_email_lower_unique").on(sql`lower(${table.email})`),
    index("users_deleted_at_idx").on(table.deletedAt),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    grantedByUserId: uuid("granted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").defaultRandom().notNull(),
    userAgentSummary: text("user_agent_summary"),
    ipPrefixOrHash: text("ip_prefix_or_hash"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokeReason: text("revoke_reason"),
    ...timestamps,
  },
  (table) => [
    index("auth_sessions_user_idx").on(table.userId, table.revokedAt),
    index("auth_sessions_family_idx").on(table.familyId),
  ],
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => authSessions.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    parentTokenId: uuid("parent_token_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("refresh_tokens_hash_unique").on(table.tokenHash),
    index("refresh_tokens_session_idx").on(table.sessionId, table.expiresAt),
  ],
);

export const oneTimeTokens = pgTable(
  "one_time_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: tokenPurposeEnum("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    pendingValue: text("pending_value"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("one_time_tokens_hash_unique").on(table.tokenHash),
    index("one_time_tokens_user_purpose_idx").on(
      table.userId,
      table.purpose,
      table.expiresAt,
    ),
  ],
);

export const countries = pgTable("countries", {
  code: char("code", { length: 2 }).primaryKey(),
  name: text("name").notNull(),
  isEnabled: boolean("is_enabled").default(true).notNull(),
});

export const languages = pgTable("languages", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  isEnabled: boolean("is_enabled").default(true).notNull(),
});

export const works = pgTable(
  "works",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: workTypeEnum("type").notNull(),
    seriesKind: seriesKindEnum("series_kind"),
    canonicalTitle: text("canonical_title").notNull(),
    originalTitle: text("original_title"),
    slug: text("slug").notNull(),
    overview: text("overview"),
    originalLanguageCode: text("original_language_code").references(
      () => languages.code,
      { onDelete: "set null" },
    ),
    productionStatus: text("production_status"),
    firstKnownDate: date("first_known_date", { mode: "string" }),
    posterPath: text("poster_path"),
    backdropPath: text("backdrop_path"),
    isAdult: boolean("is_adult").default(false).notNull(),
    runtimeMinutes: integer("runtime_minutes"),
    popularity: numeric("popularity", { precision: 14, scale: 4 }),
    publicationStatus: publicationStatusEnum("publication_status")
      .default("DRAFT")
      .notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedByUserId: uuid("published_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("works_slug_unique").on(table.slug),
    index("works_public_catalog_idx").on(
      table.publicationStatus,
      table.type,
      table.firstKnownDate,
    ),
    index("works_title_trgm_idx").using(
      "gin",
      sql`${table.canonicalTitle} gin_trgm_ops`,
    ),
    check(
      "works_series_kind_check",
      sql`${table.type} = 'SERIES' OR ${table.seriesKind} IS NULL`,
    ),
    check(
      "works_runtime_nonnegative_check",
      sql`${table.runtimeMinutes} IS NULL OR ${table.runtimeMinutes} >= 0`,
    ),
    check(
      "works_popularity_nonnegative_check",
      sql`${table.popularity} IS NULL OR ${table.popularity} >= 0`,
    ),
  ],
);

export const workTranslations = pgTable(
  "work_translations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    title: text("title").notNull(),
    overview: text("overview"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("work_translations_work_locale_unique").on(
      table.workId,
      table.locale,
    ),
  ],
);

export const alternateTitles = pgTable(
  "alternate_titles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    countryCode: char("country_code", { length: 2 }).references(
      () => countries.code,
      { onDelete: "set null" },
    ),
    titleType: text("title_type"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("alternate_titles_work_idx").on(table.workId)],
);

export const slugHistory = pgTable(
  "slug_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("slug_history_slug_unique").on(table.slug)],
);

export const seasons = pgTable(
  "seasons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tmdbId: text("tmdb_id"),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    seasonNumber: integer("season_number").notNull(),
    name: text("name"),
    overview: text("overview"),
    airDate: date("air_date", { mode: "string" }),
    episodeCount: integer("episode_count"),
    posterPath: text("poster_path"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("seasons_work_number_unique").on(
      table.workId,
      table.seasonNumber,
    ),
    uniqueIndex("seasons_tmdb_id_unique").on(table.tmdbId),
    check("seasons_number_nonnegative", sql`${table.seasonNumber} >= 0`),
  ],
);

export const episodes = pgTable(
  "episodes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    episodeNumber: integer("episode_number").notNull(),
    name: text("name"),
    overview: text("overview"),
    airDate: date("air_date", { mode: "string" }),
    runtimeMinutes: integer("runtime_minutes"),
    stillPath: text("still_path"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("episodes_season_number_unique").on(
      table.seasonId,
      table.episodeNumber,
    ),
    check("episodes_number_positive", sql`${table.episodeNumber} > 0`),
  ],
);

export const genres = pgTable(
  "genres",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
  },
  (table) => [uniqueIndex("genres_slug_unique").on(table.slug)],
);

export const workGenres = pgTable(
  "work_genres",
  {
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    genreId: uuid("genre_id")
      .notNull()
      .references(() => genres.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.workId, table.genreId] })],
);

export const workCountries = pgTable(
  "work_countries",
  {
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    countryCode: char("country_code", { length: 2 })
      .notNull()
      .references(() => countries.code, { onDelete: "cascade" }),
    relationType: text("relation_type").default("PRODUCTION").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.workId, table.countryCode, table.relationType],
    }),
  ],
);

export const workLanguages = pgTable(
  "work_languages",
  {
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    languageCode: text("language_code")
      .notNull()
      .references(() => languages.code, { onDelete: "cascade" }),
    relationType: text("relation_type").default("SPOKEN").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.workId, table.languageCode, table.relationType],
    }),
  ],
);

export const editorialCollections = pgTable(
  "editorial_collections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    publicationStatus: publicationStatusEnum("publication_status")
      .default("DRAFT")
      .notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex("editorial_collections_slug_unique").on(table.slug)],
);

export const editorialCollectionWorks = pgTable(
  "editorial_collection_works",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => editorialCollections.id, { onDelete: "cascade" }),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    position: integer("position").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.workId] }),
    index("editorial_collection_position_idx").on(
      table.collectionId,
      table.position,
    ),
  ],
);

export const sourceRecords = pgTable(
  "source_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: sourceNameEnum("source").notNull(),
    externalKind: text("external_kind").notNull(),
    externalId: text("external_id").notNull(),
    canonicalEntityType: text("canonical_entity_type").notNull(),
    canonicalEntityId: uuid("canonical_entity_id"),
    sourceUrl: text("source_url"),
    payloadHash: text("payload_hash"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
    sourceUpdatedAt: timestamp("source_updated_at", { withTimezone: true }),
    retentionUntil: timestamp("retention_until", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("source_records_external_unique").on(
      table.source,
      table.externalKind,
      table.externalId,
    ),
    index("source_records_canonical_idx").on(
      table.canonicalEntityType,
      table.canonicalEntityId,
    ),
  ],
);

export const sourcePayloads = pgTable(
  "source_payloads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceRecordId: uuid("source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "cascade" }),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    payloadHash: text("payload_hash").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
    retentionUntil: timestamp("retention_until", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [index("source_payloads_retention_idx").on(table.retentionUntil)],
);

export const manualOverrides = pgTable(
  "manual_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    fieldName: text("field_name").notNull(),
    value: jsonb("value").$type<unknown>().notNull(),
    reason: text("reason").notNull(),
    status: reviewStatusEnum("status").default("PENDING").notNull(),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("manual_overrides_entity_idx").on(
      table.entityType,
      table.entityId,
      table.fieldName,
      table.status,
    ),
  ],
);

export const fieldProvenance = pgTable(
  "field_provenance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    fieldName: text("field_name").notNull(),
    sourceRecordId: uuid("source_record_id").references(
      () => sourceRecords.id,
      {
        onDelete: "set null",
      },
    ),
    overrideId: uuid("override_id").references(() => manualOverrides.id, {
      onDelete: "set null",
    }),
    selectedAt: timestamp("selected_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("field_provenance_entity_field_unique").on(
      table.entityType,
      table.entityId,
      table.fieldName,
    ),
    check(
      "field_provenance_source_check",
      sql`num_nonnulls(${table.sourceRecordId}, ${table.overrideId}) = 1`,
    ),
  ],
);

export const mergeCandidates = pgTable(
  "merge_candidates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leftSourceRecordId: uuid("left_source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "cascade" }),
    rightSourceRecordId: uuid("right_source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "cascade" }),
    score: numeric("score", { precision: 5, scale: 4 }).notNull(),
    evidence: jsonb("evidence")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: reviewStatusEnum("status").default("PENDING").notNull(),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("merge_candidates_pair_unique").on(
      table.leftSourceRecordId,
      table.rightSourceRecordId,
    ),
    index("merge_candidates_status_idx").on(table.status, table.createdAt),
    check(
      "merge_candidates_distinct_check",
      sql`${table.leftSourceRecordId} <> ${table.rightSourceRecordId}`,
    ),
  ],
);

export const watchProviders = pgTable(
  "watch_providers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: sourceNameEnum("source").notNull(),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    logoPath: text("logo_path"),
  },
  (table) => [
    uniqueIndex("watch_providers_source_external_unique").on(
      table.source,
      table.externalId,
    ),
  ],
);

export const releaseEvents = pgTable(
  "release_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    seasonId: uuid("season_id").references(() => seasons.id, {
      onDelete: "cascade",
    }),
    episodeId: uuid("episode_id").references(() => episodes.id, {
      onDelete: "cascade",
    }),
    countryCode: char("country_code", { length: 2 }).references(
      () => countries.code,
      { onDelete: "restrict" },
    ),
    releaseType: releaseTypeEnum("release_type").notNull(),
    releaseDate: date("release_date", { mode: "string" }),
    datePrecision: datePrecisionEnum("date_precision").notNull(),
    windowStart: date("window_start", { mode: "string" }),
    windowEnd: date("window_end", { mode: "string" }),
    providerId: uuid("provider_id").references(() => watchProviders.id, {
      onDelete: "set null",
    }),
    sourceRecordId: uuid("source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "restrict" }),
    sourceOccurrenceKey: text("source_occurrence_key").notNull(),
    isConfirmed: boolean("is_confirmed").default(false).notNull(),
    isPublished: boolean("is_published").default(false).notNull(),
    notes: text("notes"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("release_events_source_occurrence_unique").on(
      table.sourceRecordId,
      table.sourceOccurrenceKey,
    ),
    index("release_events_discovery_idx").on(
      table.countryCode,
      table.releaseType,
      table.releaseDate,
      table.isPublished,
    ),
    check(
      "release_events_child_scope_check",
      sql`num_nonnulls(${table.seasonId}, ${table.episodeId}) <= 1`,
    ),
    check(
      "release_events_day_date_check",
      sql`${table.datePrecision} <> 'DAY' OR ${table.releaseDate} IS NOT NULL`,
    ),
    check(
      "release_events_global_country_check",
      sql`${table.releaseType} <> 'GLOBAL_THEATRICAL_PREMIERE' OR ${table.countryCode} IS NULL`,
    ),
  ],
);

export const dateChanges = pgTable(
  "date_changes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    scope: dateChangeScopeEnum("scope").notNull(),
    kind: dateChangeKindEnum("kind").notNull(),
    seasonNumber: integer("season_number"),
    countryCode: char("country_code", { length: 2 }).references(
      () => countries.code,
      { onDelete: "restrict" },
    ),
    releaseType: releaseTypeEnum("release_type"),
    previousDate: date("previous_date", { mode: "string" }),
    newDate: date("new_date", { mode: "string" }),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("date_changes_work_detected_idx").on(table.workId, table.detectedAt),
    index("date_changes_detected_idx").on(table.detectedAt),
  ],
);

/** Titles the owner wants alerts for. */
export const follows = pgTable("follows", {
  workId: uuid("work_id")
    .primaryKey()
    .references(() => works.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  newsCheckedAt: timestamp("news_checked_at", { withTimezone: true }),
});

/**
 * Dates announced in public but missing from the catalog provider. They count
 * only once approved, and the provider's own date always takes precedence.
 */
export const announcedDates = pgTable(
  "announced_dates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    seasonNumber: integer("season_number"),
    date: date("date", { mode: "string" }).notNull(),
    precision: datePrecisionEnum("precision").notNull(),
    origin: text("origin").notNull(),
    url: text("url"),
    quote: text("quote"),
    status: reviewStatusEnum("status").default("PENDING").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (table) => [
    unique("announced_dates_subject_unique")
      .on(table.workId, table.seasonNumber, table.date, table.precision)
      .nullsNotDistinct(),
    index("announced_dates_status_idx").on(table.status, table.workId),
  ],
);

/** Headlines about the next season or release of a followed title. */
export const titleNews = pgTable(
  "title_news",
  {
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    source: text("source").notNull(),
    headline: text("headline").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.url] }),
    index("title_news_published_idx").on(table.publishedAt),
  ],
);

/** What has already been delivered, so an alert is never repeated. */
export const sentAlerts = pgTable(
  "sent_alerts",
  {
    channel: text("channel").notNull(),
    alertKey: text("alert_key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.channel, table.alertKey] })],
);

export const sourceRatings = pgTable(
  "source_ratings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    source: sourceNameEnum("source").notNull(),
    ratingValue: numeric("rating_value", { precision: 6, scale: 3 }).notNull(),
    ratingScale: numeric("rating_scale", { precision: 6, scale: 3 }).notNull(),
    voteCount: integer("vote_count"),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    sourceRecordId: uuid("source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "restrict" }),
  },
  (table) => [
    uniqueIndex("source_ratings_observation_unique").on(
      table.workId,
      table.source,
      table.measuredAt,
    ),
  ],
);

export const workWatchOffers = pgTable(
  "work_watch_offers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    watchProviderId: uuid("watch_provider_id")
      .notNull()
      .references(() => watchProviders.id, { onDelete: "cascade" }),
    countryCode: char("country_code", { length: 2 })
      .notNull()
      .references(() => countries.code, { onDelete: "restrict" }),
    offerType: text("offer_type").notNull(),
    sourceRecordId: uuid("source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "restrict" }),
    destinationUrl: text("destination_url"),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("work_watch_offers_observation_unique").on(
      table.sourceRecordId,
      table.countryCode,
      table.watchProviderId,
      table.offerType,
    ),
    index("work_watch_offers_lookup_idx").on(
      table.workId,
      table.countryCode,
      table.observedAt,
    ),
  ],
);

export const publicationReviews = pgTable(
  "publication_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    fromStatus: publicationStatusEnum("from_status").notNull(),
    toStatus: publicationStatusEnum("to_status").notNull(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reviewerUserId: uuid("reviewer_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("publication_reviews_entity_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
  ],
);

export const ingestionJobs = pgTable(
  "ingestion_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: sourceNameEnum("provider").notNull(),
    jobType: text("job_type").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: jobStatusEnum("status").default("PENDING").notNull(),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    attemptCount: integer("attempt_count").default(0).notNull(),
    recordsFound: integer("records_found").default(0).notNull(),
    recordsCreated: integer("records_created").default(0).notNull(),
    recordsUpdated: integer("records_updated").default(0).notNull(),
    warningCount: integer("warning_count").default(0).notNull(),
    errorCode: text("error_code"),
    errorSummary: text("error_summary"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("ingestion_jobs_idempotency_unique").on(table.idempotencyKey),
    index("ingestion_jobs_schedule_idx").on(table.status, table.scheduledFor),
    index("ingestion_jobs_heartbeat_idx").on(table.status, table.heartbeatAt),
  ],
);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventType: text("event_type").notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    availableAt: timestamp("available_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    attemptCount: integer("attempt_count").default(0).notNull(),
    lastError: text("last_error"),
  },
  (table) => [
    uniqueIndex("outbox_events_dedupe_unique").on(table.dedupeKey),
    index("outbox_events_pending_idx").on(
      table.publishedAt,
      table.availableAt,
      table.occurredAt,
    ),
  ],
);

export const userWatchlist = pgTable(
  "user_watchlist",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    status: watchlistStatusEnum("status").default("WATCHLIST").notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("user_watchlist_user_work_unique").on(
      table.userId,
      table.workId,
    ),
    index("user_watchlist_user_updated_idx").on(table.userId, table.updatedAt),
  ],
);

export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workId: uuid("work_id").references(() => works.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    minimumRating: numeric("minimum_rating", { precision: 6, scale: 3 }),
    minimumVoteCount: integer("minimum_vote_count"),
    notifyBeforeDays: smallint("notify_before_days"),
    isActive: boolean("is_active").default(true).notNull(),
    ...timestamps,
  },
  (table) => [index("notification_preferences_user_idx").on(table.userId)],
);

export const notificationOccurrences = pgTable(
  "notification_occurrences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    occurrenceKey: text("occurrence_key").notNull(),
    workId: uuid("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    releaseEventId: uuid("release_event_id").references(
      () => releaseEvents.id,
      {
        onDelete: "set null",
      },
    ),
    notificationType: text("notification_type").notNull(),
    effectiveDate: date("effective_date", { mode: "string" }),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("notification_occurrences_key_unique").on(table.occurrenceKey),
  ],
);

export const userNotifications = pgTable(
  "user_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    occurrenceId: uuid("occurrence_id")
      .notNull()
      .references(() => notificationOccurrences.id, { onDelete: "cascade" }),
    preferenceId: uuid("preference_id").references(
      () => notificationPreferences.id,
      { onDelete: "set null" },
    ),
    message: text("message").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("user_notifications_delivery_unique").on(
      table.userId,
      table.occurrenceId,
      table.preferenceId,
    ),
    index("user_notifications_inbox_idx").on(
      table.userId,
      table.readAt,
      table.createdAt,
    ),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
    requestId: text("request_id"),
    ipPrefixOrHash: text("ip_prefix_or_hash"),
    userAgentSummary: text("user_agent_summary"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("audit_logs_entity_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
    index("audit_logs_actor_idx").on(table.actorUserId, table.createdAt),
  ],
);
