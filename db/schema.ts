import { bigint, boolean, customType, index, integer, primaryKey, pgTable, text } from "drizzle-orm/pg-core";

export const workbenchAccounts = pgTable("workbench_accounts", {
  email: text("email").primaryKey(),
  workspaceId: text("workspace_id").notNull().unique(),
  jobRole: text("job_role"),
  fullName: text("full_name"),
  passwordHash: text("password_hash").notNull(),
  legacy: boolean("legacy").notNull().default(false),
  temporaryPassword: boolean("temporary_password").notNull().default(false),
});

export const workbenchSessions = pgTable("workbench_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull().references(()=>workbenchAccounts.email,{onDelete:"cascade"}),
  expiresAt: bigint("expires_at", {mode:"number"}).notNull(),
  setupOnly: boolean("setup_only").notNull().default(false),
}, table=>[index("workbench_sessions_expiry").on(table.expiresAt)]);

export const workbenchAuthAttempts = pgTable("workbench_auth_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expiresAt: bigint("expires_at", {mode:"number"}).notNull(),
}, table=>[index("workbench_auth_attempts_expiry").on(table.expiresAt)]);

export const experiences = pgTable("experiences", {
  owner: text("owner").notNull(),
  id: text("id").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
}, (table) => [primaryKey({ columns: [table.owner, table.id] })]);

export const documentVersions = pgTable("document_versions", {
  owner: text("owner").notNull(),
  id: text("id").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
  deleted: boolean("deleted").notNull().default(false),
}, (table) => [primaryKey({ columns: [table.owner, table.id] })]);

export const documentOutputs = pgTable("document_outputs", {
  owner: text("owner").notNull(),
  kind: text("kind").notNull(),
  versionId: text("version_id").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
}, (table) => [primaryKey({ columns: [table.owner, table.kind, table.versionId] })]);

export const resumeProfiles = pgTable("resume_profiles", {
  owner: text("owner").primaryKey(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
});

export const projectGroupSettings = pgTable("project_group_settings", {
  owner: text("owner").primaryKey(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
});

export const savedDocuments = pgTable("saved_documents", {
  owner: text("owner").notNull(),
  id: text("id").notNull(),
  data: text("data").notNull(),
  revision: integer("revision").notNull(),
  deleted: boolean("deleted").notNull().default(false),
}, (table) => [primaryKey({ columns: [table.owner, table.id] })]);

const bytea = customType<{data:Buffer;driverData:Buffer}>({dataType:()=>"bytea"});

export const evidenceFiles = pgTable("evidence_files", {
  owner: text("owner").notNull(),
  id: text("id").notNull(),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  contents: bytea("contents").notNull(),
}, table=>[primaryKey({columns:[table.owner,table.id]})]);
