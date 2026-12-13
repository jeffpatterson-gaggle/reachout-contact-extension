const KEYS = ["serverUrl", "authMode", "enrollmentKey", "devEmail", "chatUrl"];
chrome.storage.local.get(KEYS).then((v) => {
  for (const k of KEYS) if (v[k]) document.getElementById(k).value = v[k];
});
document.getElementById("save").addEventListener("click", async () => {
  const v = Object.fromEntries(KEYS.map((k) => [k, document.getElementById(k).value.trim()]));
  await chrome.storage.local.set(v);
  document.getElementById("status").textContent = "Saved.";
});
