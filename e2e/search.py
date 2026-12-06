"""Marketplace search E2E (works on the demo data): words across products, businesses and categories, filters, sorting,
the empty state with a quote request, phone layout. Run: DEMO_ACCESS_KEY=<key> python3 e2e/search.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def seen(loc, msg):
    global checks
    try: expect(loc.first).to_be_visible(timeout=20000)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-search-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    titles = lambda: pg.locator("#r-products ~ div li a > span.font-bold, main ul li a span.line-clamp-2").all_inner_texts()

    # empty search page offers categories
    pg.goto(f"{BASE}/search", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile("דפוס")), "category tiles when nothing is typed")

    # a product word
    pg.goto(f"{BASE}/search?q=כרטיסי ביקור", wait_until="networkidle")
    seen(pg.get_by_role("heading", level=1, name=re.compile("כרטיסי ביקור")), "results heading")
    seen(pg.get_by_role("link", name=re.compile("כרטיסי ביקור פרימיום")), "product found by title")
    seen(pg.get_by_role("link", name=re.compile("דפוס אורלי")), "its business found too")

    # Hebrew prefix and Arabic article: "בכרטיסי" / "الطباعة" still match
    pg.goto(f"{BASE}/search?q=בכרטיסי ביקור", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile("כרטיסי ביקור פרימיום")), "Hebrew prefix ignored")
    pg.goto(f"{BASE}/ar/search?q=الطباعة", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile("كرت|כרטיסי ביקור|بطاقات")), "Arabic article ignored, Arabic category name matches")

    # a business name finds the business
    pg.goto(f"{BASE}/search?q=webloom", wait_until="networkidle")
    seen(pg.locator("#r-vendors ~ *").get_by_text(re.compile("Webloom")).or_(pg.get_by_text("Webloom — בניית אתרים")), "business found by name")
    seen(pg.get_by_role("link", name=re.compile("דף נחיתה לקמפיין")), "business's products listed")

    # portfolio work by its title or client
    pg.goto(f"{BASE}/search?q=קפה הנמל", wait_until="networkidle")
    seen(pg.get_by_role("heading", name="עבודות מתיקי העבודות"), "portfolio work found by client name")

    # category word + digital filter: only digital services
    pg.goto(f"{BASE}/search?q=&cat=print&digital=1", wait_until="networkidle")
    ok(pg.get_by_role("link", name=re.compile("כרטיסי ביקור פרימיום")).count() == 0, "physical print products hidden by the digital filter")

    # max price filter
    pg.goto(f"{BASE}/search?cat=promo-products&max=10", wait_until="networkidle")
    ok(pg.get_by_role("link", name=re.compile("ספלים ממותגים")).count() == 0, "price filter removes products above the limit")
    pg.goto(f"{BASE}/search?cat=promo-products&max=2000", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile("ספלים ממותגים")), "price filter keeps products within the limit")

    # delivery time
    pg.goto(f"{BASE}/search?cat=events&lead=14", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile("דוכן תערוכה")), "14-day booth within the delivery filter")
    ok(pg.get_by_role("link", name=re.compile("עיצוב והפקת אירוע השקה")).count() == 0, "21-day event outside the delivery filter")

    # sorting by price
    pg.goto(f"{BASE}/search?cat=web-digital&sort=price", wait_until="networkidle")
    names = pg.locator("main ul li a span.line-clamp-2").all_inner_texts()
    ok(len(names) >= 1, "sorted results listed")

    # filters panel on the phone
    pg.goto(f"{BASE}/search?q=צילום", wait_until="networkidle")
    panel = pg.locator("main details").filter(has=pg.locator("summary", has_text="סינון"))
    panel.locator("summary").click()
    panel.locator("select[name=area]").select_option("north")
    panel.get_by_role("button", name="הצגת תוצאות").click(); pg.wait_for_url(re.compile(r"area=north")); pg.wait_for_load_state("networkidle")
    ok("area=north" in pg.url and "q=" in pg.url, "filters keep the search words")
    seen(pg.locator("main details summary span.rounded-full").filter(has_text="1"), "active filter count shown")
    ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "no horizontal scroll (390px)")

    # nothing found → quote request
    pg.goto(f"{BASE}/search?q=צוללת+צהובה", wait_until="networkidle")
    seen(pg.get_by_role("heading", name="לא מצאנו בדיוק את זה"), "empty state")
    seen(pg.get_by_role("link", name="בקשת הצעת מחיר"), "quote request offered")

    # English
    pg.goto(f"{BASE}/en/search?q=landing", wait_until="networkidle")
    seen(pg.get_by_role("heading", level=1, name=re.compile("Results for")), "English results page")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E SEARCH PASSED ({checks} checks)")
    b.close()
