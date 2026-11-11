import { createReadStream } from "node:fs";
import { promisify } from "node:util";
import { randomBytes, scrypt } from "node:crypto";
import { createInterface } from "node:readline";
import pg from "pg";

const [path] = process.argv.slice(2);
const { DATABASE_URL, MIGRATION_OWNER_PASSWORD } = process.env;
if (!path || !DATABASE_URL || !MIGRATION_OWNER_PASSWORD || MIGRATION_OWNER_PASSWORD.length < 12) {
  throw new Error("Set DATABASE_URL and MIGRATION_OWNER_PASSWORD (at least 12 characters). Pass the backup path.");
}
const tables = {
  experiences: [["owner", "id", "data", "revision"], ["owner", "id"]],
  document_versions: [["owner", "id", "data", "revision", "deleted"], ["owner", "id"]],
  document_outputs: [["owner", "kind", "versionId", "data", "revision"], ["owner", "kind", "version_id"]],
  resume_profiles: [["owner", "data", "revision"], ["owner"]],
  project_group_settings: [["owner", "data", "revision"], ["owner"]],
  saved_documents: [["owner", "id", "data", "revision", "deleted"], ["owner", "id"]],
};
const client = new pg.Client({ connectionString: DATABASE_URL });
const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
let owner, pending, finished = false;
const totals = {};
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(906284137)");
  for await (const line of lines) {
    const record = JSON.parse(line);
    if (finished) throw new Error("Unexpected data after backup end.");
    if (!owner) {
      if (record.type !== "header" || record.version !== 1 || typeof record.owner !== "string" || !record.owner
        || typeof record.email !== "string" || !record.email.includes("@")) throw new Error("Invalid backup header.");
      owner = record.owner;
      const email = record.email.trim().toLowerCase();
      const salt = randomBytes(16);
      const hash = await promisify(scrypt)(MIGRATION_OWNER_PASSWORD, salt, 32, {N:32768,r:8,p:3,maxmem:64*1024*1024});
      const result = await client.query(
        `INSERT INTO workbench_accounts (email, workspace_id, full_name, password_hash, legacy)
         VALUES ($1, $2, $3, $4, true) ON CONFLICT (email) DO NOTHING`,
        [email, owner, record.fullName ?? null, salt.toString("hex") + ":" + hash.toString("hex")],
      );
      if (!result.rowCount) {
        const existing = await client.query("SELECT 1 FROM workbench_accounts WHERE email=$1 AND workspace_id=$2 AND legacy", [email, owner]);
        if (!existing.rowCount) throw new Error("Backup owner does not match the destination account.");
      }
      continue;
    }
    if (pending && record.type !== "chunk") throw new Error("Incomplete evidence file.");
    switch (record.type) {
      case "row": {
        if (!Object.hasOwn(tables, record.table) || record.row?.owner !== owner) throw new Error("Invalid backup row.");
        const [keys, conflict] = tables[record.table];
        const columns = keys.map(key => key === "versionId" ? "version_id" : key);
        const update = columns.filter(column => !conflict.includes(column)).map(column => `${column}=excluded.${column}`);
        await client.query(
          `INSERT INTO ${record.table} (${columns.join(", ")}) VALUES (${keys.map((_, index) => "$" + (index + 1)).join(", ")})
           ON CONFLICT (${conflict.join(", ")}) DO UPDATE SET ${update.join(", ")}
           WHERE ${record.table}.revision < excluded.revision`,
          keys.map(key => record.row[key]),
        );
        totals[record.table] = (totals[record.table] ?? 0) + 1;
        break;
      }
      case "file":
        if (!/^\d{13}-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(record.id)
          || typeof record.name !== "string" || record.name.length > 200
          || !Number.isInteger(record.size) || record.size < 1 || record.size > 15 * 1024 * 1024)
          throw new Error("Invalid evidence metadata.");
        pending = { ...record, chunks: [], received: 0 };
        break;
      case "chunk": {
        if (!pending || typeof record.data !== "string") throw new Error("Unexpected evidence chunk.");
        const chunk = Buffer.from(record.data, "base64");
        pending.received += chunk.length;
        if (pending.received > pending.size) throw new Error("Evidence size does not match.");
        pending.chunks.push(chunk);
        if (pending.received === pending.size) {
          await client.query(
            "INSERT INTO evidence_files (owner,id,name,size,contents) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
            [owner, pending.id, pending.name, pending.size, Buffer.concat(pending.chunks)],
          );
          totals.evidence_files = (totals.evidence_files ?? 0) + 1;
          pending = undefined;
        }
        break;
      }
      case "end": finished = true; break;
      default: throw new Error("Unexpected backup record.");
    }
  }
  if (!finished) throw new Error("Backup is incomplete.");
  await client.query("COMMIT");
  console.log("Backup records processed", totals);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  lines.close();
  await client.end();
}
