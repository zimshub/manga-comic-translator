// popup.js — language chooser + page controls.
const LANGS = [
  ["fr", "French"], ["es", "Spanish"], ["en", "English"], ["zh-CN", "Chinese (Simplified)"],
  ["hi", "Hindi"], ["ar", "Arabic"], ["bn", "Bengali"], ["pt", "Portuguese"], ["ru", "Russian"],
  ["ur", "Urdu"], ["id", "Indonesian"], ["de", "German"], ["ja", "Japanese"], ["ko", "Korean"],
  ["it", "Italian"], ["tr", "Turkish"], ["vi", "Vietnamese"], ["ta", "Tamil"], ["te", "Telugu"],
  ["mr", "Marathi"], ["ig", "Igbo"], ["ha", "Hausa"], ["yo", "Yoruba"]
];

// Source languages: Auto-detect + the OCR models we can load (eng bundled, rest on demand).
const SOURCES = [
  ["auto", "Auto-detect"], ["eng", "English"], ["jpn", "Japanese"], ["kor", "Korean"],
  ["chi_sim", "Chinese (Simplified)"], ["chi_tra", "Chinese (Traditional)"],
  ["spa", "Spanish"], ["fra", "French"], ["deu", "German"], ["ita", "Italian"],
  ["por", "Portuguese"], ["rus", "Russian"], ["ara", "Arabic"], ["hin", "Hindi"],
  ["tha", "Thai"], ["vie", "Vietnamese"]
];

const sel = document.getElementById("lang");
for (const [code, name] of LANGS) {
  const o = document.createElement("option");
  o.value = code; o.textContent = name;
  sel.appendChild(o);
}

const srcSel = document.getElementById("src");
for (const [code, name] of SOURCES) {
  const o = document.createElement("option");
  o.value = code; o.textContent = name;
  srcSel.appendChild(o);
}

chrome.storage.local.get(["targetLang", "sourceLang"]).then((r) => {
  sel.value = (r && r.targetLang) || "fr";
  srcSel.value = (r && r.sourceLang) || "auto";
});

srcSel.addEventListener("change", async () => {
  await chrome.storage.local.set({ sourceLang: srcSel.value });
  sendToTab({ type: "setSrc", src: srcSel.value });
});

async function sendToTab(msg) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
}

sel.addEventListener("change", async () => {
  await chrome.storage.local.set({ targetLang: sel.value });
  sendToTab({ type: "setLang", lang: sel.value });
});

document.getElementById("run").addEventListener("click", () => { sendToTab({ type: "runTranslate" }); window.close(); });
document.getElementById("toggle").addEventListener("click", () => sendToTab({ type: "toggleOverlays" }));
document.getElementById("clear").addEventListener("click", () => sendToTab({ type: "clearOverlays" }));
