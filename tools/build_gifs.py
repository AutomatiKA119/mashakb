#!/usr/bin/env python3
"""GIF helper.   python3 tools/build_gifs.py          (needs:  pip install pillow)

  1. Writes gifs/manifest.json listing every .gif in gifs/  -> your GIFs can have ANY file names.
  2. Builds gifs/combined.gif : ALL your GIFs tiled into one animated mosaic (5 per row). The website uses it
     for the background copies. (Without it the site builds the same mosaic live from the separate GIFs.)
Run again whenever you add / change GIFs, then redeploy."""
import glob, json, os, re, sys
from PIL import Image, ImageSequence
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "gifs")
TILE, COLS, STEP_MS, MAX_MS = 160, 5, 80, 6000      # tile size px, tiles per row, frame step, max loop length

def natural(s): return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]
def cover(im, size):                                  # centre-crop to a square tile
    im = im.convert("RGB"); w, h = im.size; s = min(w, h); l, t = (w - s) // 2, (h - s) // 2
    return im.crop((l, t, l + s, t + s)).resize((size, size))
def load(path):
    im = Image.open(path); frames, ends, t = [], [], 0
    for f in ImageSequence.Iterator(im):
        t += max(int(f.info.get("duration", 100) or 100), 20); frames.append(cover(f, TILE)); ends.append(t)
    return frames, ends, t
files = sorted([os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "*.gif")) if os.path.basename(p) != "combined.gif"], key=natural)
if not files: sys.exit("no .gif files in gifs/ - put your GIFs there first")
json.dump({"files": ["gifs/" + f for f in files], "combined": "gifs/combined.gif"}, open(os.path.join(ROOT, "manifest.json"), "w"), indent=1)
print("manifest.json:", len(files), "GIFs:", ", ".join(files))
clips = [load(os.path.join(ROOT, f)) for f in files]
total = min(max(c[2] for c in clips), MAX_MS); rows = -(-len(clips) // COLS); W, H = min(COLS, len(clips)) * TILE, rows * TILE
out = []
for t in range(0, total, STEP_MS):
    sheet = Image.new("RGB", (W, H), (0, 0, 0))
    for i, (frames, ends, dur) in enumerate(clips):
        tt = t % dur; k = next(j for j, e in enumerate(ends) if tt < e); sheet.paste(frames[k], ((i % COLS) * TILE, (i // COLS) * TILE))
    out.append(sheet.quantize(colors=128, method=Image.Quantize.MEDIANCUT))
out[0].save(os.path.join(ROOT, "combined.gif"), save_all=True, append_images=out[1:], duration=STEP_MS, loop=0, optimize=True)
print("combined.gif: %dx%d, %d frames, %.1f MB" % (W, H, len(out), os.path.getsize(os.path.join(ROOT, "combined.gif")) / 1e6))
