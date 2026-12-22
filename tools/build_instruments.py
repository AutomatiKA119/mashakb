#!/usr/bin/env python3
"""Instrument pack builder.
  python3 tools/build_instruments.py --generate   # (re)creates the 100 original CC0 instrument sounds, then builds
  python3 tools/build_instruments.py              # just rebuilds the map after you ADD / REMOVE files

Add your own sounds: drop .wav files in instruments/sounds/ named  <family>_<anything>.wav
(e.g. kazoo_funny1.wav). Families with an icon in instruments/icons/<family>.svg get that picture on
their keys; unknown families get the generic note icon.

What it does: measures pitch (f0) + brightness (spectral centroid) of every instrument sound AND of the
exact Masha slices on the fixed keys (W A S D / T H / E I O U, read from app.js), then assigns each fixed
key the instrument closest to its Masha slice (no instrument reused). Other keys inherit the instrument
family of the nearest fixed key on the keyboard, so neighbouring keys sound alike. Output:
instruments/manifest.json (loaded by the website). Needs only numpy."""
import glob, json, os, re, sys, wave
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SR = 22050
def P(*a): return os.path.join(ROOT, *a)

# ---------------- analysis ----------------
def read_wav(path):
    with wave.open(path) as w:
        ch, sr, n = w.getnchannels(), w.getframerate(), w.getnframes()
        x = np.frombuffer(w.readframes(n), "<i2").astype(np.float64) / 32768
    return (x.reshape(-1, ch).mean(1) if ch > 1 else x), sr

def analyse(x, sr):
    """-> (f0 Hz or None, spectral centroid Hz). Energy-weighted median pitch of clearly periodic frames."""
    fl = int(.04 * sr); hop = fl // 2; lo, hi = int(sr / 1500), int(sr / 70)
    f0s, ws = [], []
    for i in range(0, max(1, len(x) - fl), hop):
        fr = x[i:i + fl]; e = float(np.sum(fr * fr))
        if e < 1e-4 or len(fr) < fl: continue
        fr = fr - fr.mean(); sp = np.fft.rfft(fr, 2 * fl); ac = np.fft.irfft(sp * np.conj(sp))[:fl]
        if ac[0] <= 0: continue
        ac = ac / ac[0]; k = lo + int(np.argmax(ac[lo:hi]))
        if ac[k] > .35: f0s.append(sr / k); ws.append(e)
    f0 = None
    if f0s:
        o = np.argsort(f0s); c = np.cumsum(np.array(ws)[o]); f0 = float(np.array(f0s)[o][np.searchsorted(c, c[-1] / 2)])
    mag = np.abs(np.fft.rfft(x * np.hanning(len(x)))); fr_ = np.fft.rfftfreq(len(x), 1 / sr)
    cent = float((mag * fr_).sum() / max(mag.sum(), 1e-9))
    return f0, cent

def dist(a, b):
    d = .6 * abs(np.log2(max(a[1], 50) / max(b[1], 50)))
    if a[0] and b[0]: d += abs(np.log2(a[0] / b[0]))
    else: d += .8
    return d

# ---------------- keyboard geometry (same rows as the site) ----------------
ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]
POS = {f"Key{ch}": (i + .5 * r, r) for r, row in enumerate(ROWS) for i, ch in enumerate(row)}

def masha_anchors():
    js = open(P("app.js")).read()
    out = {}
    for m in re.finditer(r"(Key\w): \{ wavIdx: (\d), start: ([\d.]+), dur: ([\d.]+)", js):
        key, wi, st, du = m.group(1), int(m.group(2)), float(m.group(3)), float(m.group(4))
        x, sr = read_wav(P("sounds", f"{wi + 1}.wav")); a, b = int(st * sr), int((st + du) * sr)
        f0, cent = analyse(x[a:b], sr); out[key] = dict(wav=wi + 1, start=st, dur=du, f0=f0, cent=cent)
    return out

# ---------------- generation of the 100 original sounds ----------------
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def T(d): return np.arange(int(SR * d)) / SR
def env(t, a=.003): return np.minimum(1, t / a)
def taper(x, ms=12):
    n = int(SR * ms / 1000); x[-n:] *= np.linspace(1, 0, n); return x
