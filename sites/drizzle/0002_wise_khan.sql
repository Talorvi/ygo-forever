CREATE TABLE `translations` (
	`id` text PRIMARY KEY NOT NULL,
	`lang` text NOT NULL,
	`code` integer NOT NULL,
	`source` text NOT NULL,
	`updated` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `translation_lang` ON `translations` (`lang`,`updated`);