CREATE TABLE `drafts` (
	`owner` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`changed` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `decks` ADD `study` text;--> statement-breakpoint
ALTER TABLE `decks` ADD `studio_only` integer DEFAULT 0 NOT NULL;