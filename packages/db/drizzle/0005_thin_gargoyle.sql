CREATE TABLE "announced_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"work_id" uuid NOT NULL,
	"season_number" integer,
	"date" date NOT NULL,
	"precision" date_precision NOT NULL,
	"origin" text NOT NULL,
	"url" text,
	"quote" text,
	"status" "review_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "announced_dates_subject_unique" UNIQUE NULLS NOT DISTINCT("work_id","season_number","date","precision")
);
--> statement-breakpoint
CREATE TABLE "title_news" (
	"work_id" uuid NOT NULL,
	"url" text NOT NULL,
	"source" text NOT NULL,
	"headline" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"found_at" timestamp with time zone NOT NULL,
	CONSTRAINT "title_news_work_id_url_pk" PRIMARY KEY("work_id","url")
);
--> statement-breakpoint
ALTER TABLE "follows" ADD COLUMN "news_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "announced_dates" ADD CONSTRAINT "announced_dates_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_news" ADD CONSTRAINT "title_news_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announced_dates_status_idx" ON "announced_dates" USING btree ("status","work_id");--> statement-breakpoint
CREATE INDEX "title_news_published_idx" ON "title_news" USING btree ("published_at");