import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fmt } from "../api";
import { Status } from "./StudentRecord";

export default function ConversationDetail() {
  const { id } = useParams();
  const [c, setC] = useState<any>(null);
  const [reply, setReply] = useState("");
  const [err, setErr] = useState("");
  const load = () => api(`/admin/conversations/${id}`).then(setC);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [id]);
  if (!c) return <div className="muted">Loading…</div>;

  const active = ["open", "live", "pending"].includes(c.status);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    try { await api(`/admin/conversations/${id}/messages`, { body: { body: reply } }); setReply(""); load(); }
    catch (e: any) { setErr(e.message); }
  };
  const close = async () => { await api(`/admin/conversations/${id}/close`, { body: {} }); load(); };
  const ack = async () => {
    const note = prompt("Review note (what follow-up was taken)?") ?? "";
    await api(`/admin/conversations/${id}/ack`, { body: { note } }); load();
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>{c.program} · <Link to={`/students/${c.student_id}`}>{c.first_name} {c.last_name}</Link></h1>
          <div className="muted">#{c.id} · {c.school_name} · started {fmt(c.created_at)} by {c.initiated_by_email ?? "scheduler"} · <Status s={c.status} />
            {c.mood_score && <> · mood {c.mood_score}/10</>}</div>
        </div>
        {active && <button onClick={close}>End conversation</button>}
      </div>
      {c.flagged && (
        <div className="alert red" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div><strong>Flagged:</strong> {c.flag_reason}
            {c.flag_ack_at && <div className="small">Reviewed by {c.flag_ack_by_email} at {fmt(c.flag_ack_at)}</div>}</div>
          {!c.flag_ack_at && <button className="primary" onClick={ack}>Mark reviewed</button>}
        </div>
      )}
      <div className="card">
        <div className="thread">
          {c.messages.map((m: any) => (
            <div key={m.id} className={`bubble ${m.sender}`}>
              {m.body}
              <div className="meta">{m.sender === "counselor" ? m.counselor_name || "Counselor" : m.sender} · {new Date(m.created_at).toLocaleTimeString()}
                {m.meta?.bucket && ` · ${m.meta.bucket} bank (${m.meta.questionId})`}</div>
            </div>
          ))}
        </div>
      </div>
      {active && (
        <form onSubmit={send} className="card" style={{ display: "flex", gap: 8 }}>
          <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to student as counselor…" />
          <button className="primary" disabled={!reply.trim()}>Send</button>
        </form>
      )}
      {err && <div className="error">{err}</div>}
    </>
  );
}
