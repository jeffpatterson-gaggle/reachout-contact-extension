// ReachOut service worker: identity, HTTPS presence heartbeat, conversation delivery.
//
// A chrome.alarms tick every 30s (the MV3 minimum) wakes the worker and POSTs a heartbeat
// with Chrome's idle state. The response may contain a conversation to open. No long-lived
// connection, so it survives service-worker shutdowns and works on serverless hosting.

const DEFAULTS = {
  serverUrl: "http://localhost:8080",
  authMode: "dev",
  enrollmentKey: "",
  chatUrl: "https://demo.ai.reachout.gaggle.services/",
  devEmail: "",
};
const WINDOW_W = 600;   // wide enough for all 8 faces in one row
const WINDOW_H = 540;
const ALARM = "reachout-heartbeat";

async function getConfig() {
  const managed = await chrome.storage.managed.get(null).catch(() => ({}));
  const local = await chrome.storage.local.get(Object.keys(DEFAULTS));
  // Admin policy always wins over local settings.
  return { ...DEFAULTS, ...strip(local), ...strip(managed) };
}
const strip = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== "" && v != null));
const api = (cfg, path) => cfg.serverUrl.replace(/\/$/, "") + "/api/ext" + path;

/** Exchange the browser's identity for a 12h device token. */
async function getDeviceToken(cfg, force = false) {
  const { device } = await chrome.storage.local.get("device");
  if (!force && device && device.server === cfg.serverUrl && device.expiresAt > Date.now() + 60_000) return device.token;

  let headers = { "Content-Type": "application/json" };
  let body = {};
  if (cfg.authMode === "google") {
    const { token } = await chrome.identity.getAuthToken({ interactive: false });
    headers.Authorization = `Bearer ${token}`;
  } else {
    const info = await chrome.identity.getProfileUserInfo({ accountStatus: "ANY" });
    body = { email: cfg.devEmail || info.email, enrollmentKey: cfg.enrollmentKey };
    if (!body.email) throw new Error("no signed-in Chrome profile");
  }
  const r = await fetch(api(cfg, "/session"), { method: "POST", headers, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.status === 404 && data.error === "not_enrolled") {
    await chrome.storage.local.set({ backoffUntil: Date.now() + (data.retryAfterSeconds || 3600) * 1000 });
    return null;
  }
  if (!r.ok) throw new Error(data.reason || data.error || `session HTTP ${r.status}`);
  await chrome.storage.local.set({
    device: { token: data.deviceToken, server: cfg.serverUrl, expiresAt: Date.now() + data.expiresInSeconds * 1000 },
  });
  return data.deviceToken;
}

let inFlight = false;
async function heartbeat() {
  if (inFlight) return;
  inFlight = true;
  try {
    const { backoffUntil = 0 } = await chrome.storage.local.get("backoffUntil");
    if (Date.now() < backoffUntil) return;
    const cfg = await getConfig();
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await getDeviceToken(cfg, attempt > 0);
      if (!token) return;
      const r = await fetch(api(cfg, "/heartbeat"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ idleState: await chrome.idle.queryState(120), version: chrome.runtime.getManifest().version }),
      });
      if (r.status === 401) continue; // device token expired → re-auth once
      const data = await r.json().catch(() => ({}));
      if (r.status === 404 && data.error === "not_enrolled") {
        await chrome.storage.local.set({ backoffUntil: Date.now() + (data.retryAfterSeconds || 3600) * 1000 });
        await chrome.storage.local.remove("device");
        return;
      }
      if (data.conversation) await openConversation(data.conversation);
      return;
    }
  } catch (e) {
    console.warn("[ReachOut] heartbeat failed", e);
  } finally {
    inFlight = false;
  }
}

async function openConversation({ conversationId, token, apiBase, windowTitle }) {
  const params = new URLSearchParams({ c: String(conversationId), t: token, api: apiBase, n: windowTitle || "ReachOut" });
  const base = { url: chrome.runtime.getURL(`conversation.html?${params}`), type: "popup", focused: true };
  let win;
  try {
    const w = await chrome.windows.getLastFocused();
    win = await chrome.windows.create({
      ...base, width: WINDOW_W, height: WINDOW_H,
      left: Math.max(0, (w.left ?? 0) + (w.width ?? 1200) - WINDOW_W - 24), top: (w.top ?? 0) + 80,
    });
  } catch {
    // Bounds rejected (multi-monitor, small screen): let Chrome place it.
    win = await chrome.windows.create({ ...base, width: WINDOW_W, height: WINDOW_H });
  }
  const { openWindows = {} } = await chrome.storage.session.get("openWindows");
  openWindows[win.id] = { conversationId, token, apiBase };
  await chrome.storage.session.set({ openWindows });
}

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { openWindows = {} } = await chrome.storage.session.get("openWindows");
  const c = openWindows[windowId];
  if (!c) return;
  delete openWindows[windowId];
  await chrome.storage.session.set({ openWindows });
  fetch(`${c.apiBase}/api/ext/conversations/${c.conversationId}/closed`, {
    method: "POST", headers: { Authorization: `Bearer ${c.token}` },
  }).catch(() => {});
});

// Toolbar cat icon: always lets the student reach ReachOut on their own.
chrome.action.onClicked.addListener(async () => {
  const cfg = await getConfig();
  chrome.tabs.create({ url: cfg.chatUrl });
});

chrome.idle.setDetectionInterval(120);
chrome.idle.onStateChanged.addListener(() => heartbeat());

function schedule() {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5, delayInMinutes: 0.5 });
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) heartbeat(); });
chrome.runtime.onStartup.addListener(() => { schedule(); heartbeat(); });
chrome.runtime.onInstalled.addListener(() => { schedule(); heartbeat(); });
chrome.storage.onChanged.addListener((changes, area) => {
  const configChanged = area === "managed" ||
    (area === "local" && Object.keys(changes).some((k) => k in DEFAULTS));
  if (configChanged) { chrome.storage.local.remove(["backoffUntil", "device"]).then(heartbeat); }
});
heartbeat();
