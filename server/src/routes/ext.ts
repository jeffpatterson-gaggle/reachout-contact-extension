// Endpoints used by the extension.
//  • /session, /heartbeat — service worker (device token, 12h)
//  • /conversations/:id/* — conversation window (per-conversation bearer token, 24h)
import { Router } from "express";
import { z } from "zod";
import { one, q } from "../db.js";
import { config } from "../config.js";
import { hashToken, conversationView, handleStudentInput, addMessage } from "../programs/engine.js";
import {
  verifyExtensionIdentity, issueDeviceToken, readDeviceToken, recordHeartbeat, takeDelivery,
} from "../presence.js";
import { maybeAutoStart, maintenance } from "../contact.js";

export const ext = Router();

ext.use((req, res, next) => {
  // Bearer-token auth only, no cookies — safe to allow the extension origin.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const baseUrl = (req: any) =>
  process.env.VERCEL ? `https://${req.headers["x-forwarded-host"] ?? req.headers.host}` : config.publicBaseUrl;

// ---------- Service worker ----------
ext.post("/session", async (req, res) => {
  try {
    const email = await verifyExtensionIdentity(req.body ?? {}, req.headers.authorization);
    const s = await one<{ id: number }>(`SELECT id FROM students WHERE email=$1 AND active`, [email]);
    // Not enrolled: tell the extension to back off (force-installed district-wide, most students aren't enrolled).
    if (!s) return res.status(404).json({ error: "not_enrolled", retryAfterSeconds: 3600 });
    res.json({ deviceToken: issueDeviceToken(s.id), expiresInSeconds: 12 * 3600, heartbeatSeconds: config.heartbeatSeconds });
  } catch (e: any) {
    res.status(401).json({ error: "auth_failed", reason: e.message });
  }
});

const Heartbeat = z.object({
  idleState: z.enum(["active", "idle", "locked"]).default("active"),
  version: z.string().max(40).default(""),
});

ext.post("/heartbeat", async (req, res) => {
  const studentId = readDeviceToken(req.headers.authorization);
  if (!studentId) return res.status(401).json({ error: "session_expired" });
  const active = await one(`SELECT 1 FROM students WHERE id=$1 AND active`, [studentId]);
  if (!active) return res.status(404).json({ error: "not_enrolled", retryAfterSeconds: 3600 });
  const hb = Heartbeat.parse(req.body ?? {});
  await recordHeartbeat(studentId, hb.idleState, hb.version);
  await maintenance(studentId);
  if (hb.idleState === "active") await maybeAutoStart(studentId);
  const conversation = await takeDelivery(studentId, baseUrl(req));
  res.json({ heartbeatSeconds: config.heartbeatSeconds, conversation });
});

// ---------- Conversation window ----------
async function authorize(req: any, res: any): Promise<number | null> {
  const id = Number(req.params.id);
  const token = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const c = token ? await one(`SELECT id, student_id, token_hash, delivered_at FROM conversations WHERE id=$1`, [id]) : null;
  if (!c || !c.token_hash || c.token_hash !== hashToken(token)) { res.status(401).json({ error: "unauthorized" }); return null; }
  if (Date.now() - new Date(c.delivered_at).getTime() > 24 * 3600_000) { res.status(410).json({ error: "expired" }); return null; }
  await maintenance(c.student_id);
  return id;
}

ext.get("/conversations/:id", async (req, res) => {
  const id = await authorize(req, res);
  if (id === null) return;
  res.json(await conversationView(id, Number(req.query.after ?? 0)));
});

ext.post("/conversations/:id/opened", async (req, res) => {
  const id = await authorize(req, res);
  if (id === null) return;
  await q(`UPDATE conversations SET status = CASE WHEN status='pending' THEN 'open' ELSE status END,
             opened_at = COALESCE(opened_at, now()) WHERE id=$1`, [id]);
  res.json({ ok: true });
});

ext.post("/conversations/:id/closed", async (req, res) => {
  const id = await authorize(req, res);
  if (id === null) return;
  // Student closed the window: completed if they had responded (or it was informational), otherwise dismissed.
  const closed = await q(
    `UPDATE conversations SET closed_at=now(),
            status = CASE WHEN state->>'answered'='true' OR state->>'informational'='true' THEN 'completed' ELSE 'dismissed' END
      WHERE id=$1 AND status IN ('pending','open','live') RETURNING id`, [id]);
  if (closed.length) await addMessage(id, "system", "Student closed the chat window.", { hidden: true, studentClosed: true });
  res.json({ ok: true });
});

const Input = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("face"), value: z.number().int().min(1).max(10) }),
  z.object({ kind: z.literal("choice"), value: z.string().max(200) }),
  z.object({ kind: z.literal("text"), value: z.string().max(2000) }),
  z.object({ kind: z.literal("skip") }),
]);

ext.post("/conversations/:id/input", async (req, res) => {
  const id = await authorize(req, res);
  if (id === null) return;
  const parsed = Input.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "bad input" });
  try {
    await handleStudentInput(id, parsed.data);
    res.json(await conversationView(id, Number(req.query.after ?? 0)));
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});
