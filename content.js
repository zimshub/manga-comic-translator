// content.js — page UI, image discovery, overlay rendering.
(() => {
  if (window.__mangaTxInit) return;
  window.__mangaTxInit = true;

  const state = {
    lang: "fr",
    src: "auto",
    overlays: new Map(), // img element -> { wrapper, units, imgW, imgH }
    visible: true,
    running: false,
    rafPending: false
  };

  chrome.storage.local.get(["targetLang", "sourceLang"]).then((r) => {
    if (r && r.targetLang) state.lang = r.targetLang;
    if (r && r.sourceLang) state.src = r.sourceLang;
  });

  // ---------- UI: floating button + toast ----------
  const fab = document.createElement("div");
  fab.id = "mangatx-fab";
  fab.innerHTML =
    '<button id="mangatx-go" title="Translate images on this page">🌐 Translate</button>' +
    '<button id="mangatx-toggle" title="Show / hide translations">👁</button>' +
    '<button id="mangatx-clear" title="Remove translations">✕</button>';
  document.documentElement.appendChild(fab);

  const toast = document.createElement("div");
  toast.id = "mangatx-toast";
  toast.style.display = "none";
  document.documentElement.appendChild(toast);
  function say(t, keep) {
    toast.textContent = t;
    toast.style.display = "block";
    if (!keep) setTimeout(() => (toast.style.display = "none"), 2500);
  }

  document.getElementById("mangatx-go").addEventListener("click", runAll);
  document.getElementById("mangatx-toggle").addEventListener("click", toggleVisible);
  document.getElementById("mangatx-clear").addEventListener("click", clearAll);

  // Try to read the image's pixels locally. Returns a JPEG data URL, or null if the
  // canvas is tainted (cross-origin image without CORS) — then we fall back to URL fetch.
  function extractPixels(im) {
    try {
      const c = document.createElement("canvas");
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext("2d").drawImage(im, 0, 0);
      return c.toDataURL("image/jpeg", 0.9);
    } catch (e) { return null; }
  }

  // ---------- image discovery ----------
  function candidateImages() {
    const imgs = [...document.images].filter((im) => {
      const r = im.getBoundingClientRect();
      return im.naturalWidth >= 400 && im.naturalHeight >= 400 && r.width > 50 &&
        // near or within viewport (long-strip readers load lazily)
        r.bottom > -1500 && r.top < window.innerHeight + 3000;
    });
    return imgs;
  }

  // ---------- main run ----------
  async function runAll() {
    if (state.running) return;
    // Always use the latest saved settings (in case the popup changed them after load).
    try {
      const cfg = await chrome.storage.local.get(["targetLang", "sourceLang"]);
      if (cfg && cfg.targetLang) state.lang = cfg.targetLang;
      if (cfg && cfg.sourceLang) state.src = cfg.sourceLang;
    } catch (e) { /* keep current state */ }
    const imgs = candidateImages().filter((im) => !state.overlays.has(im));
    if (!imgs.length) { say("No new manga images in view. Scroll and try again."); return; }
    state.running = true;
    let done = 0, lastInfo = null;
    for (const im of imgs) {
      say(`Translating image ${done + 1} of ${imgs.length}…`, true);
      try {
        const payload = { type: "translateImage", targetLang: state.lang, sourceLang: state.src };
        // Prefer reading pixels here: works for same-origin blob: images (e.g. MangaDex)
        // and CORS-enabled images. Falls back to URL fetch for tainted cross-origin images.
        const dataUrl = extractPixels(im);
        if (dataUrl) payload.imageData = dataUrl;
        else payload.src = im.currentSrc || im.src;
        const res = await chrome.runtime.sendMessage(payload);
        if (res && res.error) { console.warn("[mangatx]", res.error); }
        else if (res && res.units) { renderOverlay(im, res); lastInfo = res; }
      } catch (e) { console.warn("[mangatx]", e); }
      done++;
    }
    state.running = false;
    const det = (state.src === "auto" && lastInfo && lastInfo.detectedScript)
      ? ` (detected: ${lastInfo.detectedScript})` : "";
    say(`Done. Translated ${done} image(s) → ${state.lang}${det}.`);
    startRaf();
  }

  // ---------- overlay rendering ----------
  function renderOverlay(im, res) {
    removeOverlay(im);
    const wrapper = document.createElement("div");
    wrapper.className = "mangatx-wrap";
    wrapper.dataset.imgw = res.imgW; // needed to scale original font size to display size
    for (const u of res.units) {
      const box = document.createElement("div");
      box.className = "mangatx-box";
      const [br, bg, bb] = u.bg, [fr, fg, fb] = u.fg;
      box.style.background = `rgb(${br},${bg},${bb})`;
      box.style.color = `rgb(${fr},${fg},${fb})`;
      // percentage placement so it scales with the displayed image
      const w = res.imgW, h = res.imgH, bx = u.bbox;
      const padX = w * 0.006, padY = h * 0.004;
      const L = Math.max(0, bx.x0 - padX), T = Math.max(0, bx.y0 - padY);
      const R = Math.min(w, bx.x1 + padX), B = Math.min(h, bx.y1 + padY);
      box.style.left = (L / w * 100) + "%";
      box.style.top = (T / h * 100) + "%";
      box.style.width = ((R - L) / w * 100) + "%";
      box.style.height = ((B - T) / h * 100) + "%";
      const span = document.createElement("span");
      span.textContent = u.translated;
      box.appendChild(span);
      box.title = u.text; // hover shows the original
      box.dataset.h = (B - T); box.dataset.w = (R - L);
      box.dataset.fontpx = u.fontPx || 0; // original text height in image px
      wrapper.appendChild(box);
    }
    document.documentElement.appendChild(wrapper);
    state.overlays.set(im, { wrapper, units: res.units, imgW: res.imgW, imgH: res.imgH });
    positionWrapper(im);
    // fit fonts after layout
    requestAnimationFrame(() => wrapper.querySelectorAll(".mangatx-box").forEach(fitBox));
    if (!state.visible) wrapper.style.display = "none";
  }

  function fitBox(box) {
    const span = box.firstChild;
    const maxH = box.clientHeight - 4, maxW = box.clientWidth - 4;
    if (maxH < 6 || maxW < 6) return;
    // Target the ORIGINAL text size: scale the source font height (image px) to the
    // displayed image size. Only shrink below that if the translation would overflow.
    const wrapper = box.parentElement;
    const imgW = parseFloat(wrapper && wrapper.dataset.imgw) || 0;
    const scale = imgW ? (wrapper.clientWidth / imgW) : 1;
    const original = (parseFloat(box.dataset.fontpx) || 0) * scale;
    const desired = original > 4 ? original : 16; // fallback if no measurement
    span.style.fontSize = desired + "px";
    if (span.scrollHeight <= maxH && span.scrollWidth <= maxW) return; // fits at original size
    // too long for the bubble -> shrink to fit (never grow past original)
    let lo = 5, hi = desired, best = 5;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      span.style.fontSize = mid + "px";
      if (span.scrollHeight <= maxH && span.scrollWidth <= maxW) { best = mid; lo = mid; }
      else hi = mid;
    }
    span.style.fontSize = best + "px";
  }

  function positionWrapper(im) {
    const o = state.overlays.get(im);
    if (!o) return;
    const r = im.getBoundingClientRect();
    const w = o.wrapper.style;
    w.left = (r.left + window.scrollX) + "px";
    w.top = (r.top + window.scrollY) + "px";
    w.width = r.width + "px";
    w.height = r.height + "px";
    o.wrapper.style.display = (state.visible && r.width > 0) ? "block" : "none";
  }

  function startRaf() {
    if (state.rafPending) return;
    state.rafPending = true;
    const loop = () => {
      if (!state.overlays.size) { state.rafPending = false; return; }
      for (const im of state.overlays.keys()) positionWrapper(im);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  function removeOverlay(im) {
    const o = state.overlays.get(im);
    if (o) { o.wrapper.remove(); state.overlays.delete(im); }
  }
  function clearAll() {
    for (const o of state.overlays.values()) o.wrapper.remove();
    state.overlays.clear();
    say("Translations cleared.");
  }
  function toggleVisible() {
    state.visible = !state.visible;
    for (const im of state.overlays.keys()) positionWrapper(im);
    say(state.visible ? "Translations shown." : "Translations hidden.");
  }

  // re-fit on resize (debounced)
  let rz;
  window.addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      for (const o of state.overlays.values())
        o.wrapper.querySelectorAll(".mangatx-box").forEach(fitBox);
    }, 250);
  });

  // ---------- messages from popup ----------
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === "setLang") state.lang = msg.lang;
    if (msg.type === "setSrc") state.src = msg.src;
    if (msg.type === "runTranslate") runAll();
    if (msg.type === "toggleOverlays") toggleVisible();
    if (msg.type === "clearOverlays") clearAll();
  });
})();
