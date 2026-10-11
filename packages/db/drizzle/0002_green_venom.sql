ALTER TABLE "seasons" ADD COLUMN "tmdb_id" text;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "is_adult" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "runtime_minutes" integer;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "popularity" numeric(14, 4);--> statement-breakpoint
CREATE UNIQUE INDEX "seasons_tmdb_id_unique" ON "seasons" USING btree ("tmdb_id");--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_runtime_nonnegative_check" CHECK ("works"."runtime_minutes" IS NULL OR "works"."runtime_minutes" >= 0);--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_popularity_nonnegative_check" CHECK ("works"."popularity" IS NULL OR "works"."popularity" >= 0);