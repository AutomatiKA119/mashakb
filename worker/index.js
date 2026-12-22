// Only /api/* reaches this code; everything else is served from the static files.
// Secrets: SUNO_API_KEY (from sunoapi.org) and SUNO_PASSCODE (your own, so strangers cannot spend your credits).
const MAX_BYTES = 20 * 1024 * 1024;           // 8 minutes of 192 kbps MP3 is about 11.5 MB
const FAILED = ["CREATE_TASK_FAILED", "GENERATE_AUDIO_FAILED", "SENSITIVE_WORD_ERROR"];
const json = (data, status = 200) => Response.json(data, { status });

async function call(url, key, init = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: "Bearer " + key, ...(init.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || (body.code && body.code !== 200)) throw new Error("sunoapi.org: " + (body.msg || res.status));
  return body.data || {};
}
async function allowed(request, env) {
  const hash = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = (await Promise.all([hash(request.headers.get("X-Passcode") || ""), hash(env.SUNO_PASSCODE)])).map((x) => new Uint8Array(x));
  return a.every((v, i) => v === b[i]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/suno/callback") return json({ ok: true });   // required by the API; we poll instead
    if (!url.pathname.startsWith("/api/suno/")) return json({ error: "Not found" }, 404);
    if (!env.SUNO_API_KEY || !env.SUNO_PASSCODE) return json({ error: "Suno is not set up: add the SUNO_API_KEY and SUNO_PASSCODE secrets" }, 503);
    if (!(await allowed(request, env))) return json({ error: "Wrong passcode" }, 401);
    const api = env.SUNO_API_BASE || "https://api.sunoapi.org";
    const files = env.SUNO_FILE_BASE || "https://sunoapiorg.redpandaai.co";
    try {
      if (url.pathname === "/api/suno/cover" && request.method === "POST") {
        if (Number(request.headers.get("Content-Length")) > MAX_BYTES) return json({ error: "Recording is too large" }, 413);
        const form = await request.formData(), file = form.get("file");
        if (!file || typeof file === "string" || file.size > MAX_BYTES) return json({ error: "Missing or oversized audio file" }, 400);
        const up = new FormData();
        up.set("file", file, file.name); up.set("uploadPath", "soundboard"); up.set("fileName", file.name);
        const stored = await call(files + "/api/file-stream-upload", env.SUNO_API_KEY, { method: "POST", body: up });
        const body = {
          uploadUrl: stored.downloadUrl || stored.fileUrl,
          model: env.SUNO_MODEL || "V6",
          callBackUrl: url.origin + "/api/suno/callback",
          instrumental: form.get("instrumental") === "true",
        };
        for (const k of ["style", "title"]) if (form.get(k)) body[k] = form.get(k);
        const task = await call(api + "/api/v1/generate/upload-cover", env.SUNO_API_KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        return json({ taskId: task.taskId });
      }
      if (url.pathname === "/api/suno/status") {
        const d = await call(api + "/api/v1/generate/record-info?taskId=" + encodeURIComponent(url.searchParams.get("taskId") || ""), env.SUNO_API_KEY);
        const songs = ((d.response && d.response.sunoData) || []).map((s) => ({ title: s.title, url: s.audio_url || s.audioUrl || s.stream_audio_url || s.streamAudioUrl })).filter((s) => s.url);
        return json({ status: d.status, done: d.status === "SUCCESS", failed: FAILED.includes(d.status) ? d.errorMessage || d.status : null, songs });
      }
      return json({ error: "Not found" }, 404);
    } catch (e) {
      return json({ error: e.message }, 502);
    }
  },
};
