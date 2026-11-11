CREATE TABLE IF NOT EXISTS "experiences" (
	"owner" text NOT NULL,
	"id" text NOT NULL,
	"data" text NOT NULL,
	"revision" integer NOT NULL,
	PRIMARY KEY("owner", "id")
);

CREATE TABLE IF NOT EXISTS "document_versions" (
	"owner" text NOT NULL,
	"id" text NOT NULL,
	"data" text NOT NULL,
	"revision" integer NOT NULL,
	PRIMARY KEY("owner", "id")
);

CREATE TABLE IF NOT EXISTS "document_outputs" (
	"owner" text NOT NULL,
	"kind" text NOT NULL,
	"version_id" text NOT NULL,
	"data" text NOT NULL,
	"revision" integer NOT NULL,
	PRIMARY KEY("owner", "kind", "version_id")
);

CREATE TABLE IF NOT EXISTS "resume_profiles" (
	"owner" text PRIMARY KEY NOT NULL,
	"data" text NOT NULL,
	"revision" integer NOT NULL
);

ALTER TABLE "document_versions" ADD COLUMN IF NOT EXISTS "deleted" boolean DEFAULT false NOT NULL;
CREATE TABLE IF NOT EXISTS "project_group_settings" (
	"owner" text PRIMARY KEY NOT NULL,
	"data" text NOT NULL,
	"revision" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "saved_documents" (
	"owner" text NOT NULL,
	"id" text NOT NULL,
	"data" text NOT NULL,
	"revision" integer NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	PRIMARY KEY("owner", "id")
);

CREATE TABLE IF NOT EXISTS "workbench_accounts" (
	"email" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"full_name" text,
	"password_hash" text NOT NULL,
	"legacy" boolean DEFAULT false NOT NULL,
	"temporary_password" boolean DEFAULT false NOT NULL
);

ALTER TABLE "workbench_accounts" ADD COLUMN IF NOT EXISTS "job_role" text;

CREATE UNIQUE INDEX IF NOT EXISTS "workbench_accounts_workspace_id_unique" ON "workbench_accounts" ("workspace_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workbench_auth_attempts" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"expires_at" bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS "workbench_auth_attempts_expiry" ON "workbench_auth_attempts" ("expires_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workbench_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"expires_at" bigint NOT NULL,
	"setup_only" boolean DEFAULT false NOT NULL,
	FOREIGN KEY ("email") REFERENCES "workbench_accounts"("email") ON UPDATE no action ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "workbench_sessions_expiry" ON "workbench_sessions" ("expires_at");
CREATE TABLE IF NOT EXISTS evidence_files (
  owner text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  size integer NOT NULL CHECK (size = octet_length(contents)),
  contents bytea NOT NULL,
  PRIMARY KEY (owner, id)
);
