"""Every Demo Center scenario: the page opens, and every step signs in as its person and opens a working screen (no error
page, no page errors). Run: DEMO_ACCESS_KEY=<key> python3 e2e/demo_scenarios.py"""
import os, re
from playwright.sync_api import sync_playwright
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(f"{pg.url}: {e}"))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/he/demo", wait_until="networkidle")
    keys = sorted(set(re.findall(r"/demo/s/([a-z_]+)", pg.content())))
    assert len(keys) >= 20, f"scenarios listed: {keys}"
    steps = 0
    for k in keys:
        pg.goto(f"{BASE}/he/demo/s/{k}", wait_until="networkidle")
        n = pg.locator("ol > li").count()
        assert n >= 2, f"{k}: {n} steps"
        for i in range(n):
            pg.goto(f"{BASE}/he/demo/s/{k}", wait_until="networkidle")
            pg.locator("ol > li").nth(i).locator("form button").first.click()
            pg.wait_for_url(lambda u: "/demo/s/" not in u, timeout=30000); pg.wait_for_load_state("networkidle")
            body = pg.locator("body").inner_text()
            assert "404" not in pg.title() and "This page could not be found" not in body and "אין לך הרשאה" not in body, f"{k} step {i + 1}: {pg.url}"
            steps += 1
    assert not errors, errors
    print(f"DEMO SCENARIOS E2E PASSED ({len(keys)} scenarios, {steps} steps)")
    b.close()
