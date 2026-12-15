import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import ContactWindows, { type W } from "../components/ContactWindows";

const TIMEZONES: [string, string][] = [
  ["America/New_York", "Eastern"], ["America/Chicago", "Central"], ["America/Denver", "Mountain"],
  ["America/Phoenix", "Arizona (no DST)"], ["America/Los_Angeles", "Pacific"], ["America/Anchorage", "Alaska"],
  ["Pacific/Honolulu", "Hawaii"],
];

const empty = {
  first_name: "", last_name: "", email: "", district_name: "", school_name: "", timezone: "America/New_York",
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
  const toggleProg = (k: string) => set("programs", s.programs.includes(k) ? s.programs.filter((x) => x !== k) : [...s.programs, k]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (s.availability.some((w) => w.end_time <= w.start_time)) return setErr("Fix contact windows: each end time must be after its start time.");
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
              {!TIMEZONES.some(([z]) => z === s.timezone) && <option value={s.timezone}>{s.timezone}</option>}
              {TIMEZONES.map(([z, label]) => <option key={z} value={z}>{label} — {z}</option>)}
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
        <h2 style={{ marginTop: 0 }}>When can we contact this student?</h2>
        <ContactWindows value={s.availability} onChange={(w) => set("availability", w)} timezone={s.timezone} />
      </div>

      <div className="card">
        <label>Notes</label>
        <textarea value={s.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Context for counselors. Don't record health details here." />
      </div>
    </form>
  );
}
