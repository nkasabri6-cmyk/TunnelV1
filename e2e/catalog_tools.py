"""Catalog tools (X4.18–X4.20): search and status filter; duplicate a product into a draft with the same price;
select several and raise prices by 10% (the "from" price follows), change production days, archive and restore;
import products from a CSV file (good rows become drafts, bad rows are listed with the reason). Cleans up after itself.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/catalog_tools.py"""
import os, re, tempfile, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-cat-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def price(row):  # "החל מ- 45 ₪" → 45.0
    txt = row.inner_text().replace("‏", "").replace("‎", "").replace("\xa0", " ")
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*₪|₪\s*([\d,]+(?:\.\d+)?)", txt)
    return float((m.group(1) or m.group(2)).replace(",", "")) if m else None

n = str(int(time.time()))[-5:]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name="כניסה: אורלי כהן").click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
    C = f"{BASE}/he/app/orly-print-demo/catalog"
    pg.goto(C, wait_until="networkidle")
    table = pg.get_by_test_id("catalog-table")
    total = table.locator("li[data-offering]").count(); ok(total >= 4, f"products listed: {total}")
    pg.get_by_test_id("catalog-search").fill("פוסטר")
    expect(table.locator("li[data-offering]")).to_have_count(1); ok(True, "search narrows to one")
    pg.get_by_test_id("catalog-search").fill("")
    table.get_by_label("סינון לפי מצב").select_option("draft")
    ok(table.locator("li[data-offering]").count() < total, "status filter")
    table.get_by_label("סינון לפי מצב").select_option("")

    # duplicate
    src = table.locator('li[data-offering="פוסטרים 50×70"]'); base_price = price(src)
    src.get_by_role("button", name="שכפול פוסטרים 50×70").click()
    pg.wait_for_url(re.compile(r"/catalog/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_text("טיוטה").first.is_visible(), "copy opens as a draft")
    pg.goto(C, wait_until="networkidle")
    copy = table.locator('li[data-offering="פוסטרים 50×70 (עותק)"]')
    expect(copy).to_be_visible(); ok(price(copy) == base_price, f"copy keeps the price {price(copy)} == {base_price}")

    # bulk: price +10% on the copy only
    copy.get_by_role("checkbox").check()
    bar = pg.get_by_test_id("bulk-bar"); ok("נבחרו 1" in bar.inner_text(), "selection count")
    pg.get_by_test_id("bulk-op").select_option("price"); pg.get_by_test_id("bulk-val").fill("10")
    bar.get_by_role("button", name="החלה").click()
    expect(pg.get_by_test_id("bulk-result")).to_contain_text("עודכנו 1", timeout=20000)
    pg.reload(wait_until="networkidle")
    new = price(table.locator('li[data-offering="פוסטרים 50×70 (עותק)"]'))
    ok(new is not None and abs(new - base_price * 1.1) <= max(0.02 * base_price, 1), f"price +10%: {base_price} → {new}")
    ok(price(table.locator('li[data-offering="פוסטרים 50×70"]')) == base_price, "original price unchanged")

    # bulk: production days and status
    table.locator('li[data-offering="פוסטרים 50×70 (עותק)"]').get_by_role("checkbox").check()
    pg.get_by_test_id("bulk-op").select_option("lead"); pg.get_by_test_id("bulk-val").fill("0")
    ok(pg.get_by_test_id("bulk-bar").get_by_role("button", name="החלה").is_disabled(), "0 days can't be applied")
    pg.get_by_test_id("bulk-val").fill("6"); pg.get_by_test_id("bulk-bar").get_by_role("button", name="החלה").click()
    expect(pg.get_by_test_id("bulk-result")).to_contain_text("עודכנו 1", timeout=20000); ok(True, "production days set")
    pg.get_by_test_id("bulk-op").select_option("status"); pg.get_by_test_id("bulk-val").select_option("archived")
    pg.get_by_test_id("bulk-bar").get_by_role("button", name="החלה").click()
    expect(pg.get_by_test_id("bulk-result")).to_contain_text("עודכנו 1", timeout=20000)
    pg.reload(wait_until="networkidle")
    ok("בארכיון" in table.locator('li[data-offering="פוסטרים 50×70 (עותק)"]').inner_text(), "archived")

    # import
    csv = "שם המוצר,תבנית,תיאור,ימי ייצור,דמי משלוח\r\n" + f"מגנטים {n},stickers,מגנטים למקרר,5,₪20\r\n" + f"כרטיס נוסף {n},כרטיסי ביקור,,,\r\n" + ",לא קיים,,0,\r\n"
    path = os.path.join(tempfile.mkdtemp(), "catalog.csv"); open(path, "w", encoding="utf-8").write(csv)
    imp = pg.get_by_test_id("catalog-import"); imp.locator("summary").first.click()
    imp.get_by_test_id("catalog-import-file").set_input_files(path)
    prev = pg.get_by_test_id("catalog-import-preview")
    expect(prev).to_contain_text("2 שורות מוכנות, 1 עם בעיות"); ok("שורה 4" in prev.inner_text() and "תבנית לא מוכרת" in prev.inner_text(), "bad row explained")
    prev.get_by_role("button", name="ייבוא 2 טיוטות").click()
    expect(prev).to_contain_text("נוספו 2 טיוטות", timeout=30000); ok(True, "imported")
    pg.reload(wait_until="networkidle")
    for t in [f"מגנטים {n}", f"כרטיס נוסף {n}"]:
        row = table.locator(f'li[data-offering="{t}"]'); ok(row.count() == 1 and "טיוטה" in row.inner_text(), f"{t} is a draft")

    # clean up: back to draft, then delete the three drafts
    for t in ["פוסטרים 50×70 (עותק)"]:
        table.locator(f'li[data-offering="{t}"]').get_by_role("checkbox").check()
    pg.get_by_test_id("bulk-op").select_option("status"); pg.get_by_test_id("bulk-val").select_option("draft")
    pg.get_by_test_id("bulk-bar").get_by_role("button", name="החלה").click()
    expect(pg.get_by_test_id("bulk-result")).to_contain_text("עודכנו", timeout=20000)
    for t in ["פוסטרים 50×70 (עותק)", f"מגנטים {n}", f"כרטיס נוסף {n}"]:
        pg.goto(C, wait_until="networkidle")
        table.locator(f'li[data-offering="{t}"]').get_by_role("link").click(); pg.wait_for_load_state("networkidle")
        pg.get_by_role("button", name="מחיקת טיוטה").click(); pg.wait_for_url(re.compile(r"/catalog$")); pg.wait_for_load_state("networkidle")
    ok(table.locator("li[data-offering]").count() == total, "back to the original list")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"catalog_tools: {checks} checks passed")
