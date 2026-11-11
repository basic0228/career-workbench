CREATE TABLE `document_outputs` (
	`owner` text NOT NULL,
	`kind` text NOT NULL,
	`version_id` text NOT NULL,
	`data` text NOT NULL,
	`revision` integer NOT NULL,
	PRIMARY KEY(`owner`, `kind`, `version_id`)
);
