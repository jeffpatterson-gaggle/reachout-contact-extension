import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmt } from "../api";
import { summarize } from "../components/ContactWindows";
import { useMe } from "../main";

export default function StudentRecord() {
  const { id } = useParams();
  const [s, setS] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const nav = useNavigate();
  const me = useMe();
  useEffect(() => { api(`/admin/students/${id}`).then(setS); }, [id]);
  if (!s) return <div className="muted">Loading…</div>;

  const reload = async () => setS(await api(`/admin/students/${id}`));
  const reset = async (programKey?: string) => {
    const r = await api(`/admin/students/${id}/reset-cooldown`, { body: programKey ? { programKey } : {} });
    setMsg(`Cooldown reset for ${r.programs.length} program${r.programs.length === 1 ? "" : "s"}. If the student is online and inside a contact window, the next check-in starts within about 30 seconds.`);
    reload();
  };
  const deactivate = async () => {
    if (!confirm("Deactivate this student? They will stop receiving pop-ups. History is kept.")) return;
    await api(`/admin/students/${id}`, { method: "DELETE" });
    reload();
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
        <div className="card" style={{ gridColumn: "span 2" }}><label>Contact windows ({s.timezone})</label>
          <div className="small">{summarize(s.availability)}</div>
        </div>
      </div>

      {msg && <div className="alert ok">{msg}</div>}
      {s.activeConversation && (
        <div className="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>Open <strong>{s.activeConversation.program}</strong> conversation (<span className="pill amber">{s.activeConversation.status}</span>) since {fmt(s.activeConversation.created_at)}.
            <div className="small muted">A student can have one conversation at a time. No new conversation can start until this one ends.</div></div>
          <div style={{ display: "flex", gap: 8, whiteSpace: "nowrap" }}>
            <Link className="btn" to={`/conversations/${s.activeConversation.id}`}>Open</Link>
            <button onClick={async () => { await api(`/admin/conversations/${s.activeConversation.id}/close`, { body: {} }); setMsg("Conversation ended."); reload(); }}>End conversation</button>
          </div>
        </div>
      )}
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div><label style={{ margin: 0 }}>Programs</label>
            <div className="small muted">Cooldowns apply only to programs that start automatically. Counselor-started programs can be sent any time the student is available.</div></div>
          {me.role === "admin" && s.programStatus.some((p: any) => p.cooldownUntil) &&
            <button onClick={() => reset()} title="Testing aid: lets automatic check-ins start again right away">Reset all cooldowns</button>}
        </div>
        {s.programStatus.length === 0 && <div className="muted">Not enrolled in any program.</div>}
        <table style={{ marginTop: 8 }}>
          <thead><tr><th>Program</th><th>Starts</th><th>Last contact</th><th>Next automatic check-in</th><th></th></tr></thead>
          <tbody>
            {s.programStatus.map((p: any) => (
              <tr key={p.key}>
                <td>{p.name}{!p.enabled && <span className="pill gray">disabled</span>}</td>
                <td className="small">{p.autoInitiate ? `Automatically, at most every ${p.cooldownHours}h` : "When a counselor starts it"}</td>
                <td className="small">{fmt(p.lastContact)}</td>
                <td className="small">{!p.autoInitiate ? "—" : p.cooldownUntil ? <>Cooling down until {fmt(p.cooldownUntil)}</> : <span className="pill green">Ready</span>}
                  {p.cooldownResetAt && <div className="muted">Cooldown last reset {fmt(p.cooldownResetAt)}</div>}</td>
                <td>{me.role === "admin" && p.cooldownUntil && <button onClick={() => reset(p.key)}>Reset cooldown</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
              <td>{c.mood_score ? `${c.mood_score}/${c.mood_scale}` : "—"}</td>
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
  return <span className={`pill ${cls}`}>{s === "timed_out" ? "timed out" : s}</span>;
}
