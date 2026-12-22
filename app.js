/* =============================================================================
   trueHapticX  -  3D FLUORESCENT SOUNDBOARD

   OBJECTIVES  (everything in this file serves one of these; tune them in CONFIG)
    1  INSTANT SOUND   Sounds are decoded once into RAM and start on the very next audio block.
                       No fades. Slices start and end on zero-crossings, so there are no clicks.
    2  MASHA MODE      10 fixed keys (W A S D / T H / E I O U) play fixed slices of the 3 WAVs.
                       All other keys play a random 0.3-0.7 s slice, never the same clip twice in a row.
    3  INSTRUMENT MODE The same keys play instrument sounds matched by pitch to those Masha slices
                       (tools/build_instruments.py). Every key shows its instrument icon.
    4  KEY GIFS        A key's GIF is visible ONLY while that key is held, and restarts from frame 1 on
                       every press. Each GIF is used by some key before any is used twice. The page
                       tells you how many GIFs it found (top bar), so a missing file is never silent.
    5  BACKGROUND GIF  The GIFs play ONE BY ONE (never all together) behind the keyboard while you type:
                       each flashes up as a bare popup (just the GIF) at a random place for 0.5 s, then vanishes. (GIFs are NOT on the
                       keys any more: CONFIG.gifs.onKeys = false, the key code is kept.)
    6  MUSIC           A happy tune fades in when a SWARM of keys is detected (never on a lone key)
                       and fades out after 10 idle minutes.  MUSIC: ON/OFF button.
    7  TYPING TEST     30-second WPM / accuracy test along the bottom, with a saved best score.
    8  LOOK            Dark gaming-keyboard chassis, neon backlight that waves through the keys.
    9  PERMANENT MODE  Installer for Linux / Windows / Mac that makes the sounds work in every app,
                       plus a red STOP IT NOW button. Phones: add the site to the home screen.
   10  LANGUAGES       EN / RU / HI key labels.      11  TOUCH   Tap keys on phones and tablets.
   ============================================================================= */
"use strict";

const CONFIG = {
  audio: {
    wavs: ["./sounds/1.wav", "./sounds/2.wav", "./sounds/3.wav"],
    sliceMin: 0.30, sliceMax: 0.70,          // seconds, random slice length on non-fixed keys
    snapMs: 15,                              // how far to look for a zero-crossing at a slice edge
  },
  instruments: { manifest: "./instruments/manifest.json" },
  gifs: {
    dir: "./gifs/",
    manifest: "./gifs/manifest.json",        // optional, made by tools/build_gifs.py (lets GIFs have ANY name)
    onKeys: false,                           // false = GIFs are NOT drawn on the keys (code kept; set true to bring them back)
    probeMax: 20,                            // without a manifest: look for 1.gif ... 20.gif
    clearAfterMs: 400,                       // a released key's GIF is removed after this fade
    bg: {
      enabled: true,
      alwaysOn: false,                       // false = only while typing (matches objective 4)
      style: "popup",                        // "popup" = a GIF flashes on screen for popupMs then vanishes (nothing else on it); "fade" = 3 s fade in/out in the background
      popupMs: 500,                          // how long each popup stays
      spawnEveryMs: 1400,                    // while typing, a new GIF pops up somewhere random this often
      fadeSec: 3,                            // fades in over 3 s, then fades out over 3 s
      sizeVw: [16, 30],                      // random width, % of screen
      holdMs: 1800,                          // stays visible this long after the last key
      opacity: 0.32,
      // where the mosaic copies sit: x,y = % of screen (top-left), w = % of screen width, rot = degrees, dur = drift seconds
      tiles: [
        { x: 1,  y: 14, w: 30, rot: -6, dur: 19 }, { x: 69, y: 10, w: 30, rot: 5,  dur: 23 },
        { x: 0,  y: 58, w: 26, rot: 4,  dur: 21 }, { x: 72, y: 56, w: 28, rot: -4, dur: 25 },
        { x: 34, y: 26, w: 32, rot: 2,  dur: 27 },
      ],
    },
  },
  music: {
    files: ["./music/tune1.wav", "./music/tune2.wav", "./music/tune3.wav", "./music/tune4.wav", "./music/tune5.wav"],   // 5 variants; one is picked at random on every page load
    gain: 0.12,                              // 0..1, kept low
    swarmCount: 8, swarmWindowMs: 2000,      // 8 presses within 2 s = a swarm
    idleMs: 10 * 60 * 1000,                  // fade out after 10 minutes without a key
    fadeIn: 2, fadeOut: 3,                   // seconds
  },
  typing: { seconds: 30 },
  helper: {                                  // used by MAKE IT PERMANENT / STOP IT NOW
    files: ["instant_sfx.py", "trigger.py", "control.py"],
    controlUrl: "http://127.0.0.1:47831",
  },
};

