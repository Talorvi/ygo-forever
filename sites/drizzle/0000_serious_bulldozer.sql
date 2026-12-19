CREATE TABLE `decks` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`list` text NOT NULL,
	`changed` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `decks_by_user` ON `decks` (`owner`);--> statement-breakpoint
CREATE TABLE `rooms` (
	`code` text PRIMARY KEY NOT NULL,
	`host` text NOT NULL,
	`guest` text,
	`rev` integer NOT NULL,
	`data` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rooms_host` ON `rooms` (`host`);--> statement-breakpoint
CREATE INDEX `rooms_guest` ON `rooms` (`guest`);--> statement-breakpoint
CREATE INDEX `rooms_timeout` ON `rooms` (`expires`);