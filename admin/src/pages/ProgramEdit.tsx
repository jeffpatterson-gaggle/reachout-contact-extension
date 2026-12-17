import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../main";

const DEFAULT_TITLES: Record<string, string> = {
  reachout_proactive: "ReachOut ProActive", reachout_ai: "ReachOut AI Initiated",
  safety_net: "SafetyNet Checkin", absenteeism: "Attendance",
};
const BUCKETS = [["high", "Happy faces (top)"], ["mid", "Middle faces"], ["low", "Sad faces (bottom)"]] as const;

export default function ProgramEdit() {
  const { key } = useParams();
  const nav = useNavigate();
  const me = useMe();
  const readOnly = me.role !== "admin";
  const [p, setP] = useState<any>(null);
  const [json, setJson] = useState("");
  const [tab, setTab] = useState<"basic" | "json">("basic");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => { api(`/admin/programs/${key}`).then((d) => { setP(d); setJson(JSON.stringify(d.config, null, 2)); }); }, [key]);
  if (!p) return <div className="muted">Loading…</div>;

  const cfg = p.config;
  const setCfg = (patch: any) => { const c = { ...cfg, ...patch }; setP({ ...p, config: c }); setJson(JSON.stringify(c, null, 2)); };

  const save = async () => {
    setErr(""); setOk("");
    let config = cfg;
    if (tab === "json") { try { config = JSON.parse(json); } catch { return setErr("Config is not valid JSON"); } }
    try {
      const r = await api(`/admin/programs/${key}`, { method: "PUT", body: { name: p.name, description: p.description, enabled: p.enabled, config } });
      setP(r); setJson(JSON.stringify(r.config, null, 2)); setOk("Saved.");
    } catch (e: any) { setErr(e.message); }
  };

  const setQ = (b: string, i: number, text: string) =>
    setCfg({ questions: { ...cfg.questions, [b]: cfg.questions[b].map((q: any, j: number) => (j === i ? { ...q, text } : q)) } });
  const addQ = (b: string) =>
    setCfg({ questions: { ...cfg.questions, [b]: [...cfg.questions[b], { id: `${b[0]}${Date.now().toString(36)}`, text: "" }] } });
  const delQ = (b: string, i: number) =>
    setCfg({ questions: { ...cfg.questions, [b]: cfg.questions[b].filter((_: any, j: number) => j !== i) } });

  return (
    <>
      <div className="head">
        <div><h1>{p.name}</h1><div className="muted">{p.key}</div></div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => nav("/programs")}>Back</button>
          {!readOnly && <button className="primary" onClick={save}>Save</button>}
        </div>
      </div>
      {err && <div className="alert red">{err}</div>}
      {ok && <div className="alert ok">{ok}</div>}
      {readOnly && <div className="alert">Only admins can edit program definitions.</div>}

      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="card">
          <div className="grid2">
            <div className="field"><label>Name</label><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></div>
            <div className="field"><label>Description</label><input value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} /></div>
            <div className="field"><label>Pop-up window title (what the student sees)</label>
              <input value={cfg.windowTitle ?? ""} placeholder={DEFAULT_TITLES[p.key] ?? "ReachOut"} onChange={(e) => setCfg({ windowTitle: e.target.value })} /></div>
          </div>
          <div className="checks">
            <label><input type="checkbox" checked={p.enabled} onChange={(e) => setP({ ...p, enabled: e.target.checked })} /> Enabled</label>
            <label><input type="checkbox" checked={!!cfg.autoInitiate} onChange={(e) => setCfg({ autoInitiate: e.target.checked })} /> Start automatically when student is available</label>
            <label>Cooldown (hours) <input type="number" min={1} style={{ width: 80 }} value={cfg.cooldownHours ?? 24} onChange={(e) => setCfg({ cooldownHours: Number(e.target.value) })} /></label>
          </div>
        </div>

        <div className="tabs">
          <button type="button" className={tab === "basic" ? "on" : ""} onClick={() => { try { setP({ ...p, config: JSON.parse(json) }); setTab("basic"); } catch { setErr("Fix JSON before switching"); } }}>Messages</button>
          <button type="button" className={tab === "json" ? "on" : ""} onClick={() => setTab("json")}>Full definition (JSON)</button>
        </div>

        {tab === "json" && (
          <div className="card">
            <textarea style={{ minHeight: 420, fontFamily: "ui-monospace, monospace", fontSize: 12 }} value={json} onChange={(e) => setJson(e.target.value)} />
            <div className="small muted">Use {"{firstName}"} in any message to insert the student's first name.</div>
          </div>
        )}

        {tab === "basic" && p.key === "reachout_proactive" && (
          <>
            <div className="card">
              <h2 style={{ marginTop: 0 }}>Greetings <span className="muted small">(one picked at random)</span></h2>
              {cfg.greetings.map((g: string, i: number) => (
                <div key={i} className="win" style={{ gridTemplateColumns: "1fr 32px" }}>
                  <input value={g} onChange={(e) => setCfg({ greetings: cfg.greetings.map((x: string, j: number) => (j === i ? e.target.value : x)) })} />
                  <button type="button" onClick={() => setCfg({ greetings: cfg.greetings.filter((_: any, j: number) => j !== i) })}>×</button>
                </div>
              ))}
              <button type="button" onClick={() => setCfg({ greetings: [...cfg.greetings, ""] })}>Add greeting</button>
            </div>
            {BUCKETS.map(([b, label]) => (
              <div className="card" key={b}>
                <h2 style={{ marginTop: 0 }}>{label} <span className="muted small">faces {cfg.buckets[b].min}–{cfg.buckets[b].max} · follow-up question bank, rotated so students don't see repeats</span></h2>
                {cfg.questions[b].map((q: any, i: number) => (
                  <div key={q.id} className="win" style={{ gridTemplateColumns: "1fr 32px" }}>
                    <input value={q.text} onChange={(e) => setQ(b, i, e.target.value)} />
                    <button type="button" onClick={() => delQ(b, i)}>×</button>
                  </div>
                ))}
                <button type="button" onClick={() => addQ(b)}>Add question</button>
                <div className="field" style={{ marginTop: 12 }}><label>Closing message</label>
                  <input value={cfg.closings[b]} onChange={(e) => setCfg({ closings: { ...cfg.closings, [b]: e.target.value } })} /></div>
              </div>
            ))}
          </>
        )}

        {tab === "basic" && p.key === "reachout_ai" && (
          <div className="card">
            <div className="field"><label>Greeting</label><textarea value={cfg.greeting} onChange={(e) => setCfg({ greeting: e.target.value })} /></div>
            <div className="field"><label>Chat URL</label><input value={cfg.chatUrl} onChange={(e) => setCfg({ chatUrl: e.target.value })} /></div>
          </div>
        )}

        {tab === "basic" && p.key === "safety_net" && Object.entries(cfg.categories).filter(([k]) => k !== "custom").map(([k, c]: any) => (
          <div className="card" key={k}>
            <h2 style={{ marginTop: 0 }}>{c.label}</h2>
            {c.openers.map((o: string, i: number) => (
              <div key={i} className="field"><input value={o} onChange={(e) => setCfg({ categories: { ...cfg.categories, [k]: { ...c, openers: c.openers.map((x: string, j: number) => (j === i ? e.target.value : x)) } } })} /></div>
            ))}
            <button type="button" onClick={() => setCfg({ categories: { ...cfg.categories, [k]: { ...c, openers: [...c.openers, ""] } } })}>Add opener</button>
          </div>
        ))}

        {tab === "basic" && p.key === "absenteeism" && Object.entries(cfg.scenarios).map(([k, sc]: any) => (
          <div className="card" key={k}>
            <h2 style={{ marginTop: 0 }}>{sc.label}</h2>
            <div className="field"><label>Message</label><input value={sc.message} onChange={(e) => setCfg({ scenarios: { ...cfg.scenarios, [k]: { ...sc, message: e.target.value } } })} /></div>
            <div className="field"><label>Response choices (one per line)</label>
              <textarea value={sc.choices.join("\n")} onChange={(e) => setCfg({ scenarios: { ...cfg.scenarios, [k]: { ...sc, choices: e.target.value.split("\n").filter(Boolean) } } })} /></div>
          </div>
        ))}
      </fieldset>
    </>
  );
}
