// "Who can be contacted right now", initiating conversations, automatic starts, and maintenance.
import { q, one } from "./db.js";
import { config } from "./config.js";
import { inWindow, displayLocalTime, type Window } from "./availability.js";
import { presenceOf, ONLINE_SQL } from "./presence.js";
import { createConversation } from "./programs/engine.js";
import { audit } from "./audit.js";
import type { SessionUser } from "./auth.js";

export interface AvailableRow {
  studentId: number; programKey: string; programName: string;
  firstName: string; lastName: string; district: string; school: string;
  timezone: string; localTime: string; idleState: string; lastContactAt: string | null;
}

const ACTIVE = `('pending','open','live')`;

/** Online + active students with their windows and enrolled programs. Optionally one student. */
async function contactableStudents(studentId?: number) {
  return q(
    `SELECT s.id, s.first_name, s.last_name, s.district_name, s.school_name, s.timezone, dp.idle_state,
            COALESCE((SELECT json_agg(json_build_object('day_of_week',a.day_of_week,
                       'start_time',a.start_time::text,'end_time',a.end_time::text))
                        FROM student_availability a WHERE a.student_id=s.id),'[]') AS windows,
            COALESCE((SELECT json_agg(json_build_object('key',p.key,'name',p.name,'id',p.id,'config',p.config,
                       'last_contact',(SELECT max(c.created_at) FROM conversations c
                                        WHERE c.student_id=s.id AND c.program_id=p.id AND c.status<>'expired'),
                       'cooldown_from',(SELECT max(c.created_at) FROM conversations c
                                        WHERE c.student_id=s.id AND c.program_id=p.id AND c.status<>'expired'
                                          AND c.created_at > COALESCE(sp.cooldown_reset_at, '-infinity')))
                       ORDER BY p.id)
                        FROM student_programs sp JOIN programs p ON p.id=sp.program_id
                       WHERE sp.student_id=s.id AND p.enabled),'[]') AS programs
       FROM students s JOIN device_presence dp ON dp.student_id=s.id
      WHERE s.active AND ${ONLINE_SQL} AND dp.idle_state='active'
        AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c.student_id=s.id AND c.status IN ${ACTIVE})
        ${studentId ? "AND s.id=$1" : ""}`, studentId ? [studentId] : []);
}

/** One row per (contactable student × enrolled program) inside the student's contact window. */
export async function availableNow(): Promise<AvailableRow[]> {
  const rows: AvailableRow[] = [];
  for (const s of await contactableStudents()) {
    if (!inWindow(s.windows as Window[], s.timezone)) continue;
    for (const p of s.programs) {
      rows.push({
        studentId: s.id, programKey: p.key, programName: p.name,
        firstName: s.first_name, lastName: s.last_name, district: s.district_name, school: s.school_name,
        timezone: s.timezone, localTime: displayLocalTime(s.timezone), idleState: s.idle_state,
        lastContactAt: p.last_contact ?? null,
      });
    }
  }
  return rows.sort((a, b) => a.programName.localeCompare(b.programName) || a.lastName.localeCompare(b.lastName));
}

/** Counselor-initiated. The conversation is delivered on the student's next heartbeat (≤ HEARTBEAT_SECONDS). */
export async function initiate(studentId: number, programKey: string, actor: SessionUser | null,
  options: Record<string, any> = {}) {
  const enrolled = await one(
    `SELECT 1 FROM student_programs sp JOIN programs p ON p.id=sp.program_id
      WHERE sp.student_id=$1 AND p.key=$2`, [studentId, programKey]);
  if (!enrolled) throw new Error("Student is not enrolled in this program");
  if (!(await presenceOf(studentId)).online) throw new Error("Student is not online");
  const busy = await one(`SELECT 1 FROM conversations WHERE student_id=$1 AND status IN ${ACTIVE}`, [studentId]);
  if (busy) throw new Error("Student already has an active conversation");

  const { id } = await createConversation(studentId, programKey, actor?.id ?? null, options);
  await audit(actor, "conversation", id, "initiate", null, { studentId, programKey, options, auto: !actor });
  return { conversationId: id, deliversWithinSeconds: config.heartbeatSeconds };
}

/** Called on each heartbeat: start an auto-initiate program if this student is due. */
export async function maybeAutoStart(studentId: number) {
  const [s] = await contactableStudents(studentId);
  if (!s || !inWindow(s.windows as Window[], s.timezone)) return;
  for (const p of s.programs) {
    if (!p.config?.autoInitiate) continue;
    const hours = Number(p.config.cooldownHours ?? 20);
    if (p.cooldown_from && Date.now() - new Date(p.cooldown_from).getTime() < hours * 3600_000) continue;
    await initiate(studentId, p.key, null).catch((e) => console.warn(`[auto] ${p.key} ${studentId}: ${e.message}`));
    return; // one at a time
  }
}

