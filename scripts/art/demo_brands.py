"""Original brand art for the Demo Center businesses (each business has its own palette and mark).
Run: python3 scripts/art/demo_brands.py -> public/demo-assets/<slug>/{logo,cover,work-N}.svg and public/demo-assets/products/<key>.svg
Every file is marked as demo material in its <title>."""
import pathlib, math, json
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "public/demo-assets"
INK, PAPER = "#1F1F1F", "#FFFFFF"

def star(x, y, s, c):
    pts = [f"{x + (s if i % 2 == 0 else s * .38) * math.cos(math.pi / 4 * i - math.pi / 2):.1f},{y + (s if i % 2 == 0 else s * .38) * math.sin(math.pi / 4 * i - math.pi / 2):.1f}" for i in range(8)]
    return f'<polygon points="{" ".join(pts)}" fill="{c}"/>'
R = lambda x, y, w, h, c, r=8, e="": f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}" {e}/>'
O = lambda x, y, r, c, e="": f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" {e}/>'
Pth = lambda d, c, e="": f'<path d="{d}" fill="{c}" {e}/>'
S = lambda d, c, w=6: f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'
T = lambda x, y, txt, c, size, w=800, anchor="middle", fam="Rubik, Arial, sans-serif": f'<text x="{x}" y="{y}" fill="{c}" font-family="{fam}" font-size="{size}" font-weight="{w}" text-anchor="{anchor}">{txt}</text>'
def svg(vb, els, title): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img"><title>{title} (TUNNEL demo)</title>{"".join(els)}</svg>\n'

# slug: (name, primary, secondary, light, mark, cover-kind, work kinds)
BRANDS = {
 "orly-print-demo": ("Orly Print", "#1E1E1E", "#D6246E", "#F7F2EC", "cmyk", "print", ["cards", "menu", "stickers", "flyer"]),
 "gal-agency-demo": ("Gal Agency", "#141414", "#FFD23F", "#FFF8DC", "wave", "agency", ["campaign", "billboard", "social"]),
 "nour-design-demo": ("Nour Design", "#0F766E", "#F28C6B", "#EAF5F3", "nib", "design", ["logo", "packaging", "cards"]),
 "north-signs-demo": ("North Signs", "#2B2B2B", "#E8590C", "#FFF1E8", "arrow", "signs", ["sign", "sign2", "wrap"]),
 "outdoor-il-demo": ("Outdoor IL", "#1F7A4D", "#F2B705", "#EEF6F1", "board", "outdoor", ["billboard", "billboard2"]),
 "metro-screens-demo": ("Metro Screens", "#0B1F3A", "#22D3EE", "#E7F8FC", "board", "outdoor", ["billboard2"]),
 "omer-photo-demo": ("Omer Photo", "#161616", "#C89B3C", "#F6F1E7", "aperture", "photo", ["product", "food", "event"]),
 "frame-films-demo": ("Frame Films", "#111111", "#D62839", "#FBEAEC", "frame", "video", ["video", "video2"]),
 "linoy-social-demo": ("Linoy Social", "#3D1A52", "#E85D9E", "#FBEAF3", "bubble", "social", ["social", "social2"]),
 "maya-tal-demo": ("Maya Tal", "#2E4A3F", "#F4A988", "#FDF0EA", "mt", "lifestyle", ["food", "social"]),
 "rami-ugc-demo": ("Rami UGC", "#4C1D95", "#B7F34A", "#F2ECFD", "play", "ugc", ["ugc", "ugc2"]),
 "almond-bakery-demo": ("Almond Bakery", "#7A4E2D", "#E7B66B", "#FBF4EA", "almond", "bakery", []),
 "dana-studio-demo": ("Dana Studio", "#C2410C", "#1E3A8A", "#FFF4EC", "brush", "design", []),
 "pixel-ads-demo": ("Pixel Ads", "#0B3954", "#00C2A8", "#E6F7F5", "bars", "ads", ["dash", "campaign"]),
 "gala-events-demo": ("Gala Events", "#3B0A45", "#F5B700", "#FBF1E1", "confetti", "events", ["stage", "booth"]),
 "webloom-demo": ("Webloom", "#14213D", "#FF7F51", "#FFF0EA", "browser", "web", ["site", "landing"]),
 "brandit-promo-demo": ("Brandit", "#1B4332", "#FF6B6B", "#EEF6F1", "mug", "promo", ["mug", "bag"]),
 "wordsmith-demo": ("Wordsmith", "#262626", "#5B8CFF", "#EEF3FF", "quote", "copy", ["doc", "doc2"]),
}

