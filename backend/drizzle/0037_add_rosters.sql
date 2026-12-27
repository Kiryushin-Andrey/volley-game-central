-- Recurring rosters: schedule templates that generate/synchronize future games.
-- time_of_day is stored as entered: Amsterdam wall-clock HH:mm (Europe/Amsterdam).
CREATE TABLE IF NOT EXISTS "rosters" (
	"id" serial PRIMARY KEY NOT NULL,
	"day_of_week" integer NOT NULL,
	"time_of_day" varchar(5) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"game_format" varchar(32) DEFAULT 'recreational' NOT NULL,
	"max_players" integer NOT NULL,
	"unregister_deadline_hours" integer DEFAULT 5 NOT NULL,
	"payment_amount" integer NOT NULL,
	"pricing_mode" varchar(20) DEFAULT 'per_participant' NOT NULL,
	"location_name" varchar(255),
	"location_link" varchar(1000),
	"title" varchar(255),
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	"created_by_id" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rosters" ADD CONSTRAINT "rosters_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roster_exception_dates" (
	"id" serial PRIMARY KEY NOT NULL,
	"roster_id" integer NOT NULL,
	"exception_date" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "roster_exception_dates" ADD CONSTRAINT "roster_exception_dates_roster_id_rosters_id_fk" FOREIGN KEY ("roster_id") REFERENCES "rosters"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "roster_exception_dates_roster_id_exception_date_unique" ON "roster_exception_dates" ("roster_id","exception_date");
--> statement-breakpoint
-- Explicit roster link on generated games. Existing games stay unlinked.
ALTER TABLE "games" ADD COLUMN IF NOT EXISTS "roster_id" integer;
--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_roster_id_rosters_id_fk" FOREIGN KEY ("roster_id") REFERENCES "rosters"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Sync lookup: all games of a roster, ordered by start time.
CREATE INDEX IF NOT EXISTS "games_roster_id_date_time_idx" ON "games" ("roster_id","date_time") WHERE "roster_id" IS NOT NULL;
--> statement-breakpoint
-- Recreate game_administrators keyed by roster. Existing weekday/format
-- assignments are intentionally discarded (cleared, not migrated).
DROP TABLE IF EXISTS "game_administrators";
--> statement-breakpoint
CREATE TABLE "game_administrators" (
	"id" serial PRIMARY KEY NOT NULL,
	"roster_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "game_administrators" ADD CONSTRAINT "game_administrators_roster_id_rosters_id_fk" FOREIGN KEY ("roster_id") REFERENCES "rosters"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "game_administrators" ADD CONSTRAINT "game_administrators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "game_administrators_roster_id_user_id_unique" ON "game_administrators" ("roster_id","user_id");