/** Housekeeping. Runs on heartbeats and the student window (per student), console reads, and the daily Vercel Cron. */
export async function maintenance(studentId?: number) {
  const scope = studentId ? `AND c.student_id=${Number(studentId)}` : "";
  // Never picked up by a heartbeat (student went offline).
  await q(`UPDATE conversations c SET status='expired', closed_at=now()
            WHERE c.status IN ('pending','open','live') AND c.delivered_at IS NULL
              AND c.created_at < now() - interval '3 minutes' ${scope}`);
  // Delivered but never opened.
  await q(`UPDATE conversations c SET status='expired', closed_at=now()
            WHERE c.status='pending' AND c.delivered_at < now() - interval '10 minutes' ${scope}`);
  // No interaction for CONVERSATION_TIMEOUT_MINUTES (default 20): end it — open check-ins and live chats alike.
  // The student's window shows why; the conversation log shows status "timed_out".
  await timeOutIdle(scope);
}

export const TIMEOUT_MESSAGE = (mins: number) =>
  `This conversation ended because there was no activity for ${mins} minutes. ` +
  "You can always find me with the cat icon in your toolbar. 🐱";

async function timeOutIdle(scope: string) {
  const mins = config.conversationTimeoutMinutes;
  await q(
    `WITH t AS (
       UPDATE conversations c
          SET status = CASE WHEN c.state->>'answered'='true' OR c.state->>'informational'='true'
                            THEN 'completed' ELSE 'timed_out' END,
              closed_at=now()
        WHERE c.status IN ('open','live') AND c.delivered_at IS NOT NULL
          AND COALESCE((SELECT max(m.created_at) FROM messages m WHERE m.conversation_id=c.id), c.opened_at, c.created_at)
              < now() - make_interval(mins => $1) ${scope}
        RETURNING c.id)
     INSERT INTO messages (conversation_id, sender, body, meta)
     SELECT id, 'system', $2, '{"ui":{"kind":"done"},"timeout":true}'::jsonb FROM t`,
    [mins, TIMEOUT_MESSAGE(mins)]);
}

/** Per-program automatic-start status for one student (student record screen). */
export async function programStatus(studentId: number) {
  const rows = await q(
    `SELECT p.key, p.name, p.enabled, p.config, sp.cooldown_reset_at,
            (SELECT max(c.created_at) FROM conversations c WHERE c.student_id=$1 AND c.program_id=p.id
               AND c.status<>'expired') AS last_contact,
            (SELECT max(c.created_at) FROM conversations c WHERE c.student_id=$1 AND c.program_id=p.id
               AND c.status<>'expired' AND c.created_at > COALESCE(sp.cooldown_reset_at, '-infinity')) AS cooldown_from
       FROM student_programs sp JOIN programs p ON p.id=sp.program_id
      WHERE sp.student_id=$1 ORDER BY p.id`, [studentId]);
  return rows.map((r) => {
    const auto = !!r.config?.autoInitiate;
    const hours = Number(r.config?.cooldownHours ?? 20);
    const until = r.cooldown_from ? new Date(new Date(r.cooldown_from).getTime() + hours * 3600_000) : null;
    return {
      key: r.key, name: r.name, enabled: r.enabled, autoInitiate: auto, cooldownHours: hours,
      lastContact: r.last_contact, cooldownResetAt: r.cooldown_reset_at,
      cooldownUntil: auto && until && until.getTime() > Date.now() ? until.toISOString() : null,
    };
  });
}

/** Testing aid: let automatic programs start again right away. */
export async function resetCooldown(studentId: number, programKey?: string) {
  return q(
    `UPDATE student_programs sp SET cooldown_reset_at = now()
       FROM programs p WHERE p.id=sp.program_id AND sp.student_id=$1 AND ($2::text IS NULL OR p.key=$2)
     RETURNING p.key`, [studentId, programKey ?? null]);
}

/** Online students who are NOT on Available now, with the reason — so counselors (and testers) can see why. */
export async function onlineButUnavailable() {
  const rows = await q(
    `SELECT s.id, s.first_name, s.last_name, s.school_name, s.timezone, s.active, dp.idle_state,
            COALESCE((SELECT json_agg(json_build_object('day_of_week',a.day_of_week,
                       'start_time',a.start_time::text,'end_time',a.end_time::text))
                        FROM student_availability a WHERE a.student_id=s.id),'[]') AS windows,
            (SELECT count(*) FROM student_programs sp JOIN programs p ON p.id=sp.program_id
              WHERE sp.student_id=s.id AND p.enabled)::int AS programs,
            (SELECT json_build_object('id',c.id,'status',c.status,'program',p.name,'created_at',c.created_at)
               FROM conversations c JOIN programs p ON p.id=c.program_id
              WHERE c.student_id=s.id AND c.status IN ${ACTIVE} ORDER BY c.created_at DESC LIMIT 1) AS conversation
       FROM students s JOIN device_presence dp ON dp.student_id=s.id
      WHERE ${ONLINE_SQL}`);
  const out = [];
  for (const r of rows) {
    let reason: string | null = null;
    if (!r.active) reason = "Student is deactivated";
    else if (r.conversation) reason = "conversation";
    else if (r.idle_state !== "active") reason = `Computer is ${r.idle_state}`;
    else if (!r.programs) reason = "Not enrolled in an enabled program";
    else if (!inWindow(r.windows as Window[], r.timezone)) reason = "Outside contact window";
    if (!reason) continue;
    out.push({ studentId: r.id, firstName: r.first_name, lastName: r.last_name, school: r.school_name,
      localTime: displayLocalTime(r.timezone), reason, conversation: r.conversation });
  }
  return out;
}
