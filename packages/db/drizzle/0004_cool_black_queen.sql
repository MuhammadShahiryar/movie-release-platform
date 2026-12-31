CREATE TABLE "follows" (
	"work_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sent_alerts" (
	"channel" text NOT NULL,
	"alert_key" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sent_alerts_channel_alert_key_pk" PRIMARY KEY("channel","alert_key")
);
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;