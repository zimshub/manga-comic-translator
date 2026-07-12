# Manga / Comic Translator (Free) — Chrome Extension

Translates the text inside manga/comic **images** on any web page into your chosen
language, and overlays the translation on top of the original speech bubbles.

**100% free. No API keys, no accounts, no paid services.**

- **OCR (reading the text):** [Tesseract.js](https://tesseract.js.org) — runs on your
  own machine. English is bundled; other source languages download once from the free
  tessdata CDN on demand.
- **Source language:** **Auto-detect** (Tesseract script detection) or pick it yourself.
- **Translation:** Google Translate's free public endpoint (no key). The source language
  is auto-detected; targets include the top world languages **plus Igbo, Hausa, Yoruba**.
- **Overlay:** the original bubble colour is sampled and re-painted, then the translated
  text is written on top and auto-sized to fit.

---

## Install (takes ~1 minute)

1. Open **Chrome** and go to `chrome://extensions`
2. Turn on **Developer mode** (toggle, top-right)
3. Click **Load unpacked**
4. Select this folder: **`manga-translator`**
5. The 🌐 icon appears in your toolbar. Pin it if you like.

## Use

1. Open a manga/comic page (e.g. a chapter on weebcentral).
2. Click the extension icon → set **Source language** (leave on *Auto-detect*, or pick it
   for best accuracy) → pick your **target language** → **Translate this page**.
   *(Or use the floating **🌐 Translate** button that appears at the bottom-right of the page.)*
3. Wait a few seconds per image (first image is slowest — the OCR engine warms up).
4. Buttons on the page: **👁** show/hide translations, **✕** clear them.
   Hover any translated bubble to see the **original** text.

Long-strip readers load images as you scroll, so scroll down and hit **Translate**
again to do newly-loaded pages.

---

## Honest limitations (please read)

This is a free, no-cost tool, not a commercial translator. Expect **good, not perfect**:

- **OCR isn't flawless.** Clean English dialogue reads at ~85–95% accuracy. Stylised
  fonts, sound effects, and text over artwork come out garbled — those are filtered out
  by a confidence threshold, so they're usually just skipped.
- **Bubble grouping is heuristic.** Clusters of small, overlapping "aside" bubbles can
  crowd each other or merge. Most normal bubbles are fine.
- **Translation is machine-quality** (Google's free endpoint). Good for understanding,
  not publication. It can rate-limit if you translate huge numbers of pages very fast.
- **The original art behind text isn't AI-inpainted.** The tool paints a solid box in the
  bubble's own colour (usually white) to cover the source text. Clean on white bubbles;
  less clean over textured/coloured backgrounds.

### What would make it better (future, still free but heavier)
- A trained **speech-bubble detection** model (ONNX/TF.js) instead of OCR-based grouping —
  this is what full projects like *manga-image-translator* use. Much better bubble
  boundaries, but a big download and slower.
- Proper **inpainting** to erase original text cleanly.

---

## How it works (architecture)

`chrome://extensions` loads these parts:

- **content.js** — finds large images on the page, draws the floating UI, and paints the
  translated overlay boxes (positioned as % of the image so they scale as you zoom/resize).
- **background.js** — service worker; routes requests and manages the offscreen document.
- **offscreen.js** — the engine. Fetches the real image bytes, runs Tesseract OCR,
  samples bubble/text colours, calls the free translator, returns positioned results.
- **vendor/** — bundled Tesseract engine + English language model (works offline for OCR).

### Why an extension and not a bookmarklet?
Scan sites serve images from a separate CDN and often **hot-link-block** normal page
`fetch()` (you get an HTML block page) — and the page canvas is **CORS-tainted**, so
ordinary page scripts can't read the pixels. The extension's background/offscreen context
fetches the real bytes directly (with `host_permissions` + no-referrer), which is the only
reliable way to get the actual image for OCR.

### Source-language detection (important nuance)
Auto-detect uses Tesseract's **script** detection. It reliably tells apart *scripts*
(Latin vs. Japanese vs. Korean vs. Chinese vs. Cyrillic vs. Arabic…), but it **cannot tell
apart languages that share the Latin script** — Vietnamese, Spanish, English, French all
look "Latin", so Auto reads them with the English model.

That's usually fine, but for a non-English Latin language with lots of accents
(e.g. **Vietnamese**) the English model drops diacritics and hurts accuracy. Tested on a
Vietnamese page, selecting **Vietnamese** as the source raised OCR confidence from ~85 to
90–97 and fixed mistranslations (e.g. *"Thì phía bên kia"* → *"Puis de l'autre côté"*
instead of the wrong *"Ce poème pointu"*).

**Rule of thumb:** leave it on Auto for Japanese/Korean/Chinese/English; **pick the source
manually** when you know it's a specific Latin-script language like Vietnamese, Spanish,
Portuguese, etc. Non-English models download once from the CDN, then are cached.

**Japanese vertical text:** manga Japanese is often written top-to-bottom. When the source
is Japanese, the extension runs **both** the normal and the vertical (`jpn_vert`) model and
keeps the better read per bubble, so vertical columns aren't missed. Japanese is still the
hardest script overall (dense art, stylised fonts), but this closes the biggest gap.
Tip: if a kanji-heavy page auto-detects as Chinese ("Han"), just set the source to Japanese.

### Tested on
- **weebcentral** (English scans, hot-link-blocked CDN) — background URL fetch path.
- **MangaDex** (Vietnamese scans served as `blob:` URLs) — local pixel-extraction path.
Both work; the extension auto-picks the right path per image.
