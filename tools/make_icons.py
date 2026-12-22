"""Draws the neon instrument icons (original art) into instruments/icons/. Run once; safe to re-run."""
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "instruments", "icons")
HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><defs><filter id="g"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><rect width="108" height="108" fill="#02060a"/>'
C, G, M = "#00f3ff", "#39ff14", "#ff1e8a"
def S(body): return HEAD + body + "</svg>"
def line(c, w=4): return f'<g filter="url(#g)" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round">'
def bars(n, color, x0=16, step=19, w=14):
    return line(color) + "".join(f'<rect x="{x0+i*step}" y="{26+i*5}" width="{w}" height="{58-i*10}" rx="3"/>' for i in range(n)) + "</g>"
mallet = line(M, 5) + '<path d="M92 14 L66 36"/><circle cx="63" cy="39" r="6" fill="#ff1e8a"/></g>'
icons = {
 "xylophone": S(bars(4, C) + mallet),
 "marimba": S(bars(4, G, 14, 21, 16) + line(M, 3) + "".join(f'<path d="M{21+i*21} {82-i*10} v18"/>' for i in range(4)) + "</g>"),
 "bell": S(line(C) + '<path d="M54 16 q-26 6 -26 42 v10 h52 v-10 q0 -36 -26 -42 z"/><path d="M22 68 h64"/></g>' + line(G) + '<circle cx="54" cy="80" r="7" fill="#39ff14"/></g>'),
 "kazoo": S(line(C) + '<rect x="14" y="44" width="80" height="20" rx="10"/></g>' + line(G) + '<circle cx="68" cy="54" r="6"/></g>' + line(M, 3) + '<path d="M18 54 h14"/></g>'),
 "squeak": S(line(C) + '<ellipse cx="50" cy="66" rx="30" ry="22"/><circle cx="72" cy="38" r="14"/></g>' + line(G) + '<path d="M84 36 l14 4 l-14 6 z" fill="#39ff14"/></g>' + line(M, 3) + '<circle cx="76" cy="35" r="1.5"/><path d="M34 66 q12 10 24 0"/></g>'),
 "bongo": S(line(C) + '<ellipse cx="32" cy="38" rx="20" ry="7"/><path d="M12 38 q4 40 20 46 q16 -6 20 -46"/><ellipse cx="76" cy="46" rx="18" ry="6"/><path d="M58 46 q4 34 18 40 q14 -6 18 -40"/></g>' + line(M, 3) + '<path d="M16 44 q16 8 32 0"/></g>'),
 "triangle": S(line(C, 5) + '<path d="M54 22 L90 82 H18 Z"/></g>' + line(M, 5) + '<path d="M96 24 L66 62"/></g>'),
 "cowbell": S(line(C) + '<path d="M34 34 h40 l12 52 h-64 z"/><path d="M30 34 h48"/></g>' + line(G) + '<path d="M54 20 v14"/><circle cx="54" cy="94" r="5" fill="#39ff14"/></g>'),
 "pluck": S(line(C) + '<circle cx="40" cy="74" r="17"/><circle cx="40" cy="48" r="12"/><path d="M48 40 L90 12"/></g>' + line(G, 2) + '<path d="M38 36 L84 8"/><path d="M42 40 L86 12"/></g>' + line(M, 3) + '<circle cx="40" cy="66" r="4"/></g>'),
 "boing": S(line(C, 4) + '<path d="M54 12 l22 8 l-44 10 l44 10 l-44 10 l44 10 l-44 10 l44 10 l-22 6"/></g>' + line(M, 4) + '<circle cx="54" cy="92" r="9" fill="#ff1e8a"/></g>'),
 "ocarina": S(line(C) + '<path d="M16 66 q6 -34 44 -34 q34 0 34 22 q0 22 -34 22 q-34 0 -44 -10 z"/></g>' + line(G) + '<circle cx="46" cy="52" r="4"/><circle cx="60" cy="50" r="4"/><circle cx="72" cy="54" r="4"/><circle cx="54" cy="66" r="4"/></g>' + line(M, 4) + '<path d="M30 40 l-12 -12"/></g>'),
 "generic": S(line(C, 5) + '<path d="M44 78 V30 L76 22 V70"/><ellipse cx="36" cy="78" rx="10" ry="8"/><ellipse cx="68" cy="70" rx="10" ry="8"/></g>'),
}
for n, svg in icons.items(): open(os.path.join(OUT, n + ".svg"), "w").write(svg)
print("icons:", sorted(set(os.listdir(OUT))))
