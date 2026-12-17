import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, fmt } from "../api";

interface Row {
  studentId: number; programKey: string; programName: string; firstName: string; lastName: string;
  district: string; school: string; localTime: string; lastContactAt: string | null;
}

export default function Available() {
  const [rows, setRows] = useState<Row[]>([]);
  const [blocked, setBlocked] = useState<any[]>([]);
  const [dash, setDash] = useState<{ flagged: any[]; live: any[] }>({ flagged: [], live: [] });
  const [programs, setPrograms] = useState<Record<string, any>>({});
  const [pending, setPending] = useState<Row | null>(null);
  const [msg, setMsg] = useState("");
  const nav = useNavigate();

  const load = () => {
    api<Row[]>("/admin/available").then(setRows);
    api<any[]>("/admin/unavailable").then(setBlocked);
    api("/admin/dashboard").then(setDash);
  };
  useEffect(() => {
    load();
    api<any[]>("/admin/programs").then((ps) => setPrograms(Object.fromEntries(ps.map((p) => [p.key, p]))));
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      {dash.flagged.length > 0 && (
        <div className="alert red">
          <strong>{dash.flagged.length} flagged conversation{dash.flagged.length > 1 ? "s need" : " needs"} review</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {dash.flagged.map((f) => (
              <li key={f.id}><Link to={`/conversations/${f.id}`}>{f.first_name} {f.last_name}</Link> · {f.school_name} · {f.program} — {f.flag_reason} <span className="small">({fmt(f.created_at)})</span></li>
            ))}
          </ul>
        </div>
      )}
      {dash.live.length > 0 && (
        <div className="card">
          <strong>Active conversations</strong>{" "}
          {dash.live.map((c) => <Link key={c.id} className={`pill${c.status === "live" ? " amber" : ""}`} to={`/conversations/${c.id}`}>{c.first_name} {c.last_name} · {c.program}{c.status === "live" ? " · live" : ""}</Link>)}
        </div>
      )}
      <div className="head">
        <div><h1>Available now</h1><div className="muted">Online, active, and inside their contact window. Refreshes every 10s.</div></div>
        <button onClick={load}>Refresh</button>
      </div>
      {msg && <div className="alert ok">{msg}</div>}
      <table>
        <thead><tr><th>Program</th><th>Student</th><th>District</th><th>School</th><th>Current local time</th><th>Last contact</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={6} className="muted">No students available right now.</td></tr>}
          {rows.map((r) => (
            <tr key={`${r.studentId}-${r.programKey}`} className="click" onClick={() => setPending(r)} title="Click to start this program">
              <td><span className="pill">{r.programName}</span></td>
              <td>{r.firstName} {r.lastName}</td><td>{r.district}</td><td>{r.school}</td>
              <td>{r.localTime}</td><td className="muted">{fmt(r.lastContactAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {blocked.length > 0 && (
        <>
          <h2>Online but not available</h2>
          <table>
            <thead><tr><th>Student</th><th>School</th><th>Current local time</th><th>Why not available</th><th></th></tr></thead>
            <tbody>
              {blocked.map((b) => (
                <tr key={b.studentId}>
                  <td><Link to={`/students/${b.studentId}`}>{b.firstName} {b.lastName}</Link></td>
                  <td>{b.school}</td><td>{b.localTime}</td>
                  <td>{b.reason === "conversation"
                    ? <>Already in a <strong>{b.conversation.program}</strong> conversation (<span className="pill amber">{b.conversation.status}</span>) since {fmt(b.conversation.created_at)}</>
                    : b.reason}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{b.reason === "conversation" && (
                    <>
                      <Link className="btn" to={`/conversations/${b.conversation.id}`}>Open</Link>{" "}
                      <button onClick={async () => { await api(`/admin/conversations/${b.conversation.id}/close`, { body: {} }); setMsg(`Ended conversation #${b.conversation.id}.`); load(); }}>End conversation</button>
                    </>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {pending && (
        <InitiateModal row={pending} program={programs[pending.programKey]} onClose={() => setPending(null)}
          onStarted={(id) => { setPending(null); setMsg(`Started conversation #${id}.`); load(); nav(`/conversations/${id}`); }} />
      )}
    </>
  );
}

function InitiateModal({ row, program, onClose, onStarted }: { row: Row; program: any; onClose: () => void; onStarted: (id: number) => void }) {
  const [options, setOptions] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const cfg = program?.config ?? {};

  const start = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ conversationId: number }>("/admin/initiate", { body: { studentId: row.studentId, programKey: row.programKey, options } });
      onStarted(r.conversationId);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ marginTop: 0 }}>Start {row.programName}</h2>
        <p>with <strong>{row.firstName} {row.lastName}</strong> ({row.school}) — local time {row.localTime}</p>
        {row.programKey === "safety_net" && (
          <>
            <div className="field"><label>Alert category</label>
              <select value={options.category ?? ""} onChange={(e) => setOptions({ ...options, category: e.target.value })}>
                <option value="">Select…</option>
                {Object.entries(cfg.categories ?? {}).filter(([k]) => k !== "custom")
                  .map(([k, v]: any) => <option key={k} value={k}>{v.label}</option>)}
                <option value="custom">Custom message…</option>
              </select></div>
            {options.category === "custom" && (
              <div className="field"><label>Opening message the student will see</label>
                <textarea autoFocus maxLength={1000} value={options.customMessage ?? ""}
                  placeholder="e.g. Hi {firstName}, I wanted to check in after what happened today. How are you doing?"
                  onChange={(e) => setOptions({ ...options, customMessage: e.target.value })} />
                <div className="small muted">{"{firstName}"} is replaced with the student's first name.</div>
              </div>
            )}
            <div className="field"><label>Gaggle alert reference (QCon/PSS ID)</label>
              <input value={options.alertRef ?? ""} onChange={(e) => setOptions({ ...options, alertRef: e.target.value })} /></div>
          </>
        )}
        {row.programKey === "absenteeism" && (
          <div className="field"><label>Scenario</label>
            <select value={options.scenario ?? ""} onChange={(e) => setOptions({ ...options, scenario: e.target.value })}>
              <option value="">Select…</option>
              {Object.entries(cfg.scenarios ?? {}).map(([k, v]: any) => <option key={k} value={k}>{v.label}</option>)}
            </select></div>
        )}
        {err && <div className="error">{err}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || (row.programKey === "safety_net" && (!options.category || (options.category === "custom" && !options.customMessage?.trim()))) || (row.programKey === "absenteeism" && !options.scenario)} onClick={start}>
            {busy ? "Starting…" : "Start conversation"}
          </button>
        </div>
      </div>
    </div>
  );
}
