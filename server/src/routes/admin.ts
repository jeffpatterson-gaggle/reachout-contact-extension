import { Router } from "express";
import { z } from "zod";
import { q, one, tx } from "../db.js";
import { requireRole } from "../auth.js";
import { audit } from "../audit.js";
import { isValidTimezone, displayLocalTime } from "../availability.js";
import { presenceOf } from "../presence.js";
import { config } from "../config.js";
import { availableNow, initiate, maintenance, programStatus, resetCooldown, onlineButUnavailable } from "../contact.js";
import { addMessage } from "../programs/engine.js";

export const admin = Router();
const anyStaff = requireRole("admin", "counselor");
const adminOnly = requireRole("admin");

const wrap = (fn: (req: any, res: any) => Promise<any>) => (req: any, res: any) =>
  fn(req, res).catch((e: any) => res.status(e.status ?? 400).json({ error: e.message ?? String(e) }));

// ---------------- Students ----------------
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const StudentInput = z.object({
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email(),
  district_name: z.string().trim().min(1).max(200),
  school_name: z.string().trim().min(1).max(200),
  timezone: z.string().refine(isValidTimezone, "Invalid IANA time zone"),
  notes: z.string().max(5000).default(""),
  active: z.boolean().default(true),
  availability: z.array(z.object({ day_of_week: z.number().int().min(0).max(6), start_time: hhmm, end_time: hhmm })
    .refine((w) => w.end_time > w.start_time, "End must be after start")).default([]),
  programs: z.array(z.string()).default([]),   // program keys
});

async function loadStudent(id: number) {
  const s = await one(`SELECT * FROM students WHERE id=$1`, [id]);
  if (!s) return;
  s.availability = await q(`SELECT day_of_week, to_char(start_time,'HH24:MI') AS start_time,
                                   to_char(end_time,'HH24:MI') AS end_time
                              FROM student_availability WHERE student_id=$1 ORDER BY day_of_week, start_time`, [id]);
  s.programs = (await q(`SELECT p.key FROM student_programs sp JOIN programs p ON p.id=sp.program_id
                          WHERE sp.student_id=$1 ORDER BY p.id`, [id])).map((r) => r.key);
  return s;
}

async function saveStudentChildren(c: any, id: number, data: z.infer<typeof StudentInput>) {
  await c.query(`DELETE FROM student_availability WHERE student_id=$1`, [id]);
  for (const w of data.availability) {
    await c.query(`INSERT INTO student_availability (student_id, day_of_week, start_time, end_time) VALUES ($1,$2,$3,$4)`,
      [id, w.day_of_week, w.start_time, w.end_time]);
  }
  await c.query(`DELETE FROM student_programs WHERE student_id=$1 AND program_id NOT IN
                   (SELECT id FROM programs WHERE key = ANY($2))`, [id, data.programs]);
  await c.query(`INSERT INTO student_programs (student_id, program_id)
                 SELECT $1, id FROM programs WHERE key = ANY($2) ON CONFLICT DO NOTHING`, [id, data.programs]);
}

admin.get("/students", anyStaff, wrap(async (req, res) => {
  const search = `%${String(req.query.q ?? "").trim()}%`;
  const rows = await q(
    `SELECT s.id, s.first_name, s.last_name, s.email, s.district_name, s.school_name, s.timezone, s.active,
            COALESCE(array_agg(p.name ORDER BY p.id) FILTER (WHERE p.id IS NOT NULL), '{}') AS programs,
            (SELECT max(created_at) FROM conversations c WHERE c.student_id=s.id) AS last_contact
       FROM students s
       LEFT JOIN student_programs sp ON sp.student_id=s.id
       LEFT JOIN programs p ON p.id=sp.program_id
      WHERE s.first_name ILIKE $1 OR s.last_name ILIKE $1 OR s.email ILIKE $1
         OR s.school_name ILIKE $1 OR s.district_name ILIKE $1
      GROUP BY s.id ORDER BY s.last_name, s.first_name LIMIT 500`, [search]);
  const online = new Set((await q(`SELECT student_id FROM device_presence
      WHERE last_seen > now() - make_interval(secs => $1)`, [config.offlineAfterSeconds])).map((r) => r.student_id));
  res.json(rows.map((r) => ({ ...r, online: online.has(r.id) })));
}));

