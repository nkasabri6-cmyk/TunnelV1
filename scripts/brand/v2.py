"""TUNNEL brand v2 — the ORIGINAL logo (same shapes, star, letters), recoloured in Cassis #351E28 + Cool Blue #D7EFFF.

Outputs public/brand/v2/:
  wordmark.svg            Cassis, for white
  wordmark-on-blue.svg    Cassis on a Cool Blue panel
  wordmark-on-cassis.svg  Cool Blue on a Cassis panel
  wordmark-blue.svg       Cool Blue, transparent (for dark surfaces)
  mono-black.svg / mono-white.svg
  icon.svg (Cassis tile, Cool Blue letters) + icon-blue.svg (Cool Blue tile, Cassis letters), favicon.svg
  social-avatar / social-cover, PNG exports, email wordmark.
The original files stay in public/brand/ (copied to public/brand/v1/ for comparison).
Run: python3 scripts/brand/v2.py
"""
import pathlib, re, shutil, subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "public/brand/v2"
CASSIS, BLUE = "#351E28", "#D7EFFF"

def write(name, text):
    OUT.mkdir(parents=True, exist_ok=True); (OUT / name).write_text(text)

def png(src, dst, w=None, h=None):
    args = ["rsvg-convert", str(OUT / src), "-o", str(OUT / dst)] + (["-w", str(w)] if w else []) + (["-h", str(h)] if h else [])
    subprocess.run(args, check=True)

def main():
    v1 = ROOT / "public/brand/v1"; v1.mkdir(parents=True, exist_ok=True)
    for f in ("tunnel-wordmark.svg", "tunnel-icon.svg"):
        shutil.copy(ROOT / "public/brand" / f, v1 / f)
    s = (ROOT / "src/components/brand/logo-paths.ts").read_text()
    paths = re.findall(r'"(M[^"]+)"', re.search(r"WORDMARK_PATHS = \[(.*?)\];", s, re.S).group(1))
    vx, vy, vw, vh = 196.11, 301.46, 327.78, 103.77
    W, H = round(vw * 2, 2), round(vh * 2, 2)
    def word(fill, bg=None, pad=0.0):
        x, y, w, h = vx - pad, vy - pad, vw + 2 * pad, vh + 2 * pad
        back = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{pad * 0.9:.1f}" fill="{bg}"/>' if bg else ""
        body = "".join(f'<path d="{d}"/>' for d in paths)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w * 2:.0f}" height="{h * 2:.0f}" role="img" aria-label="TUNNEL">'
                f'<title>TUNNEL</title>{back}<g fill="{fill}">{body}</g></svg>\n')
    write("wordmark.svg", word(CASSIS))
    write("wordmark-blue.svg", word(BLUE))
    write("wordmark-on-blue.svg", word(CASSIS, BLUE, 40))
    write("wordmark-on-cassis.svg", word(BLUE, CASSIS, 40))
    write("mono-black.svg", word("#000000"))
    write("mono-white.svg", word("#FFFFFF"))
    ic = (ROOT / "public/brand/tunnel-icon.svg").read_text()
    def icon(tile, letters):
        t = ic.replace('fill="#2F3AB5"', f'fill="{tile}"').replace('fill="#F2F2F2"', f'fill="{letters}"')
        return t.replace("<svg ", '<svg role="img" aria-label="TUNNEL" ', 1)
    write("icon.svg", icon(CASSIS, BLUE))
    write("icon-blue.svg", icon(BLUE, CASSIS))
    write("favicon.svg", icon(CASSIS, BLUE))
    # social: square avatar (no rounded corners — platforms crop) and a 1500x500 cover
    inner = re.search(r"<svg[^>]*>(.*)</svg>", icon(CASSIS, BLUE), re.S).group(1)
    ivb = re.search(r'viewBox="([^"]+)"', ic).group(1)
    ix, iy, iw, ih = map(float, ivb.split())
    write("social-avatar.svg", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{ivb}"><rect x="{ix}" y="{iy}" width="{iw}" height="{ih}" fill="{CASSIS}"/>{inner}</svg>\n')
    k = 760 / vw
    body = "".join(f'<path d="{d}"/>' for d in paths)
    write("social-cover.svg", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 500"><rect width="1500" height="500" fill="{CASSIS}"/>'
          f'<g fill="{BLUE}" transform="translate({750 - vw * k / 2:.1f} {250 - vh * k / 2:.1f}) scale({k:.4f}) translate({-vx} {-vy})">{body}</g></svg>\n')
    for src, dst, w, h in [("icon.svg", "icon-1024.png", 1024, 1024), ("icon.svg", "icon-512.png", 512, 512), ("icon.svg", "apple-touch-icon.png", 180, 180),
                           ("favicon.svg", "favicon-32.png", 32, 32), ("icon-blue.svg", "icon-blue-512.png", 512, 512),
                           ("wordmark.svg", "wordmark.png", None, 144), ("wordmark.svg", "email-wordmark.png", None, 72),
                           ("wordmark-on-blue.svg", "wordmark-on-blue.png", None, 300), ("wordmark-on-cassis.svg", "wordmark-on-cassis.png", None, 300),
                           ("social-avatar.svg", "social-avatar.png", 800, 800), ("social-cover.svg", "social-cover.png", 1500, 500)]:
        png(src, dst, w, h)
    print("brand v2 (original logo, Cassis + Cool Blue) written to", OUT)

if __name__ == "__main__":
    main()
