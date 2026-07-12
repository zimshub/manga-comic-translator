// offscreen.js — fetch image bytes, detect source script, OCR, colour-sample, translate.

// English model is bundled locally; every other language is pulled on demand from the
// free tessdata CDN (keeps the extension small). All free, no keys.
const TESSDATA_CDN = "https://tessdata.projectnaptha.com/4.0.0";

const ocrWorkers = new Map(); // tesseract lang code -> Promise<worker>
let osdWorkerP = null;

function commonOpts() {
  return {
    workerPath: chrome.runtime.getURL("vendor/worker.min.js"),
    corePath: chrome.runtime.getURL("vendor/"),
    // Load the worker as a same-origin extension script instead of a blob: worker.
    // A blob-origin worker cannot importScripts() chrome-extension:// files (MV3), which
    // otherwise makes worker.min.js fail to load and breaks all OCR.
    workerBlobURL: false,
    gzip: true
  };
}

function getOcrWorker(lang) {
  if (!ocrWorkers.has(lang)) {
    const isVert = lang.endsWith("_vert");           // e.g. jpn_vert
    const langPath = lang === "eng" ? chrome.runtime.getURL("vendor/") : TESSDATA_CDN;
    const p = Tesseract.createWorker(lang, 1, { ...commonOpts(), langPath })
      .then(async (w) => {
        // PSM 5 = single uniform block of vertically-aligned text (manga columns);
        // PSM 3 = auto segmentation for normal horizontal text.
        await w.setParameters({ tessedit_pageseg_mode: isVert ? "5" : "3" });
        return w;
      });
    ocrWorkers.set(lang, p);
  }
  return ocrWorkers.get(lang);
}

function getOsdWorker() {
  // OSD (script/orientation detection) uses the legacy engine (OEM 0).
  if (!osdWorkerP) {
    osdWorkerP = Tesseract.createWorker("osd", 0, { ...commonOpts(), langPath: TESSDATA_CDN });
  }
  return osdWorkerP;
}

// Tesseract OSD script name -> best OCR language model.
const SCRIPT_TO_LANG = {
  Latin: "eng", Fraktur: "eng",
  Han: "chi_sim", HanS: "chi_sim", HanT: "chi_tra",
  Japanese: "jpn", Hiragana: "jpn", Katakana: "jpn",
  Hangul: "kor", Korean: "kor",
  Cyrillic: "rus", Greek: "ell", Arabic: "ara",
  Devanagari: "hin", Thai: "tha", Hebrew: "heb"
};

async function detectLang(canvas) {
  try {
    const w = await getOsdWorker();
    const { data } = await w.detect(canvas);
    const script = data && (data.script || (data.scriptId && data.script));
    return { lang: SCRIPT_TO_LANG[script] || "eng", script: script || "unknown" };
  } catch (e) {
    return { lang: "eng", script: "detect-failed" };
  }
}

async function fetchImageBlob(src) {
  const r = await fetch(src, { referrerPolicy: "no-referrer", credentials: "omit", cache: "force-cache" });
  const blob = await r.blob();
  if (blob.type && blob.type.startsWith("text")) {
    throw new Error("Server returned a non-image (likely hot-link block). type=" + blob.type);
  }
  return blob;
}

function sampleColors(data, W, bbox) {
  const { x0, y0, x1, y1 } = bbox;
  const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 40));
  const px = [];
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * W + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      px.push([r, g, b, 0.299 * r + 0.587 * g + 0.114 * b]);
    }
  }
  if (!px.length) return { bg: [255, 255, 255], fg: [20, 20, 20] };
  px.sort((a, b) => a[3] - b[3]);
  const mean = (arr) => {
    const s = arr.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]);
    return [Math.round(s[0] / arr.length), Math.round(s[1] / arr.length), Math.round(s[2] / arr.length)];
  };
  const dark = px.slice(0, Math.max(1, Math.floor(px.length * 0.15)));
  const light = px.slice(Math.floor(px.length * 0.6));
  return { bg: mean(light), fg: mean(dark) };
}

// Translation source is left on auto-detect so it works for any source language.
async function translate(text, targetLang) {
  const u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" +
    encodeURIComponent(targetLang) + "&dt=t&q=" + encodeURIComponent(text);
  const r = await fetch(u);
  if (!r.ok) throw new Error("translate HTTP " + r.status);
  const j = await r.json();
  return j[0].map((s) => s[0]).join("");
}

const HAS_LETTER = /\p{L}/u; // any letter, incl. CJK / Cyrillic / Arabic ...

// Estimate the original text height (px, in image coords) from a unit's line boxes,
// so the overlay can match the source font size.
function originalFontPx(node) {
  const lines = node.lines || [];
  const hs = lines.map((l) => l.bbox.y1 - l.bbox.y0).filter((h) => h > 0).sort((a, b) => a - b);
  if (hs.length) return hs[Math.floor(hs.length / 2)];      // median line height
  return Math.max(8, (node.bbox.y1 - node.bbox.y0));         // fallback: whole-box height
}