/* ------------------------------ DATA ------------------------------------- */
// FULL 104-KEY LAYOUT. x / y / w / h are in key units (1 = one normal key). c = KeyboardEvent.code, l = label.
const LAYOUT = (() => {
  const L = [], add = (c, l, x, y, w = 1, h = 1) => L.push({ c, l, x, y, w, h });
  add("Escape", "Esc", 0, 0);
  for (let i = 0; i < 4; i++) { add("F" + (i + 1), "F" + (i + 1), 2 + i, 0); add("F" + (i + 5), "F" + (i + 5), 6.5 + i, 0); add("F" + (i + 9), "F" + (i + 9), 11 + i, 0); }
  add("PrintScreen", "PrtSc", 15.25, 0); add("ScrollLock", "ScrLk", 16.25, 0); add("Pause", "Pause", 17.25, 0);
  add("Backquote", "`", 0, 1.5); "1234567890".split("").forEach((d, i) => add("Digit" + d, d, 1 + i, 1.5));
  add("Minus", "-", 11, 1.5); add("Equal", "=", 12, 1.5); add("Backspace", "Bksp", 13, 1.5, 2);
  add("Insert", "Ins", 15.25, 1.5); add("Home", "Home", 16.25, 1.5); add("PageUp", "PgUp", 17.25, 1.5);
  add("NumLock", "Num", 18.5, 1.5); add("NumpadDivide", "/", 19.5, 1.5); add("NumpadMultiply", "*", 20.5, 1.5); add("NumpadSubtract", "-", 21.5, 1.5);
  add("Tab", "Tab", 0, 2.5, 1.5); "QWERTYUIOP".split("").forEach((c, i) => add("Key" + c, c, 1.5 + i, 2.5));
  add("BracketLeft", "[", 11.5, 2.5); add("BracketRight", "]", 12.5, 2.5); add("Backslash", "\\", 13.5, 2.5, 1.5);
  add("Delete", "Del", 15.25, 2.5); add("End", "End", 16.25, 2.5); add("PageDown", "PgDn", 17.25, 2.5);
  add("Numpad7", "7", 18.5, 2.5); add("Numpad8", "8", 19.5, 2.5); add("Numpad9", "9", 20.5, 2.5); add("NumpadAdd", "+", 21.5, 2.5, 1, 2);
  add("CapsLock", "Caps", 0, 3.5, 1.75); "ASDFGHJKL".split("").forEach((c, i) => add("Key" + c, c, 1.75 + i, 3.5));
  add("Semicolon", ";", 10.75, 3.5); add("Quote", "'", 11.75, 3.5); add("Enter", "Enter", 12.75, 3.5, 2.25);
  add("Numpad4", "4", 18.5, 3.5); add("Numpad5", "5", 19.5, 3.5); add("Numpad6", "6", 20.5, 3.5);
  add("ShiftLeft", "Shift", 0, 4.5, 2.25); "ZXCVBNM".split("").forEach((c, i) => add("Key" + c, c, 2.25 + i, 4.5));
  add("Comma", ",", 9.25, 4.5); add("Period", ".", 10.25, 4.5); add("Slash", "/", 11.25, 4.5); add("ShiftRight", "Shift", 12.25, 4.5, 2.75);
  add("ArrowUp", "↑", 16.25, 4.5);
  add("Numpad1", "1", 18.5, 4.5); add("Numpad2", "2", 19.5, 4.5); add("Numpad3", "3", 20.5, 4.5); add("NumpadEnter", "Ent", 21.5, 4.5, 1, 2);
  add("ControlLeft", "Ctrl", 0, 5.5, 1.25); add("MetaLeft", "Win", 1.25, 5.5, 1.25); add("AltLeft", "Alt", 2.5, 5.5, 1.25); add("Space", "SPACE", 3.75, 5.5, 6.25);
  add("AltRight", "Alt", 10, 5.5, 1.25); add("MetaRight", "Win", 11.25, 5.5, 1.25); add("ContextMenu", "Menu", 12.5, 5.5, 1.25); add("ControlRight", "Ctrl", 13.75, 5.5, 1.25);
  add("ArrowLeft", "←", 15.25, 5.5); add("ArrowDown", "↓", 16.25, 5.5); add("ArrowRight", "→", 17.25, 5.5);
  add("Numpad0", "0", 18.5, 5.5, 2); add("NumpadDecimal", ".", 20.5, 5.5);
  return L;
})();
const LAYOUT_BY = Object.fromEntries(LAYOUT.map((k) => [k.c, k]));
const ALL_KEYS = LAYOUT.map((k) => k.c);
const BOARD_UNITS_WIDE = 22.5;
const NAMED_KEYS = { Space: " ", Enter: "Enter", Backspace: "Backspace", Tab: "Tab", Escape: "Escape" };   // for touch taps
const NO_SCROLL = new Set(["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "F1", "F3", "F6", "F7", "F10", "ContextMenu"]);
const labelOf = (code) => (KEY_LABELS[S.lang] && KEY_LABELS[S.lang][code]) || LAYOUT_BY[code].l;

// Fixed keys: wavIdx is 0-based (0 = 1.wav). NOTE: tools/build_instruments.py reads this block, keep the format.
const ANCHORS = {
  KeyW: { wavIdx: 1, start: 0.10, dur: 0.42 }, KeyA: { wavIdx: 1, start: 0.65, dur: 0.40 },
  KeyS: { wavIdx: 1, start: 1.20, dur: 0.40 }, KeyD: { wavIdx: 1, start: 1.75, dur: 0.42 },
  KeyT: { wavIdx: 2, start: 0.05, dur: 0.50 }, KeyH: { wavIdx: 2, start: 0.60, dur: 0.50 },
  KeyE: { wavIdx: 0, start: 0.15, dur: 0.45 }, KeyI: { wavIdx: 0, start: 0.65, dur: 0.45 },
  KeyO: { wavIdx: 0, start: 1.15, dur: 0.45 }, KeyU: { wavIdx: 0, start: 1.50, dur: 0.45 },
};

const KEY_LABELS = {
  en: {
    Space: "SPACE", KeyQ: "Q", KeyW: "W", KeyE: "E", KeyR: "R", KeyT: "T", KeyY: "Y", KeyU: "U", KeyI: "I", KeyO: "O", KeyP: "P",
    KeyA: "A", KeyS: "S", KeyD: "D", KeyF: "F", KeyG: "G", KeyH: "H", KeyJ: "J", KeyK: "K", KeyL: "L",
    KeyZ: "Z", KeyX: "X", KeyC: "C", KeyV: "V", KeyB: "B", KeyN: "N", KeyM: "M"
  },
  ru: {
    Space: "SPACE", KeyQ: "Й", KeyW: "Ц", KeyE: "У", KeyR: "К", KeyT: "Е", KeyY: "Н", KeyU: "Г", KeyI: "Ш", KeyO: "Щ", KeyP: "З",
    KeyA: "Ф", KeyS: "Ы", KeyD: "В", KeyF: "А", KeyG: "П", KeyH: "Р", KeyJ: "О", KeyK: "Л", KeyL: "Д",
    KeyZ: "Я", KeyX: "Ч", KeyC: "С", KeyV: "М", KeyB: "И", KeyN: "Т", KeyM: "Ь"
  },
  hi: {
    Space: "SPACE", KeyQ: "ौ", KeyW: "ै", KeyE: "ा", KeyR: "ी", KeyT: "ू", KeyY: "ब", KeyU: "ह", KeyI: "ग", KeyO: "द", KeyP: "ज",
    KeyA: "ो", KeyS: "े", KeyD: "्", KeyF: "ि", KeyG: "ु", KeyH: "प", KeyJ: "र", KeyK: "क", KeyL: "त",
    KeyZ: "ॉ", KeyX: "ं", KeyC: "म", KeyV: "न", KeyB: "व", KeyN: "ल", KeyM: "स"
  }
};

/* ------------------------------ STATE ------------------------------------ */
const SITE_URL = "https://mashakb.karanjbhatia.workers.dev";          // where the helper installer downloads come from
const $ = (id) => document.getElementById(id);
const setHTML = (el, html) => el.replaceChildren(...new DOMParser().parseFromString(html, "text/html").body.childNodes);   // safe parse, no innerHTML
const S = { volume: 0.8, lang: "en", instMode: false, held: new Set(), keyMap: {}, lastKeyAt: 0 };

/* ======================= 1. AUDIO (objectives 1, 2, 3) ===================== */
let ctx = null, master = null;                           // master = the volume knob; every sound goes through it
function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
    master = ctx.createGain(); master.gain.value = S.volume; master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
const fetchDecode = async (url) => audio().decodeAudioData(await (await fetch(url)).arrayBuffer());

const wavBufs = []; let lastWav = -1;
async function loadWavs() {
  try {
    const res = await Promise.all(CONFIG.audio.wavs.map(fetchDecode)); wavBufs.push(...res);
    setStatus("READY // " + wavBufs.length + " WAVS IN RAM (ZERO-CROSSING " + CONFIG.audio.sliceMin + "-" + CONFIG.audio.sliceMax + "s)");
  } catch (e) { setStatus("COULD NOT LOAD /sounds/*.wav - check the sounds folder"); }
}
function snapToZeroCrossing(buf, target) {            // nearest point where the waveform crosses zero
  const d = buf.getChannelData(0), n = d.length, t = Math.max(0, Math.min(n - 2, target));
  const radius = Math.floor(buf.sampleRate * CONFIG.audio.snapMs / 1000);
  let best = t, min = Math.abs(d[t]);
  for (let i = Math.max(0, t - radius), end = Math.min(n - 2, t + radius); i <= end; i++) {
    if ((d[i] <= 0 && d[i + 1] >= 0) || (d[i] >= 0 && d[i + 1] <= 0)) return i;
    if (Math.abs(d[i]) < min) { min = Math.abs(d[i]); best = i; }
  }
  return best;
}
function playSlice(fixedIdx = null, fixedStart = null, fixedDur = null) {   // Masha mode sound
  audio(); if (!wavBufs.length) return null;
  let idx = fixedIdx !== null ? fixedIdx % wavBufs.length : 0;
  if (fixedIdx === null) do { idx = Math.floor(Math.random() * wavBufs.length); } while (wavBufs.length > 1 && idx === lastWav);
  lastWav = idx;
  const buf = wavBufs[idx], sr = buf.sampleRate, total = buf.length;
  const dur = fixedDur ?? CONFIG.audio.sliceMin + Math.random() * (CONFIG.audio.sliceMax - CONFIG.audio.sliceMin);
  const len = Math.min(total - 1, Math.floor(dur * sr));
  const raw = fixedStart !== null ? Math.min(total - len - 1, Math.floor(fixedStart * sr)) : Math.floor(Math.random() * Math.max(0, total - len - 1));
  const a = snapToZeroCrossing(buf, raw), b = snapToZeroCrossing(buf, Math.min(total - 1, a + len));
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(master);
  src.start(0, a / sr, Math.max(0.05, (b - a) / sr));                              // starts immediately, no fade
  return { wavIdx: idx, at: a / sr, len: Math.max(0.05, (b - a) / sr) };
}

/* ---- instrument pack: sounds matched to the Masha slices by pitch (tools/build_instruments.py) ---- */
let PACK = null; const instBufs = {}, instByFamily = {}; let lastInst = "";
async function loadInstrumentPack() {
  try {
    PACK = await (await fetch(CONFIG.instruments.manifest)).json();
    for (const i of PACK.instruments) (instByFamily[i.family] = instByFamily[i.family] || []).push(i.id);
    const centre = (c) => [LAYOUT_BY[c].x + LAYOUT_BY[c].w / 2, LAYOUT_BY[c].y + LAYOUT_BY[c].h / 2];
    const familyOf = (code) => {                           // keys the pack does not cover copy their nearest lettered key
      if (PACK.keyFamily[code]) return PACK.keyFamily[code];
      const [x, y] = centre(code); let best = 1e9, fam = Object.keys(PACK.families)[0];
      for (const o in PACK.keyFamily) { if (!LAYOUT_BY[o]) continue; const [ox, oy] = centre(o), d = (ox - x) ** 2 + (oy - y) ** 2; if (d < best) { best = d; fam = PACK.keyFamily[o]; } }
      return fam;
    };
    for (const code of ALL_KEYS) {
      const e = S.keyMap[code], fam = familyOf(code);
      e.instFamily = fam; e.instIcon = PACK.families[fam].icon; e.instFixed = e.anchor ? PACK.keyInstrument[code] : null;
    }
    if (S.instMode) renderKeyboard();
    await Promise.all(PACK.instruments.map(async (i) => { try { instBufs[i.id] = await fetchDecode("./" + i.file); } catch (e) {} }));
  } catch (e) { PACK = null; }
}
function playInstrument(entry) {
  if (!PACK || !entry.instFamily) return null;
  let id = entry.instFixed;
  if (!id) { const pool = instByFamily[entry.instFamily] || []; do { id = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && id === lastInst); }
  const buf = instBufs[id]; if (!buf) return null;
  lastInst = id; audio();
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(master); src.start(0);
  return id;
}

/* ======================= 2. MUSIC ON A SWARM (objective 6) ================= */
const M = { on: true, bufs: null, node: null, gain: null, last: -1, recent: [], first: Math.floor(Math.random() * CONFIG.music.files.length) };
async function loadMusic() {
  if (!M.bufs) { try { M.bufs = await Promise.all(CONFIG.music.files.map(fetchDecode)); } catch (e) { M.bufs = []; } }
  return M.bufs;
}
async function musicStart() {
  if (!M.on || M.node) return;
  const bufs = await loadMusic(); if (!bufs.length || M.node || !M.on) return;
  let i = M.first; M.first = -1;                           // first start after a page load = the tune picked at load
  if (i < 0 || i >= bufs.length) do { i = Math.floor(Math.random() * bufs.length); } while (bufs.length > 1 && i === M.last);
  M.last = i;
  const t = ctx.currentTime; M.gain = ctx.createGain(); M.gain.gain.setValueAtTime(0, t);
  M.gain.gain.linearRampToValueAtTime(CONFIG.music.gain, t + CONFIG.music.fadeIn); M.gain.connect(master);
  M.node = ctx.createBufferSource(); M.node.buffer = bufs[i]; M.node.loop = true; M.node.connect(M.gain); M.node.start();
  document.body.classList.add("music-on");
}
function musicStop() {
  if (!M.node) return;
  const n = M.node, g = M.gain, t = ctx.currentTime; M.node = M.gain = null; document.body.classList.remove("music-on");
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + CONFIG.music.fadeOut);
  setTimeout(() => { try { n.stop(); } catch (e) {} }, CONFIG.music.fadeOut * 1000 + 200);
}
function musicOnKey() {                                  // call on every new key press
  const now = performance.now(), r = M.recent; r.push(now);
  while (r.length && now - r[0] > CONFIG.music.swarmWindowMs) r.shift();
  if (r.length >= CONFIG.music.swarmCount) musicStart();
}
setInterval(() => { if (M.node && performance.now() - S.lastKeyAt > CONFIG.music.idleMs) musicStop(); }, 5000);

/* ======================= 3. GIFS (objectives 4 and 5) ====================== */
const G = { blobs: new Map(), list: [], combined: null, bgOn: false, bgTimer: 0 };
const naturalSort = (a, b) => a.localeCompare(b, undefined, { numeric: true });

async function fetchGif(url) {                           // returns a Blob, or null when missing / not an image
  try { const r = await fetch(url); if (!r.ok || (/^https?:/.test(location.protocol) && !(r.headers.get("content-type") || "").startsWith("image"))) return null; return await r.blob(); }
  catch (e) { return null; }
}
async function discoverGifs() {
  const cfg = CONFIG.gifs; let files = [], combined = null;
  try { const m = await (await fetch(cfg.manifest, { cache: "no-cache" })).json(); files = (m.files || []).map((f) => "./" + f.replace(/^\.?\//, "")); combined = m.combined ? "./" + m.combined.replace(/^\.?\//, "") : null; } catch (e) {}
  if (!files.length) for (let i = 1; i <= cfg.probeMax; i++) files.push(cfg.dir + i + ".gif");
  if (!combined) combined = cfg.dir + "combined.gif";
  const got = await Promise.all(files.map(async (u) => [u, await fetchGif(u)]));
  for (const [u, b] of got) if (b && b.size) { G.blobs.set(u, b); G.list.push(u); }
  G.list.sort(naturalSort);
  const cb = await fetchGif(combined); if (cb && cb.size) { G.combined = combined; G.blobs.set(combined, cb); }
  refreshGifs();
}
function refreshGifs() {                                 // deal the GIFs out to the keys, update the status line and the background
  // spread: shuffle once, then deal the GIFs out to the keys so every GIF is used before any repeats
  const deck = [...G.list].sort(() => Math.random() - 0.5);
  ALL_KEYS.forEach((code, i) => { S.keyMap[code].gif = deck.length ? deck[i % deck.length] : null; });
  $("gifStatus").textContent = G.list.length
    ? "GIFS: " + G.list.length + " loaded | shown only while a key is held"
    : "GIFS: none in /gifs/ - click ADD GIFS (or drop GIF files on this page), or put them in the gifs folder and redeploy";
  if (!G.list.length) console.warn("[trueHapticX] no GIFs found in", CONFIG.gifs.dir);
  buildBackground();
}
// ADD GIFS: pick (or drag-drop) GIF files from your computer; they work at once, no redeploy (until you reload the page)
function addLocalGifs(files) {
  let n = 0;
  for (const f of files) {
    if (!/^image\/gif$/.test(f.type) && !/\.gif$/i.test(f.name)) continue;
    const id = "local:" + f.name; if (!G.blobs.has(id)) G.list.push(id); G.blobs.set(id, f); n++;
  }
  if (n) refreshGifs(); return n;
}
// A GIF restarts from frame 1 whenever its <img> gets a fresh blob URL (no network, instant).
function showGif(img, url) {
  const blob = G.blobs.get(url); if (!img || !blob) return;
  if (img.dataset.blobUrl) URL.revokeObjectURL(img.dataset.blobUrl);
  img.dataset.blobUrl = URL.createObjectURL(blob); img.src = img.dataset.blobUrl; img.style.visibility = "";
}
function hideGif(img) {
  if (!img) return; img.removeAttribute("src");
  if (img.dataset.blobUrl) { URL.revokeObjectURL(img.dataset.blobUrl); delete img.dataset.blobUrl; }
}
function buildBackground() {                             // GIFs pop up one by one at random places, fade in 3 s then out 3 s
  const bg = $("bg"), c = CONFIG.gifs.bg; bg.innerHTML = ""; G.deck = [];
  bg.style.setProperty("--bg-opacity", c.opacity); bg.style.setProperty("--fade", c.fadeSec + "s");
  if (c.enabled && G.list.length) bg.classList.add("on");
  if (c.alwaysOn) bgOn();
}
function bgSpawn() {
  const c = CONFIG.gifs.bg; if (!G.list.length) return;
  if (!G.deck || !G.deck.length) G.deck = [...G.list].sort(() => Math.random() - 0.5);       // every GIF once before any repeats
  const url = G.deck.pop(), w = c.sizeVw[0] + Math.random() * (c.sizeVw[1] - c.sizeVw[0]);
  if (c.style === "popup") {                                // just the GIF, nothing else, gone after popupMs, never needs closing
    let host = $("pops"); if (!host) { host = document.createElement("div"); host.id = "pops"; document.body.appendChild(host); }
    const p = document.createElement("div"); p.className = "gif-popup"; const im = document.createElement("img"); im.alt = ""; p.appendChild(im);
    p.style.cssText = "left:" + (Math.random() * (96 - w)).toFixed(1) + "vw;top:" + (8 + Math.random() * 62).toFixed(1) + "vh;width:" + w.toFixed(1) + "vw";
    host.appendChild(p); showGif(im, url); setTimeout(() => { hideGif(im); p.remove(); }, c.popupMs); return;
  }
  const el = document.createElement("div"); el.className = "bg-pop";
  el.style.cssText = "left:" + (Math.random() * (96 - w)).toFixed(1) + "vw;top:" + (8 + Math.random() * 62).toFixed(1) + "vh;width:" + w.toFixed(1) + "vw;--rot:" + (Math.random() * 14 - 7).toFixed(1) + "deg";
  const img = document.createElement("img"); img.alt = ""; el.appendChild(img); $("bg").appendChild(el); showGif(img, url);
  el.addEventListener("animationend", () => { hideGif(img); el.remove(); });
}
function bgOn() { if (G.bgOn) return; G.bgOn = true; bgSpawn(); clearInterval(G.bgStep); G.bgStep = setInterval(bgSpawn, CONFIG.gifs.bg.spawnEveryMs); }
function bgOff() { G.bgOn = false; clearInterval(G.bgStep); }       // GIFs already on screen finish their fade-out
function bgPulse() {                                     // call on every key press
  const c = CONFIG.gifs.bg; if (!c.enabled || !G.list.length) return;
  bgOn(); if (c.alwaysOn) return; clearTimeout(G.bgTimer); G.bgTimer = setTimeout(function again() { if (S.held.size) G.bgTimer = setTimeout(again, 400); else bgOff(); }, c.holdMs);   // stays on while a key is held
}

/* ======================= 4. KEYBOARD + INPUT ============================== */
function buildKeyMap() {
  ALL_KEYS.forEach((code) => {
    const anchor = ANCHORS[code] || null;
    S.keyMap[code] = { code, anchor, gif: null, instFamily: null, instIcon: null, instFixed: null };
  });
}
function renderKeyboard() {
  const kb = $("keyboard"); kb.innerHTML = "";
  kb.insertAdjacentHTML("beforeend", '<div class="chassis-top"><span class="wordmark">trueHapticX</span><span class="led led-mode"></span><span class="led led-music">MUSIC</span><span class="led led-perm">SOUNDBOARD</span><div class="dial" id="dial"><i></i></div></div>');
  const keys = document.createElement("div"); keys.className = "keys"; kb.appendChild(keys);
  LAYOUT.forEach((k) => {
    const code = k.c, e = S.keyMap[code], cap = document.createElement("div");
    cap.className = "key-cap" + (e.anchor ? " anchor-key" : ""); cap.dataset.code = code;
    cap.style.cssText = "left:calc(var(--u)*" + k.x + ");top:calc(var(--u)*" + k.y + ");width:calc(var(--u)*" + k.w + ");height:calc(var(--u)*" + k.h + ");--h:" + Math.round((k.x / BOARD_UNITS_WIDE) * 320 + k.y * 12) + ";";
    const icon = S.instMode && e.instIcon, label = labelOf(code), en = KEY_LABELS.en[code];
    setHTML(cap, '<div class="kbase"></div><div class="kbox"><div class="kf kfront"></div><div class="kf kleft"></div><div class="kf kright"></div><div class="kf ktop">' +
      (icon ? '<img class="key-gif icon" src="' + e.instIcon + '" alt="">' : '<img class="key-gif" alt="">') +
      '<span class="key-label">' + label + "</span>" + (icon ? '<span class="key-fam">' + e.instFamily + "</span>" : "") +
      (S.lang !== "en" && en && en !== label ? '<span class="key-sub">' + en + "</span>" : "") + "</div></div>");
    const key = NAMED_KEYS[code] || (k.l.length === 1 ? k.l.toLowerCase() : k.l);
    const fire = (type) => window.dispatchEvent(new KeyboardEvent(type, { code, key }));
    cap.addEventListener("pointerdown", (ev) => { if (ev.pointerType === "mouse") return; ev.preventDefault(); fire("keydown"); });   // touch / pen
    ["pointerup", "pointercancel"].forEach((t) => cap.addEventListener(t, (ev) => { if (ev.pointerType !== "mouse") fire("keyup"); }));
    keys.appendChild(cap);
  });
  fitKeyboard();
}
function fitKeyboard() {                                  // scale the whole 3D board to the free space
  const kb = $("keyboard"), st = document.querySelector(".perspective-stage"); if (!kb || !st) return;
  kb.style.setProperty("--fit", 1); const w = kb.offsetWidth, h = kb.offsetHeight;
  const projected = h * Math.cos((48 * Math.PI) / 180) + 70;
  kb.style.setProperty("--fit", Math.min((st.clientWidth * 0.86) / w, (st.clientHeight * 0.96) / projected, 1.3).toFixed(3));
}
window.addEventListener("resize", fitKeyboard);
let dialAngle = 0;
function keyDown(code) {
  const e = S.keyMap[code]; if (!e || S.held.has(code)) return;
  S.held.add(code); S.lastKeyAt = performance.now();
  const cap = document.querySelector('.key-cap[data-code="' + code + '"]'), label = labelOf(code);
  let msg;
  if (S.instMode && PACK) {                                                        // --- instrument sound
    const id = playInstrument(e), mm = e.anchor && PACK.anchors && PACK.anchors[code];
    msg = id ? "KEY [" + label + "] // INST: " + id + (mm ? " ~ WAV #" + mm.wav + " " + (mm.f0 || "?") + "Hz" : " (" + e.instFamily + ")") : "KEY [" + label + "] // INSTRUMENT SOUNDS LOADING...";
  } else {                                                                         // --- Masha sound
    const info = e.anchor ? playSlice(e.anchor.wavIdx, e.anchor.start, e.anchor.dur) : playSlice();
    msg = info ? "KEY [" + label + "] // WAV #" + (info.wavIdx + 1) + " [" + info.at.toFixed(2) + "s -> +" + info.len.toFixed(2) + "s] (" + (e.anchor ? "FIXED" : "RANDOM") + ")" : "KEY [" + label + "] // SOUNDS NOT LOADED";
  }
  setStatus(msg);
  if (cap) {
    cap.classList.add("pressed");
    if (CONFIG.gifs.onKeys && !S.instMode && e.gif) showGif(cap.querySelector(".key-gif"), e.gif);       // GIF only while held, restarts at frame 1
  }
  dialAngle += 14; const dial = $("dial"); if (dial) dial.style.transform = "rotate(" + dialAngle + "deg)";
  bgPulse();
}
function keyUp(code) {
  S.held.delete(code);
  const cap = document.querySelector('.key-cap[data-code="' + code + '"]'); if (!cap) return;
  cap.classList.remove("pressed");
  if (!S.instMode) setTimeout(() => { if (!S.held.has(code)) hideGif(cap.querySelector(".key-gif")); }, CONFIG.gifs.clearAfterMs);
}
window.addEventListener("keydown", (ev) => {                                       // the ONE keyboard listener
  const combo = ev.ctrlKey || ev.metaKey || ev.altKey;
  if (NO_SCROLL.has(ev.code) && !combo) ev.preventDefault();                       // keep the page still, never "click" a focused button
  if (!ev.repeat) { S.lastKeyAt = performance.now(); musicOnKey(); if (!combo) typingKey(ev); keyDown(ev.code); }
});
window.addEventListener("keyup", (ev) => keyUp(ev.code));
window.addEventListener("blur", () => { S.held.clear(); document.querySelectorAll(".key-cap.pressed").forEach((el) => el.classList.remove("pressed")); });
document.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) b.blur(); });   // so Space/Enter never re-press a button

function setStatus(t) { $("hudStatus").textContent = t; }
$("modeToggle").addEventListener("change", (ev) => {
  S.instMode = ev.target.checked; document.body.classList.toggle("inst-mode", S.instMode);
  $("lblMasha").classList.toggle("active", !S.instMode); $("lblInst").classList.toggle("active", S.instMode); renderKeyboard();
});
document.querySelectorAll(".lang-btn[data-lang]").forEach((btn) => btn.addEventListener("click", () => {
  document.querySelectorAll(".lang-btn[data-lang]").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active"); S.lang = btn.dataset.lang; renderKeyboard();
}));
$("gifAdd").addEventListener("click", () => $("gifFile").click());
$("gifFile").addEventListener("change", (ev) => { addLocalGifs(ev.target.files); ev.target.value = ""; });
window.addEventListener("dragover", (ev) => ev.preventDefault());
window.addEventListener("drop", (ev) => { ev.preventDefault(); if (ev.dataTransfer && ev.dataTransfer.files) addLocalGifs(ev.dataTransfer.files); });
$("styleBtn").addEventListener("click", (ev) => {              // wireframe <-> filled keys
  const solid = document.body.classList.toggle("solid"); ev.target.textContent = "STYLE: " + (solid ? "FILLED" : "WIREFRAME"); ev.target.classList.toggle("active", !solid);
});
/* VOLUME KNOB: drag up/down (or left/right), mouse wheel, or touch. Saved between visits. */
(function () {
  const knob = $("volKnob"), val = $("volVal"); if (!knob) return;
  try { const v = parseFloat(localStorage.getItem("thx.volume")); if (v >= 0 && v <= 1) S.volume = v; } catch (e) {}
  const set = (v) => {
    S.volume = Math.max(0, Math.min(1, v)); if (master) master.gain.setTargetAtTime(S.volume, ctx.currentTime, 0.01);
    knob.style.setProperty("--ang", (-135 + S.volume * 270) + "deg"); val.textContent = Math.round(S.volume * 100);
    knob.setAttribute("aria-valuenow", Math.round(S.volume * 100)); try { localStorage.setItem("thx.volume", S.volume); } catch (e) {}
  };
  let drag = null;
  knob.addEventListener("pointerdown", (ev) => { drag = { y: ev.clientY, x: ev.clientX, v: S.volume }; knob.setPointerCapture(ev.pointerId); ev.preventDefault(); });
  knob.addEventListener("pointermove", (ev) => { if (drag) set(drag.v + ((drag.y - ev.clientY) + (ev.clientX - drag.x)) / 150); });
  ["pointerup", "pointercancel"].forEach((t) => knob.addEventListener(t, () => { drag = null; }));
  knob.addEventListener("wheel", (ev) => { ev.preventDefault(); set(S.volume + (ev.deltaY < 0 ? 0.05 : -0.05)); }, { passive: false });
  knob.addEventListener("dblclick", () => set(0.8));
  set(S.volume);
})();
$("musicBtn").addEventListener("click", (ev) => {
  M.on = !M.on; ev.target.textContent = "MUSIC: " + (M.on ? "ON" : "OFF"); ev.target.classList.toggle("active", M.on); if (!M.on) musicStop();
});

/* ======================= 5. TYPING TEST (objective 7) ===================== */
const WORD_LIST = ("the of and to in is it you that he was for on are with as they be at one have this from or had by word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form great think say help low line turn cause much mean before move right boy old too same tell does set three want air well also play small end put home read hand large add even land here must big high such follow act why ask men change went light kind off need house try again animal point mother world near build self earth father head stand own page should country found answer school grow study still learn plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left late run while press close night real life few open seem together next white children begin got walk example paper group always music those both mark often letter until mile river car feet care second book carry took eat room friend idea fish mountain stop once base hear horse cut sure watch color face wood main enough girl young ready above ever red list though feel talk bird soon body dog family song door black short class wind question happen ship area half rock order fire problem piece top whole king space heard best hour better true during five remember step early hold west ground reach fast sing listen six table travel less morning ten simple several toward war lay against slow center love person money serve road map rain rule pull cold voice power town fine fly fall lead dark machine note wait plan star box field rest able done drive stood front teach week final gave green quick ocean warm free minute strong mind clear tail fact street nothing course stay wheel full force blue decide deep moon island foot busy test record boat gold plane dry wonder laugh snow bear game shape bring yes fill east paint among").split(" ");
const T = { words: [], wi: 0, cur: "", correctDone: 0, keys: 0, okKeys: 0, started: false, finished: false, t0: 0, timer: null };
const typingSeconds = () => CONFIG.typing.seconds;
const moreWords = (n) => { for (let i = 0; i < n; i++) T.words.push(WORD_LIST[Math.floor(Math.random() * WORD_LIST.length)]); };
function wpmNow() {
  if (!T.started) return 0;
  const el = Math.min((performance.now() - T.t0) / 1000, typingSeconds()), w = T.words[T.wi] || "";
  let pre = 0; while (pre < T.cur.length && T.cur[pre] === w[pre]) pre++;
  return Math.round(((T.correctDone + pre) / 5) / (Math.max(el, 2) / 60));
}
const accNow = () => (T.keys ? Math.round((T.okKeys / T.keys) * 100) : 100);
function renderTest() {
  let h = "";
  for (let k = 0; k < 16; k++) {
    const w = T.words[T.wi + k] || "";
    if (k === 0) {
      let s = "";
      for (let i = 0; i < Math.max(w.length, T.cur.length); i++) {
        const ch = i < w.length ? w[i] : T.cur[i];
        const cls = i >= T.cur.length ? (i === T.cur.length ? "cur" : "") : (T.cur[i] === w[i] ? "ok" : (i >= w.length ? "bad extra" : "bad"));
        s += '<span class="' + cls + '">' + ch + "</span>";
      }
      if (T.cur.length >= w.length) s += '<span class="cur">&nbsp;</span>';
      h += '<span class="w now">' + s + "</span> ";
    } else h += '<span class="w">' + w + "</span> ";
  }
  setHTML($("wpmText"), h); $("wpmNow").textContent = wpmNow(); $("accNow").textContent = accNow();
  $("timeLeft").textContent = T.started ? Math.max(0, Math.ceil(typingSeconds() - (performance.now() - T.t0) / 1000)) : typingSeconds();
}
function resetTest() {
  clearInterval(T.timer); Object.assign(T, { words: [], wi: 0, cur: "", correctDone: 0, keys: 0, okKeys: 0, started: false, finished: false, t0: 0, timer: null });
  moreWords(60); $("wpmMsg").textContent = "TYPE TO START · " + typingSeconds() + " SECONDS · ESC = NEW TEST"; $("wpmMsg").className = "wpm-msg"; renderTest();
}
function finishTest() {
  clearInterval(T.timer); T.finished = true; const w = wpmNow(); let best = w;
  try { best = Math.max(+localStorage.getItem("thx_best") || 0, w); localStorage.setItem("thx_best", best); } catch (e) {}
  $("wpmBest").textContent = Math.max(+$("wpmBest").textContent || 0, best); $("wpmNow").textContent = w; $("timeLeft").textContent = 0;
  $("wpmMsg").textContent = "TIME!  " + w + " WPM · " + accNow() + "% ACCURACY · PRESS ENTER OR ESC FOR A NEW TEST"; $("wpmMsg").className = "wpm-msg done";
}
function startTest() {
  T.started = true; T.t0 = performance.now(); $("wpmMsg").textContent = "GO!";
  T.timer = setInterval(() => { renderTest(); if (performance.now() - T.t0 >= typingSeconds() * 1000) finishTest(); }, 100);
}
function typingKey(e) {
  if (e.key === "Escape" || (T.finished && e.key === "Enter")) return resetTest();
  if (T.finished) return;
  if (e.key === "Backspace") { T.cur = T.cur.slice(0, -1); return renderTest(); }
  if (e.key === " ") {
    if (!T.cur.length) return; if (!T.started) startTest();
    const w = T.words[T.wi]; T.keys++; if (T.cur === w) { T.okKeys++; T.correctDone += w.length + 1; }
    T.wi++; T.cur = ""; if (T.wi + 30 > T.words.length) moreWords(40); return renderTest();
  }
  if (!e.key || e.key.length !== 1) return; if (!T.started) startTest();
  const w = T.words[T.wi]; T.keys++; if (T.cur.length < w.length && e.key === w[T.cur.length]) T.okKeys++;
  T.cur += e.key; renderTest();
}
$("wpmRestart").addEventListener("click", resetTest);
try { $("wpmBest").textContent = +localStorage.getItem("thx_best") || 0; } catch (e) {}

/* ======================= 6. PERMANENT MODE + STOP (objective 9) =========== */
const FILES = CONFIG.helper.files, MUSIC_NAMES = CONFIG.music.files.map((f) => f.replace("./music/", "")), WAV_FILES = CONFIG.audio.wavs;
const WAV_NAMES = WAV_FILES.map((w) => w.replace("./sounds/", ""));
function buildInstaller() {   // Linux
  const base = /^https?:/.test(location.protocol) ? location.origin : SITE_URL;   // inside the Firefox extension the helper files come from the website
  return `#!/usr/bin/env bash
# trueHapticX permanent helper installer (Linux). Plain text: read it before running.
set -e
BASE="${base}"
DIR="$HOME/.local/share/truehapticx"
echo "Installing trueHapticX helper into $DIR"
command -v python3 >/dev/null || { echo "python3 missing: sudo apt install python3"; exit 1; }
mkdir -p "$DIR/sounds" "$DIR/music" "$HOME/.config/autostart"
for f in ${FILES.join(" ")}; do curl -fsSL "$BASE/desktop/$f" -o "$DIR/$f"; done
for f in ${WAV_NAMES.join(" ")}; do curl -fsSL "$BASE/sounds/$f" -o "$DIR/sounds/$f"; done
for f in ${MUSIC_NAMES.join(" ")}; do curl -fsSL "$BASE/music/$f" -o "$DIR/music/$f"; done
if ! python3 -c "import sounddevice, numpy, scipy, pynput" 2>/dev/null; then
  echo "Installing Python parts (sounddevice, pynput, numpy, scipy)..."
  command -v pip >/dev/null || command -v pip3 >/dev/null || { echo "pip missing: sudo apt install python3-pip python3-numpy python3-scipy python3-cffi  (then run this again)"; exit 1; }
  python3 -m pip install --user --break-system-packages sounddevice pynput numpy scipy
fi
cat > "$DIR/uninstall.sh" <<'EOF'
#!/usr/bin/env bash
pkill -f truehapticx/trigger.py 2>/dev/null || true
rm -f "$HOME/.config/autostart/truehapticx.desktop"
rm -rf "$HOME/.local/share/truehapticx"
echo "trueHapticX helper removed."
EOF
cat > "$HOME/.config/autostart/truehapticx.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=trueHapticX helper
Exec=python3 $DIR/trigger.py
X-GNOME-Autostart-enabled=true
EOF
pkill -f truehapticx/trigger.py 2>/dev/null || true
if [ -z "$TRUEHAPTICX_NO_START" ]; then
  (cd "$DIR" && nohup python3 "$DIR/trigger.py" >"$DIR/helper.log" 2>&1 &)
  sleep 2; echo "Running now. Press any key in any app. Log: $DIR/helper.log"
fi
echo "Done. It will also start on every login. Remove with: bash $DIR/uninstall.sh"
`;
}
function buildInstallerMac() {
  const base = /^https?:/.test(location.protocol) ? location.origin : SITE_URL;   // inside the Firefox extension the helper files come from the website
  return `#!/usr/bin/env bash
# trueHapticX permanent helper installer (macOS). Plain text: read it before running.
set -e
BASE="${base}"
DIR="$HOME/.truehapticx"
PLIST="$HOME/Library/LaunchAgents/com.truehapticx.helper.plist"
echo "Installing trueHapticX helper into $DIR"
PY="$(command -v python3 || true)"
[ -n "$PY" ] || { echo "Python 3 not found. Install it from https://www.python.org/downloads/ (or run: xcode-select --install) and run this again."; exit 1; }
mkdir -p "$DIR/sounds" "$DIR/music" "$HOME/Library/LaunchAgents"
for f in ${FILES.join(" ")}; do curl -fsSL "$BASE/desktop/$f" -o "$DIR/$f"; done
for f in ${WAV_NAMES.join(" ")}; do curl -fsSL "$BASE/sounds/$f" -o "$DIR/sounds/$f"; done
for f in ${MUSIC_NAMES.join(" ")}; do curl -fsSL "$BASE/music/$f" -o "$DIR/music/$f"; done
if ! "$PY" -c "import sounddevice, numpy, scipy, pynput" 2>/dev/null; then
  echo "Installing Python parts (sounddevice, pynput, numpy, scipy)..."
  "$PY" -m pip install --user sounddevice pynput numpy scipy || "$PY" -m pip install --user --break-system-packages sounddevice pynput numpy scipy
fi
cat > "$DIR/uninstall.sh" <<'EOF'
#!/usr/bin/env bash
launchctl unload "$HOME/Library/LaunchAgents/com.truehapticx.helper.plist" 2>/dev/null || true
pkill -f truehapticx/trigger.py 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.truehapticx.helper.plist"
rm -rf "$HOME/.truehapticx"
echo "trueHapticX helper removed."
EOF
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.truehapticx.helper</string>
<key>ProgramArguments</key><array><string>$PY</string><string>$DIR/trigger.py</string></array>
<key>WorkingDirectory</key><string>$DIR</string>
<key>RunAtLoad</key><true/><key>KeepAlive</key><false/>
</dict></plist>
EOF
launchctl unload "$PLIST" 2>/dev/null || true
pkill -f truehapticx/trigger.py 2>/dev/null || true
if [ -z "$TRUEHAPTICX_NO_START" ]; then
  launchctl load "$PLIST"
  echo "Started. If you hear nothing: System Settings > Privacy & Security > Input Monitoring (and Accessibility) > allow Python / Terminal, then run this installer again."
fi
echo "Done. It starts at every login. Remove with: bash $DIR/uninstall.sh"
`;
}
function buildInstallerWin() {
  const base = /^https?:/.test(location.protocol) ? location.origin : SITE_URL;   // inside the Firefox extension the helper files come from the website
  return `# trueHapticX permanent helper installer (Windows PowerShell). Plain text: read it before running.
$ErrorActionPreference = "Stop"
$Base = "${base}"
$Dir = Join-Path $env:LOCALAPPDATA "truehapticx"
Write-Host "Installing trueHapticX helper into $Dir"
New-Item -ItemType Directory -Force -Path "$Dir/sounds", "$Dir/music" | Out-Null
foreach ($f in "${FILES.join('","')}") { Invoke-WebRequest "$Base/desktop/$f" -OutFile "$Dir/$f" }
foreach ($f in "${WAV_NAMES.join('","')}") { Invoke-WebRequest "$Base/sounds/$f" -OutFile "$Dir/sounds/$f" }
foreach ($f in "${MUSIC_NAMES.join('","')}") { Invoke-WebRequest "$Base/music/$f" -OutFile "$Dir/music/$f" }
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { Write-Host "Python not found. Install it from https://www.python.org/downloads/ (tick 'Add python.exe to PATH'), then run this again."; exit 1 }
$python = $py.Source
& $python -c "import sounddevice, numpy, scipy, pynput" 2>$null
if ($LASTEXITCODE -ne 0) { Write-Host "Installing Python parts..."; & $python -m pip install --user sounddevice pynput numpy scipy }
$pyw = Join-Path (Split-Path $python) "pythonw.exe"
if (-not (Test-Path $pyw)) { $pyw = $python }
$startup = Join-Path $env:APPDATA "Microsoft/Windows/Start Menu/Programs/Startup/truehapticx.vbs"
$vbs = 'CreateObject("Wscript.Shell").Run """' + $pyw + '"" ""' + "$Dir/trigger.py" + '""", 0, False'
Set-Content -Path $startup -Value $vbs
$un = 'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*truehapticx*trigger.py*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }' + "; Remove-Item -Force '$startup' -ErrorAction SilentlyContinue; Remove-Item -Recurse -Force '$Dir' -ErrorAction SilentlyContinue; Write-Host 'trueHapticX helper removed.'"
Set-Content -Path "$Dir/uninstall.ps1" -Value $un
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*truehapticx*trigger.py*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
if (-not $env:TRUEHAPTICX_NO_START) {
  Start-Process $pyw -ArgumentList ('"' + "$Dir/trigger.py" + '"') -WorkingDirectory $Dir -WindowStyle Hidden
  Write-Host "Running now. Press any key in any app."
}
Write-Host "Done. It starts at every login. Remove with: powershell -ExecutionPolicy Bypass -File $Dir/uninstall.ps1"
`;
}
function detectOS() {
  const u = navigator.userAgent, p = navigator.platform || "";
  if (/Android/i.test(u)) return "phone";
  if (/iPhone|iPad|iPod/i.test(u) || (p === "MacIntel" && navigator.maxTouchPoints > 1)) return "phone";
  if (/Win/i.test(p)) return "windows"; if (/Mac/i.test(p)) return "mac"; return "linux";
}
const OS_INFO = {
  linux:   { name: "Linux",   file: "truehapticx-install.sh",     build: buildInstaller,
    steps: ["Press <b>DOWNLOAD INSTALLER</b>.", "Open a terminal and run: <code>bash ~/Downloads/truehapticx-install.sh</code>", "Remove it later: <code>bash ~/.local/share/truehapticx/uninstall.sh</code>"] },
  mac:     { name: "macOS",   file: "truehapticx-install-mac.sh", build: buildInstallerMac,
    steps: ["Get Python 3 if you do not have it: <code>python.org/downloads</code> (or run <code>xcode-select --install</code> in Terminal).", "Press <b>DOWNLOAD INSTALLER</b>, then in Terminal run: <code>bash ~/Downloads/truehapticx-install-mac.sh</code>", "When macOS asks, allow Python or Terminal under <b>System Settings &gt; Privacy &amp; Security &gt; Input Monitoring</b> (and Accessibility), then run the installer once more.", "Remove it later: <code>bash ~/.truehapticx/uninstall.sh</code>"] },
  windows: { name: "Windows", file: "truehapticx-install.ps1",    build: buildInstallerWin,
    steps: ["Get Python 3 if you do not have it: <code>python.org/downloads</code> and tick <b>Add python.exe to PATH</b>.", "Press <b>DOWNLOAD INSTALLER</b>, then open <b>PowerShell</b> and run: <code>powershell -ExecutionPolicy Bypass -File $HOME\\Downloads\\truehapticx-install.ps1</code>", "Remove it later: <code>powershell -ExecutionPolicy Bypass -File $env:LOCALAPPDATA\\truehapticx\\uninstall.ps1</code>"] },
  phone:   { name: "Phone / tablet", file: null, build: null,
    steps: ["Phones and tablets do not let any app or website hear the keyboard outside itself, so the permanent helper cannot exist there.", "<b>iPhone / iPad:</b> open this site in Safari &gt; Share &gt; <b>Add to Home Screen</b>.", "<b>Android:</b> open it in Chrome &gt; menu (three dots) &gt; <b>Add to Home screen</b> / Install app.", "Tap the on-screen keys (landscape works best). Sound plays while the site is open."] }
};
let permOS = detectOS();
function showOS(os) {
  permOS = os; const info = OS_INFO[os];
  document.getElementById("permOs").textContent = "Instructions for: " + info.name;
  setHTML(document.getElementById("permSteps"), "<ol>" + info.steps.map((s) => "<li>" + s + "</li>").join("") + "</ol>");
  const go = document.getElementById("permGo"); go.disabled = !info.build; go.style.opacity = info.build ? 1 : 0.4;
  document.querySelectorAll(".os-tab").forEach((b) => b.classList.toggle("active", b.dataset.os === os));
}

const permModal = $("permModal");
$("permBtn").addEventListener("click", () => { showOS(detectOS()); permModal.hidden = false; });
document.querySelectorAll(".os-tab").forEach((b) => b.addEventListener("click", () => showOS(b.dataset.os)));
$("permClose").addEventListener("click", () => (permModal.hidden = true));
$("permGo").addEventListener("click", () => {
  const info = OS_INFO[permOS]; if (!info.build) return;
  const url = URL.createObjectURL(new Blob([info.build()], { type: "text/plain" }));
  const a = document.createElement("a"); a.href = url; a.download = info.file; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});
$("stopBtn").addEventListener("click", async () => {
  const title = $("stopTitle"), msg = $("stopMsg"), ctl = CONFIG.helper.controlUrl;
  $("stopModal").hidden = false; title.textContent = "STOPPING..."; msg.textContent = "Sending the stop signal to the helper on your PC.";
  try { await fetch(ctl + "/stop", { mode: "no-cors" }); } catch (e) {}
  await new Promise((r) => setTimeout(r, 700));
  let alive = false; try { alive = (await fetch(ctl + "/ping", { signal: AbortSignal.timeout(1500) })).ok; } catch (e) {}
  if (alive) { title.textContent = "COULD NOT STOP"; msg.textContent = "The helper is still answering. Use the command below."; }
  else { title.textContent = "STOPPED"; msg.textContent = "The helper is not responding any more, and it is removed from startup. If no helper was ever installed, there was nothing to stop."; }
});
$("stopClose").addEventListener("click", () => ($("stopModal").hidden = true));

/* ============================== BOOT ===================================== */
buildKeyMap();
renderKeyboard();
resetTest();
loadWavs();
loadInstrumentPack();
discoverGifs();
