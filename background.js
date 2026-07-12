// background.js — service worker.
// Role: router between content scripts and the offscreen OCR/translate worker,
// and manager of the single offscreen document.

let creatingOffscreen = null; // promise guard

async function hasOffscreen() {
  if (chrome.runtime.getContexts) {
    const ctxs = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL("offscreen.html")]
    });
    return ctxs.length > 0;
  }
  return false;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (creatingOffscreen) { await creatingOffscreen; return; }
  creatingOffscreen = chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["WORKERS", "DOM_SCRAPING"],
    justification: "Run Tesseract OCR and translate manga text off the main thread."
  });
  try { await creatingOffscreen; } finally { creatingOffscreen = null; }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Requests coming FROM a content script (they have sender.tab). We forward to offscreen.
  if (msg && msg.type === "translateImage" && sender.tab) {
    (async () => {
      try {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({
          target: "offscreen",
          type: "ocrTranslate",
          src: msg.src,
          imageData: msg.imageData,
          targetLang: msg.targetLang,
          sourceLang: msg.sourceLang
        });
        sendResponse(res);
      } catch (e) {
        sendResponse({ error: String(e && e.message || e) });
      }
    })();
    return true; // async
  }
});
