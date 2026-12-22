"""Original happy cartoon loops (marimba melody, bouncy bass, off-beat chords, tick percussion).
Generated procedurally = original work, released CC0 (no rights reserved)."""
import numpy as np, wave, sys
SR = 22050
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def marimba(f, d, v=1.0):
    t = np.arange(int(SR * d)) / SR
    return v * (np.sin(2*np.pi*f*t)*np.exp(-t*7) + .35*np.sin(2*np.pi*4*f*t)*np.exp(-t*20) + .12*np.sin(2*np.pi*10*f*t)*np.exp(-t*40))
def pluck(f, d, v=1.0):
    t = np.arange(int(SR * d)) / SR
    return v * (np.sin(2*np.pi*f*t) + .3*np.sin(2*np.pi*2*f*t)) * np.exp(-t*9)
def chord_stab(fs, d, v=1.0):
    t = np.arange(int(SR * d)) / SR
    return v * sum(np.sign(np.sin(2*np.pi*f*t))*.2 + np.sin(2*np.pi*f*t)*.3 for f in fs) * np.exp(-t*14) / len(fs)
def kick(v=1.0):
    t = np.arange(int(SR*.18))/SR; f = 110*np.exp(-t*22)+45
    return v*np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*16)
def tick(rng, v=1.0):
    n = int(SR*.04); return v*rng.standard_normal(n)*np.exp(-np.arange(n)/SR*90)
MAJ = [0, 2, 4, 5, 7, 9, 11]
def deg(root, d):  # scale degree (0-based, may exceed 7) -> midi
    return root + MAJ[d % 7] + 12*(d // 7)
def bell(f, d, v=1.0):
    t = np.arange(int(SR * d)) / SR
    return v * (np.sin(2*np.pi*f*t) + .4*np.sin(2*np.pi*2.76*f*t)*np.exp(-t*6) + .2*np.sin(2*np.pi*5.4*f*t)*np.exp(-t*12)) * np.exp(-t*4.5)
def whistle(f, d, v=1.0):
    t = np.arange(int(SR * d)) / SR; vib = 1 + .006*np.sin(2*np.pi*5.5*t)
    return v * np.sin(2*np.pi*f*vib*t) * np.minimum(1, t*60) * np.exp(-t*3.2)
def make(name, root, bpm, seed, prog, lead=marimba, swing=0.0, rest=.22):
    rng = np.random.default_rng(seed); beat = 60.0/bpm; bars = 16; total = bars*4*beat
    buf = np.zeros(int((total + 3) * SR))
    def put(x, t):
        i = int(t*SR); buf[i:i+len(x)] += x[:len(buf)-i]
    pent = [0, 1, 2, 4, 5]                                 # pentatonic-ish degrees = always cheerful
    for bar in range(bars):
        r = prog[bar % 4]; t0 = bar*4*beat
        tri = [deg(root, r), deg(root, r+2), deg(root, r+4)]
        for b in range(4):                                  # bouncy bass + kick + off-beat stabs
            put(pluck(hz(tri[0 if b % 2 == 0 else 2] - 24), beat*.9, .9), t0 + b*beat)
            if b % 2 == 0: put(kick(.8), t0 + b*beat)
            else: put(chord_stab([hz(m) for m in tri], beat*.5, .7), t0 + b*beat)
            put(tick(rng, .12), t0 + b*beat + beat/2)
        d = r + 14                                          # melody: eighth notes, chord-aware, with rests
        for e in range(8):
            if rng.random() < rest and not (bar == bars-1): continue
            if e % 2 == 0 and rng.random() < .6: d = r + 14 + int(rng.choice([0, 2, 4, 7]))
            else: d = d + int(rng.choice([-2, -1, 1, 2]))
            d = int(np.clip(d, r+9, r+18))
            put(lead(hz(deg(root, d)), beat*.5*1.6, .8), t0 + e*beat/2 + (swing*beat/2 if e % 2 else 0))
    put(marimba(hz(root+12*2), beat*3, .9), total - 4*beat)  # land on the root
    n = int(total*SR); out = buf[:n].copy(); tail = buf[n:]; out[:len(tail)] += tail[:n]   # wrap tail -> seamless loop
    out /= np.abs(out).max()
    out *= .17/np.sqrt(np.mean(out**2)); out = np.clip(out, -.95, .95)
    with wave.open(f"{sys.argv[1]}/{name}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out*32767).astype("<i2").tobytes())
    print(name, "%.1fs" % total, "bpm", bpm)
make("tune1", 60, 124, 1, [0, 5, 3, 4])   # C major: I vi IV V
make("tune2", 67, 138, 2, [0, 3, 4, 0])   # G major: I IV V I
make("tune3", 65, 112, 3, [0, 4, 5, 3])   # F major: I V vi IV
make("tune4", 62, 150, 4, [0, 3, 0, 4], lead=bell, rest=.30)        # D major, sparkly bells, hopping
make("tune5", 64, 100, 5, [0, 5, 4, 3], lead=whistle, swing=.35, rest=.25)   # E major, swung whistle, laid back