// Pull paragraph-level candidates from one OCR result (falls back to blocks).
function gatherCandidates(data) {
  const out = [];
  for (const b of (data.blocks || [])) {
    for (const p of (b.paragraphs || [])) {
      const t = (p.text || "").replace(/\s+/g, " ").trim();
      if (t.length >= 2 && p.confidence > 50 && HAS_LETTER.test(t))
        out.push({ bbox: p.bbox, text: t, conf: p.confidence, fontPx: originalFontPx(p) });
    }
  }
  if (!out.length) {
    for (const b of (data.blocks || [])) {
      const t = (b.text || "").replace(/\s+/g, " ").trim();
      if (t.length >= 2 && b.confidence > 55 && HAS_LETTER.test(t))
        out.push({ bbox: b.bbox, text: t, conf: b.confidence, fontPx: originalFontPx(b) });
    }
  }
  return out;
}

// Japanese manga mixes horizontal and vertical text. Run both the normal and the
// vertical model and merge — overlap-suppression later keeps the better read per bubble.
async function ocrCandidates(ocrLang, canvas) {
  if (ocrLang === "jpn") {
    const wH = await getOcrWorker("jpn");
    const rH = await wH.recognize(canvas);
    let cand = gatherCandidates(rH.data);
    try {
      const wV = await getOcrWorker("jpn_vert");
      const rV = await wV.recognize(canvas);
      cand = cand.concat(gatherCandidates(rV.data));
    } catch (e) { /* vertical model unavailable -> horizontal only */ }
    return cand;
  }
  const w = await getOcrWorker(ocrLang);
  const { data } = await w.recognize(canvas);
  return gatherCandidates(data);
}

async function getBitmap(payload) {
  // Pixels already extracted by the content script (blob: / CORS images).
  if (payload.imageData) {
    const blob = await (await fetch(payload.imageData)).blob();
    return createImageBitmap(blob);
  }
  // Otherwise fetch the URL ourselves (tainted cross-origin images, e.g. scan CDNs).
  const blob = await fetchImageBlob(payload.src);
  return createImageBitmap(blob);
}

async function processImage(payload, targetLang, sourceLang) {
  const bitmap = await getBitmap(payload);
  const W = bitmap.width, H = bitmap.height;

  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const imgData = ctx.getImageData(0, 0, W, H).data;

  // decide OCR language + get candidates
  let ocrLang, detectedScript = null, cand;
  if (!sourceLang || sourceLang === "auto") {
    // English-first: most scanlations are Latin-script, and OSD script detection is
    // unreliable on stylised manga (it often mislabels English as Japanese/Han). So try
    // the bundled English model first and only switch scripts if it clearly fails.
    ocrLang = "eng";
    cand = await ocrCandidates("eng", canvas);
    const strong = cand.filter((c) => c.conf > 62 && /[A-Za-z]{3,}/.test(c.text)).length;
    if (strong < 2) {
      const d = await detectLang(canvas);
      detectedScript = d.script;
      if (d.lang !== "eng") {
        ocrLang = d.lang;
        cand = await ocrCandidates(d.lang, canvas); // re-OCR with the detected script
      }
    } else {
      detectedScript = "Latin";
    }
  } else {
    ocrLang = sourceLang;
    cand = await ocrCandidates(ocrLang, canvas);
  }

  // overlap suppression: prefer higher-confidence unit
  // (also dedupes the same bubble read by both the horizontal and vertical JP models)
  cand.sort((a, b) => b.conf - a.conf);
  const area = (bb) => Math.max(0, bb.x1 - bb.x0) * Math.max(0, bb.y1 - bb.y0);
  const overlapFrac = (A, B) => {
    const ix = Math.max(0, Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0));
    const iy = Math.max(0, Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0));
    return (ix * iy) / Math.max(1, Math.min(area(A), area(B)));
  };
  const raw = [];
  for (const u of cand) {
    if (raw.some((k) => overlapFrac(k.bbox, u.bbox) > 0.55)) continue;
    raw.push(u);
  }

  const units = [];
  for (const b of raw) {
    let translated;
    try { translated = await translate(b.text, targetLang); }
    catch (e) { translated = b.text; }
    const col = sampleColors(imgData, W, b.bbox);
    units.push({ bbox: b.bbox, text: b.text, translated, conf: Math.round(b.conf), bg: col.bg, fg: col.fg, fontPx: b.fontPx });
    await new Promise((r) => setTimeout(r, 60));
  }
  return { imgW: W, imgH: H, units, ocrLang, detectedScript };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== "offscreen" || msg.type !== "ocrTranslate") return;
  (async () => {
    try {
      const result = await processImage(msg, msg.targetLang || "fr", msg.sourceLang || "auto");
      sendResponse(result);
    } catch (e) {
      sendResponse({ error: String((e && e.message) || e) });
    }
  })();
  return true;
});
