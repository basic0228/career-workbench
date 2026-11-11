CREATE TABLE `workbench_accounts` (
	`email` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`full_name` text,
	`password_hash` text NOT NULL,
	`legacy` integer DEFAULT false NOT NULL,
	`temporary_password` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workbench_accounts_workspace_id_unique` ON `workbench_accounts` (`workspace_id`);--> statement-breakpoint
CREATE TABLE `workbench_auth_attempts` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `workbench_auth_attempts_expiry` ON `workbench_auth_attempts` (`expires_at`);--> statement-breakpoint
CREATE TABLE `workbench_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`expires_at` integer NOT NULL,
	`setup_only` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`email`) REFERENCES `workbench_accounts`(`email`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workbench_sessions_expiry` ON `workbench_sessions` (`expires_at`);