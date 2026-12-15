export const SIGNED_OUT = "sca:signed-out";
export const APP_NAME = "Student Contact Application";

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith("/auth/")) {
    // Session expired or revoked: tell the app to show the sign-in screen.
    window.dispatchEvent(new Event(SIGNED_OUT));
  }
  if (!r.ok) {
    const msg = typeof data.error === "string" ? data.error : "Request failed";
    throw new ApiError(r.status, prettyZod(msg));
  }
  return data as T;
}

// Zod errors arrive as a JSON string; show the first message only.
function prettyZod(msg: string) {
  try { const issues = JSON.parse(msg); if (Array.isArray(issues)) return issues.map((i: any) => `${i.path?.join(".")}: ${i.message}`).join("; "); } catch {}
  return msg;
}

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString() : "—");

export interface Me { id: number; email: string; name: string; role: "admin" | "counselor" }