def whistle(f, d): t = T(d); fr = f * (.85 + .35 * (1 - np.exp(-t * 9))) * (1 + .01 * np.sin(2*np.pi*6*t)); return taper(np.sin(2*np.pi*np.cumsum(fr)/SR) * env(t, .006) * (1 - .3*t/d))
def woodblock(f, d): t = T(d); return (np.sin(2*np.pi*f*t) + .5*np.sin(2*np.pi*2.35*f*t)) * np.exp(-t*38) * env(t, .0008)
def xylophone(f, d): t = T(d); return (np.sin(2*np.pi*f*t)*np.exp(-t*9) + .5*np.sin(2*np.pi*3*f*t)*np.exp(-t*22) + .25*np.sin(2*np.pi*6*f*t)*np.exp(-t*45))
def bell(f, d): t = T(d); return sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t*k) for a, r, k in [(1,1,5),(.6,2.76,7),(.4,5.4,10),(.25,8.9,14)])
def marimba(f, d): t = T(d); return np.sin(2*np.pi*f*t)*np.exp(-t*6) + .35*np.sin(2*np.pi*4*f*t)*np.exp(-t*18) + .1*np.sin(2*np.pi*10*f*t)*np.exp(-t*40)
def horn(f, d): t = T(d); fr = f * (.97 + .03 * (1 - np.exp(-t * 30))); ph = 2*np.pi*np.cumsum(fr)/SR; return taper(sum(np.sin(n*ph)/n for n in range(1, 9)) * env(t, .012) * (1 - .4*t/d))
def kazoo(f, d): t = T(d); fr = f * (1 + .012*np.sin(2*np.pi*6*t)); ph = 2*np.pi*np.cumsum(fr)/SR; s = np.sign(np.sin(ph))*.6 + sum(np.sin(n*ph)/n for n in range(1, 6))*.5; return taper(s * env(t, .008) * (1 - .3*t/d))
def squeak(f, d): t = T(d); fr = f * (1 + .6*(1 - np.exp(-t*18))); ph = 2*np.pi*np.cumsum(fr)/SR; return (np.sin(ph) + .4*np.sin(2*ph) + .2*np.sin(3*ph)) * np.exp(-t*7) * env(t, .002)
def bongo(f, d):
    t = T(d); fr = f * (1 + .6*np.exp(-t*60)); ph = 2*np.pi*np.cumsum(fr)/SR; rng = np.random.default_rng(int(f)); return np.sin(ph)*np.exp(-t*13) + .3*rng.standard_normal(len(t))*np.exp(-t*160)
def triangle(f, d): t = T(d); return sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t*k) for a, r, k in [(1,1,3),(.7,2.76,4),(.5,5.4,6),(.3,8.9,9)])
def cowbell(f, d): t = T(d); return (np.sign(np.sin(2*np.pi*f*t)) + np.sign(np.sin(2*np.pi*1.504*f*t))) * .5 * np.exp(-t*10) * env(t, .0006)
def pluck(f, d):
    n = int(SR/f); rng = np.random.default_rng(int(f*10)); buf = rng.uniform(-1, 1, n); out = np.zeros(int(SR*d))
    for i in range(len(out)): out[i] = buf[i % n]; buf[i % n] = .498 * (buf[i % n] + buf[(i + 1) % n])
    return out
def boing(f, d): t = T(d); fr = f * (1 + .6*np.exp(-t*5)*np.sin(2*np.pi*13*t)); return np.sin(2*np.pi*np.cumsum(fr)/SR) * np.exp(-t*5) * env(t, .002)
def ocarina(f, d): t = T(d); fr = f * (1 + .006*np.sin(2*np.pi*5.5*t)); ph = 2*np.pi*np.cumsum(fr)/SR; return taper((np.sin(ph) + .12*np.sin(2*ph)) * env(t, .008) * (1 - .35*t/d))
PACK = {  # family: (synth, duration s, midi notes)
 "whistle": (whistle, .45, [72,76,79,81,84,86,88,91]), "woodblock": (woodblock, .30, [60,64,67,70,72,76,79,83]),
 "xylophone": (xylophone, .45, [72,74,76,79,81,84,88,91]), "bell": (bell, .70, [72,76,79,84,88,91,93,96]),
 "marimba": (marimba, .50, [48,52,55,60,64,67,72,76]), "horn": (horn, .50, [48,52,55,58,60,64,67,72]),
 "kazoo": (kazoo, .45, [55,58,60,62,65,67,69,72]), "squeak": (squeak, .30, [76,79,81,84,86,88,91,93]),
 "bongo": (bongo, .35, [48,50,53,55,57,60]), "triangle": (triangle, .70, [96,98,100,103]),
 "cowbell": (cowbell, .40, [55,57,60,62,65,67]), "pluck": (pluck, .60, [52,55,57,60,62,64,67,69]),
 "boing": (boing, .60, [48,52,55,60,64,67]), "ocarina": (ocarina, .50, [67,69,72,74,76,79])}
