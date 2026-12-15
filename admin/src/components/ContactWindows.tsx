// Weekly contact-window editor. One row per day; a day can have one or more time ranges.
// Stored as a flat list of { day_of_week, start_time, end_time } in the student's time zone.
import { useEffect, useState } from "react";

export interface W { day_of_week: number; start_time: string; end_time: string }

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon … Sun
const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const fmt12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

function nowIn(tz: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return { dow: SHORT.indexOf(g("weekday")), hhmm: `${g("hour").padStart(2, "0")}:${g("minute")}` };
  } catch { return null; }
}

/** "Mon–Fri 3:30 PM–8:00 PM · Sat 10:00 AM–2:00 PM" */
export function summarize(windows: W[]) {
  if (!windows.length) return "No contact windows — this student will never be contacted.";
  const byRanges = new Map<string, number[]>();
  for (const d of ORDER) {
    const key = windows.filter((w) => w.day_of_week === d).sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((w) => `${fmt12(w.start_time)}–${fmt12(w.end_time)}`).join(", ");
    if (key) byRanges.set(key, [...(byRanges.get(key) ?? []), d]);
  }
  const dayLabel = (ds: number[]) => {
    const idx = ds.map((d) => ORDER.indexOf(d));
    const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
    return contiguous && ds.length > 2 ? `${SHORT[ds[0]]}–${SHORT[ds[ds.length - 1]]}` : ds.map((d) => SHORT[d]).join(", ");
  };
  return [...byRanges].map(([r, ds]) => `${dayLabel(ds)} ${r}`).join(" · ");
}

export default function ContactWindows({ value, onChange, timezone }: { value: W[]; onChange: (w: W[]) => void; timezone: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);

  const day = (d: number) => value.filter((w) => w.day_of_week === d);
  const setDay = (d: number, ranges: W[]) => onChange([...value.filter((w) => w.day_of_week !== d), ...ranges]);
  const toggle = (d: number, on: boolean) => setDay(d, on ? [{ day_of_week: d, start_time: "15:30", end_time: "20:00" }] : []);
  const edit = (d: number, i: number, k: "start_time" | "end_time", v: string) =>
    setDay(d, day(d).map((w, j) => (j === i ? { ...w, [k]: v } : w)));
  const addRange = (d: number) => {
    const last = day(d).at(-1);
    setDay(d, [...day(d), { day_of_week: d, start_time: last?.end_time ?? "09:00", end_time: "21:00" }]);
  };
  const preset = (days: number[], s: string, e: string) => onChange(days.map((d) => ({ day_of_week: d, start_time: s, end_time: e })));
  const copyMonday = () => {
    const mon = day(1);
    if (!mon.length) return;
    onChange([...value.filter((w) => w.day_of_week === 0 || w.day_of_week === 6 || w.day_of_week === 1),
      ...[2, 3, 4, 5].flatMap((d) => mon.map((w) => ({ ...w, day_of_week: d })))]);
  };

  const now = nowIn(timezone);
  const inside = now && value.some((w) => w.day_of_week === now.dow && now.hhmm >= w.start_time && now.hhmm < w.end_time);

  return (
    <div>
      <p className="muted small" style={{ marginTop: 0 }}>
        Turn on each day the student can be contacted and set the hours. Times are in the <strong>student's time zone ({timezone})</strong>.
        Automatic check-ins only start inside these hours, and the student only appears on <em>Available now</em> during them.
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button type="button" onClick={() => preset([1, 2, 3, 4, 5], "15:30", "20:00")}>Weekdays after school · 3:30–8:00 PM</button>
        <button type="button" onClick={() => preset([0, 1, 2, 3, 4, 5, 6], "08:00", "21:00")}>Every day · 8:00 AM–9:00 PM</button>
        <button type="button" onClick={copyMonday} disabled={!day(1).length}>Copy Monday to Tue–Fri</button>
        <button type="button" onClick={() => onChange([])}>Clear all</button>
      </div>

      <div className="days">
        {ORDER.map((d) => {
          const ranges = day(d);
          const on = ranges.length > 0;
          return (
            <div key={d} className={`dayrow${on ? " on" : ""}`}>
              <label className="daytoggle">
                <input type="checkbox" checked={on} onChange={(e) => toggle(d, e.target.checked)} />
                {NAMES[d]}
              </label>
              <div className="ranges">
                {!on && <span className="muted small">Not contacted</span>}
                {ranges.map((w, i) => (
                  <div key={i} className="range">
                    <input type="time" step={900} value={w.start_time} onChange={(e) => edit(d, i, "start_time", e.target.value)} aria-label={`${NAMES[d]} start`} />
                    <span className="muted">to</span>
                    <input type="time" step={900} value={w.end_time} onChange={(e) => edit(d, i, "end_time", e.target.value)} aria-label={`${NAMES[d]} end`} />
                    {ranges.length > 1 && <button type="button" className="linkbtn" onClick={() => setDay(d, ranges.filter((_, j) => j !== i))} aria-label="Remove time range">Remove</button>}
                    {w.end_time <= w.start_time && <span className="error small">End must be after start</span>}
                  </div>
                ))}
                {on && <button type="button" className="linkbtn small" onClick={() => addRange(d)}>+ Add another time range</button>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card" style={{ marginTop: 12, marginBottom: 0, background: "#fbfafe" }}>
        <div><strong>Summary:</strong> {summarize(value)}</div>
        {now && (
          <div className="small" style={{ marginTop: 4 }}>
            Student's time right now: {SHORT[now.dow]} {fmt12(now.hhmm)} —{" "}
            {inside ? <span className="pill green">inside a window</span> : <span className="pill gray">outside all windows</span>}
          </div>
        )}
      </div>
    </div>
  );
}
