"""Installable app (PWA): the manifest has a name, icons (incl. maskable) and a standalone display; the service worker
registers; with no connection a page shows the offline screen instead of a browser error.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/pwa.py"""
import os, json
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
    pg = ctx.new_page(); hydration.install(pg)
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    m = ctx.request.get(f"{BASE}/manifest.webmanifest")
    assert m.status == 200, m.status
    man = json.loads(m.text())
    assert man["short_name"] == "TUNNEL" and man["display"] == "standalone" and man["start_url"].startswith("/"), man; checks += 1
    sizes = {(i["sizes"], i.get("purpose", "any")) for i in man["icons"]}
    assert ("512x512", "maskable") in sizes and ("192x192", "any") in sizes, sizes; checks += 1
    for i in man["icons"]:
        r = ctx.request.get(BASE + i["src"]); assert r.status == 200 and r.headers["content-type"].startswith("image/png"), i["src"]
    checks += 1
    pg.goto(f"{BASE}/he", wait_until="networkidle")
    assert pg.locator("link[rel=manifest]").count() == 1; checks += 1
    ready = pg.evaluate("() => navigator.serviceWorker.ready.then(r => !!r.active)")
    assert ready, "service worker active"; checks += 1
    pg.reload(wait_until="networkidle")  # let the worker control the page
    ctx.set_offline(True)
    pg.goto(f"{BASE}/he/search?q=offline-test", wait_until="domcontentloaded")
    expect(pg.get_by_text("אין חיבור לאינטרנט")).to_be_visible(timeout=15000); checks += 1
    ctx.set_offline(False)
    print(f"PWA E2E PASSED ({checks} checks)")
    b.close()