def generate():
    n = 0
    for fam, (fn, d, notes) in PACK.items():
        for m in notes:
            x = fn(hz(m), d); x = x / np.abs(x).max() * .8
            with wave.open(P("instruments", "sounds", f"{fam}_{m}.wav"), "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype("<i2").tobytes())
            n += 1
    print("generated", n, "instrument sounds")

# ---------------- build manifest ----------------
def build():
    anchors = masha_anchors(); inst = []
    for path in sorted(glob.glob(P("instruments", "sounds", "*.wav"))):
        name = os.path.basename(path)[:-4]; x, sr = read_wav(path); f0, cent = analyse(x, sr)
        inst.append(dict(id=name, file="instruments/sounds/" + name + ".wav", family=name.split("_")[0], f0=f0, cent=cent, dur=round(len(x) / sr, 3)))
    icons = {os.path.basename(p)[:-4] for p in glob.glob(P("instruments", "icons", "*.svg"))}
    fams = sorted({i["family"] for i in inst})
    families = {f: dict(icon=f"instruments/icons/{f if f in icons else 'generic'}.svg", count=sum(i["family"] == f for i in inst)) for f in fams}
    # greedy one-to-one match, closest pair first
    pairs = sorted(((dist((a["f0"], a["cent"]), (i["f0"], i["cent"])), k, j) for k, a in anchors.items() for j, i in enumerate(inst)))
    used_k, used_j, match = set(), set(), {}
    for d, k, j in pairs:
        if k in used_k or j in used_j: continue
        used_k.add(k); used_j.add(j); match[k] = (j, d)
    keyfam, keyinst = {}, {}
    for k, (j, d) in match.items():
        keyfam[k] = inst[j]["family"]; keyinst[k] = inst[j]["id"]
        anchors[k].update(instrument=inst[j]["id"], distance=round(d, 3))
    # other keys: target pitch/brightness = distance-weighted blend of the fixed keys' Masha slices; take the
    # families of the closest instruments and spread them across neighbouring keys (similar keys -> similar, but varied)
    am = {k: a for k, a in anchors.items() if a["f0"]}
    for n, (code, (x, y)) in enumerate((c, p) for c, p in POS.items() if c not in keyfam):
        w = {k: 1 / (((POS[k][0]-x)**2 + (POS[k][1]-y)**2) + .25) for k in am}; sw = sum(w.values())
        tf = 2 ** (sum(w[k] * np.log2(am[k]["f0"]) for k in am) / sw); tc = 2 ** (sum(w[k] * np.log2(am[k]["cent"]) for k in am) / sw)
        cand = []
        for d_, j in sorted((dist((tf, tc), (i["f0"], i["cent"])), j) for j, i in enumerate(inst)):
            if inst[j]["family"] not in cand: cand.append(inst[j]["family"])
            if len(cand) == 5: break
        keyfam[code] = cand[(n + int(round(x * 2))) % len(cand)]
    for i in inst: i["f0"] = None if i["f0"] is None else round(i["f0"], 1); i["cent"] = round(i["cent"], 1)
    for a in anchors.values():
        a["f0"] = None if a["f0"] is None else round(a["f0"], 1); a["cent"] = round(a["cent"], 1)
    json.dump(dict(instruments=inst, families=families, anchors=anchors, keyFamily=keyfam, keyInstrument=keyinst),
              open(P("instruments", "manifest.json"), "w"), indent=1)
    print(f"manifest: {len(inst)} instruments, {len(fams)} families")
    for k in sorted(anchors): print(f"  {k}: Masha f0={anchors[k]['f0']} Hz cent={anchors[k]['cent']:.0f} Hz  ->  {anchors[k]['instrument']}  (dist {anchors[k]['distance']})")

if __name__ == "__main__":
    if "--generate" in sys.argv: generate()
    build()
