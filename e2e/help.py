"""Help center (5.12, 5.16): order steps open by default, groups and search work, the contact box sends signed-out
people to sign in and signed-in people to a new support request, the footer links to it, in three languages.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/help.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-help-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/he", wait_until="networkidle")
    pg.locator("footer").get_by_role("link", name="מרכז העזרה").click(); pg.wait_for_url(re.compile(r"/help$")); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_role("heading", name="מרכז העזרה", level=1).is_visible(), "footer link opens help")
    first = pg.locator('details[data-article="how-to-order"]')
    ok(first.get_attribute("open") is not None and "הגהה" in first.inner_text(), "ordering steps open, mention the proof")
    for g in ["הזמנות", "קבצים ודפוס", "תשלומים וחשבוניות", "לעסקים", "חשבון ופרטיות"]:
        ok(pg.get_by_role("heading", name=g, level=2).is_visible(), f"group {g}")
    inv = pg.locator('details[data-article="invoices"]'); inv.locator("summary").click()
    ok("אינם חשבונית מס" in inv.inner_text(), "honest about invoices")
    pg.get_by_test_id("help-search").fill("גלישה")
    expect(pg.locator("details[data-article]")).to_have_count(1); ok(pg.locator('details[data-article="print-ready"]').is_visible(), "search finds the print-file article")
    pg.get_by_test_id("help-search").fill("zzzz"); ok(pg.get_by_role("status").is_visible(), "no results message")
    c = pg.get_by_test_id("help-contact"); ok("/login" in c.get_by_role("link").get_attribute("href"), "signed out: sign in to open a request")
    if KEY:
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name="כניסה: יוסי מזרחי").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
        pg.goto(f"{BASE}/he/help", wait_until="networkidle")
        link = pg.get_by_test_id("help-contact").get_by_role("link", name="פתיחת פנייה")
        ok(link.get_attribute("href").endswith("/support/new"), "signed in: open a request")
        link.click(); pg.wait_for_url(re.compile(r"/support/new")); ok(True, "goes to the new request form")
    pg.goto(f"{BASE}/en/help", wait_until="networkidle"); ok(pg.get_by_role("heading", name="Help center", level=1).is_visible(), "English")
    pg.goto(f"{BASE}/ar/help", wait_until="networkidle"); ok(pg.get_by_role("heading", name="مركز المساعدة", level=1).is_visible() and pg.locator("html").get_attribute("dir") == "rtl", "Arabic RTL")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"help: {checks} checks passed")
