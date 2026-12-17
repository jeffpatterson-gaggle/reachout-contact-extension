// Conversation window. Renders server-driven messages + a single "UI directive"
// (faces | text | choices | chat | link | redirect | done). Polls for counselor replies.
const params = new URLSearchParams(location.search);
const CID = params.get("c");
const TOKEN = params.get("t");
const API = (params.get("api") || "").replace(/\/$/, "");
const POLL_MS = 3000;
const REPLY_DELAY_MS = 4000;          // automated replies wait a moment so it feels natural

const thread = document.getElementById("thread");
const controls = document.getElementById("controls");
let lastId = 0;
let currentUi = null;
let answered = false;
let engaged = false;   // the student has clicked or typed something in this window
const Faces = window.ReachOutFaces;
let currentUiKey = "";
let busy = false;

setTitle(params.get("n") || "ReachOut");

function setTitle(t) {
  document.title = t;
  document.getElementById("title").textContent = t;
}

async function api(path, body) {
  const r = await fetch(`${API}/api/ext/conversations/${CID}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    keepalive: path === "/closed",
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) e.append(k);
  return e;
}

const scrollDown = () => { thread.scrollTop = thread.scrollHeight; };

function render(view) {
  if (view.window_title) setTitle(view.window_title);
  if (typeof view.answered === "boolean") answered = view.answered;
  if (view.ui?.kind === "redirect") return openRedirect(view.ui.url);
  for (const m of view.messages) {
    if (m.id <= lastId) continue;
    const crisis = /988/.test(m.body) && m.sender === "system";
    const bubble = el("div", { class: `msg ${m.sender}${crisis ? " crisis" : ""}` });
    if (m.face) bubble.append(faceIcon(m.face, 26));
    bubble.append(m.body); // text node: no HTML injection
    thread.append(bubble);
  }
  lastId = Math.max(lastId, view.lastId ?? 0, ...view.messages.map((m) => m.id));
  scrollDown();
  const key = JSON.stringify(view.ui) + view.status;
  if (key !== currentUiKey) { currentUiKey = key; currentUi = view.ui; renderControls(view.ui); }
}

/** Show the student's own message immediately, then a typing indicator, and reveal the reply after ~4s. */
function faceIcon(v, size) {
  const span = el("span", { class: "face-icon" });
  span.innerHTML = Faces.faceSVG(v, size); // our own static SVG, no user content
  return span;
}

async function send(input, echo) {
  if (busy) return;
  busy = true;
  engaged = true;
  const started = Date.now();
  controls.querySelectorAll("button, textarea").forEach((x) => (x.disabled = true));
  const mine = echo ? el("div", { class: "msg student pending" }) : null;
  if (mine) { if (input.kind === "face") mine.append(faceIcon(input.value, 26)); mine.append(echo); }
  if (mine) thread.append(mine);
  const typing = el("div", { class: "msg system typing", "aria-label": "Typing" }, el("span"), el("span"), el("span"));
  thread.append(typing);
  scrollDown();
  try {
    const view = await api(`/input?after=${lastId}`, input);
    if (view.ui?.kind !== "redirect") {
      const wait = REPLY_DELAY_MS - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
    mine?.remove(); typing.remove();
    render(view);
  } catch {
    mine?.remove(); typing.remove();
    thread.append(el("div", { class: "msg system" }, "Hmm, something went wrong. Please try again."));
    currentUiKey = "";
  } finally {
    busy = false;
    controls.querySelectorAll("button, textarea").forEach((x) => (x.disabled = false));
  }
}

function textBox({ placeholder = "Type a message…", allowSkip = false } = {}) {
  const ta = el("textarea", { placeholder, maxlength: "2000", "aria-label": "Your message" });
  const submit = () => { const v = ta.value.trim(); if (v) { ta.value = ""; send({ kind: "text", value: v }, v); } };
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } });
  const frag = el("div", {}, el("div", { class: "row" }, ta, el("button", { class: "primary", onclick: submit }, "Send")));
  if (allowSkip) frag.append(el("button", { class: "link", onclick: () => send({ kind: "skip" }) }, "I'd rather not say"));
  setTimeout(() => ta.focus(), 0);
  return frag;
}

function renderControls(ui) {
  controls.replaceChildren();
  switch (ui.kind) {
    case "faces": {
      const grid = el("div", { class: "faces", role: "group", "aria-label": "How are you feeling?" });
      for (const f of ui.faces) {
        const b = el("button", { class: "face", title: f.label, "aria-label": f.label,
          onclick: () => send({ kind: "face", value: f.value }, f.label) });
        b.innerHTML = Faces.faceSVG(f.value, 52);
        b.append(el("span", { class: "face-label" }, f.label));
        grid.append(b);
      }
      controls.append(grid);
      break;
    }
    case "text":
      controls.append(textBox(ui));
      break;
    case "choices": {
      const box = el("div", { class: "choices" });
      for (const o of ui.options) box.append(el("button", { class: "choice", onclick: () => send({ kind: "choice", value: o }, o) }, o));
      controls.append(box);
      if (ui.allowText) controls.append(textBox({ placeholder: "Or tell us more…" }));
      break;
    }
    case "chat":
      controls.append(textBox(ui));
      break;
    case "link":
      controls.append(el("div", { class: "done" },
        el("button", { class: "primary", onclick: () => { chrome.tabs.create({ url: ui.url }); closeChat(); } }, ui.label)));
      break;
    default:
      controls.append(el("div", { class: "done" }, "You can always find me with the 🐱 icon in your toolbar.",
        el("br"), el("button", { class: "primary", onclick: closeChat }, "Close")));
  }
}

/** ReachOut AI: open the AI chat in its own pop-up where this window is, then close this one. */
async function openRedirect(url) {
  try {
    await chrome.windows.create({
      url, type: "popup", width: 420, height: 680, focused: true,
      left: Math.max(0, window.screenX), top: Math.max(0, window.screenY),
    });
  } catch {
    await chrome.tabs.create({ url });
  }
  closeChat();
}

async function closeChat() {
  try { await api("/closed", {}); } catch {}
  window.close();
}

// ---- X button: confirm if the student hasn't answered the current question ----
function confirmClose() {
  // Ask only if the student hasn't engaged with this conversation at all; otherwise just close.
  const untouched = currentUi && currentUi.kind !== "done" && !answered && !engaged;
  if (!untouched) return closeChat();
  if (document.querySelector(".confirm")) return;
  const answer = el("button", { class: "primary", onclick: () => box.remove() }, "Answer");
  const box = el("div", { class: "confirm", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "confirm-msg" },
    el("div", { class: "confirm-card" },
      el("p", { id: "confirm-msg" }, "You have not answered."),
      el("div", { class: "confirm-actions" },
        answer,
        el("button", { class: "secondary", onclick: closeChat }, "Close chat"))));
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") box.remove(); });
  document.body.append(box);
  answer.focus();
}
document.getElementById("close").addEventListener("click", confirmClose);

async function poll() {
  try { if (!busy) render(await api(`?after=${lastId}`)); } catch {}
  setTimeout(poll, POLL_MS);
}

api("").then((v) => { render(v); api("/opened", {}).catch(() => {}); }).catch(() => {
  thread.append(el("div", { class: "msg system" }, "This check-in is no longer available."));
}).finally(() => setTimeout(poll, POLL_MS));
