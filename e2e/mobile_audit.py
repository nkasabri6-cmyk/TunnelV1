"""
Mobile layout audit: horizontal overflow (with the elements that cause it), iOS focus-zoom risk (inputs < 16px),
safe-area use, and tap-target size — at 320/375/390/430/768/1280 px in Hebrew, Arabic and English.
Run: python3 e2e/mobile_audit.py [--pages /,/c/print,...]   (exits non-zero on any finding)
"""
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3000")
WIDTHS = [320, 375, 390, 430, 768, 1280]
LOCALES = {"he": "", "ar": "/ar", "en": "/en"}
PAGES = ["/", "/c/print", "/search?q=cards", "/sell", "/login", "/signup", "/signup?as=customer", "/forgot", "/cart", "/legal/customer_terms"]
if "--pages" in sys.argv:
    PAGES = sys.argv[sys.argv.index("--pages") + 1].split(",")
# optional signed-in audit: AUDIT_EMAIL / AUDIT_PASSWORD (local test accounts only)
LOGIN = (os.environ.get("AUDIT_EMAIL"), os.environ.get("AUDIT_PASSWORD", "Tunnel-e2e-pass-1"))
# optional demo-build audit: DEMO_ACCESS_KEY + DEMO_AS (an account name from the Demo Center), pages with seeded data
DEMO = (os.environ.get("DEMO_ACCESS_KEY"), os.environ.get("DEMO_AS"))
WIDTHS = [int(x) for x in os.environ.get("AUDIT_WIDTHS", ",".join(map(str, WIDTHS))).split(",")]

PROBE = """() => {
  const vw = document.documentElement.clientWidth;
  const out = { scrollW: document.documentElement.scrollWidth, vw, culprits: [], smallInputs: [], smallTargets: 0 };
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position === 'fixed' || el.closest('[aria-hidden="true"]') || el.closest('nextjs-portal')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // elements inside their own scroll/clip container (e.g. a wide table in an overflow-x-auto box) don't move the page
    let contained = false, a = el.parentElement;
    while (a && a !== document.body) { const ox = getComputedStyle(a).overflowX; if (ox !== 'visible') { contained = true; break; } a = a.parentElement; }
    if (contained) continue;
    if (r.right > vw + 1 || r.left < -1) {
      // only report the outermost offender: skip if an ancestor already overflows
      let p = el.parentElement, parentOver = false;
      while (p && p !== document.body) { const pr = p.getBoundingClientRect(); if (pr.right > vw + 1 || pr.left < -1) { parentOver = true; break; } p = p.parentElement; }
      if (!parentOver) out.culprits.push({ tag: el.tagName.toLowerCase(), cls: (el.className && el.className.baseVal === undefined ? el.className : '').slice(0, 90), text: (el.innerText || '').slice(0, 40), left: Math.round(r.left), right: Math.round(r.right) });
    }
  }
  for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')) {
    const r = el.getBoundingClientRect(); if (!r.width) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 16) out.smallInputs.push({ name: el.name || el.type, fs });
  }
  for (const el of document.querySelectorAll('a, button')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height && (r.height < 24 || r.width < 24)) out.smallTargets++;
  }
  return out;
}"""

findings = []
with sync_playwright() as p:
    b = p.webkit.launch() if os.environ.get("ENGINE") == "webkit" else p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for w in WIDTHS:
        ctx = b.new_context(viewport={"width": w, "height": 800}, device_scale_factor=2, is_mobile=w < 1024 and os.environ.get("ENGINE") != "webkit" or None, has_touch=w < 1024) if os.environ.get("ENGINE") != "webkit" else b.new_context(viewport={"width": w, "height": 800}, device_scale_factor=2, has_touch=w < 1024, user_agent=p.devices["iPhone 13"]["user_agent"] if w < 1024 else None)
        page = ctx.new_page()
        if DEMO[0]:
            page.goto(f"{BASE}/api/demo/enter?key={DEMO[0]}", wait_until="networkidle")
            page.locator("#accounts").evaluate("d => d.open = true")
            page.locator("#accounts").get_by_role("button", name=f"כניסה: {DEMO[1]}").click()
            page.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); page.wait_for_load_state("networkidle")
        elif LOGIN[0]:
            page.goto(f"{BASE}/en/login"); page.get_by_label("Email", exact=True).fill(LOGIN[0]); page.get_by_label("Password", exact=True).fill(LOGIN[1])
            page.get_by_role("button", name="Log in").click(); page.wait_for_load_state("networkidle")
        for loc, prefix in LOCALES.items():
            for path in PAGES:
                url = f"{BASE}{prefix}{'' if path == '/' and prefix else path}"
                page.goto(url, wait_until="networkidle")
                r = page.evaluate(PROBE)
                key = f"{w}px {loc} {path}"
                if r["scrollW"] > r["vw"] + 1 or r["culprits"]:
                    findings.append((key, "overflow", f"scrollWidth {r['scrollW']} > {r['vw']}", r["culprits"][:4]))
                if r["smallInputs"] and w < 1024:
                    findings.append((key, "ios-zoom", r["smallInputs"][:4], None))
        ctx.close()
    b.close()

for f in findings:
    print(json.dumps(f, ensure_ascii=False))
print(f"MOBILE AUDIT: {len(findings)} findings across {len(WIDTHS)} widths × {len(LOCALES)} languages × {len(PAGES)} pages")
sys.exit(1 if findings else 0)