def mark(kind, p, s, l):
    """Logo mark inside a 200x200 box (centered around 100,100)."""
    if kind == "cmyk": return O(84, 88, 34, "#00A0C6", 'opacity=".9"') + O(116, 88, 34, s, 'opacity=".9"') + O(100, 116, 34, "#F2C230", 'opacity=".9"')
    if kind == "wave": return S("M48 112 Q 74 72 100 112 T 152 112", s, 18) + O(152, 70, 10, s)
    if kind == "nib": return Pth("M100 38 L 138 96 L 100 164 L 62 96 Z", s) + O(100, 104, 12, p) + Pth("M98 104 h4 v58 h-4z", p)
    if kind == "arrow": return R(46, 70, 108, 60, s, 10) + Pth("M150 70 L 176 100 L 150 130 Z", s) + R(96, 130, 8, 40, l, 3)
    if kind == "board": return R(42, 52, 116, 64, s, 8) + R(94, 116, 12, 46, l, 3) + S("M60 96 Q 96 66 140 76", p, 8)
    if kind == "aperture": return O(100, 100, 56, s) + "".join(Pth(f"M100 100 L {100 + 56 * math.cos(a):.1f} {100 + 56 * math.sin(a):.1f} A 56 56 0 0 1 {100 + 56 * math.cos(a + .9):.1f} {100 + 56 * math.sin(a + .9):.1f} Z", p if i % 2 else l) for i, a in enumerate([k * math.pi / 3 for k in range(6)])) + O(100, 100, 18, p)
    if kind == "frame": return S("M50 80 V 50 H 80 M120 50 H 150 V 80 M150 120 V 150 H 120 M80 150 H 50 V 120", s, 12) + Pth("M88 76 L 128 100 L 88 124 Z", l)
    if kind == "bubble": return R(44, 52, 112, 82, s, 26) + Pth("M70 134 l -10 26 l 34 -26 z", s) + Pth("M100 116 c -14 -10 -26 -18 -22 -30 c 3 -10 17 -10 22 0 c 5 -10 19 -10 22 0 c 4 12 -8 20 -22 30 z", l)
    if kind == "mt": return O(100, 100, 58, s) + T(100, 120, "MT", p, 56, 900)
    if kind == "play": return R(66, 40, 68, 120, l, 14) + R(74, 54, 52, 92, p, 6) + Pth("M90 80 L 116 100 L 90 120 Z", s)
    if kind == "almond": return Pth("M100 40 C 140 70, 140 140, 100 164 C 60 140, 60 70, 100 40 Z", s) + S("M100 56 C 116 86, 116 126, 100 150", p, 5)
    if kind == "bars": return R(52, 110, 24, 50, l, 6) + R(88, 84, 24, 76, s, 6) + R(124, 60, 24, 100, l, 6) + S("M52 72 L 96 52 L 130 64 L 160 38", s, 8)
    if kind == "confetti": return star(100, 92, 44, s) + O(58, 140, 9, l) + O(146, 146, 7, s) + R(130, 50, 16, 8, l, 4) + R(54, 56, 8, 18, s, 4)
    if kind == "browser": return R(40, 54, 120, 92, l, 14) + R(40, 54, 120, 22, s, 14) + R(40, 66, 120, 10, s) + O(54, 65, 4, p) + O(66, 65, 4, p) + R(56, 92, 50, 10, p, 5) + R(56, 110, 88, 8, s, 4) + R(56, 124, 70, 8, s, 4)
    if kind == "mug": return R(58, 62, 72, 92, s, 12) + S("M130 82 C 160 82, 160 130, 130 130", l, 12) + R(74, 92, 40, 10, l, 5)
    if kind == "quote": return T(100, 150, "\u201C", s, 150, 900) + R(60, 140, 80, 10, l, 5)
    if kind == "brush": return Pth("M60 140 C 60 118, 80 110, 92 116 L 146 52 L 160 64 L 106 128 C 112 142, 100 162, 76 158 C 66 156, 60 150, 60 140 Z", s)
    return ""

def logo(slug, b):
    name, p, s, l, mk, *_ = b
    return svg("0 0 200 200", [R(0, 0, 200, 200, p, 44), mark(mk, p, s, l)], name)

