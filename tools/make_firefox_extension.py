"""Builds masha-soundboard-firefox.zip (upload it at https://addons.mozilla.org/developers/ or load it via about:debugging).
Run from the project folder:   python3 tools/make_firefox_extension.py
It bundles the site + the 3 WAVs + the instruments + music + YOUR gifs/ folder, so it works offline."""
import os, json, shutil, zipfile, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "masha-soundboard-firefox.zip")
STAGE = os.path.join(ROOT, ".ext_build")
shutil.rmtree(STAGE, ignore_errors=True); os.makedirs(STAGE)
for f in ("index.html", "app.js", "style.css"): shutil.copy(os.path.join(ROOT, f), STAGE)
os.makedirs(os.path.join(ROOT, "gifs"), exist_ok=True)
page = os.path.join(STAGE, "index.html")   # the record / share panel is website only
lines = [l for l in open(page, encoding="utf-8") if "data-web-only" not in l]
open(page, "w", encoding="utf-8").writelines(lines)
for d in ("sounds", "music", "instruments", "gifs"):
    shutil.copytree(os.path.join(ROOT, d), os.path.join(STAGE, d), ignore=shutil.ignore_patterns("*.py", "LICENSE*", "__pycache__", ".*"))
for f in os.listdir(os.path.join(ROOT, "firefox-extension")):
    src = os.path.join(ROOT, "firefox-extension", f)
    (shutil.copytree if os.path.isdir(src) else shutil.copy)(src, os.path.join(STAGE, f))
shutil.copy(os.path.join(ROOT, "music", "LICENSE.txt"), os.path.join(STAGE, "music", "LICENSE.txt"))
gifs = sorted([f for f in os.listdir(os.path.join(STAGE, "gifs")) if f.lower().endswith(".gif") and f != "combined.gif"], key=lambda s: [int(t) if t.isdigit() else t for t in __import__("re").split(r"(\d+)", s)])
json.dump({"files": ["gifs/" + f for f in gifs]}, open(os.path.join(STAGE, "gifs", "manifest.json"), "w"), indent=1)   # any file names work
if os.path.exists(OUT): os.remove(OUT)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:                     # manifest.json at the TOP of the zip, as Firefox requires
    for dp, _, fs in os.walk(STAGE):
        for f in fs: p = os.path.join(dp, f); z.write(p, os.path.relpath(p, STAGE).replace(os.sep, "/"))
shutil.rmtree(STAGE)
print("Built", OUT, "-", "%.1f MB" % (os.path.getsize(OUT) / 1e6), "-", len(gifs), "GIFs bundled")
if not gifs: print("WARNING: gifs/ has no .gif files, so the extension will have no GIFs (users can still click ADD GIFS).")
