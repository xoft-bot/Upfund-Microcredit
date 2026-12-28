// Builds a throwaway database image from the original's own numbered migrations. Run once; every check starts from a fresh copy.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { embedded } from "./pg-embedded.mjs";
const source = process.env.UPFUND_SOURCE, out = process.argv[2];
if (!source || !out) throw new Error("Usage: UPFUND_SOURCE=<original checkout> node image.mjs <image file>");
const db = await embedded();
await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
const files = readdirSync(join(source, "migrations")).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
for (const file of files) {
  const sql = readFileSync(join(source, "migrations", file), "utf8");
  // Same split as the original's own migrate.ts for its "concurrent" files.
  if (sql.trimStart().startsWith("-- migration: concurrent")) for (const s of sql.split(";").map((x) => x.trim()).filter(Boolean)) await db.exec(s);
  else await db.exec(`BEGIN;\n${sql}\n;COMMIT;`);
  await db.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
}
const { rows } = await db.query("SELECT version() AS v, (SELECT count(*) FROM information_schema.tables WHERE table_schema='public') AS tables");
writeFileSync(out, Buffer.from(await (await db.dumpDataDir("none")).arrayBuffer()));
console.log(`Applied ${files.length} migrations (${files[0]} … ${files.at(-1)}). ${rows[0].tables} tables. ${rows[0].v}`);
await db.close();
