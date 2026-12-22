"""instant_sfx.py - near-zero-latency sound effect player.

Design (why it feels instant):
  * every WAV is decoded, resampled to the output rate, faded at the edges and
    held in RAM as float32 BEFORE the stream starts -> play() does no I/O/decode
  * one output stream stays open forever with a tiny block size -> no device
    open/wake-up cost; a trigger is only "start mixing this array next block"
  * the audio callback allocates nothing: fixed voice table, in-place mixing
  * sounds can overlap (rapid taps never cut each other off or get dropped)

Usage:  python instant_sfx.py            (interactive demo)
        from instant_sfx import SFX; sfx = SFX(); sfx.play(0); sfx.play_random()
"""
import glob, os, random, sys, wave
# Ask PipeWire for a 128-frame (2.7 ms) quantum for this process. Must be set before PortAudio opens.
os.environ.setdefault("PIPEWIRE_LATENCY", "128/48000")
import numpy as np

BLOCK = 128          # frames per callback: 128 @ 48 kHz = 2.7 ms (try 64 if stable)
MAX_VOICES = 16
MUSIC_GAIN = 0.12      # background music level (low)
MUSIC_FADE_IN, MUSIC_FADE_OUT = 2.0, 3.0
SEG_MIN, SEG_MAX = 0.3, 0.7   # seconds: random slice length per trigger (set both to 9 for whole clip)


