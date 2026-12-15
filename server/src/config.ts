import fs from "node:fs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const env = (k: string, d?: string) => {
  const v = process.env[k] ?? d;
  if (v === undefined) throw new Error(`Missing env var ${k}`);
  return v;
};

/** Required at runtime only (not at build), so a missing value fails requests, not deploys. */
export function sessionSecret(): string {
  const v = process.env.SESSION_SECRET ?? "";
  if (v.length < 32) throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  return v;
}

export const config = {
  port: Number(env("PORT", "8080")),
  databaseUrl: process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "",
  publicBaseUrl: env("PUBLIC_BASE_URL", "http://localhost:8080"),
  googleClientId: env("GOOGLE_CLIENT_ID", ""),
  allowedHostedDomain: env("ALLOWED_HOSTED_DOMAIN", "gaggle.net"),
  bootstrapAdminEmail: env("BOOTSTRAP_ADMIN_EMAIL", "").toLowerCase(),
  devLogin: env("DEV_LOGIN", "false") === "true",
  extAuthMode: env("EXT_AUTH_MODE", "google") as "google" | "dev",
  extOauthClientId: env("EXT_OAUTH_CLIENT_ID", ""),
  enrollmentKey: env("ENROLLMENT_KEY", ""),
  heartbeatSeconds: Number(env("HEARTBEAT_SECONDS", "30")),       // chrome.alarms minimum is 30s
  offlineAfterSeconds: Number(env("OFFLINE_AFTER_SECONDS", "75")),
  cronSecret: env("CRON_SECRET", ""),
  conversationTimeoutMinutes: Number(env("CONVERSATION_TIMEOUT_MINUTES", "20")),
};
