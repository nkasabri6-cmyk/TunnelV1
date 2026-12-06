"""Search suggestions (X6.4) and search inside a store (X4.13): an empty field offers categories with the most
products (real counts); typing offers matching categories, products and businesses; arrow keys + Enter open one;
a submitted search becomes a recent search (this browser only) that can be cleared; a store page filters its own
products by a word and shows how many matched. Run: DEMO_ACCESS_KEY=<key> python3 e2e/suggest.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-suggest-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/", wait_until="networkidle")
    inp = pg.get_by_test_id("search-input").first
    inp.click()
    box = pg.get_by_test_id("suggestions")
    expect(box.locator('[data-group="popular"]').first).to_be_visible(timeout=15000)
    ok(re.search(r"\d+ מוצרים", box.inner_text()) is not None, "popular categories with real counts")
    ok(inp.get_attribute("aria-expanded") == "true", "combobox expanded")
    inp.fill("כרטיס")
    expect(box.locator('[data-group="match"]').first).to_be_visible(timeout=15000)
    txt = box.inner_text(); ok("כרטיסי ביקור" in txt, "matches include business cards")
    inp.press("ArrowDown"); ok(box.locator('[aria-selected="true"]').count() == 1, "arrow key moves the selection")
    inp.press("Enter"); pg.wait_for_load_state("networkidle")
    ok(re.search(r"/(c|v)/", pg.url) is not None, f"Enter opens the suggestion: {pg.url}")

    pg.goto(f"{BASE}/", wait_until="networkidle")
    inp = pg.get_by_test_id("search-input").first
    inp.fill("פליירים"); inp.press("Enter")
    pg.wait_for_url(re.compile(r"/search\?q="), timeout=20000); pg.wait_for_load_state("networkidle")
    pg.goto(f"{BASE}/", wait_until="networkidle")
    inp = pg.get_by_test_id("search-input").first; inp.click()
    rec = pg.get_by_test_id("suggestions").locator('[data-group="recent"]')
    expect(rec.first).to_have_text("פליירים"); ok(True, "recent search kept")
    pg.get_by_role("button", name="ניקוי חיפושים אחרונים").click()
    expect(rec).to_have_count(0); ok(True, "recent searches cleared")

    # store search
    pg.goto(f"{BASE}/v/orly-print-demo", wait_until="networkidle")
    form = pg.get_by_test_id("store-search"); ok(form.is_visible(), "store search field")
    form.get_by_role("searchbox").fill("מדבקות"); form.get_by_role("button", name="חיפוש").click(); pg.wait_for_load_state("networkidle")
    res = pg.get_by_test_id("store-search-result"); expect(res).to_contain_text("1 מוצרים"); ok(True, "one product found")
    ok(pg.locator("#products").get_by_text("מדבקות בחיתוך").first.is_visible() and pg.locator("#products").get_by_text("פוסטרים 50×70").count() == 0, "only the match is listed")
    form.get_by_role("searchbox").fill("zzz"); form.get_by_role("button", name="חיפוש").click(); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_text("אין בחנות מוצר שמתאים לחיפוש.").is_visible(), "no match message")
    res.get_by_role("link", name="הצגת הכול").click(); pg.wait_for_url(lambda u: "sq=" not in u, timeout=15000); pg.wait_for_load_state("networkidle")
    ok(pg.locator("#products").get_by_text("פוסטרים 50×70").count() >= 1, "show all brings everything back")
    pg.goto(f"{BASE}/en/v/orly-print-demo", wait_until="networkidle"); ok(pg.get_by_test_id("store-search").get_by_role("button", name="Search").is_visible(), "English")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"suggest: {checks} checks passed")
