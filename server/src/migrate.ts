import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";
import { SCHEMA_SQL } from "./schema.js";

export async function migrate() {
  await pool.query(SCHEMA_SQL);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  migrate()
    .then(() => { console.log("migrated"); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
