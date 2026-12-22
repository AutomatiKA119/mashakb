/* Record the soundboard, export WAV / MP3 / MIDI / video, and share it.
   Loaded after app.js and uses its globals (audio, master, ctx, PACK, wavBufs, playSlice, playInstrument).
   Notes are only collected while recording, and nothing leaves the browser until you press an upload button. */
"use strict";
(() => {
  const MAX_SEC = 8 * 60;                       // Suno's upload limit
  const CFG = window.RECORD_CONFIG || {};
  const el = (html) => new DOMParser().parseFromString(html, "text/html").body.firstElementChild;
  let rec = null, take = null, workletReady = null;

  /* ---------------------------- note capture (MIDI + video) ---------------- */
  const GM = { bell: 14, boing: 96, horn: 60, kazoo: 68, marimba: 12, ocarina: 79, pluck: 45, squeak: 80, whistle: 78, woodblock: 115, xylophone: 13 };
  const DRUMS = { bongo: 60, cowbell: 56, triangle: 81 };          // General MIDI percussion channel
  const hzToMidi = (f) => Math.max(0, Math.min(127, Math.round(69 + 12 * Math.log2(f / 440))));
  function pitchOf(buf, at, len) {              // rough autocorrelation pitch of a voice slice
    const sr = buf.sampleRate, d = buf.getChannelData(0), n = 2048;
    const from = Math.max(0, Math.floor((at + len / 2) * sr) - n);
    let best = 0, lag = 0;
    for (let k = Math.floor(sr / 1200); k <= Math.floor(sr / 90); k++) {
      let s = 0, e = 1e-9;
      for (let i = 0; i < n; i++) { const a = d[from + i] || 0, b = d[from + i + k] || 0; s += a * b; e += b * b; }
      const score = s / Math.sqrt(e);
      if (score > best) { best = score; lag = k; }
    }
    return lag ? hzToMidi(sr / lag) : 60;
  }
  function addNote(family, note, len) {
    if (rec) rec.notes.push({ t: ctx.currentTime - rec.t0, len, note, family });
  }
  const slice = window.playSlice, inst = window.playInstrument;
  window.playSlice = (...args) => {
    const info = slice(...args);
    if (rec && info) {
      const a = PACK && Object.values(PACK.anchors || {}).find((x) => x.wav === info.wavIdx + 1 && Math.abs(x.start - info.at) < 0.02);
      addNote("voice", a ? hzToMidi(a.f0) : pitchOf(wavBufs[info.wavIdx], info.at, info.len), info.len);
    }
    return info;
  };
  window.playInstrument = (entry) => {
    const id = inst(entry);
    if (rec && id) { const [family, n] = id.split("_"); addNote(family, DRUMS[family] ?? Number(n), 0.4); }
    return id;
  };

  /* ---------------------------- encoders ----------------------------------- */
  const toInt16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const s = Math.max(-1, Math.min(1, f[i])); o[i] = s < 0 ? s * 32768 : s * 32767; } return o; };
  function wavBlob(l, r, sr) {
    const v = new DataView(new ArrayBuffer(44 + l.length * 4));
    const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); v.setUint32(4, 36 + l.length * 4, true); str(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, l.length * 4, true);
    for (let i = 0; i < l.length; i++) { v.setInt16(44 + i * 4, l[i], true); v.setInt16(46 + i * 4, r[i], true); }
    return new Blob([v], { type: "audio/wav" });
  }
  let lameLoading = null;
  const loadScript = (src) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("could not load " + src)); }; document.head.appendChild(s); });
  async function mp3Blob(l, r, sr) {
    await (lameLoading = lameLoading || loadScript("./vendor/lame.js"));
    const enc = new lamejs.Mp3Encoder(2, sr, 192), out = [];
    for (let i = 0; i < l.length; i += 1152) {
      const b = enc.encodeBuffer(l.subarray(i, i + 1152), r.subarray(i, i + 1152)); if (b.length) out.push(b);
      if (i % (1152 * 200) === 0) await new Promise((res) => setTimeout(res));   // keep the page responsive
    }
    out.push(enc.flush());
    return new Blob(out, { type: "audio/mpeg" });
  }
  function midiBlob(notes) {
    const TPS = 960;                            // 480 ticks per quarter at 120 BPM
    const ev = [{ t: 0, d: [0xff, 0x51, 3, 0x07, 0xa1, 0x20] }], chan = { voice: 0 };
    let next = 1;
    ev.push({ t: 0, d: [0xc0, 54] });           // voice slices: "synth voice"
    for (const n of notes) {
      let c = n.family in DRUMS ? 9 : chan[n.family];
      if (c === undefined) { if (next === 9) next++; c = chan[n.family] = Math.min(15, next++); ev.push({ t: 0, d: [0xc0 | c, GM[n.family] ?? 0] }); }
      const on = Math.round(n.t * TPS), off = on + Math.max(1, Math.round(n.len * TPS));
      ev.push({ t: on, d: [0x90 | c, n.note, 96] }, { t: off, d: [0x80 | c, n.note, 0], off: 1 });
    }
    ev.sort((a, b) => a.t - b.t || (b.off || 0) - (a.off || 0));
    const vlq = (x) => { const o = [x & 127]; while ((x >>= 7)) o.unshift((x & 127) | 128); return o; };
    const body = []; let last = 0;
    for (const e of ev) { body.push(...vlq(e.t - last), ...e.d); last = e.t; }
    body.push(0, 0xff, 0x2f, 0);
    const u32 = (x) => [x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255];
    return new Blob([new Uint8Array([77, 84, 104, 100, ...u32(6), 0, 0, 0, 1, 0x01, 0xe0, 77, 84, 114, 107, ...u32(body.length), ...body])], { type: "audio/midi" });
  }

  /* ---------------------------- video for YouTube --------------------------- */
  function startVideo() {
    if (!window.MediaRecorder) return null;
    const cv = document.createElement("canvas"); cv.width = 1280; cv.height = 720;
    if (!cv.captureStream) return null;
    const g = cv.getContext("2d"), an = ctx.createAnalyser(), dest = ctx.createMediaStreamDestination();
    an.fftSize = 2048; master.connect(an); master.connect(dest);
    const wave = new Uint8Array(an.fftSize);
    const draw = () => {
      g.fillStyle = "#000"; g.fillRect(0, 0, 1280, 720);
      const now = ctx.currentTime - rec.t0;
      for (const n of rec.notes) {              // each note scrolls from right to left, height = pitch
        const x = 1280 - (now - n.t) * 220; if (x < -200) continue;
        g.fillStyle = "hsl(" + ((n.note * 17) % 360) + " 100% 60%)";
        g.fillRect(x, 640 - (n.note - 36) * 7.5, Math.max(8, n.len * 220), 10);
      }
      an.getByteTimeDomainData(wave); g.strokeStyle = "#39ff14"; g.lineWidth = 3; g.beginPath();
      for (let i = 0; i < 1280; i++) g.lineTo(i, 660 + (wave[Math.floor(i * wave.length / 1280)] - 128) * 0.5);
      g.stroke();
      g.fillStyle = "#fff"; g.font = "900 34px Courier New, monospace"; g.fillText("trueHapticX", 40, 60);
    };
    draw();
    const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const type = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined), parts = [];
    mr.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const timer = setInterval(draw, 33); mr.start(1000);
    return () => new Promise((res) => {
      clearInterval(timer);
      mr.onstop = () => { master.disconnect(an); master.disconnect(dest); stream.getTracks().forEach((t) => t.stop()); res(new Blob(parts, { type: mr.mimeType.split(";")[0] })); };
      mr.stop();
    });
  }

  /* ---------------------------- record / stop ------------------------------ */
  const btn = el('<button id="recBtn" class="tab-btn" type="button">● RECORD</button>');
  document.querySelector(".hud-controls").appendChild(btn);
  const reopen = el('<button class="tab-btn" type="button" hidden>LAST TAKE</button>');
  btn.after(reopen);
  let busy = false;
  btn.addEventListener("click", async () => {
    if (busy) return; busy = true;
    try { if (rec) await stop(); else await start(); }
    catch (e) { setStatus("RECORDING FAILED: " + e.message); rec = null; btn.textContent = "● RECORD"; btn.classList.remove("recording"); }
    busy = false;
  });
  async function start() {
    audio(); await ctx.resume();
    await (workletReady = workletReady || ctx.audioWorklet.addModule("./recorder-worklet.js"));
    const node = new AudioWorkletNode(ctx, "thx-tap", { channelCount: 2, channelCountMode: "explicit" });
    const r = { node, left: [], right: [], notes: [], t0: ctx.currentTime };
    node.port.onmessage = (e) => { r.left.push(toInt16(e.data[0])); r.right.push(toInt16(e.data[1])); };
    master.connect(node); node.connect(ctx.destination);
    rec = r; r.stopVideo = startVideo();
    r.timer = setInterval(() => {
      const s = Math.floor(ctx.currentTime - r.t0);
      btn.textContent = "■ STOP " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      if (s >= MAX_SEC && !busy) btn.click();
    }, 200);
    btn.textContent = "■ STOP 0:00"; btn.classList.add("recording"); reopen.hidden = true;
  }
  const join = (parts) => { const o = new Int16Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
  async function stop() {
    const r = rec; clearInterval(r.timer); btn.textContent = "SAVING..."; btn.classList.remove("recording");
    const video = r.stopVideo ? await r.stopVideo() : null;
    rec = null; master.disconnect(r.node); r.node.disconnect(); r.node.port.onmessage = null;
    const l = join(r.left), rr = join(r.right), sr = ctx.sampleRate;
    take = { name: "truehapticx-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-"), files: {} };
    take.files.wav = wavBlob(l, rr, sr);
    try { take.files.mp3 = await mp3Blob(l, rr, sr); } catch (e) { lameLoading = null; setStatus("MP3 FAILED: " + e.message); }
    if (r.notes.length) take.files.midi = midiBlob(r.notes);
    if (video) take.files.video = video;
    btn.textContent = "● RECORD"; reopen.hidden = false; openPanel();
  }

  /* ---------------------------- panel -------------------------------------- */
  const modal = el(`<div class="modal" hidden><div class="modal-card rec-card">
    <h2>YOUR RECORDING</h2>
    <audio controls></audio>
    <div class="rec-row" data-downloads></div>
    <h3>Google Drive</h3>
    <div class="rec-row"><button class="tab-btn" data-do="drive">SAVE TO DRIVE</button></div>
    <h3>YouTube</h3>
    <input data-f="ytTitle" maxlength="100" placeholder="Video title">
    <div class="rec-row">
      <select data-f="ytPrivacy" aria-label="Visibility"><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select>
      <select data-f="ytKids" aria-label="Audience"><option value="">Made for kids?</option><option value="no">No, not made for kids</option><option value="yes">Yes, made for kids</option></select>
      <button class="tab-btn" data-do="youtube">UPLOAD TO YOUTUBE</button>
    </div>
    <h3>Suno cover</h3>
    <input data-f="style" maxlength="1000" placeholder="Style, e.g. lo-fi hip hop, dreamy">
    <input data-f="title" maxlength="80" placeholder="Song title">
    <input data-f="pass" type="password" placeholder="Site passcode" autocomplete="off">
    <label><input data-f="instrumental" type="checkbox" checked> Instrumental</label>
    <div class="rec-row"><button class="tab-btn" data-do="suno">SEND TO SUNO</button></div>
    <p class="small">Sends the MP3 to sunoapi.org (a third-party service) and uses its credits.</p>
    <p class="rec-status" role="status"></p><div data-songs></div>
    <div class="actions"><button class="tab-btn" data-do="close">CLOSE</button></div>
  </div></div>`);
  document.body.appendChild(modal);
  ["keydown", "keyup"].forEach((t) => modal.addEventListener(t, (e) => e.stopPropagation()));   // typing here must not play keys
  const q = (s) => modal.querySelector(s), f = (n) => q('[data-f="' + n + '"]');
  const status = (msg, link) => { const p = q(".rec-status"); p.textContent = msg; if (link) { const a = el('<a target="_blank" rel="noopener">Open</a>'); a.href = link; p.append(" ", a); } };
  const ext = (k, b) => (k === "midi" ? "mid" : k === "video" ? (b.type.includes("mp4") ? "mp4" : "webm") : k);
  let urls = [];
  function openPanel() {
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
    const url = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
    q("audio").src = url(take.files.mp3 || take.files.wav);
    q("[data-downloads]").replaceChildren(...Object.entries(take.files).map(([k, b]) => {
      const a = el('<a class="tab-btn"></a>'); a.textContent = "DOWNLOAD " + k.toUpperCase(); a.href = url(b); a.download = take.name + "." + ext(k, b); return a;
    }));
    f("ytTitle").value = take.name; q("[data-songs]").replaceChildren(); status("");
    modal.hidden = false;
    if (CFG.googleClientId) loadGoogle().catch(() => {});
  }
  reopen.addEventListener("click", openPanel);

  /* ---------------------------- Google (Drive + YouTube) -------------------- */
  let gis = null;
  const loadGoogle = () => gis || (gis = loadScript("https://accounts.google.com/gsi/client").catch((e) => { gis = null; throw e; }));
  const tokens = {};
  async function token(scope) {
    if (!CFG.googleClientId) throw new Error("Google is not set up yet: add your client ID to record-config.js");
    const t = tokens[scope]; if (t && Date.now() < t.until) return t.value;
    await loadGoogle();
    return new Promise((ok, no) => {
      google.accounts.oauth2.initTokenClient({
        client_id: CFG.googleClientId, scope,
        callback: (r) => { if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, scope)) return no(new Error("Google permission was not granted")); tokens[scope] = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 }; ok(r.access_token); },
        error_callback: (e) => no(new Error(e.type === "popup_failed_to_open" ? "Pop-up blocked: press the button again" : "Google sign-in was closed")),
      }).requestAccessToken();
    });
  }
  async function resumableUpload(url, auth, meta, blob) {
    const init = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + auth, "Content-Type": "application/json", "X-Upload-Content-Type": blob.type }, body: JSON.stringify(meta) });
    if (!init.ok) throw new Error("Google said " + init.status + ": " + (await init.text()).slice(0, 200));
    const res = await fetch(init.headers.get("Location"), { method: "PUT", body: blob });
    if (!res.ok) throw new Error("Upload failed with " + res.status);
    return res.json();
  }
  async function drive() {
    const auth = await token("https://www.googleapis.com/auth/drive.file");
    const files = Object.entries(take.files); let done = 0;
    for (const [k, b] of files) {
      status("Saving to Drive " + ++done + "/" + files.length + "...");
      await resumableUpload("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable", auth, { name: take.name + "." + ext(k, b) }, b);
    }
    status("Saved " + done + " files to your Drive.", "https://drive.google.com/drive/recent");
  }
  async function youtube() {
    if (!take.files.video) throw new Error("This browser could not record video");
    const title = f("ytTitle").value.trim(), kids = f("ytKids").value;
    if (!title) throw new Error("Add a video title");
    if (!kids) throw new Error("Choose whether the video is made for kids");
    const auth = await token("https://www.googleapis.com/auth/youtube.upload");
    status("Uploading to YouTube...");
    const v = await resumableUpload("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", auth,
      { snippet: { title, categoryId: "10" }, status: { privacyStatus: f("ytPrivacy").value, selfDeclaredMadeForKids: kids === "yes" } }, take.files.video);
    status("Uploaded (YouTube may still be processing it).", "https://youtu.be/" + v.id);
  }

  /* ---------------------------- Suno (through our Worker) ------------------- */
  async function api(path, opts) {
    const res = await fetch(path, opts), data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Server said " + res.status);
    return data;
  }
  async function suno() {
    const t = take, style = f("style").value.trim(), title = f("title").value.trim(), pass = f("pass").value;
    if (!t.files.mp3) throw new Error("No MP3 to send");
    if (!pass) throw new Error("Enter the site passcode");
    const form = new FormData();
    form.set("file", t.files.mp3, t.name + ".mp3"); form.set("style", style); form.set("title", title);
    form.set("instrumental", String(f("instrumental").checked));
    status("Sending to Suno...");
    const headers = { "X-Passcode": pass };
    const { taskId } = await api("/api/suno/cover", { method: "POST", headers, body: form });
    let misses = 0;
    for (let i = 0; i < 120 && take === t; i++) {                 // up to 10 minutes
      await new Promise((r) => setTimeout(r, 5000));
      let s;
      try { s = await api("/api/suno/status?taskId=" + encodeURIComponent(taskId), { headers }); misses = 0; }
      catch (e) { if (++misses >= 5) throw new Error(e.message + " (task " + taskId + ")"); continue; }
      if (s.failed) throw new Error("Suno failed: " + s.failed);
      showSongs(s.songs);
      if (s.done) return status("Your Suno tracks are ready.");
      status("Suno is working (" + s.status + ")...");
    }
    if (take === t) status("Still working. Check sunoapi.org for task " + taskId);
  }
  function showSongs(songs) {
    q("[data-songs]").replaceChildren(...songs.map((s) => {
      const d = el('<div><p></p><audio controls preload="none"></audio></div>');
      d.firstElementChild.textContent = s.title || "Suno track"; d.lastElementChild.src = s.url; return d;
    }));
  }

  const actions = { drive, youtube, suno };
  modal.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-do]"); if (!b) return;
    if (b.dataset.do === "close") { modal.hidden = true; q("audio").pause(); return; }
    b.disabled = true;
    try { await actions[b.dataset.do](); } catch (err) { status(err.message); }
    b.disabled = false;
  });
})();
