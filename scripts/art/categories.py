"""Original category illustrations for TUNNEL (flat, layered, palette-bound, with the logo's 4-point star).
Run: python3 scripts/art/categories.py  ->  public/art/cat/<slug>.svg  (320x220, transparent; tiles add the background)"""
import pathlib, math
import sys
ROOT = pathlib.Path(__file__).resolve().parents[2]
V2 = "--v2" in sys.argv   # brand v2: Cassis + Cool Blue, Orange Topaze as the small accent, Vert Sauge for quiet shapes
OUT = ROOT / ("public/art/v2/cat" if V2 else "public/art/cat"); OUT.mkdir(parents=True, exist_ok=True)
if V2:
    B, BD, BT, W, WT, C, CD, K, P = "#351E28", "#22121A", "#D7EFFF", "#FF5C34", "#FFD6CA", "#EEF7FE", "#D3DACB", "#21151B", "#FFFFFF"
else:
    B, BD, BT, W, WT, C, CD, K, P = "#2F3AB5", "#232C8F", "#C9CEF0", "#76243D", "#E7C9D1", "#F4EDE5", "#E2D5C5", "#222222", "#FFFFFF"

def star(x, y, s, c=W):
    pts = []
    for i in range(8):
        r = s if i % 2 == 0 else s * 0.38
        a = math.pi / 4 * i - math.pi / 2
        pts.append(f"{x + r * math.cos(a):.1f},{y + r * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{c}"/>'
def rect(x, y, w, h, c, r=6, extra=""): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}" {extra}/>'
def circ(x, y, r, c, extra=""): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" {extra}/>'
def line(x1, y1, x2, y2, c=K, w=4): return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>'
def path(d, c, extra=""): return f'<path d="{d}" fill="{c}" {extra}/>'
def stroke(d, c=K, w=4): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'
def g(rot, cx, cy, *els): return f'<g transform="rotate({rot} {cx} {cy})">{"".join(els)}</g>'
def shadow(x, y, w): return f'<ellipse cx="{x}" cy="{y}" rx="{w}" ry="7" fill="{CD}"/>'

ART = {}
ART["print"] = [shadow(165, 190, 110),
    g(-12, 120, 120, rect(52, 62, 150, 92, P, 10, f'stroke="{K}" stroke-width="3"'), rect(66, 78, 46, 8, BT, 4), rect(66, 128, 80, 6, CD, 3)),
    g(4, 175, 120, rect(98, 70, 150, 92, W, 10), rect(112, 128, 70, 7, WT, 3), rect(112, 140, 46, 7, WT, 3)),
    g(-3, 200, 110, rect(130, 60, 150, 92, B, 10), stroke("M148 98 Q186 70 232 86", P, 6), star(238, 84, 9, P), rect(148, 118, 66, 7, BT, 3), rect(148, 130, 40, 7, BT, 3)),
    star(46, 48, 10, B), star(286, 176, 7, W)]
ART["packaging"] = [shadow(160, 192, 105),
    path("M90 92 L160 64 L230 92 L160 120 Z", BT), path("M90 92 L160 120 L160 190 L90 162 Z", B), path("M230 92 L160 120 L160 190 L230 162 Z", BD),
    path("M120 80 L190 106 L190 128 L120 102 Z", W, 'opacity="0.95"'), path("M190 106 L205 100 L205 168 L190 174 Z", W),
    rect(238, 128, 46, 58, WT, 6), stroke("M248 128 Q261 108 274 128", K, 3), star(70, 60, 9, W), star(266, 58, 7, B)]
ART["graphic-design"] = [shadow(160, 194, 112),
    rect(56, 40, 208, 140, P, 14, f'stroke="{K}" stroke-width="3"'),
    stroke("M80 150 C 110 60, 170 60, 200 110 S 250 150, 246 80", B, 7),
    rect(74, 144, 12, 12, P, 2, f'stroke="{K}" stroke-width="3"'), rect(194, 104, 12, 12, P, 2, f'stroke="{K}" stroke-width="3"'), rect(240, 74, 12, 12, P, 2, f'stroke="{K}" stroke-width="3"'),
    line(200, 110, 236, 140, K, 2), circ(236, 140, 5, K), line(200, 110, 160, 82, K, 2), circ(160, 82, 5, K),
    circ(92, 66, 12, W), circ(118, 66, 12, B), circ(144, 66, 12, CD), star(280, 40, 9, W)]
