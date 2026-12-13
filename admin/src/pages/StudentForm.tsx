import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, DAYS } from "../api";

const TIMEZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles",
  "America/Anchorage", "Pacific/Honolulu"];

interface W { day_of_week: number; start_time: string; end_time: string }
const empty = {
  first_name: "", last_name: "", email: "", district_name: "", school_name: "", timezone: "America/Chicago",
  notes: "", active: true, availability: [] as W[], programs: [] as string[],
};

export default function StudentForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [s, setS] = useState(empty);
  const [programs, setPrograms] = useState<any[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    api<any[]>("/admin/programs").then(setPrograms);
    if (id) api(`/admin/students/${id}`).then((d) => setS({ ...empty, ...d }));
  }, [id]);

  const set = (k: string, v: any) => setS((p) => ({ ...p, [k]: v }));
  const setWin = (i: number, k: keyof W, v: any) => set("availability", s.availability.map((w, j) => (j === i ? { ...w, [k]: v } : w)));
  const addWin = () => set("availability", [...s.availability, { day_of_week: 1, start_time: "15:30", end_time: "20:00" }]);
  const weekdays = () => set("availability", [1, 2, 3, 4, 5].map((d) => ({ day_of_week: d, start_time: "15:30", end_time: "20:00" })));
  const toggleProg = (k: string) => set("programs", s.programs.includes(k) ? s.programs.filter((x) => x !== k) : [...s.programs, k]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const body = {
      first_name: s.first_name, last_name: s.last_name, email: s.email, district_name: s.district_name,
      school_name: s.school_name, timezone: s.timezone, notes: s.notes, active: s.active,
      availability: s.availability.map((w) => ({ ...w, day_of_week: Number(w.day_of_week) })), programs: s.programs,
    };
    try {
      const r = await api(id ? `/admin/students/${id}` : "/admin/students", { method: id ? "PUT" : "POST", body });
      nav(`/students/${r.id}`);
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <form onSubmit={save}>
      <div className="head"><h1>{id ? "Edit student" : "Add student"}</h1>
        <div style={{ display: "flex", gap: 8 }}><button type="button" onClick={() => nav(-1)}>Cancel</button><button className="primary">Save</button></div></div>
      {err && <div className="alert red">{err}</div>}
      <div className="card">
        <div className="grid2">
          <div className="field"><label>First name</label><input required value={s.first_name} onChange={(e) => set("first_name", e.target.value)} /></div>
          <div className="field"><label>Last name</label><input required value={s.last_name} onChange={(e) => set("last_name", e.target.value)} /></div>
          <div className="field"><label>Email (Google Workspace account used on the Chromebook)</label><input required type="email" value={s.email} onChange={(e) => set("email", e.target.value)} /></div>
          <div className="field"><label>Time zone</label>
            <select value={s.timezone} onChange={(e) => set("timezone", e.target.value)}>
              {[...new Set([s.timezone, ...TIMEZONES])].map((t) => <option key={t}>{t}</option>)}
            </select></div>
          <div className="field"><label>School district</label><input required value={s.district_name} onChange={(e) => set("district_name", e.target.value)} /></div>
          <div className="field"><label>School</label><input required value={s.school_name} onChange={(e) => set("school_name", e.target.value)} /></div>
        </div>
        <div className="checks"><label><input type="checkbox" checked={s.active} onChange={(e) => set("active", e.target.checked)} /> Active</label></div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Programs</h2>
        <div className="checks">
          {programs.map((p) => (
            <label key={p.key}><input type="checkbox" checked={s.programs.includes(p.key)} onChange={() => toggleProg(p.key)} /> {p.name}{!p.enabled && " (disabled)"}</label>
          ))}
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Contact windows <span className="muted small">(student's local time)</span></h2>
        {s.availability.map((w, i) => (
          <div className="win" key={i}>
            <select value={w.day_of_week} onChange={(e) => setWin(i, "day_of_week", Number(e.target.value))}>
              {DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}
            </select>
            <input type="time" value={w.start_time} onChange={(e) => setWin(i, "start_time", e.target.value)} />
            <input type="time" value={w.end_time} onChange={(e) => setWin(i, "end_time", e.target.value)} />
            <button type="button" onClick={() => set("availability", s.availability.filter((_, j) => j !== i))} aria-label="Remove">×</button>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={addWin}>Add window</button>
          <button type="button" onClick={weekdays}>Weekdays 3:30–8:00 PM</button>
        </div>
      </div>

      <div className="card">
        <label>Notes</label>
        <textarea value={s.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Context for counselors. Don't record health details here." />
      </div>
    </form>
  );
}
