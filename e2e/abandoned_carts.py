"""Abandoned carts (Y6.5, M58): the customer (a copywriting studio owner) who left items in her cart two days ago has one reminder that leads to
the cart (her items still there); the print house sees which of its products wait in carts — counts only, no names.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/abandoned_carts.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-carts-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")

    be("יעל שגיא")
    pg.goto(f"{BASE}/he/notifications", wait_until="networkidle")
    note = pg.get_by_role("link", name=re.compile("הסל שלכם מחכה"))
    expect(note.first).to_be_visible(timeout=15000); ok(note.count() == 1, "exactly one cart reminder")
    note.first.click(); pg.wait_for_url(re.compile(r"/cart$")); pg.wait_for_load_state("networkidle")
    main = pg.locator("main")
    ok(main.get_by_text("פוסטרים 50×70").first.is_visible() and main.get_by_text("מדבקות בחיתוך").first.is_visible(), "the reminder leads to the cart with both items")

    be("אורלי כהן")
    pg.goto(f"{BASE}/he/app/orly-print-demo/store?tab=performance", wait_until="networkidle")
    box = pg.get_by_test_id("open-carts"); expect(box).to_be_visible()
    for t in ["פוסטרים 50×70", "מדבקות בחיתוך"]:
        ok(box.locator(f'[data-cart-offering="{t}"] [data-carts]').get_attribute("data-carts") == "1", f"{t} waits in one cart")
    ok("יעל" not in box.inner_text() and "customer@" not in box.inner_text(), "no customer details")
    pg.goto(f"{BASE}/en/app/orly-print-demo/store?tab=performance", wait_until="networkidle")
    ok(pg.get_by_test_id("open-carts").get_by_role("heading", name="Products waiting in carts").is_visible(), "English")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"abandoned_carts: {checks} checks passed")
