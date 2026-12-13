// Express app shared by Vercel (api/index.ts) and local dev (dev.ts).
import express from "express";
import cookieParser from "cookie-parser";
import { config } from "./config.js";
import { admin } from "./routes/admin.js";
import { ext } from "./routes/ext.js";
import { verifyGoogleIdToken, startSession, endSession, readSession } from "./auth.js";
import { maintenance } from "./contact.js";

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
app.use(express.json({ limit: "256kb" }));
app.use(cookieParser());

// ---- Console auth ----
app.get("/api/auth/config", (_req, res) =>
  res.json({ googleClientId: config.googleClientId, devLogin: config.devLogin, domain: config.allowedHostedDomain }));

app.post("/api/auth/google", async (req, res) => {
  try {
    const { email, name } = await verifyGoogleIdToken(String(req.body.credential ?? ""));
    res.json(await startSession(res, email, name));
  } catch (e: any) { res.status(401).json({ error: e.message }); }
});

app.post("/api/auth/dev-login", async (req, res) => {
  if (!config.devLogin) return res.status(404).end();
  try { res.json(await startSession(res, String(req.body.email ?? "").toLowerCase(), "")); }
  catch (e: any) { res.status(401).json({ error: e.message }); }
});

app.get("/api/auth/me", async (req, res) => {
  const u = await readSession(req);
  u ? res.json(u) : res.status(401).json({ error: "Not signed in" });
});
app.post("/api/auth/logout", (_req, res) => { endSession(res); res.json({ ok: true }); });

app.use("/api/admin", admin);
app.use("/api/ext", ext);

// ---- Daily housekeeping (Vercel Cron) ----
app.get("/api/cron/maintenance", async (req, res) => {
  if (!config.cronSecret || req.headers.authorization !== `Bearer ${config.cronSecret}`) return res.status(401).end();
  await maintenance();
  res.json({ ok: true });
});

app.get("/api/healthz", (_req, res) => res.json({ ok: true }));

app.use((err: any, _req: any, res: any, _next: any) => {
  console.error(err);
  res.status(500).json({ error: "Internal error" });
});
