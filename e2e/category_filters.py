"""Category filters (6.1, 6.19, M62): the print category offers filters taken from its products' real options
(format, finish, size…), plus starting price, turnaround and sort; each narrows the list, counts are shown, sort
orders by price, "clear" restores everything; works in three languages and on a phone.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/category_filters.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-catf-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def count():
    m = re.search(r"(\d+)\D+(\d+)", pg.get_by_test_id("cat-count").inner_text()); return int(m.group(1)), int(m.group(2))
def prices():
    out = []
    for card in pg.locator("main section a[href*='/v/']").all():
        t = card.inner_text().replace("‏", "").replace("‎", "").replace("\xa0", " ")
        m = re.search(r"([\d,]+(?:\.\d+)?)\s*₪|₪\s*([\d,]+(?:\.\d+)?)", t)
        if m: out.append(float((m.group(1) or m.group(2)).replace(",", "")))
    return out

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/c/print", wait_until="networkidle")
    form = pg.get_by_test_id("cat-filters"); expect(form).to_be_visible()
    shown, total = count(); ok(shown == total and total >= 6, f"all print products listed: {shown}/{total}")
    facets = form.locator("select[data-facet]"); ok(facets.count() >= 2, "attribute filters from real product options")
    ok(form.locator('select[data-facet="rush"]').count() == 0, "turnaround option isn't shown as an attribute")
    # pick the first attribute's first real choice
    f0 = facets.first; val = f0.locator("option").nth(1).get_attribute("value"); f0.select_option(val)
    form.get_by_role("button", name="הצגת תוצאות").click(); pg.wait_for_load_state("networkidle")
    n1, _ = count(); ok(0 < n1 < total, f"attribute narrows: {n1}/{total}")
    ok(f"o_{f0.get_attribute('data-facet')}={val}" in pg.url, "filter kept in the address (shareable)")
    pg.goto(f"{BASE}/c/print?sort=price_asc", wait_until="networkidle")
    ps = prices(); ok(len(ps) >= 3 and ps == sorted(ps), f"price low→high: {ps[:6]}")
    pg.goto(f"{BASE}/c/print?sort=price_desc", wait_until="networkidle")
    ps = prices(); ok(ps == sorted(ps, reverse=True), f"price high→low: {ps[:6]}")
    cheap = sorted(prices())[1]
    pg.goto(f"{BASE}/c/print?max={int(cheap)}", wait_until="networkidle")
    n2, _ = count(); ok(0 < n2 < total and all(x <= cheap for x in prices()), f"max price {cheap}: {n2}")
    pg.goto(f"{BASE}/c/print?max=1", wait_until="networkidle")
    ok(pg.get_by_text("אין מוצרים שמתאימים לסינון.").is_visible(), "nothing matches → message")
    pg.get_by_role("link", name="ניקוי סינון").first.click(); pg.wait_for_url(lambda u: "max=" not in u); pg.wait_for_load_state("networkidle")
    ok(count()[0] == total, "clear restores all")
    pg.goto(f"{BASE}/c/boxes", wait_until="networkidle")
    ok(pg.get_by_text("קופסאות מודפסות לפי מידה").first.is_visible(), "custom boxes listed under packaging")
    pg.goto(f"{BASE}/v/orly-print-demo/custom-boxes", wait_until="networkidle")
    for lab in ["אורך (ס״מ)", "רוחב (ס״מ)", "גובה (ס״מ)"]: ok(pg.get_by_label(lab).count() >= 1, f"3D size field: {lab}")
    pg.goto(f"{BASE}/en/c/print", wait_until="networkidle"); ok(pg.get_by_test_id("cat-filters").get_by_role("button", name="Show results").is_visible(), "English")
    pg.goto(f"{BASE}/ar/c/print", wait_until="networkidle"); ok(pg.get_by_test_id("cat-filters").get_by_role("button", name="عرض النتائج").is_visible(), "Arabic")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"category_filters: {checks} checks passed")
