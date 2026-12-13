import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { config, sessionSecret } from "./config.js";
import { one, q } from "./db.js";
import { audit } from "./audit.js";

export type Role = "admin" | "counselor";
export interface SessionUser { id: number; email: string; name: string; role: Role }

const COOKIE = "ro_session";
const googleClient = new OAuth2Client();

declare global {
  namespace Express { interface Request { user?: SessionUser } }
}

/** Verify a Google Identity Services ID token from the console sign-in button. */
export async function verifyGoogleIdToken(idToken: string) {
  const ticket = await googleClient.verifyIdToken({ idToken, audience: config.googleClientId });
  const p = ticket.getPayload();
  if (!p?.email || !p.email_verified) throw new Error("Unverified Google account");
  if (config.allowedHostedDomain && p.hd !== config.allowedHostedDomain) {
    throw new Error(`Account must belong to ${config.allowedHostedDomain}`);
  }
  return { email: p.email.toLowerCase(), name: p.name ?? "" };
}

/** Exchange a verified identity for a console session. Account must be pre-provisioned. */
export async function startSession(res: Response, email: string, name: string) {
  const u = await one<SessionUser & { active: boolean }>(
    `SELECT id, email, name, role, active FROM users WHERE email=$1`, [email]);
  if (!u || !u.active) throw new Error("No active ReachOut account for this email. Ask an admin to add you.");
  if (!u.name && name) await q(`UPDATE users SET name=$1 WHERE id=$2`, [name, u.id]);
  await q(`UPDATE users SET last_login=now() WHERE id=$1`, [u.id]);
  const sess: SessionUser = { id: u.id, email: u.email, name: u.name || name, role: u.role };
  const token = jwt.sign(sess, sessionSecret(), { expiresIn: "10h" });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: !!process.env.VERCEL || config.publicBaseUrl.startsWith("https"), maxAge: 10 * 3600_000,
  });
  await audit(sess, "user", sess.id, "login");
  return sess;
}

export function endSession(res: Response) { res.clearCookie(COOKIE); }

export async function readSession(req: Request): Promise<SessionUser | undefined> {
  const t = req.cookies?.[COOKIE];
  if (!t) return;
  try {
    const s = jwt.verify(t, sessionSecret()) as SessionUser;
    // Re-check that the account is still active and pick up role changes.
    const u = await one<SessionUser & { active: boolean }>(
      `SELECT id, email, name, role, active FROM users WHERE id=$1`, [s.id]);
    return u && u.active ? { id: u.id, email: u.email, name: u.name, role: u.role } : undefined;
  } catch { return; }
}

export function requireRole(...roles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const u = await readSession(req);
    if (!u) return res.status(401).json({ error: "Not signed in" });
    if (roles.length && !roles.includes(u.role)) return res.status(403).json({ error: "Forbidden" });
    req.user = u;
    next();
  };
}
