import React, { createContext, useContext, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Route, Routes, Navigate } from "react-router-dom";
import { api, type Me, SIGNED_OUT } from "./api";
import "./styles.css";
import Login from "./pages/Login";
import Available from "./pages/Available";
import Students from "./pages/Students";
import StudentForm from "./pages/StudentForm";
import StudentRecord from "./pages/StudentRecord";
import Programs from "./pages/Programs";
import ProgramEdit from "./pages/ProgramEdit";
import Users from "./pages/Users";
import Conversations from "./pages/Conversations";
import ConversationDetail from "./pages/ConversationDetail";
import AuditLog from "./pages/AuditLog";

const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useEffect(() => { api<Me>("/auth/me").then(setMe).catch(() => setMe(null)); }, []);
  // Any 401 from the API (session expired, account disabled) returns to the sign-in screen.
  useEffect(() => {
    const out = () => setMe(null);
    window.addEventListener(SIGNED_OUT, out);
    // Also re-check when the tab comes back into focus after being idle.
    const onFocus = () => { if (document.visibilityState === "visible") api<Me>("/auth/me").catch(() => setMe(null)); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { window.removeEventListener(SIGNED_OUT, out); document.removeEventListener("visibilitychange", onFocus); };
  }, []);
  // Remember a live session so the sign-in screen can say "your session ended" after an expiry.
  useEffect(() => { if (me) sessionStorage.setItem("sca:was-signed-in", "1"); }, [me]);
  if (me === undefined) return <div className="center muted">Loading…</div>;
  if (!me) return <Login onLogin={setMe} />;

  const logout = async () => {
    sessionStorage.removeItem("sca:was-signed-in");
    await api("/auth/logout", { body: {} });
    setMe(null);
  };
  return (
    <MeCtx.Provider value={me}>
      <div className="shell">
        <nav className="side">
          <div className="brand"><img src="/cat.png" alt="" width={26} /> Student Contact</div>
          <NavLink to="/" end>Available now</NavLink>
          <NavLink to="/students">Students</NavLink>
          <NavLink to="/conversations">Conversation log</NavLink>
          <NavLink to="/programs">Programs</NavLink>
          {me.role === "admin" && <NavLink to="/users">Users</NavLink>}
          <NavLink to="/audit">Edit log</NavLink>
          <div className="me">
            <div>{me.name || me.email}</div>
            <div className="muted small">{me.role}</div>
            <button className="linkbtn" onClick={logout}>Sign out</button>
          </div>
        </nav>
        <main className="content">
          <Routes>
            <Route path="/" element={<Available />} />
            <Route path="/students" element={<Students />} />
            <Route path="/students/new" element={<StudentForm />} />
            <Route path="/students/:id" element={<StudentRecord />} />
            <Route path="/students/:id/edit" element={<StudentForm />} />
            <Route path="/programs" element={<Programs />} />
            <Route path="/programs/:key" element={<ProgramEdit />} />
            <Route path="/users" element={me.role === "admin" ? <Users /> : <Navigate to="/" />} />
            <Route path="/conversations" element={<Conversations />} />
            <Route path="/conversations/:id" element={<ConversationDetail />} />
            <Route path="/audit" element={<AuditLog />} />
          </Routes>
        </main>
      </div>
    </MeCtx.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>);
