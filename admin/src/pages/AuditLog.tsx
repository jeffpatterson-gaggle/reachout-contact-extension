import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmt } from "../api";

export default function AuditLog() {
  const [entity, setEntity] = useState("student");
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api<any[]>(`/admin/audit${entity ? `?entity=${entity}` : ""}`).then(setRows); }, [entity]);
  return (
    <>
      <div className="head">
        <div><h1>Edit log</h1><div className="muted">Every change to student accounts, programs, users, and conversation actions</div></div>
        <select value={entity} onChange={(e) => setEntity(e.target.value)} style={{ width: 200 }}>
          <option value="student">Student accounts</option><option value="program">Programs</option>
          <option value="user">Users</option><option value="conversation">Conversations</option><option value="">Everything</option>
        </select>
      </div>
      <table>
        <thead><tr><th>When</th><th>By</th><th>Entity</th><th>Action</th><th>Before</th><th>After</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td className="small">{fmt(a.created_at)}</td><td className="small">{a.actor_email}</td>
              <td>{a.entity === "student" ? <Link to={`/students/${a.entity_id}`}>{a.student_name ?? `student ${a.entity_id}`}</Link>
                : a.entity === "conversation" ? <Link to={`/conversations/${a.entity_id}`}>conversation #{a.entity_id}</Link>
                : `${a.entity} ${a.entity_id ?? ""}`}</td>
              <td>{a.action}</td>
              <td>{a.before && <pre className="json">{JSON.stringify(a.before, null, 1)}</pre>}</td>
              <td>{a.after && <pre className="json">{JSON.stringify(a.after, null, 1)}</pre>}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">No entries.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
