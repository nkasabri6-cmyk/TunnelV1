"""Repeat-order reminders (Y6.4, M59): the print house sets "reorder after N days" on products in bulk (14–730 only,
empty turns it off) and sees which customers are due, from its own completed orders.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/reorder.py"""
import os
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-reorder-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name="כניסה: אורלי כהן").click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)

    P = f"{BASE}/he/app/orly-print-demo/store?tab=performance"
    pg.goto(P, wait_until="networkidle")
    due = pg.get_by_test_id("reorder-due"); expect(due).to_be_visible()
    ok(due.locator("[data-due]").filter(has_text="כרטיסי ביקור פרימיום").count() >= 1, "customer due for business cards")

    C = f"{BASE}/he/app/orly-print-demo/catalog"
    pg.goto(C, wait_until="networkidle")
    row = pg.locator('li[data-offering="פוסטרים 50×70"]'); row.get_by_role("checkbox").check()
    pg.get_by_test_id("bulk-op").select_option("reorder")
    val = pg.get_by_test_id("bulk-val"); apply = pg.get_by_test_id("bulk-bar").get_by_role("button", name="החלה")
    val.fill("5"); ok(apply.is_disabled(), "fewer than 14 days refused")
    val.fill("90"); apply.click()
    expect(pg.get_by_test_id("bulk-result")).to_contain_text("עודכנו 1", timeout=20000); ok(True, "90 days set")
    val.fill(""); apply.click()
    expect(pg.get_by_test_id("bulk-result")).to_contain_text("עודכנו 1", timeout=20000); ok(True, "turned off")
    pg.goto(f"{BASE}/en/app/orly-print-demo/store?tab=performance", wait_until="networkidle")
    ok(pg.get_by_test_id("reorder-due").get_by_role("heading", name="Customers due to reorder").is_visible(), "English")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"reorder: {checks} checks passed")
