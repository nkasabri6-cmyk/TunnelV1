"""Phone navigation E2E (375px, touch): public menu sheet, workspace drawer, Escape, no horizontal scroll.
Run: AUDIT_EMAIL=<local account> python3 e2e/mobile_nav.py"""
import os, re
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE", "http://localhost:3000")
import time
EMAIL = os.environ.get("AUDIT_EMAIL"); PASSWORD = os.environ.get("AUDIT_PASSWORD", "Tunnel-e2e-pass-1")
RUN = str(int(time.time()))[-6:]
checks = 0
def seen(loc, msg):
    global checks; expect(loc.first).to_be_visible(timeout=10000); checks += 1
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def no_hscroll(page, where):
    ok(page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), f"no horizontal scroll: {where}")

with sync_playwright() as p:
    b = p.webkit.launch() if os.environ.get("ENGINE") == "webkit" else p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = (b.new_context(**{**p.devices["iPhone 13"], "viewport": {"width": 375, "height": 812}}) if os.environ.get("ENGINE") == "webkit"
          else b.new_context(viewport={"width": 375, "height": 812}, device_scale_factor=3, is_mobile=True, has_touch=True)).new_page()
    # WebKit reports same-origin RSC prefetches cancelled by a navigation as "access control" errors; that's not an app error
    noise = re.compile(r"[?&]_rsc=\S* due to access control checks")
    errors = []; pg.on("pageerror", lambda e: None if noise.search(str(e)) else errors.append(str(e)))

    pg.goto(f"{BASE}/en", wait_until="networkidle"); no_hscroll(pg, "home")
    ok(pg.get_by_role("link", name="Sell on TUNNEL").count() == 0 or not pg.get_by_role("link", name="Sell on TUNNEL").first.is_visible(), "desktop links hidden on phone")
    q = pg.locator("#q"); box = q.bounding_box()
    ok(box and box["height"] >= 48, f"search field is large ({box and box['height']}px)")
    ok(pg.evaluate("parseFloat(getComputedStyle(document.querySelector('#q')).fontSize) >= 16"), "search text ≥16px (no iOS zoom)")
    pg.get_by_role("button", name="Menu").click()
    seen(pg.get_by_role("dialog", name="Menu"), "menu sheet opens")
    pg.keyboard.press("Escape")
    expect(pg.get_by_role("dialog")).to_have_count(0); ok(True, "Escape closes the sheet")
    pg.get_by_role("button", name="Menu").click()
    pg.get_by_role("dialog").get_by_role("link", name="Sell on TUNNEL").click()
    pg.wait_for_url(re.compile(r"/en/sell$")); ok(True, "menu link navigates")
    expect(pg.get_by_role("dialog")).to_have_count(0); ok(True, "sheet closed after navigation")
    no_hscroll(pg, "sell")

    if EMAIL:
        pg.goto(f"{BASE}/en/login"); pg.get_by_label("Email", exact=True).fill(EMAIL); pg.get_by_label("Password", exact=True).fill(PASSWORD)
        pg.get_by_role("button", name="Log in").click(); pg.wait_for_load_state("networkidle")
    else:  # fresh account + workspace (local test database only)
        pg.goto(f"{BASE}/en/signup"); pg.get_by_label("Full name", exact=True).fill("Mobile Tester")
        pg.get_by_label("Email", exact=True).fill(f"mobile-{RUN}@e2e.test"); pg.get_by_label("Password", exact=True).fill(PASSWORD)
        pg.get_by_role("button", name="Create account").click(); pg.wait_for_load_state("networkidle")
        pg.goto(f"{BASE}/en/app/new"); pg.locator("input[name=name]").fill(f"Mobile {RUN}"); pg.locator("input[name=slug]").fill(f"mobile-{RUN}")
        pg.get_by_role("button", name="Create workspace").click(); pg.wait_for_url(re.compile(rf"/app/mobile-{RUN}$"))
    pg.goto(f"{BASE}/en/app", wait_until="networkidle")
    if "/app/" not in pg.url or pg.url.rstrip("/").endswith("/app"):
        pg.locator("a[href*='/app/']").first.click(); pg.wait_for_load_state("networkidle")
    nav = pg.locator("#ws-nav")
    ok(not nav.is_visible(), "workspace navigation closed on phone: content first")
    seen(pg.locator("main h1, main h2"), "page content visible without scrolling past navigation")
    pg.get_by_role("button", name="Menu").click()
    expect(nav).to_be_visible(); ok(True, "drawer opens")
    nav.get_by_role("link", name="Clients & suppliers").click()
    pg.wait_for_url(re.compile(r"/clients$")); ok(True, "drawer link navigates")
    expect(nav).to_be_hidden(); ok(True, "drawer closes after navigation")
    no_hscroll(pg, "clients")
    pg.goto(pg.url.replace("/en/", "/"), wait_until="networkidle")  # Hebrew RTL
    pg.get_by_role("button", name="תפריט").click()
    box = nav.bounding_box(); ok(box and box["x"] + box["width"] >= 374, "RTL drawer opens from the right edge")
    ok(not errors, f"no page errors: {errors}")
    b.close()
print(f"E2E MOBILE NAV PASSED ({checks} checks)")
