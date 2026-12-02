"""Original illustrations of outdoor advertising sites for the demo (replaceable by real photos per site).
Run: python3 scripts/art/outdoor.py  → public/outdoor/*.svg"""
import pathlib
OUT = pathlib.Path("public/outdoor")
POSTERS = [  # fictional demo brands
  ("#1f4fd1", "#ffd23f", "SUMMER", "Bloom Café"), ("#7a1f3d", "#ffffff", "NEW IN", "Kesem Studio"),
  ("#0f7a5a", "#f4ede5", "OPEN", "Gala Events"), ("#222222", "#ff6b3d", "LAUNCH", "Webloom"),
]
def poster(x, y, w, h, i, glow=False):
    bg, fg, word, brand = POSTERS[i % len(POSTERS)]
    fs = min(h * 0.34, w * 1.2 / len(word)); bs = min(h * 0.13, w * 1.6 / len(brand))
    cid = f"c{x}{y}"
    g = f'<clipPath id="{cid}"><rect x="{x}" y="{y}" width="{w}" height="{h}"/></clipPath><g clip-path="url(#{cid})"><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{bg}"/>'
    g += f'<circle cx="{x+w*0.82}" cy="{y+h*0.3}" r="{h*0.42}" fill="{fg}" opacity=".22"/>'
    g += f'<text x="{x+w*0.06}" y="{y+h*0.5}" font-family="Rubik,Arial,sans-serif" font-weight="800" font-size="{fs:.0f}" fill="{fg}">{word}</text>'
    g += f'<text x="{x+w*0.06}" y="{y+h*0.82}" font-family="Rubik,Arial,sans-serif" font-weight="600" font-size="{bs:.0f}" fill="{fg}" opacity=".9">{brand}</text>'
    g += '</g>'
    if glow: g += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>'
    return g
def sky(night=False):
    if night:
        return '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2140"/><stop offset="1" stop-color="#3b3f6b"/></linearGradient></defs><rect width="800" height="600" fill="url(#s)"/>' + ''.join(f'<circle cx="{(i*97)%800}" cy="{(i*53)%260}" r="1.6" fill="#fff" opacity=".7"/>' for i in range(30))
    return '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0f7"/><stop offset="1" stop-color="#f3efe7"/></linearGradient></defs><rect width="800" height="600" fill="url(#s)"/><circle cx="660" cy="110" r="46" fill="#ffe6a3"/>'
def ground(c="#d9d2c5"): return f'<rect y="470" width="800" height="130" fill="{c}"/><rect y="520" width="800" height="40" fill="#8f8a83"/>' + ''.join(f'<rect x="{x}" y="537" width="50" height="6" fill="#f3efe7"/>' for x in range(20, 800, 110))
def city(night=False):
    col = "#2c3156" if night else "#d6d0c6"; win = "#ffd77a" if night else "#ece7de"; s = ""
    for i, (x, w, h) in enumerate([(0, 120, 220), (110, 90, 300), (190, 140, 180), (520, 110, 260), (620, 180, 200)]):
        s += f'<rect x="{x}" y="{470-h}" width="{w}" height="{h}" fill="{col}"/>'
        s += ''.join(f'<rect x="{x+12+c*26}" y="{480-h+r*30}" width="12" height="16" fill="{win}" opacity=".8"/>' for r in range(int(h/30)-1) for c in range(int((w-14)/26)))
    return s
def tree(x): return f'<rect x="{x-4}" y="430" width="8" height="40" fill="#7a5b3d"/><circle cx="{x}" cy="420" r="26" fill="#6e9f6a"/>'
SCENES = {
 "billboard": lambda: sky()+city()+ground()+'<rect x="385" y="300" width="14" height="175" fill="#555"/><rect x="230" y="150" width="330" height="160" fill="#444"/>'+poster(240,160,310,140,0)+tree(110)+tree(700),
 "billboard-night": lambda: sky(True)+city(True)+ground("#3a3a46")+'<rect x="385" y="300" width="14" height="175" fill="#222"/><rect x="230" y="150" width="330" height="160" fill="#222"/>'+poster(240,160,310,140,1,True)+'<path d="M260 150 l-20 -26 h50z M520 150 l-20 -26 h50z" fill="#fff6c8" opacity=".55"/>',
 "digital": lambda: sky(True)+city(True)+ground("#3a3a46")+'<rect x="390" y="320" width="20" height="150" fill="#1d1d24"/><rect x="250" y="140" width="300" height="190" rx="6" fill="#0c0c10"/>'+poster(262,152,276,166,3,True)+'<rect x="262" y="306" width="276" height="12" fill="#000" opacity=".4"/><circle cx="530" cy="312" r="3" fill="#3dff8b"/>',
 "mega": lambda: sky()+'<rect x="120" y="60" width="560" height="410" fill="#d9d2c5"/>'+''.join(f'<rect x="{140+c*60}" y="{80+r*50}" width="36" height="28" fill="#ece7de"/>' for r in range(8) for c in range(9))+poster(200,110,400,250,2)+ground(),
 "highway": lambda: sky()+'<path d="M0 470 L800 470 L800 600 L0 600Z" fill="#cfc8bb"/><path d="M300 600 L380 470 L420 470 L500 600Z" fill="#7d7872"/><path d="M398 600 L400 470" stroke="#fff" stroke-width="4" stroke-dasharray="20 18"/>'+'<rect x="560" y="260" width="12" height="210" fill="#555"/><rect x="610" y="260" width="12" height="210" fill="#555"/><rect x="480" y="120" width="230" height="150" fill="#444"/>'+poster(488,128,214,134,0)+tree(80)+tree(200),
 "bus-shelter": lambda: sky()+city()+ground()+'<rect x="220" y="250" width="360" height="14" fill="#3a3a3a"/><rect x="230" y="264" width="6" height="206" fill="#3a3a3a"/><rect x="564" y="264" width="6" height="206" fill="#3a3a3a"/><rect x="250" y="280" width="140" height="190" fill="#e8f2f8" opacity=".6"/>'+poster(410,280,140,190,1)+'<rect x="260" y="420" width="120" height="10" fill="#6b6b6b"/>',
 "street-pole": lambda: sky()+city()+ground()+'<rect x="396" y="120" width="8" height="350" fill="#555"/>'+poster(320,170,72,170,2)+poster(408,170,72,170,3)+tree(120)+tree(680),
 "mall-screen": lambda: '<rect width="800" height="600" fill="#efeae2"/><rect y="440" width="800" height="160" fill="#d8d0c4"/>'+''.join(f'<rect x="{x}" y="120" width="120" height="300" fill="#f7f3ed" stroke="#d8d0c4"/>' for x in (20, 640))+'<rect x="280" y="110" width="240" height="330" rx="10" fill="#111"/>'+poster(292,122,216,306,0,True)+'<rect x="388" y="440" width="24" height="30" fill="#777"/>',
}
OUT.mkdir(parents=True, exist_ok=True)
for name, fn in SCENES.items():
    (OUT / f"{name}.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" role="img">{fn()}</svg>')
print(len(SCENES), "scenes")
