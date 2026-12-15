import { useEffect, useRef, useState } from "react";
import { api, type Me } from "../api";

declare global { interface Window { google?: any } }

export default function Login({ onLogin }: { onLogin: (m: Me) => void }) {
  const [cfg, setCfg] = useState<{ googleClientId: string; devLogin: boolean; domain: string } | null>(null);
  const [err, setErr] = useState("");
  const [email, setEmail] = useState("");
  const btn = useRef<HTMLDivElement>(null);

  useEffect(() => { api("/auth/config").then(setCfg); }, []);

  // Google Identity Services button, restricted to the Workspace domain via `hd`.
  useEffect(() => {
    if (!cfg?.googleClientId || cfg.googleClientId.startsWith("your-")) return;
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => {
      window.google.accounts.id.initialize({
        client_id: cfg.googleClientId, hd: cfg.domain,
        callback: async (r: any) => {
          try { onLogin(await api<Me>("/auth/google", { body: { credential: r.credential } })); }
          catch (e: any) { setErr(e.message); }
        },
      });
      window.google.accounts.id.renderButton(btn.current, { theme: "outline", size: "large", width: 300 });
    };
    document.body.appendChild(s);
  }, [cfg]);

  const dev = async (e: React.FormEvent) => {
    e.preventDefault();
    try { onLogin(await api<Me>("/auth/dev-login", { body: { email } })); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="center">
      <div className="login">
        <img src="/cat.png" width={48} alt="" />
        <h1>Student Contact Application</h1>
        {sessionStorage.getItem("sca:was-signed-in") && <div className="alert">Your session ended. Please sign in again.</div>}
        <p className="muted">Sign in with your {cfg?.domain ?? "Gaggle"} Google account</p>
        <div ref={btn} style={{ display: "flex", justifyContent: "center", margin: "16px 0" }} />
        {cfg?.devLogin && (
          <form onSubmit={dev} style={{ marginTop: 16, textAlign: "left" }}>
            <label>Developer login (disable in production)</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@gaggle.net" />
            <button className="primary" style={{ marginTop: 8, width: "100%" }}>Sign in</button>
          </form>
        )}
        {err && <div className="error">{err}</div>}
      </div>
    </div>
  );
}