ART["social-media"] = [shadow(160, 196, 90),
    rect(108, 22, 104, 172, K, 18), rect(115, 34, 90, 148, P, 10), rect(122, 54, 76, 62, BT, 6), circ(146, 76, 10, P), path("M124 114 L150 90 L170 106 L196 82 L196 114 Z", B),
    rect(122, 124, 50, 6, CD, 3), rect(122, 136, 34, 6, CD, 3), path("M180 150 c -4 -8 -16 -6 -14 3 c 1 6 14 13 14 13 s 13 -7 14 -13 c 2 -9 -10 -11 -14 -3 z", W),
    rect(222, 52, 70, 34, W, 12), circ(240, 69, 5, P), circ(257, 69, 5, P), circ(274, 69, 5, P), path("M232 86 l-6 12 l 18 -12 z", W),
    rect(26, 110, 66, 32, B, 12), stroke("M42 126 h34", P, 4), star(58, 56, 9, B)]
ART["photography"] = [shadow(160, 190, 110),
    rect(68, 70, 184, 116, B, 18), rect(96, 54, 56, 24, BD, 8), circ(176, 128, 46, P), circ(176, 128, 34, K), circ(176, 128, 20, BD), circ(168, 120, 7, BT),
    rect(84, 86, 34, 14, BT, 5), circ(232, 88, 7, W), star(270, 46, 12, W), star(52, 52, 7, B)]
ART["video-production"] = [shadow(160, 194, 112),
    g(-10, 110, 70, rect(52, 56, 150, 30, K, 6), path("M70 56 l16 30 h22 l-16 -30 z", P), path("M118 56 l16 30 h22 l-16 -30 z", P), path("M166 56 l16 30 h18 l-14 -30 z", P)),
    rect(56, 92, 150, 92, K, 8), rect(70, 108, 72, 8, P, 4), rect(70, 126, 52, 8, CD, 4),
    circ(238, 128, 46, W), path("M226 108 L 260 128 L 226 148 Z", P), star(276, 52, 10, B)]
ART["digital-marketing"] = [shadow(160, 194, 112),
    rect(64, 130, 34, 56, BT, 6), rect(110, 104, 34, 82, B, 6), rect(156, 80, 34, 106, BD, 6), rect(202, 52, 34, 134, W, 6),
    stroke("M70 112 L 124 80 L 170 92 L 236 34", K, 5), path("M222 30 L 244 26 L 240 48 Z", K), star(280, 96, 10, W), star(46, 60, 7, B)]
ART["influencers"] = [shadow(160, 196, 90),
    circ(160, 104, 74, "none", f'stroke="{CD}" stroke-width="16"'), circ(160, 104, 74, "none", f'stroke="{W}" stroke-width="5" stroke-dasharray="6 10"'),
    rect(128, 54, 64, 112, K, 12), rect(134, 64, 52, 90, BT, 6), circ(160, 98, 14, B), path("M138 150 q22 -34 44 0 z", B),
    line(160, 166, 160, 194, K, 5), star(252, 46, 12, W), star(70, 168, 8, B)]
ART["signage"] = [shadow(160, 196, 116),
    line(92, 92, 92, 192, K, 7), line(228, 92, 228, 192, K, 7), rect(64, 40, 192, 74, W, 12), rect(80, 54, 160, 46, WT, 8),
    stroke("M100 86 Q 150 56 210 70", W, 6), star(214, 68, 7, W), circ(110, 128, 0, K),
    rect(76, 128, 64, 30, B, 8), rect(176, 132, 64, 26, BT, 8), star(276, 44, 9, B)]
ART["promo-products"] = [shadow(160, 196, 116),
    path("M58 76 L 92 58 L 112 70 Q 126 84 140 70 L 160 58 L 194 76 L 182 102 L 166 96 L 166 178 L 86 178 L 86 96 L 70 102 Z", B),
    stroke("M104 120 Q 126 104 148 116", P, 5), star(150, 114, 6, P),
    rect(204, 104, 66, 76, W, 10), path("M270 120 q 26 2 22 26 q -4 18 -22 18", "none", f'stroke="{W}" stroke-width="9"'), rect(214, 120, 46, 6, WT, 3),
    star(256, 56, 9, B)]
ART["events"] = [shadow(160, 198, 124),
    path("M40 44 Q 100 70 160 44 Q 220 70 280 44", "none", f'stroke="{K}" stroke-width="3"'),
    path("M60 52 l10 22 l10 -18 z", W), path("M98 60 l10 22 l10 -20 z", B), path("M138 54 l10 22 l10 -20 z", W), path("M178 54 l10 22 l10 -20 z", B), path("M218 60 l10 22 l10 -20 z", W),
    path("M96 186 L 130 96 L 150 96 L 148 186 Z", BT, 'opacity="0.9"'), path("M224 186 L 190 96 L 170 96 L 172 186 Z", WT, 'opacity="0.9"'),
    rect(56, 166, 208, 24, K, 6), star(160, 120, 14, W)]
