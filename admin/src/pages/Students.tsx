import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, fmt } from "../api";

export default function Students() {
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const nav = useNavigate();
  useEffect(() => {
    const t = setTimeout(() => api<any[]>(`/admin/students?q=${encodeURIComponent(search)}`).then(setRows), 200);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <>
      <div className="head">
        <div><h1>Students</h1><div className="muted">Students enrolled in pop-up programs</div></div>
        <div style={{ display: "flex", gap: 8 }}>
          <input placeholder="Search name, email, school, district" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 300 }} />
          <Link className="btn primary" to="/students/new">Add student</Link>
        </div>
      </div>
      <table>
        <thead><tr><th>Name</th><th>District / School</th><th>Programs</th><th>Time zone</th><th>Status</th><th>Last contact</th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="click" onClick={() => nav(`/students/${s.id}`)}>
              <td><strong>{s.first_name} {s.last_name}</strong><div className="muted small">{s.email}</div></td>
              <td>{s.district_name}<div className="muted small">{s.school_name}</div></td>
              <td>{s.programs.map((p: string) => <span key={p} className="pill">{p}</span>)}</td>
              <td className="small">{s.timezone}</td>
              <td>{!s.active ? <span className="pill gray">Inactive</span> : s.online ? <span className="pill green">Online</span> : <span className="pill gray">Offline</span>}</td>
              <td className="muted small">{fmt(s.last_contact)}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">No students found.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
