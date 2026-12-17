// End-to-end smoke test: simulates the extension for a demo student and a counselor in the console.
// Requires: server running with EXT_AUTH_MODE=dev, DEV_LOGIN=true, demo seed.
//   npx tsx src/tools/smoke.ts
import "../config.js";

const BASE = process.env.SMOKE_BASE ?? process.env.PUBLIC_BASE_URL ?? "http://localhost:8080";
const KEY = process.env.ENROLLMENT_KEY ?? "dev-enrollment-key";
const ADMIN = process.env.BOOTSTRAP_ADMIN_EMAIL ?? "admin@gaggle.net";
const assert = (c: any, m: string) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok  -", m); };

async function post(path: string, body: any, token?: string) {
  const r = await fetch(`${BASE}/api/ext${path}`, { method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
}
const session = (email: string, key = KEY) => post("/session", { email, enrollmentKey: key });
const beat = (token: string) => post("/heartbeat", { idleState: "active", version: "smoke" }, token);

async function ext(cid: number, token: string, body?: any) {
  const r = await fetch(`${BASE}/api/ext/conversations/${cid}${body ? "/input" : ""}`, {
    method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined });
  return r.json() as Promise<any>;
}

let cookie = "";
async function adm(path: string, body?: any, method?: string) {
  const r = await fetch(`${BASE}/api${path}`, { method: method ?? (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: r.status, data: (await r.json()) as any };
}

// 1. Unenrolled device is told to back off
assert((await session("nobody@demo-district.example")).data.error === "not_enrolled", "unenrolled student gets not_enrolled");
// 2. Bad enrollment key rejected; heartbeat requires a device token
assert((await session("avery.testcase@demo-district.example", "wrong")).status === 401, "wrong enrollment key rejected");
assert((await beat("garbage")).status === 401, "heartbeat requires a device token");

// 3. Avery comes online → first heartbeat auto-starts ReachOut ProActive
const sess = await session("avery.testcase@demo-district.example");
assert(sess.status === 200 && sess.data.deviceToken && sess.data.heartbeatSeconds === 30, "enrolled student gets device token");
const device = sess.data.deviceToken;
const hb1 = await beat(device);
const start = hb1.data.conversation;
assert(start?.conversationId && start.token, "heartbeat delivered an auto-started conversation");
assert(!(await beat(device)).data.conversation, "conversation is delivered only once");
await post(`/conversations/${start.conversationId}/opened`, {}, start.token);

let v = await ext(start.conversationId, start.token);
assert(v.program === "reachout_proactive" && v.ui.kind === "faces" && v.ui.faces.length === 8 && v.ui.faces[7].label === "Ecstatic", "ProActive shows 8 faces (Very unhappy → Ecstatic)");
assert((await ext(start.conversationId, "bad-token")).error === "unauthorized", "window token is required");

v = await ext(start.conversationId, start.token, { kind: "face", value: 7 });
assert(v.ui.kind === "text" && /happy|best|forward|good/i.test(v.messages.at(-1).body), "happy face → happy-bank question");
v = await ext(start.conversationId, start.token, { kind: "text", value: "Made the soccer team" });
assert(v.status === "open" && v.ui.kind === "chat", "after answering, ProActive stays open for chat");
assert(v.window_title === "ReachOut ProActive" && start.windowTitle === "ReachOut ProActive", "ProActive window title");

// 4. Console: sign in, see history, start Absenteeism manually, risk-language flag
assert((await adm("/admin/available")).status === 401, "admin API requires sign-in");
const login = await adm("/auth/dev-login", { email: ADMIN });
assert(login.status === 200 && login.data.role === "admin", "admin dev login");

const conv = await adm(`/admin/conversations/${start.conversationId}`);
assert(conv.data.mood_score === 7 && conv.data.state.moodScale === 8 && conv.data.messages.length >= 5, "conversation logged with mood + messages");

await adm(`/admin/conversations/${start.conversationId}/messages`, { body: "Glad to hear it! What position?" });
v = await ext(start.conversationId, start.token);
assert(v.status === "live" && v.messages.some((m: any) => m.sender === "counselor"), "counselor can reply in a ProActive check-in");
await post(`/conversations/${start.conversationId}/closed`, {}, start.token);
assert((await adm(`/admin/conversations/${start.conversationId}`)).data.status === "completed", "student closing an answered check-in = completed");

const avail = await adm("/admin/available");
const row = avail.data.find((r: any) => r.programKey === "absenteeism");
assert(row, "Avery listed as available for Absenteeism");
const init = await adm("/admin/initiate", { studentId: row.studentId, programKey: "absenteeism", options: { scenario: "missed_today" } });
assert(init.status === 200 && init.data.deliversWithinSeconds === 30, "counselor initiated Absenteeism");
const start2 = (await beat(device)).data.conversation;
assert(start2?.conversationId === init.data.conversationId, "next heartbeat delivers the counselor's conversation");
v = await ext(start2.conversationId, start2.token);
assert(v.ui.kind === "choices" && v.ui.options.length === 4, "Absenteeism shows 4 response choices");
v = await ext(start2.conversationId, start2.token, { kind: "choice", value: "I'm not in the mood for school" });
assert(v.status === "live" && v.ui.kind === "chat", "choice opens counselor chat");
await adm(`/admin/conversations/${start2.conversationId}/messages`, { body: "Hi, I'm Ms. Lee. Want to talk about it?" });
v = await ext(start2.conversationId, start2.token);
assert(v.messages.some((m: any) => m.sender === "counselor"), "counselor reply reaches the student window");
v = await ext(start2.conversationId, start2.token, { kind: "text", value: "honestly i want to die" });
assert(v.messages.at(-1).body.includes("988"), "risk language → crisis resources shown");
const dash = await adm("/admin/dashboard");
assert(dash.data.flagged.some((f: any) => f.id === start2.conversationId), "conversation flagged on dashboard");
assert((await ext(start2.conversationId, start.token)).error === "unauthorized", "one conversation's token can't read another");
await adm(`/admin/conversations/${start2.conversationId}/ack`, { note: "Called parent, safety plan in place" });
await adm(`/admin/conversations/${start2.conversationId}/close`, {});

// 5. Student edit is audited
const st = (await adm(`/admin/students/${row.studentId}`)).data;
const note = `Updated by smoke test ${Date.now()}`;
const upd = await adm(`/admin/students/${row.studentId}`, { ...st, notes: note }, "PUT");
assert(upd.status === 200, "student profile updated");
const audit = await adm(`/admin/audit?entity=student`);
assert(audit.data.some((a: any) => a.entity_id === row.studentId && a.after?.notes === note), "edit recorded in audit log");

// 6. Cooldown: heartbeats don't start a second ProActive within 20h
await beat(device); await beat(device);
const list = await adm(`/admin/conversations?program=reachout_proactive`);
assert(list.data.filter((c: any) => c.student_id === row.studentId).length === 1, "cooldown prevents a repeat check-in");

// 7. Cooldown reset (testing aid) lets ProActive start again on the next heartbeat
const before = (await adm(`/admin/students/${row.studentId}`)).data.programStatus.find((p: any) => p.key === "reachout_proactive");
assert(before.cooldownUntil, "student record shows ProActive cooling down");
const rc = await adm(`/admin/students/${row.studentId}/reset-cooldown`, { programKey: "reachout_proactive" });
assert(rc.status === 200 && rc.data.programs[0] === "reachout_proactive", "admin reset the ProActive cooldown");
const again = (await beat(device)).data.conversation;
const againConv = again && (await adm(`/admin/conversations/${again.conversationId}`)).data;
assert(againConv?.program_key === "reachout_proactive", "next heartbeat starts a new ProActive check-in");
const auditRc = await adm(`/admin/audit?entity=student`);
assert(auditRc.data.some((a: any) => a.action === "reset_cooldown" && a.entity_id === row.studentId), "cooldown reset is in the edit log");

// 9. Other students: Safety Net + perfect-week Absenteeism are delivered; AI "Yes" redirects
{
  const jordan = (await session("jordan.sample@demo-district.example")).data.deviceToken;
  const auto = (await beat(jordan)).data.conversation;                                       // auto ProActive
  if (auto) await post(`/conversations/${auto.conversationId}/closed`, {}, auto.token);
  const jordanId = (await adm("/admin/students?q=jordan")).data[0].id;
  const sn = await adm("/admin/initiate", { studentId: jordanId, programKey: "safety_net", options: { category: "bullying" } });
  assert(sn.status === 200, "counselor started Safety Net");
  const snd = (await beat(jordan)).data.conversation;
  assert(snd?.conversationId === sn.data.conversationId && snd.windowTitle === "SafetyNet Checkin", "Safety Net is delivered, titled 'SafetyNet Checkin'");
  let sv: any = await ext(snd.conversationId, snd.token);
  assert(sv.ui.kind === "chat" && sv.answered === false, "Safety Net opens as a chat, not yet answered");
  await post(`/conversations/${snd.conversationId}/closed`, {}, snd.token);
  // Custom Safety Net message
  assert((await adm("/admin/initiate", { studentId: jordanId, programKey: "safety_net", options: { category: "custom", customMessage: "  " } })).status === 400,
    "custom Safety Net requires a message");
  const cs = await adm("/admin/initiate", { studentId: jordanId, programKey: "safety_net",
    options: { category: "custom", customMessage: "Hi {firstName}, I noticed you seemed upset in class today. Want to talk?" } });
  const csd = (await beat(jordan)).data.conversation;
  sv = await ext(csd.conversationId, csd.token);
  assert(sv.messages[0].body === "Hi Jordan, I noticed you seemed upset in class today. Want to talk?", "custom Safety Net opener is sent (with first name)");
  await post(`/conversations/${csd.conversationId}/closed`, {}, csd.token);

  // Counselor reply replaces pending buttons with a text box (ProActive low-mood offer)
  await adm(`/admin/students/${jordanId}/reset-cooldown`, {});
  const pa = (await beat(jordan)).data.conversation;
  await ext(pa.conversationId, pa.token, { kind: "face", value: 2 });
  let pv = await ext(pa.conversationId, pa.token, { kind: "text", value: "rough day" });
  assert(pv.ui.kind === "choices" && pv.ui.options.includes("Yes, please"), "low mood → 'Yes, please / No, thanks' offered");
  await adm(`/admin/conversations/${pa.conversationId}/messages`, { body: "Hi Jordan, I'm here. What happened?" });
  pv = await ext(pa.conversationId, pa.token);
  assert(pv.ui.kind === "chat", "counselor reply removes the Yes/No buttons and shows a text box");
  pv = await ext(pa.conversationId, pa.token, { kind: "text", value: "someone took my phone" });
  assert(pv.messages.some((m: any) => m.body === "someone took my phone") && pv.ui.kind === "chat", "student keeps chatting with the counselor");
  assert(pv.messages.find((m: any) => m.body === "Sad")?.face === 2, "face value travels with the student's message");
  await post(`/conversations/${pa.conversationId}/closed`, {}, pa.token);
  assert((await adm(`/admin/conversations/${snd.conversationId}`)).data.status === "dismissed", "closing without answering = dismissed");

  const riley = (await session("riley.example@demo-district.example")).data.deviceToken;
  await beat(riley);
  const rileyId = (await adm("/admin/students?q=riley")).data[0].id;
  const ai = await adm("/admin/initiate", { studentId: rileyId, programKey: "reachout_ai" });
  const aid = (await beat(riley)).data.conversation;
  assert(aid?.conversationId === ai.data.conversationId && aid.windowTitle === "ReachOut AI Initiated", "AI window titled 'ReachOut AI Initiated'");
  const av = await ext(aid.conversationId, aid.token, { kind: "choice", value: "Yes, let's talk" });
  assert(av.ui.kind === "redirect" && /demo\.ai\.reachout/.test(av.ui.url), "AI 'Yes' → open ReachOut AI pop-up");
  assert(!av.messages.some((m: any) => m.sender === "system" && m.id > 0 && m.body === ""), "no visible reply after 'Yes'");
}
{
  await adm(`/admin/conversations/${again.conversationId}/close`, {});
  const pw = await adm("/admin/initiate", { studentId: row.studentId, programKey: "absenteeism", options: { scenario: "perfect_week" } });
  const pwd = (await beat(device)).data.conversation;
  assert(pwd?.conversationId === pw.data.conversationId && pwd.windowTitle === "Attendance", "perfect-week message delivered, titled 'Attendance'");
  await post(`/conversations/${pwd.conversationId}/closed`, {}, pwd.token);
  assert((await adm(`/admin/conversations/${pwd.conversationId}`)).data.status === "completed", "closing an informational message = completed");
}

// 8. Inactivity timeout (needs direct DB access to back-date the conversation; skipped otherwise)
const { config: cfg } = await import("../config.js");
if (cfg.databaseUrl) {
  const { q: dbq, pool } = await import("../db.js");
  const live = await adm("/admin/initiate", { studentId: row.studentId, programKey: "absenteeism", options: { scenario: "missed_today" } });
  const lc = (await beat(device)).data.conversation;
  await ext(lc.conversationId, lc.token, { kind: "choice", value: "I'm not sure" });          // now live
  await dbq(`UPDATE messages SET created_at = created_at - interval '21 minutes' WHERE conversation_id=$1`, [live.data.conversationId]);
  await dbq(`UPDATE conversations SET opened_at = opened_at - interval '21 minutes', created_at = created_at - interval '21 minutes' WHERE id=$1`, [live.data.conversationId]);
  const tv = await ext(lc.conversationId, lc.token);
  assert(tv.status === "completed" && tv.ui.kind === "done", "idle answered chat ends after 20 minutes (completed)");
  assert(/no activity for 20 minutes/.test(tv.messages.at(-1).body), "student window explains the timeout");
  const after = await ext(lc.conversationId, lc.token, { kind: "text", value: "hello?" });
  assert(after.status === "completed" && !after.messages.some((m: any) => m.body === "hello?"), "input after timeout is ignored");
  assert((await adm("/admin/available")).data.some((r: any) => r.studentId === row.studentId), "student is available again after timeout");
  // Never answered → timed_out
  const un = await adm("/admin/initiate", { studentId: row.studentId, programKey: "absenteeism", options: { scenario: "missed_today" } });
  const ud = (await beat(device)).data.conversation;
  await post(`/conversations/${ud.conversationId}/opened`, {}, ud.token);
  await dbq(`UPDATE messages SET created_at = created_at - interval '21 minutes' WHERE conversation_id=$1`, [un.data.conversationId]);
  await dbq(`UPDATE conversations SET opened_at = opened_at - interval '21 minutes' WHERE id=$1`, [un.data.conversationId]);
  assert((await ext(ud.conversationId, ud.token)).status === "timed_out", "unanswered conversation ends as timed_out");
  await pool.end();
} else console.log("skip - inactivity timeout (no DATABASE_URL)");

console.log("\nAll smoke checks passed.");
process.exit(0);
