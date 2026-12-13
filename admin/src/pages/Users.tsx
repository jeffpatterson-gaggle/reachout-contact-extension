import { useEffect, useState } from "react";
import { api, fmt } from "../api";

const blank = { email: "", name: "", role: "counselor", active: true };

export default function Users() {
  const [rows, setRows] = useState<any[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState("");
  const load = () => api<any[]>("/admin/users").then(setRows);
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    try {
      await api(edit.id ? `/admin/users/${edit.id}` : "/admin/users", { method: edit.id ? "PUT" : "POST",
        body: { email: edit.email, name: edit.name, role: edit.role, active: edit.active } });
      setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <>
      <div className="head">
        <div><h1>Users</h1><div className="muted">Gaggle admins and counselors. Sign-in uses their Google Workspace account.</div></div>
        <button className="primary" onClick={() => setEdit({ ...blank })}>Add user</button>
      </div>
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th></tr></thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className="click" onClick={() => setEdit(u)}>
              <td>{u.name || "—"}</td><td>{u.email}</td><td><span className="pill">{u.role}</span></td>
              <td>{u.active ? <span className="pill green">Active</span> : <span className="pill gray">Disabled</span>}</td>
              <td className="small muted">{fmt(u.last_login)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && (
        <div className="modal-bg" onClick={() => setEdit(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2 style={{ marginTop: 0 }}>{edit.id ? "Edit user" : "Add user"}</h2>
            <div className="field"><label>Google Workspace email</label><input required type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
            <div className="field"><label>Name</label><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
            <div className="field"><label>Role</label>
              <select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                <option value="counselor">Counselor</option><option value="admin">Gaggle Admin</option>
              </select></div>
            <div className="checks"><label><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label></div>
            {err && <div className="error">{err}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" onClick={() => setEdit(null)}>Cancel</button><button className="primary">Save</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
