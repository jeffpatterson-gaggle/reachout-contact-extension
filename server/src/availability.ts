// Contact-window math. Windows are stored in the student's local time zone.

export interface Window { day_of_week: number; start_time: string; end_time: string }

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Local day-of-week (0=Sun) and "HH:MM" for an IANA zone at instant `now`. */
export function localNow(timezone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hh = get("hour").padStart(2, "0");
  const mm = get("minute").padStart(2, "0");
  return { dow: DAYS.indexOf(get("weekday")), hhmm: `${hh}:${mm}` };
}

export function displayLocalTime(timezone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(now);
}

export function inWindow(windows: Window[], timezone: string, now = new Date()) {
  const { dow, hhmm } = localNow(timezone, now);
  return windows.some(
    (w) => w.day_of_week === dow && hhmm >= w.start_time.slice(0, 5) && hhmm < w.end_time.slice(0, 5),
  );
}

export function isValidTimezone(tz: string) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
