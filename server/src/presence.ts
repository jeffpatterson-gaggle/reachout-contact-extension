// Extension presence over plain HTTPS (serverless-friendly; no long-lived sockets).
//
//   1. POST /api/ext/session   — extension proves identity once (Google token in prod,
//                                email + enrollment key in dev) and gets a 12h device token.
//   2. POST /api/ext/heartbeat — every HEARTBEAT_SECONDS with the device token + Chrome idle
//                                state. The response carries any conversation to open.
//
// A student is "online" while device_presence.last_seen is within OFFLINE_AFTER_SECONDS.
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { config, sessionSecret } from "./config.js";
import { one, q } from "./db.js";
import { hashToken } from "./programs/engine.js";
import { windowTitleFor } from "./programs/defaults.js";

export type IdleState = "active" | "idle" | "locked";

// ---------- Identity ----------
const tokenCache = new Map<string, { email: string; exp: number }>();

export async function verifyExtensionIdentity(body: any, authHeader?: string): Promise<string> {
  if (config.extAuthMode === "dev") {
    if (!config.enrollmentKey || body.enrollmentKey !== config.enrollmentKey) throw new Error("bad enrollment key");
    if (!body.email) throw new Error("missing email");
    return String(body.email).toLowerCase();
  }
  // Production: chrome.identity.getAuthToken access token, verified with Google.
  const googleToken = String(authHeader ?? "").replace(/^Bearer\s+/i, "") || body.googleToken;
  if (!googleToken) throw new Error("missing google token");
  const cached = tokenCache.get(googleToken);
  if (cached && cached.exp > Date.now()) return cached.email;
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(googleToken)}`);
  if (!r.ok) throw new Error("token rejected");
  const info: any = await r.json();
  if (info.aud !== config.extOauthClientId && info.azp !== config.extOauthClientId) throw new Error("wrong audience");
  if (!info.email || info.email_verified !== "true") throw new Error("unverified email");
  const email = String(info.email).toLowerCase();
  tokenCache.set(googleToken, { email, exp: Date.now() + 5 * 60_000 });
  return email;
}

interface DeviceClaims { sid: number; kind: "device" }

export function issueDeviceToken(studentId: number) {
  return jwt.sign({ sid: studentId, kind: "device" } satisfies DeviceClaims, sessionSecret(), { expiresIn: "12h" });
}

export function readDeviceToken(authHeader?: string): number | null {
  const t = String(authHeader ?? "").replace(/^Bearer\s+/i, "");
  try {
    const c = jwt.verify(t, sessionSecret()) as DeviceClaims;
    return c.kind === "device" ? c.sid : null;
  } catch { return null; }
}

// ---------- Presence ----------
export async function recordHeartbeat(studentId: number, idleState: IdleState, version: string) {
  await q(`INSERT INTO device_presence (student_id, last_seen, idle_state, extension_version)
           VALUES ($1, now(), $2, $3)
           ON CONFLICT (student_id) DO UPDATE SET last_seen=now(), idle_state=$2, extension_version=$3`,
    [studentId, idleState, version]);
}

export async function presenceOf(studentId: number) {
  const p = await one<{ last_seen: string; idle_state: IdleState; extension_version: string; online: boolean }>(
    `SELECT last_seen, idle_state, extension_version,
            last_seen > now() - make_interval(secs => $2) AS online
       FROM device_presence WHERE student_id=$1`, [studentId, config.offlineAfterSeconds]);
  if (!p) return { online: false as const };
  return { online: p.online, idleState: p.idle_state, lastSeen: p.last_seen, version: p.extension_version };
}

/** SQL fragment: student is online (alias s). */
export const ONLINE_SQL = `EXISTS (SELECT 1 FROM device_presence dp WHERE dp.student_id=s.id
  AND dp.last_seen > now() - make_interval(secs => ${Number(config.offlineAfterSeconds)}))`;

/** Hand the oldest undelivered pending conversation to the extension, issuing its window token. */
export async function takeDelivery(studentId: number, apiBase: string = config.publicBaseUrl) {
  const token = crypto.randomBytes(24).toString("base64url");
  // Any not-yet-delivered conversation that is still active, whatever state its opening step left it in.
  const c = await one<{ id: number; key: string; config: any }>(
    `WITH d AS (
       UPDATE conversations SET delivered_at=now(), token_hash=$2
        WHERE id = (SELECT id FROM conversations WHERE student_id=$1 AND delivered_at IS NULL
                      AND status IN ('pending','open','live') ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, program_id)
     SELECT d.id, p.key, p.config FROM d JOIN programs p ON p.id=d.program_id`, [studentId, hashToken(token)]);
  return c ? { conversationId: c.id, token, apiBase, windowTitle: windowTitleFor(c.key, c.config) } : null;
}
