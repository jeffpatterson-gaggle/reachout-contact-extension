import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, DAYS, fmt } from "../api";
import { useMe } from "../main";

export default function StudentRecord() {
  const { id } = useParams();
  const [s, setS] = useState<any>(null);
  const nav = useNavigate();
  const me = useMe();
  useEffect(() => { api(`/admin/students/${id}`).then(setS); }, [id]);
  if (!s) return <div className="muted">Loading…</div>;

  const deactivate = async () => {
    if (!confirm("Deactivate this student? They will stop receiving pop-ups. History is kept.")) return;
    await api(`/admin/students/${id}`, { method: "DELETE" });
    setS(await api(`/admin/students/${id}`));
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>{s.first_name} {s.last_name} {!s.active && <span className="pill gray">Inactive</span>}</h1>
          <div className="muted">{s.email} · {s.district_name} · {s.school_name}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {me.role === "admin" && s.active && <button className="danger" onClick={deactivate}>Deactivate</button>}
          <Link className="btn primary" to={`/students/${id}/edit`}>Edit profile</Link>
        </div>
      </div>

      <div className="grid3">
        <div className="card"><label>Status</label>
          {s.presence.online ? <span className="pill green">Online · {s.presence.idleState}</span> : <span className="pill gray">Offline</span>}
          <div className="small muted" style={{ marginTop: 6 }}>Local time: {s.localTime}</div></div>
        <div className="card"><label>Programs</label>{s.programs.length ? s.programs.map((p: string) => <span key={p} className="pill">{p}</span>) : <span className="muted">None</span>}</div>
        <div className="card"><label>Contact windows ({s.timezone})</label>
          {s.availability.length === 0 && <span className="muted">None set</span>}
          {s.availability.map((w: any, i: number) => <div key={i} className="small">{DAYS[w.day_of_week]} {w.start_time}–{w.end_time}</div>)}
        </div>
      </div>
      {s.notes && <div className="card"><label>Notes</label><div style={{ whiteSpace: "pre-wrap" }}>{s.notes}</div></div>}

      <h2>Interactions</h2>
      <table>
        <thead><tr><th>Date</th><th>Program</th><th>Status</th><th>Mood</th><th>Started by</th><th>Flag</th></tr></thead>
        <tbody>
          {s.conversations.length === 0 && <tr><td colSpan={6} className="muted">No interactions yet.</td></tr>}
          {s.conversations.map((c: any) => (
            <tr key={c.id} className="click" onClick={() => nav(`/conversations/${c.id}`)}>
              <td>{fmt(c.created_at)}</td><td>{c.program}</td><td><Status s={c.status} /></td>
              <td>{c.mood_score ? `${c.mood_score}/10` : "—"}</td>
              <td className="small">{c.initiated_by_email ?? "Automatic"}</td>
              <td>{c.flagged && <span className="pill red">{c.flag_reason}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Profile edit history</h2>
      <table>
        <thead><tr><th>When</th><th>By</th><th>Action</th><th>Changed from</th><th>Changed to</th></tr></thead>
        <tbody>
          {s.edits.map((e: any) => (
            <tr key={e.id}><td className="small">{fmt(e.created_at)}</td><td className="small">{e.actor_email}</td><td>{e.action}</td>
              <td>{e.before && <pre className="json">{JSON.stringify(e.before, null, 1)}</pre>}</td>
              <td>{e.after && <pre className="json">{JSON.stringify(e.after, null, 1)}</pre>}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function Status({ s }: { s: string }) {
  const cls = s === "live" ? "amber" : s === "completed" ? "green" : s === "open" || s === "pending" ? "" : "gray";
  return <span className={`pill ${cls}`}>{s}</span>;
}