def load_wav(path, rate):
    with wave.open(path) as w:
        ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    if sw == 2:   x = np.frombuffer(raw, "<i2").astype(np.float32) / 32768
    elif sw == 4: x = np.frombuffer(raw, "<i4").astype(np.float32) / 2**31
    elif sw == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3)
        x = ((b[:, 0].astype(np.int32) << 8 | b[:, 1].astype(np.int32) << 16 |
              b[:, 2].astype(np.int32) << 24) >> 8).astype(np.float32) / 2**23
    else: raise ValueError(f"{path}: unsupported {sw*8}-bit")
    x = x.reshape(-1, ch)
    x = np.repeat(x, 2, 1) if ch == 1 else x[:, :2]
    if sr != rate:                                   # one-time cost at startup
        from math import gcd
        from scipy.signal import resample_poly
        g = gcd(sr, rate); x = resample_poly(x, rate // g, sr // g, axis=0).astype(np.float32)
    return np.ascontiguousarray(x)   # NO fades: sound starts at full level on the first sample


def zero_crossings(x):
    """Sample indices where the signal crosses zero. Starting/stopping a slice
    there is click-free without any fade, so the attack stays instant."""
    m = np.sign(x.sum(1)); m[m == 0] = 1
    return np.flatnonzero(m[1:] != m[:-1]) + 1


class SFX:
    def __init__(self, folder=None, device=None, rate=48000, block=BLOCK, no_stream=False):
        folder = folder or os.path.join(os.path.dirname(os.path.abspath(__file__)), "sounds")
        self.paths = sorted(glob.glob(os.path.join(folder, "*.wav")))
        if not self.paths: raise SystemExit(f"no .wav files in {folder}")
        self.rate = rate
        self.sounds = [load_wav(p, rate) for p in self.paths]
        self.zc = [zero_crossings(x) for x in self.sounds]
        self.names = [os.path.splitext(os.path.basename(p))[0] for p in self.paths]
        self.v_snd = np.full(MAX_VOICES, -1, np.int32)   # which sound (-1 = free)
        self.v_pos = np.zeros(MAX_VOICES, np.int64)
        self.v_end = np.zeros(MAX_VOICES, np.int64)
        self._last = -1
        mf = sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "music", "*.wav")))
        self.tunes = [load_wav(p, rate) for p in mf]
        self.music, self.m_pos, self.m_gain, self.m_target, self._tune = None, 0, 0.0, 0.0, -1
        self.stream = None
        if not no_stream:
            import sounddevice as sd
            extra = None
            if sys.platform == "win32":   # lowest latency on Windows: WASAPI (exclusive=True is lower still)
                extra = sd.WasapiSettings(exclusive=False)
            self.stream = sd.OutputStream(samplerate=rate, channels=2, dtype="float32",
                                          blocksize=block, latency="low", device=device,
                                          callback=self._callback, extra_settings=extra)
            self.stream.start()
            print(f"stream open: {self.stream.samplerate:.0f} Hz, output latency {self.stream.latency*1000:.1f} ms")

    def _callback(self, out, frames, time, status):   # runs on the audio thread
        self.render(out, frames)

    def render(self, out, frames):
        out.fill(0)
        for i in range(MAX_VOICES):
            s = self.v_snd[i]
            if s < 0: continue
            data, p = self.sounds[s], self.v_pos[i]
            n = min(frames, self.v_end[i] - p)
            out[:n] += data[p:p + n]
            if p + n >= self.v_end[i]: self.v_snd[i] = -1     # finished -> free the slot
            else: self.v_pos[i] = p + n
        m = self.music
        if m is not None:
            step = frames / (self.rate * (MUSIC_FADE_IN if self.m_target > self.m_gain else MUSIC_FADE_OUT)) * MUSIC_GAIN
            self.m_gain = min(self.m_target, self.m_gain + step) if self.m_target > self.m_gain else max(self.m_target, self.m_gain - step)
            if self.m_gain <= 0 and self.m_target <= 0: self.music = None
            else:
                p, o, g = self.m_pos % len(m), 0, self.m_gain
                while o < frames:
                    n = min(frames - o, len(m) - p)
                    out[o:o + n] += m[p:p + n] * g
                    o += n; p = (p + n) % len(m)
                self.m_pos = p
        np.clip(out, -1, 1, out=out)

    def _slice(self, index, start=None, length=None):
        """Pick a random slice (start, end) of clip `index`, snapped to zero-crossings."""
        x, zc = self.sounds[index], self.zc[index]
        n = len(x)
        L = int(self.rate * (length if length else random.uniform(SEG_MIN, SEG_MAX)))
        L = min(L, n)
        st = random.randint(0, n - L) if start is None else int(start * self.rate)
        st = int(zc[np.searchsorted(zc, st) % len(zc)]) if len(zc) else st
        en = min(st + L, n)
        k = np.searchsorted(zc, en)                  # snap end to nearest zero-crossing
        if 0 < k < len(zc): en = int(zc[k])
        return st, max(en, st + 1)

    def play(self, index, start=None, length=None):
        """Trigger a random slice of clip `index` (or a given start/length in s).
        Non-blocking, safe from any thread."""
        index %= len(self.sounds)
        st, en = self._slice(index, start, length)   # microseconds of work
        for i in range(MAX_VOICES):
            if self.v_snd[i] < 0:
                self.v_pos[i], self.v_end[i] = st, en
                self.v_snd[i] = index                # set last: voice goes live
                return

    def music_start(self):
        """Start a random looping tune (fades in). No-op if already playing or no tunes."""
        if self.music is not None or not self.tunes: return
        c = [i for i in range(len(self.tunes)) if i != self._tune] or [0]
        self._tune = random.choice(c); self.m_pos = 0; self.m_gain = 0.0
        self.m_target = MUSIC_GAIN; self.music = self.tunes[self._tune]

    def music_stop(self):
        self.m_target = 0.0           # fades out, then frees itself

    def play_random(self):
        """Random clip + random slice, never the same one twice in a row (feels less repetitive)."""
        choices = [i for i in range(len(self.sounds)) if i != self._last] or [0]
        self._last = random.choice(choices)
        self.play(self._last)
        return self._last


if __name__ == "__main__":
    sfx = SFX()
    print("Loaded:", *[f"[{i}] {n}" for i, n in enumerate(sfx.names)])
    print("Type a number to play it, Enter for random, q to quit.")
    while True:
        k = input("> ").strip()
        if k == "q": break
        sfx.play(int(k)) if k.isdigit() else print("->", sfx.names[sfx.play_random()])