admin.get("/students/:id", anyStaff, wrap(async (req, res) => {
  await maintenance();
  const s = await loadStudent(Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Not found" });
  const conversations = await q(
    `SELECT c.id, p.name AS program, c.status, c.mood_score, COALESCE((c.state->>'moodScale')::int, 10) AS mood_scale, c.flagged, c.flag_reason, c.created_at,
            u.name AS initiated_by_name, u.email AS initiated_by_email
       FROM conversations c JOIN programs p ON p.id=c.program_id LEFT JOIN users u ON u.id=c.initiated_by
      WHERE c.student_id=$1 ORDER BY c.created_at DESC LIMIT 200`, [s.id]);
  const edits = await q(`SELECT id, actor_email, action, before, after, created_at FROM audit_log
                          WHERE entity='student' AND entity_id=$1 ORDER BY id DESC LIMIT 100`, [s.id]);
  const activeConversation = await one(
    `SELECT c.id, c.status, c.created_at, p.name AS program FROM conversations c JOIN programs p ON p.id=c.program_id
      WHERE c.student_id=$1 AND c.status IN ('pending','open','live') ORDER BY c.created_at DESC LIMIT 1`, [s.id]);
  res.json({ ...s, activeConversation: activeConversation ?? null, programStatus: await programStatus(s.id), presence: await presenceOf(s.id), localTime: displayLocalTime(s.timezone), conversations, edits });
}));

admin.post("/students", anyStaff, wrap(async (req, res) => {
  const data = StudentInput.parse(req.body);
  const id = await tx(async (c) => {
    const r = await c.query(
      `INSERT INTO students (first_name,last_name,email,district_name,school_name,timezone,notes,active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [data.first_name, data.last_name, data.email, data.district_name, data.school_name, data.timezone, data.notes, data.active]);
    await saveStudentChildren(c, r.rows[0].id, data);
    return r.rows[0].id as number;
  });
  const after = await loadStudent(id);
  await audit(req.user, "student", id, "create", null, after);
  res.status(201).json(after);
}));

admin.put("/students/:id", anyStaff, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const before = await loadStudent(id);
  if (!before) return res.status(404).json({ error: "Not found" });
  const data = StudentInput.parse(req.body);
  await tx(async (c) => {
    await c.query(
      `UPDATE students SET first_name=$1,last_name=$2,email=$3,district_name=$4,school_name=$5,
              timezone=$6,notes=$7,active=$8,updated_at=now() WHERE id=$9`,
      [data.first_name, data.last_name, data.email, data.district_name, data.school_name, data.timezone, data.notes, data.active, id]);
    await saveStudentChildren(c, id, data);
  });
  const after = await loadStudent(id);
  await audit(req.user, "student", id, "update", diffOnly(before, after), diffOnly(after, before));
  res.json(after);
}));

admin.post("/students/:id/reset-cooldown", adminOnly, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { programKey } = z.object({ programKey: z.string().optional() }).parse(req.body ?? {});
  const reset = await resetCooldown(id, programKey);
  if (!reset.length) return res.status(404).json({ error: "No matching enrollment" });
  await audit(req.user, "student", id, "reset_cooldown", null, { programs: reset.map((r) => r.key) });
  res.json({ ok: true, programs: reset.map((r) => r.key) });
}));

admin.delete("/students/:id", adminOnly, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const before = await loadStudent(id);
  if (!before) return res.status(404).json({ error: "Not found" });
  // Soft delete keeps conversation history intact; hard purge is a separate retention job.
  await q(`UPDATE students SET active=FALSE, updated_at=now() WHERE id=$1`, [id]);
  await audit(req.user, "student", id, "deactivate", { active: true }, { active: false });
  res.json({ ok: true });
}));

/** Keep only fields that changed, so the edit log is readable. */
function diffOnly(a: any, b: any) {
  const out: any = {};
  for (const k of Object.keys(a ?? {})) {
    if (["updated_at", "created_at"].includes(k)) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b?.[k])) out[k] = a[k];
  }
  return out;
}

// ---------------- Availability + initiation ----------------
admin.get("/available", anyStaff, wrap(async (_req, res) => { await maintenance(); res.json(await availableNow()); }));
admin.get("/unavailable", anyStaff, wrap(async (_req, res) => { await maintenance(); res.json(await onlineButUnavailable()); }));

admin.post("/initiate", anyStaff, wrap(async (req, res) => {
  const body = z.object({
    studentId: z.number().int(), programKey: z.string(), options: z.record(z.string(), z.any()).default({}),
  }).parse(req.body);
  res.json(await initiate(body.studentId, body.programKey, req.user, body.options));
}));

// ---------------- Conversations ----------------
admin.get("/conversations", anyStaff, wrap(async (req, res) => {
  await maintenance();
  const where: string[] = []; const params: any[] = [];
  if (req.query.flagged === "1") where.push(`c.flagged AND c.flag_ack_at IS NULL`);
  if (req.query.program) { params.push(req.query.program); where.push(`p.key=$${params.length}`); }
  if (req.query.status) { params.push(req.query.status); where.push(`c.status=$${params.length}`); }
  const rows = await q(
    `SELECT c.id, c.status, c.mood_score, COALESCE((c.state->>'moodScale')::int, 10) AS mood_scale, c.flagged, c.flag_reason, c.flag_ack_at, c.created_at, c.closed_at,
            p.name AS program, s.id AS student_id, s.first_name, s.last_name, s.school_name, s.district_name,
            u.email AS initiated_by_email,
            (SELECT count(*) FROM messages m WHERE m.conversation_id=c.id)::int AS message_count
       FROM conversations c JOIN programs p ON p.id=c.program_id JOIN students s ON s.id=c.student_id
       LEFT JOIN users u ON u.id=c.initiated_by
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY c.created_at DESC LIMIT 500`, params);
  res.json(rows);
}));

admin.get("/conversations/:id", anyStaff, wrap(async (req, res) => {
  await maintenance();
  const c = await one(
    `SELECT c.*, p.name AS program, p.key AS program_key, s.first_name, s.last_name, s.school_name, s.timezone,
            u.email AS initiated_by_email, a.email AS flag_ack_by_email
       FROM conversations c JOIN programs p ON p.id=c.program_id JOIN students s ON s.id=c.student_id
       LEFT JOIN users u ON u.id=c.initiated_by LEFT JOIN users a ON a.id=c.flag_ack_by WHERE c.id=$1`,
    [Number(req.params.id)]);
  if (!c) return res.status(404).json({ error: "Not found" });
  delete c.token_hash;
  c.messages = await q(
    `SELECT m.id, m.sender, m.body, m.meta, m.created_at, u.name AS counselor_name
       FROM messages m LEFT JOIN users u ON u.id=m.sender_user_id
      WHERE conversation_id=$1 ORDER BY m.id`, [c.id]);
  res.json(c);
}));

admin.post("/conversations/:id/messages", anyStaff, wrap(async (req, res) => {
  const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
  const id = Number(req.params.id);
  const c = await one(`SELECT status FROM conversations WHERE id=$1`, [id]);
  if (!c) return res.status(404).json({ error: "Not found" });
  if (!["open", "live"].includes(c.status)) throw new Error("Conversation is closed");
  // A counselor reply replaces any pending buttons (e.g. "Yes, please / No, thanks") with a text box,
  // and moves the program to free chat.
  await addMessage(id, "counselor", body, { ui: { kind: "chat" } }, req.user.id);
  await q(`UPDATE conversations SET status='live', state = state || '{"step":"chat"}'::jsonb WHERE id=$1`, [id]);
  res.json({ ok: true });
}));

admin.post("/conversations/:id/close", anyStaff, wrap(async (req, res) => {
  const id = Number(req.params.id);
  await addMessage(id, "system", "This conversation has ended. You can always find me with the cat icon. 🐱",
    { ui: { kind: "done" } });
  await q(`UPDATE conversations SET status='completed', closed_at=now() WHERE id=$1 AND status IN ('open','live','pending')`, [id]);
  await audit(req.user, "conversation", id, "close");
  res.json({ ok: true });
}));

admin.post("/conversations/:id/ack", anyStaff, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { note } = z.object({ note: z.string().max(2000).default("") }).parse(req.body ?? {});
  await q(`UPDATE conversations SET flag_ack_by=$1, flag_ack_at=now() WHERE id=$2`, [req.user.id, id]);
  await audit(req.user, "conversation", id, "ack_flag", null, { note });
  res.json({ ok: true });
}));

// ---------------- Programs ----------------
admin.get("/programs", anyStaff, wrap(async (_req, res) => {
  res.json(await q(`SELECT p.*, (SELECT count(*) FROM student_programs sp WHERE sp.program_id=p.id)::int AS enrolled
                      FROM programs p ORDER BY p.id`));
}));

admin.get("/programs/:key", anyStaff, wrap(async (req, res) => {
  const p = await one(`SELECT * FROM programs WHERE key=$1`, [req.params.key]);
  if (!p) return res.status(404).json({ error: "Not found" });
  res.json(p);
}));

admin.put("/programs/:key", adminOnly, wrap(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(1), description: z.string().default(""),
    enabled: z.boolean(), config: z.record(z.string(), z.any()),
  }).parse(req.body);
  const before = await one(`SELECT * FROM programs WHERE key=$1`, [req.params.key]);
  if (!before) return res.status(404).json({ error: "Not found" });
  const after = await one(
    `UPDATE programs SET name=$1, description=$2, enabled=$3, config=$4, updated_at=now() WHERE key=$5 RETURNING *`,
    [body.name, body.description, body.enabled, JSON.stringify(body.config), req.params.key]);
  await audit(req.user, "program", before.id, "update", before, after);
  res.json(after);
}));

// ---------------- Users ----------------
admin.get("/users", adminOnly, wrap(async (_req, res) => {
  res.json(await q(`SELECT id, email, name, role, active, last_login, created_at FROM users ORDER BY role, email`));
}));

const UserInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().default(""),
  role: z.enum(["admin", "counselor"]),
  active: z.boolean().default(true),
});

admin.post("/users", adminOnly, wrap(async (req, res) => {
  const d = UserInput.parse(req.body);
  const u = await one(`INSERT INTO users (email,name,role,active) VALUES ($1,$2,$3,$4) RETURNING id,email,name,role,active`,
    [d.email, d.name, d.role, d.active]);
  await audit(req.user, "user", u.id, "create", null, u);
  res.status(201).json(u);
}));

admin.put("/users/:id", adminOnly, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const d = UserInput.parse(req.body);
  if (id === req.user.id && (d.role !== "admin" || !d.active)) throw new Error("You can't demote or deactivate yourself");
  const before = await one(`SELECT id,email,name,role,active FROM users WHERE id=$1`, [id]);
  const after = await one(`UPDATE users SET email=$1,name=$2,role=$3,active=$4 WHERE id=$5 RETURNING id,email,name,role,active`,
    [d.email, d.name, d.role, d.active, id]);
  await audit(req.user, "user", id, "update", before, after);
  res.json(after);
}));

// ---------------- Logs ----------------
admin.get("/audit", anyStaff, wrap(async (req, res) => {
  const params: any[] = [];
  let where = "";
  if (req.query.entity) { params.push(req.query.entity); where = `WHERE a.entity=$1`; }
  res.json(await q(
    `SELECT a.*, CASE WHEN a.entity='student' THEN s.first_name || ' ' || s.last_name END AS student_name
       FROM audit_log a LEFT JOIN students s ON a.entity='student' AND s.id=a.entity_id
      ${where} ORDER BY a.id DESC LIMIT 500`, params));
}));

admin.get("/dashboard", anyStaff, wrap(async (_req, res) => {
  await maintenance();
  const flagged = await q(
    `SELECT c.id, c.flag_reason, c.created_at, s.first_name, s.last_name, s.school_name, p.name AS program
       FROM conversations c JOIN students s ON s.id=c.student_id JOIN programs p ON p.id=c.program_id
      WHERE c.flagged AND c.flag_ack_at IS NULL ORDER BY c.created_at DESC LIMIT 50`);
  const live = await q(
    `SELECT c.id, c.created_at, c.status, s.first_name, s.last_name, p.name AS program
       FROM conversations c JOIN students s ON s.id=c.student_id JOIN programs p ON p.id=c.program_id
      WHERE c.status IN ('open','live') ORDER BY c.created_at DESC LIMIT 50`);
  res.json({ flagged, live });
}));
