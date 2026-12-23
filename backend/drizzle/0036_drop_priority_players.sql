UPDATE "games" SET "game_format" = 'recreational' WHERE "game_format" = 'priority_players';
--> statement-breakpoint
DROP TABLE IF EXISTS "priority_players";