ART["web-digital"] = [shadow(160, 196, 116),
    rect(46, 40, 228, 150, P, 14, f'stroke="{K}" stroke-width="3"'), rect(46, 40, 228, 26, K, 14), rect(46, 56, 228, 10, K),
    circ(62, 53, 4, W), circ(76, 53, 4, BT), circ(90, 53, 4, P),
    rect(62, 80, 120, 52, B, 8), stroke("M72 116 Q 110 92 160 102", P, 5), rect(192, 80, 66, 22, WT, 6), rect(192, 110, 66, 22, BT, 6),
    rect(62, 144, 196, 8, CD, 4), rect(62, 160, 120, 8, CD, 4), path("M232 150 L 232 184 L 241 175 L 250 192 L 257 188 L 248 172 L 261 172 Z", K), star(286, 30, 9, W)]
ART["content"] = [shadow(160, 196, 100),
    g(-6, 140, 110, rect(78, 30, 136, 160, P, 10, f'stroke="{K}" stroke-width="3"'), rect(96, 54, 98, 8, K, 4), rect(96, 76, 98, 6, CD, 3), rect(96, 92, 86, 6, CD, 3), rect(96, 108, 92, 6, CD, 3), rect(96, 124, 60, 6, CD, 3)),
    path("M196 150 L 266 60 L 282 72 L 212 162 L 192 170 Z", W), path("M266 60 L 274 50 L 290 62 L 282 72 Z", K),
    path("M52 70 q 0 -20 18 -22 v 10 q -8 2 -8 12 h 8 v 20 h -18 z", B), path("M80 70 q 0 -20 18 -22 v 10 q -8 2 -8 12 h 8 v 20 h -18 z", B)]
ART["ai-creative"] = [shadow(160, 196, 100),
    *[rect(64 + (i % 4) * 50, 34 + (i // 4) * 50, 42, 42, c, 10) for i, c in enumerate([BT, B, WT, CD, W, P, B, BT, CD, BT, W, B])],
    rect(114, 84, 42, 42, P, 10, f'stroke="{K}" stroke-width="3"'), star(135, 105, 14, W), star(270, 40, 10, W), star(48, 170, 8, B)]
ART["strategy"] = [shadow(160, 196, 100),
    circ(150, 112, 74, W), circ(150, 112, 54, P), circ(150, 112, 34, B), circ(150, 112, 14, P),
    line(150, 112, 248, 44, K, 6), path("M240 40 L 268 26 L 262 50 Z", K), path("M244 36 L 262 18 L 270 32 Z", W), star(60, 50, 9, B)]
ART["direct-marketing"] = [shadow(160, 196, 110),
    rect(52, 62, 160, 110, B, 12), path("M52 74 L 132 128 L 212 74", "none", f'stroke="{P}" stroke-width="6" stroke-linejoin="round"'),
    rect(186, 40, 92, 50, W, 16), path("M204 90 l-8 16 l 22 -16 z", W), circ(212, 65, 5, P), circ(232, 65, 5, P), circ(252, 65, 5, P),
    rect(206, 120, 72, 50, P, 12, f'stroke="{K}" stroke-width="3"'), stroke("M222 140 h40 M222 154 h26", B, 4), star(42, 40, 8, W)]
ART["audio-music"] = [shadow(160, 196, 90),
    rect(132, 30, 56, 96, B, 28), *[line(140, 50 + i * 14, 180, 50 + i * 14, BT, 3) for i in range(5)],
    stroke("M114 98 q 0 46 46 46 q 46 0 46 -46", K, 6), line(160, 144, 160, 178, K, 6), line(134, 182, 186, 182, K, 6),
    stroke("M226 70 q 16 26 0 52 M 244 58 q 26 38 0 76", W, 6), stroke("M94 70 q -16 26 0 52 M 76 58 q -26 38 0 76", W, 6), star(276, 34, 9, B)]
ART["templates-assets"] = [shadow(160, 196, 116),
    g(8, 200, 110, rect(150, 44, 110, 140, BT, 12)), g(-6, 120, 110, rect(64, 40, 110, 140, WT, 12)),
    rect(104, 34, 116, 150, P, 12, f'stroke="{K}" stroke-width="3"'), rect(118, 50, 88, 50, B, 8), rect(118, 110, 40, 30, W, 6), rect(166, 110, 40, 30, CD, 6), rect(118, 150, 88, 8, CD, 4),
    star(276, 40, 9, W)]
# special: outdoor billboard (used for the outdoor business and billboard products)
ART["billboards"] = [shadow(160, 200, 120),
    line(122, 120, 122, 198, K, 8), line(198, 120, 198, 198, K, 8), line(110, 150, 210, 150, K, 4),
    rect(36, 26, 248, 102, K, 10), rect(46, 36, 228, 82, B, 6), stroke("M70 98 Q 140 46 230 62", P, 9), star(236, 60, 10, W),
    rect(64, 52, 70, 10, BT, 5), path("M118 132 h84 l-8 10 h-68 z", CD)]

def svg(els): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220" role="img">{"".join(els)}</svg>\n'
for slug, els in ART.items():
    (OUT / f"{slug}.svg").write_text(svg(els))
print(len(ART), "illustrations")
