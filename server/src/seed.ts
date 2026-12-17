// Seeds program definitions, the bootstrap admin, and (optionally) FICTIONAL demo students.
// Never seed real student data. Usage: npm run seed            (programs + admin)
//                                     npm run seed -- --demo  (+ fictional students)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, q, one } from "./db.js";
import { config } from "./config.js";
import { migrate } from "./migrate.js";
import { DEFAULT_PROGRAMS, BUCKETS_8 } from "./programs/defaults.js";

export async function seed(demo: boolean) {
  await migrate();
  for (const p of DEFAULT_PROGRAMS) {
    await q(
      `INSERT INTO programs (key, name, description, config) VALUES ($1,$2,$3,$4)
       ON CONFLICT (key) DO NOTHING`,
      [p.key, p.name, p.description, JSON.stringify(p.config)],
    );
  }
  // v0.5: ProActive moved from 10 to 8 faces — remap buckets on existing installs.
  await q(`UPDATE programs SET config = jsonb_set(config, '{buckets}', $1::jsonb)
            WHERE key='reachout_proactive' AND (config #>> '{buckets,high,max}')::int = 10`,
    [JSON.stringify(BUCKETS_8)]);
  // v0.5: Safety Net "Custom message" category.
  await q(`UPDATE programs SET config = jsonb_set(config, '{categories,custom}',
              '{"label":"Custom message","openers":[]}'::jsonb)
            WHERE key='safety_net' AND NOT (config->'categories' ? 'custom')`);
  if (config.bootstrapAdminEmail) {
    await q(
      `INSERT INTO users (email, name, role) VALUES ($1,'Bootstrap Admin','admin')
       ON CONFLICT (email) DO NOTHING`,
      [config.bootstrapAdminEmail],
    );
  }
  if (!demo) return;

  // Fictional demo students — always available so the flow can be tested at any hour.
  const allWeek = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, s: "00:00", e: "23:59" }));
  const demoStudents = [
    ["Avery", "Testcase", "avery.testcase@demo-district.example", "Demo Unified SD", "Lincoln High", "America/Chicago", ["reachout_proactive", "absenteeism"]],
    ["Jordan", "Sample", "jordan.sample@demo-district.example", "Demo Unified SD", "Roosevelt Middle", "America/Los_Angeles", ["reachout_proactive", "safety_net"]],
    ["Riley", "Example", "riley.example@demo-district.example", "Sample County Schools", "Westside High", "America/New_York", ["reachout_ai"]],
  ] as const;
  for (const [fn, ln, email, dist, school, tz, progs] of demoStudents) {
    const s = await one<{ id: number }>(
      `INSERT INTO students (first_name,last_name,email,district_name,school_name,timezone,notes)
       VALUES ($1,$2,$3,$4,$5,$6,'Fictional demo student')
       ON CONFLICT (email) DO UPDATE SET updated_at = now() RETURNING id`,
      [fn, ln, email, dist, school, tz],
    );
    await q(`DELETE FROM student_availability WHERE student_id=$1`, [s!.id]);
    for (const w of allWeek) {
      await q(`INSERT INTO student_availability (student_id,day_of_week,start_time,end_time) VALUES ($1,$2,$3,$4)`,
        [s!.id, w.d, w.s, w.e]);
    }
    for (const k of progs) {
      await q(`INSERT INTO student_programs (student_id, program_id)
               SELECT $1, id FROM programs WHERE key=$2 ON CONFLICT DO NOTHING`, [s!.id, k]);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (!config.databaseUrl) {
    console.warn("[seed] No DATABASE_URL — skipping database setup (connect Neon in Vercel, then redeploy).");
    process.exit(0);
  }
  seed(process.argv.includes("--demo") || process.env.SEED_DEMO === "true")
    .then(() => { console.log("seeded"); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
