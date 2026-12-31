CREATE TYPE "public"."date_change_kind" AS ENUM('ADDED', 'DATE_SET', 'DATE_CHANGED', 'DATE_REMOVED');--> statement-breakpoint
CREATE TYPE "public"."date_change_scope" AS ENUM('PRIMARY', 'RELEASE', 'SEASON');--> statement-breakpoint
CREATE TABLE "date_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_id" uuid NOT NULL,
	"scope" date_change_scope NOT NULL,
	"kind" date_change_kind NOT NULL,
	"season_number" integer,
	"country_code" char(2),
	"release_type" "release_type",
	"previous_date" date,
	"new_date" date,
	"detected_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "date_changes" ADD CONSTRAINT "date_changes_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_changes" ADD CONSTRAINT "date_changes_country_code_countries_code_fk" FOREIGN KEY ("country_code") REFERENCES "public"."countries"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "date_changes_work_detected_idx" ON "date_changes" USING btree ("work_id","detected_at");--> statement-breakpoint
CREATE INDEX "date_changes_detected_idx" ON "date_changes" USING btree ("detected_at");