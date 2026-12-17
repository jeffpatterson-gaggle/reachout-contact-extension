import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, fmt } from "../api";
import { Status } from "./StudentRecord";

export default function Conversations() {
  const [rows, setRows] = useState<any[]>([]);
  const [programs, setPrograms] = useState<any[]>([]);
  const [f, setF] = useState({ program: "", status: "", flagged: false });
  const nav = useNavigate();

  useEffect(() => { api<any[]>("/admin/programs").then(setPrograms); }, []);
  useEffect(() => {
    const qs = new URLSearchParams();
    if (f.program) qs.set("program", f.program);
    if (f.status) qs.set("status", f.status);
    if (f.flagged) qs.set("flagged", "1");
    api<any[]>(`/admin/conversations?${qs}`).then(setRows);
  }, [f]);

  return (
    <>
      <div className="head">
        <div><h1>Conversation log</h1><div className="muted">All program conversations</div></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={f.program} onChange={(e) => setF({ ...f, program: e.target.value })} style={{ width: 190 }}>
            <option value="">All programs</option>{programs.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
          </select>
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} style={{ width: 140 }}>
            <option value="">All statuses</option>{["pending", "open", "live", "completed", "timed_out", "dismissed", "expired"].map((s) => <option key={s}>{s}</option>)}
          </select>
          <label className="checks" style={{ margin: 0 }}><span style={{ display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}>
            <input type="checkbox" style={{ width: "auto" }} checked={f.flagged} onChange={(e) => setF({ ...f, flagged: e.target.checked })} /> Unreviewed flags</span></label>
        </div>
      </div>
      <table>
        <thead><tr><th>#</th><th>When</th><th>Student</th><th>Program</th><th>Status</th><th>Mood</th><th>Msgs</th><th>Started by</th><th>Flag</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={9} className="muted">No conversations.</td></tr>}
          {rows.map((c) => (
            <tr key={c.id} className="click" onClick={() => nav(`/conversations/${c.id}`)}>
              <td className="muted">{c.id}</td><td className="small">{fmt(c.created_at)}</td>
              <td>{c.first_name} {c.last_name}<div className="small muted">{c.school_name}</div></td>
              <td>{c.program}</td><td><Status s={c.status} /></td>
              <td>{c.mood_score ? `${c.mood_score}/${c.mood_scale}` : "—"}</td><td>{c.message_count}</td>
              <td className="small">{c.initiated_by_email ?? "Automatic"}</td>
              <td>{c.flagged && <span className={`pill ${c.flag_ack_at ? "gray" : "red"}`}>{c.flag_ack_at ? "Reviewed" : "Flagged"}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
