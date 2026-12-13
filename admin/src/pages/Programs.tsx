import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, fmt } from "../api";

export default function Programs() {
  const [rows, setRows] = useState<any[]>([]);
  const nav = useNavigate();
  useEffect(() => { api<any[]>("/admin/programs").then(setRows); }, []);
  return (
    <>
      <div className="head"><div><h1>Programs</h1><div className="muted">Pop-up conversation programs and their definitions</div></div></div>
      <table>
        <thead><tr><th>Program</th><th>Description</th><th>Trigger</th><th>Enrolled</th><th>Status</th><th>Updated</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.key} className="click" onClick={() => nav(`/programs/${p.key}`)}>
              <td><strong>{p.name}</strong></td><td className="muted">{p.description}</td>
              <td>{p.config.autoInitiate ? `Automatic (every ${p.config.cooldownHours}h max)` : "Counselor-initiated"}</td>
              <td>{p.enrolled}</td>
              <td>{p.enabled ? <span className="pill green">Enabled</span> : <span className="pill gray">Disabled</span>}</td>
              <td className="small muted">{fmt(p.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
