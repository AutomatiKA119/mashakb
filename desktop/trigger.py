"""trueHapticX desktop helper: plays your soundboard sounds on every key press, in ANY app.
It only triggers sounds. It never records, stores or sends what you type."""
import time, threading, collections
from pynput import keyboard
from instant_sfx import SFX
import control

# same anchor keys as the website: key -> (wav index, start s, length s)
ANCHORS = {"w":(1,.10,.42),"a":(1,.65,.40),"s":(1,1.20,.40),"d":(1,1.75,.42),
           "t":(2,.05,.50),"h":(2,.60,.50),
           "e":(0,.15,.45),"i":(0,.65,.45),"o":(0,1.15,.45),"u":(0,1.50,.45)}
SWARM_COUNT, SWARM_WINDOW = 8, 2.0      # 8 presses within 2 s = swarm -> music starts
IDLE_SECONDS = 10 * 60                  # fade the music out after this long with no keys
sfx = SFX(); held = set(); recent = collections.deque(); last_key = [0.0]

def on_press(k):
    if k in held: return            # one sound per physical press, no auto-repeat
    held.add(k)
    now = time.time(); last_key[0] = now; recent.append(now)
    while recent and now - recent[0] > SWARM_WINDOW: recent.popleft()
    if len(recent) >= SWARM_COUNT: sfx.music_start()
    c = getattr(k, "char", None)
    a = ANCHORS.get(c.lower()) if c else None
    if a: sfx.play(a[0], start=a[1], length=a[2])
    else: sfx.play_random()
def on_release(k): held.discard(k)

control.start()
keyboard.Listener(on_press=on_press, on_release=on_release).start()
print("trueHapticX helper running")
while True:
    time.sleep(5)
    if sfx.music is not None and time.time() - last_key[0] > IDLE_SECONDS: sfx.music_stop()
