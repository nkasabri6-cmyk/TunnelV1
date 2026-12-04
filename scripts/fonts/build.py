"""Copy the store-design fonts from their npm packages into public/fonts/<slug>/ (self-hosted, woff2 only,
Latin/Hebrew/Arabic subsets) and write public/fonts/LICENSES.md. Run: python3 scripts/fonts/build.py"""
import json, pathlib, re, shutil
ROOT = pathlib.Path(__file__).resolve().parents[2]
NM, OUT = ROOT / "node_modules", ROOT / "public/fonts"
KEEP = {"latin", "latin-ext", "hebrew", "arabic"}
# slug, package, css files, family name used in CSS, script, role
STORE = [
  ("heebo", "@fontsource-variable/heebo", ["wght.css"], "Heebo Variable", "he"),
  ("assistant", "@fontsource-variable/assistant", ["wght.css"], "Assistant Variable", "he"),
  ("alef", "@fontsource/alef", ["400.css", "700.css"], "Alef", "he"),
  ("varela-round", "@fontsource/varela-round", ["400.css"], "Varela Round", "he"),
  ("secular-one", "@fontsource/secular-one", ["400.css"], "Secular One", "he"),
  ("suez-one", "@fontsource/suez-one", ["400.css"], "Suez One", "he"),
  ("frank-ruhl-libre", "@fontsource-variable/frank-ruhl-libre", ["wght.css"], "Frank Ruhl Libre Variable", "he"),
  ("david-libre", "@fontsource/david-libre", ["400.css", "700.css"], "David Libre", "he"),
  ("amatic-sc", "@fontsource/amatic-sc", ["400.css", "700.css"], "Amatic SC", "he"),
  ("cairo", "@fontsource-variable/cairo", ["wght.css"], "Cairo Variable", "ar"),
  ("tajawal", "@fontsource/tajawal", ["400.css", "700.css"], "Tajawal", "ar"),
  ("noto-kufi-arabic", "@fontsource-variable/noto-kufi-arabic", ["wght.css"], "Noto Kufi Arabic Variable", "ar"),
  ("noto-naskh-arabic", "@fontsource-variable/noto-naskh-arabic", ["wght.css"], "Noto Naskh Arabic Variable", "ar"),
  ("inter", "@fontsource-variable/inter", ["wght.css"], "Inter Variable", "latin"),
  ("noto-sans", "@fontsource-variable/noto-sans", ["wght.css"], "Noto Sans Variable", "latin"),
  ("playfair-display", "@fontsource-variable/playfair-display", ["wght.css"], "Playfair Display Variable", "latin"),
]
BRAND = [("Rubik", "@fontsource-variable/rubik", "all text in the system (Hebrew, Arabic, English)"),
         ("Titan One", "@fontsource/titan-one", "large English display headings on the marketing site and landing pages"),
         ("Oswald", "@fontsource-variable/oswald", "small uppercase labels, marketing numbers, short English headings")]

def blocks(css):
    for m in re.finditer(r"/\* ([^*]+) \*/\s*(@font-face \{.*?\})", css, re.S):
        yield m.group(1), m.group(2)

if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
catalog = []
for slug, pkg, files, family, script in STORE:
    src = NM / pkg; dst = OUT / slug; dst.mkdir()
    out = []
    for f in files:
        p = src / f
        if not p.exists(): continue
        for name, block in blocks(p.read_text()):
            parts = name.split("-")
            if not any(s in KEEP and f"-{s}-" in f"-{name}-" for s in KEEP) or "ext" in parts and "latin" not in parts: continue
            if any(x in name for x in ("cyrillic", "greek", "vietnamese", "math", "symbols", "devanagari")): continue
            woff2 = re.search(r"url\(\./files/([^)]+\.woff2)\)", block)
            if not woff2: continue
            shutil.copy(src / "files" / woff2.group(1), dst / woff2.group(1))
            block = re.sub(r"src: [^;]+;", f"src: url(/fonts/{slug}/{woff2.group(1)}) format('{'woff2-variations' if 'wght' in woff2.group(1) else 'woff2'}');", block)
            out.append(block)
    (dst / "font.css").write_text("\n".join(out) + "\n")
    lic = json.loads((src / "package.json").read_text()).get("license", "?")
    catalog.append({"slug": slug, "family": family, "script": script, "license": lic, "files": len(list(dst.glob("*.woff2")))})
(OUT / "catalog.json").write_text(json.dumps(catalog, indent=2) + "\n")

lines = ["# Fonts — licenses", "", "Every font is served from TUNNEL's own server (this folder, or bundled by the build). Nothing is loaded from Google Fonts at runtime.",
         "Files come from the Fontsource npm packages, which repackage the original releases unchanged.", "", "## Brand fonts (bundled with the app)", "",
         "| Font | Use | License | Package |", "|---|---|---|---|"]
for name, pkg, use in BRAND:
    lic = json.loads((NM / pkg / "package.json").read_text()).get("license", "?")
    lines.append(f"| {name} | {use} | {lic} | `{pkg}` |")
lines += ["", "## Store-design fonts (`public/fonts/<slug>/`, loaded only on a store that chose them)", "", "| Font | Script | License | Files | Package |", "|---|---|---|---|---|"]
for (slug, pkg, _, family, _s), c in zip(STORE, catalog):
    lines.append(f"| {family.replace(' Variable', '')} | {c['script']} | {c['license']} | {c['files']} | `{pkg}` |")
lines += ["", "OFL-1.1: SIL Open Font License 1.1 — https://openfontlicense.org. Free to use, embed and self-host; the fonts may not be sold on their own.",
          "Each package's full LICENSE file is in `node_modules/<package>/LICENSE`."]
(OUT / "LICENSES.md").write_text("\n".join(lines) + "\n")
print(json.dumps(catalog))