def mock(kind, p, s, l, label="", w=800, h=600):
    """Product / work mockup on a soft backdrop, 4:3."""
    els = [R(0, 0, w, h, l, 0)]
    cx, cy = w / 2, h / 2
    if kind in ("cards",):
        els += [f'<g transform="rotate(-10 340 300)">{R(170, 200, 340, 200, PAPER, 16)}{R(200, 236, 120, 18, p, 9)}{R(200, 340, 200, 12, "#D9D9D9", 6)}</g>',
                f'<g transform="rotate(6 470 300)">{R(310, 200, 340, 200, p, 16)}{T(480, 300, label, PAPER, 34)}{R(400, 330, 160, 10, s, 5)}</g>']
    elif kind == "menu":
        els += [R(250, 70, 300, 460, PAPER, 14), R(250, 70, 300, 90, p, 14), R(250, 140, 300, 20, p), T(400, 130, label, PAPER, 30)] + [R(285, 200 + i * 60, 230, 14, "#DADADA", 7) for i in range(5)] + [R(445, 200 + i * 60, 70, 14, s, 7) for i in range(5)]
    elif kind == "stickers":
        els += [O(300, 260, 110, p), T(300, 272, label[:5], PAPER, 40), O(500, 330, 90, s), star(500, 330, 46, PAPER), O(380, 430, 64, PAPER, f'stroke="{p}" stroke-width="10"')]
    elif kind == "flyer":
        els += [f'<g transform="rotate(-4 400 300)">{R(250, 60, 300, 440, PAPER, 10)}{R(250, 60, 300, 240, s, 10)}{O(400, 180, 70, PAPER, 'opacity=".55"')}{T(400, 360, label, p, 36)}{R(290, 400, 220, 14, "#D6D6D6", 7)}{R(290, 430, 160, 14, "#D6D6D6", 7)}</g>']
    elif kind in ("campaign", "social", "social2"):
        cols = [p, s, PAPER, s, p, PAPER] if kind != "social2" else [s, PAPER, p, p, s, PAPER]
        els += [R(160 + (i % 3) * 165, 110 + (i // 3) * 200, 150, 180, c, 16, f'stroke="{p}" stroke-width="3"' if c == PAPER else "") for i, c in enumerate(cols)]
        els += [star(240, 200, 26, PAPER), O(570, 410, 40, PAPER), T(405, 215, label[:4], p, 40)]
    elif kind in ("billboard", "billboard2"):
        els += [R(0, 420, w, 180, "#CFCFCF", 0), R(0, 480, w, 14, PAPER, 0), R(330, 300, 18, 150, INK, 4), R(450, 300, 18, 150, INK, 4),
                R(150, 90, 500, 230, INK, 10), R(166, 106, 468, 198, s if kind == "billboard" else p, 6), T(400, 225, label, p if kind == "billboard" else PAPER, 54, 900)]
    elif kind == "logo":
        els += [R(160, 120, 480, 360, PAPER, 24)] + [f'<line x1="{160 + i * 60}" y1="120" x2="{160 + i * 60}" y2="480" stroke="#EEE" stroke-width="2"/>' for i in range(1, 8)] + [O(400, 270, 90, p), Pth("M400 200 C 440 240, 440 300, 400 340 C 360 300, 360 240, 400 200 Z", s), T(400, 430, label, p, 32)]
    elif kind == "packaging":
        els += [Pth("M260 220 L 400 160 L 540 220 L 400 280 Z", s), Pth("M260 220 L 400 280 L 400 470 L 260 410 Z", p), Pth("M540 220 L 400 280 L 400 470 L 540 410 Z", s, 'opacity=".85"'), T(330, 370, label[:6], PAPER, 30)]
    elif kind in ("sign", "sign2", "wrap"):
        if kind == "wrap":
            els += [R(140, 250, 520, 180, s, 40), R(560, 280, 90, 80, PAPER, 14), O(260, 440, 46, INK), O(540, 440, 46, INK), T(360, 345, label, PAPER, 44, 900)]
        else:
            els += [R(120, 300, 560, 260, "#E6E0D8", 0), R(170, 360, 180, 200, "#BFD6E6", 4), R(450, 360, 180, 200, "#BFD6E6", 4), R(120, 160, 560, 120, s if kind == "sign" else p, 14), T(400, 240, label, PAPER if kind == "sign" else s, 52, 900)]
    elif kind in ("product", "food", "event"):
        if kind == "product":
            els += [Pth("M200 0 L 600 0 L 520 260 L 280 260 Z", PAPER, 'opacity=".55"'), R(300, 360, 200, 150, PAPER, 10), R(340, 220, 120, 160, p, 30), R(370, 190, 60, 40, s, 10)]
        elif kind == "food":
            els += [O(400, 300, 190, PAPER), O(400, 300, 140, s, 'opacity=".9"'), O(360, 270, 30, p), O(440, 320, 24, PAPER), O(430, 250, 18, p), Pth("M640 120 l 20 300", "none", f'stroke="{INK}" stroke-width="10" stroke-linecap="round"')]
        else:
            els += [Pth("M0 600 L 800 600 L 800 420 L 0 420 Z", p)] + [O(120 + i * 110, 380, 40, s if i % 2 else PAPER) for i in range(6)] + [Pth("M300 0 L 500 0 L 600 380 L 200 380 Z", PAPER, 'opacity=".25"')]
    elif kind in ("video", "video2", "ugc", "ugc2"):
        if kind.startswith("ugc"):
            els += [R(250 if kind == "ugc" else 150, 60, 200, 480, INK, 34), R(266 if kind == "ugc" else 166, 80, 168, 440, s, 20), O(350 if kind == "ugc" else 250, 260, 50, PAPER), Pth(f"M{330 if kind == 'ugc' else 230} 240 l 40 20 l -40 20 z", p)]
            if kind == "ugc2": els += [R(470, 60, 200, 480, INK, 34), R(486, 80, 168, 440, p, 20), star(570, 300, 40, s)]
        else:
            els += [R(120, 120, 560, 330, INK, 18), R(140, 140, 520, 290, p if kind == "video" else s, 10), O(400, 285, 64, PAPER), Pth("M380 250 L 440 285 L 380 320 Z", s if kind == "video" else p)] + [R(150 + i * 70, 470, 50, 30, INK, 4) for i in range(8)]
    elif kind == "dash":
        els += [R(130, 90, 540, 420, PAPER, 22), R(130, 90, 540, 56, p, 22), R(130, 126, 540, 20, p)] + [R(170 + i * 70, 420 - hgt, 44, hgt, s if i % 2 else p, 8) for i, hgt in enumerate([90, 140, 120, 200, 170, 240, 210])] + [S("M170 300 L 260 260 L 350 280 L 440 210 L 530 230 L 620 170", s, 8), T(250, 128, "ROAS", PAPER, 26)]
    elif kind in ("stage", "booth"):
        if kind == "stage":
            els += [R(0, 430, w, 170, p, 0), R(120, 140, 560, 290, INK, 8), R(140, 160, 520, 250, s, 6), T(400, 300, label or "GALA", p, 64, 900)] + [Pth(f"M{150 + i * 125} 0 L {120 + i * 125} 140 L {180 + i * 125} 140 Z", PAPER, 'opacity=".35"') for i in range(5)]
        else:
            els += [R(160, 120, 480, 300, p, 12), R(160, 120, 480, 70, s, 12), R(200, 220, 180, 160, PAPER, 8), R(420, 220, 180, 160, l, 8), R(140, 420, 520, 60, INK, 8), T(400, 168, label or "EXPO", p, 34, 900)]
    elif kind in ("site", "landing"):
        els += [R(110, 70, 580, 460, PAPER, 18), R(110, 70, 580, 44, p, 18), R(110, 96, 580, 18, p), O(140, 92, 7, s), O(162, 92, 7, PAPER), O(184, 92, 7, PAPER)]
        if kind == "site":
            els += [R(140, 140, 520, 170, s, 12), T(400, 236, label or "HELLO", PAPER, 48, 900)] + [R(140 + i * 180, 340, 160, 150, l, 12) for i in range(3)]
        else:
            els += [T(300, 200, label or "Launch", p, 44, 900), R(180, 230, 240, 14, "#D6D6D6", 7), R(180, 260, 190, 14, "#D6D6D6", 7), R(180, 310, 160, 48, s, 24), R(460, 150, 200, 340, l, 14), O(560, 270, 60, s)]
    elif kind in ("mug", "bag"):
        if kind == "mug":
            els += [f'<ellipse cx="390" cy="488" rx="150" ry="18" fill="{INK}" opacity=".1"/>', R(280, 170, 220, 300, s, 26), S("M500 230 C 600 230, 600 400, 500 400", s, 30), R(320, 270, 140, 60, PAPER, 10), T(390, 312, label or "LOGO", p, 30, 900)]
        else:
            els += [S("M330 220 C 330 120, 470 120, 470 220", INK, 12), Pth("M250 220 L 550 220 L 580 520 L 220 520 Z", p), R(320, 320, 160, 90, PAPER, 10), T(400, 378, label or "BAG", p, 32, 900)]
    elif kind in ("doc", "doc2"):
        els += [f'<g transform="rotate({-5 if kind == "doc" else 4} 400 300)">{R(230, 70, 340, 460, PAPER, 12)}{T(400, 150, label or "Headline", p, 30, 900)}' + "".join(R(270, 190 + i * 34, 260 - (i % 3) * 40, 12, "#D6D6D6", 6) for i in range(9)) + f'{R(270, 500, 120, 14, s, 7)}</g>']
    else:
        els += [O(cx, cy, 150, p)]
    els.append(star(w - 70, 70, 22, s if kind not in ("cards",) else p))
    return els

def cover(slug, b):
    name, p, s, l, mk, kind, works = b
    W_, H_ = 1200, 480
    inner = mock({"print": "cards", "agency": "campaign", "design": "logo", "signs": "sign", "outdoor": "billboard", "photo": "product", "video": "video",
                  "social": "social", "lifestyle": "food", "ugc": "ugc2", "bakery": "food", "ads": "dash", "events": "stage", "web": "site", "promo": "mug", "copy": "doc"}[kind], p, s, l, name.split()[0])
    dots = "".join(O(760 + (i % 12) * 34, 70 + (i // 12) * 34, 3, l, 'opacity=".35"') for i in range(12 * 7))
    els = [R(0, 0, W_, H_, p, 0), dots,
           f'<clipPath id="c"><rect x="56" y="40" width="560" height="400" rx="28"/></clipPath>',
           f'<g clip-path="url(#c)"><g transform="translate(56 40) scale(0.7)">{"".join(inner)}</g></g>',
           S("M660 420 Q 900 250 1160 300", s, 16), star(1150, 296, 26, s), star(700, 110, 18, l), star(1080, 120, 12, s)]
    return svg(f"0 0 {W_} {H_}", els, name)

# products (by offering slug in the seed): kind + which brand colors
PRODUCTS = {
 "business-cards": ("cards", "orly-print-demo", "Orly"), "flyers": ("flyer", "orly-print-demo", "SALE"), "stickers": ("stickers", "orly-print-demo", "SHOP"),
 "posters": ("flyer", "gal-agency-demo", "50×70"), "logo": ("logo", "nour-design-demo", "Logo"), "packaging": ("packaging", "nour-design-demo", "BOX"),
 "meta-ads": ("campaign", "gal-agency-demo", "ADS"), "campaign": ("campaign", "gal-agency-demo", "360"), "front-sign": ("sign", "north-signs-demo", "OPEN"),
 "installation": ("sign2", "north-signs-demo", "SIGN"), "road-22": ("billboard", "outdoor-il-demo", "ROAD 22"), "product": ("product", "omer-photo-demo", ""),
 "events": ("event", "omer-photo-demo", ""), "commercial": ("video", "frame-films-demo", ""), "editing": ("video2", "frame-films-demo", ""),
 "monthly": ("social", "linoy-social-demo", "POST"), "collab": ("social2", "maya-tal-demo", "COLLAB"), "review": ("food", "maya-tal-demo", ""),
 "ugc": ("ugc", "rami-ugc-demo", ""),
 "ads-management": ("dash", "pixel-ads-demo", "ADS"), "google-ads": ("campaign", "pixel-ads-demo", "SEARCH"),
 "event-design": ("stage", "gala-events-demo", "GALA"), "booth": ("booth", "gala-events-demo", "EXPO"),
 "landing-page": ("landing", "webloom-demo", "Launch"), "brand-site": ("site", "webloom-demo", "HELLO"),
 "branded-mugs": ("mug", "brandit-promo-demo", "LOGO"), "branded-bags": ("bag", "brandit-promo-demo", "BAG"),
 "copy-pack": ("doc", "wordsmith-demo", "Headline"), "translation": ("doc2", "wordsmith-demo", "عربي · EN"),
}

def main():
    n = 0
    manifest = {}
    for slug, b in BRANDS.items():
        d = OUT / slug; d.mkdir(parents=True, exist_ok=True)
        (d / "logo.svg").write_text(logo(slug, b)); (d / "cover.svg").write_text(cover(slug, b)); n += 2
        _, p, s, l, *_rest = b
        works = b[6]
        for i, k in enumerate(works, 1):
            (d / f"work-{i}.svg").write_text(svg("0 0 800 600", mock(k, p, s, l, b[0].split()[0]), f"{b[0]} — work {i}")); n += 1
        manifest[slug] = {"works": len(works)}
    pd = OUT / "products"; pd.mkdir(parents=True, exist_ok=True)
    for key, (kind, brand, label) in PRODUCTS.items():
        _, p, s, l, *_ = BRANDS[brand]
        (pd / f"{key}.svg").write_text(svg("0 0 800 600", mock(kind, p, s, l, label), f"{key}")); n += 1
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(n, "demo images")

if __name__ == "__main__":
    main()
