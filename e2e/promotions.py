"""Deals and coupons E2E on the demo: a business creates a deal, customers see it on product cards and pages, the cart shows the
discount, a coupon works only with a valid code, the order keeps the discount. Run: DEMO_ACCESS_KEY=<key> python3 e2e/promotions.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-5:]
checks = 0
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def seen(loc, msg):
    global checks
    try: expect(loc.first).to_be_visible(timeout=20000)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-promo-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def go(url):
        for attempt in range(3):
            try: return pg.goto(url, wait_until="networkidle")
            except Exception:
                if attempt == 2: raise
                pg.wait_for_timeout(1500)
    def be(name):
        go(f"{BASE}/demo")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")

    # seeded automatic deal: 20% on stickers at the print house
    go(f"{BASE}/v/orly-print-demo")
    seen(pg.get_by_text("20% הנחה"), "deal badge on the product card")
    go(f"{BASE}/v/orly-print-demo/stickers")
    seen(pg.get_by_text("מבצע: מבצע חורף על מדבקות"), "deal banner on the product page")

    # the owner creates a store-wide amount deal from the Business Center
    be("רונית אדרי")
    go(f"{BASE}/app/brandit-promo-demo/promotions")
    seen(pg.get_by_role("heading", level=1, name="מבצעים וקופונים"), "deals page in the Business Center")
    seen(pg.get_by_text("OPENING15"), "seeded coupon listed with its code")
    pg.get_by_label("שם המבצע").fill(f"מבצע בדיקה {RUN}")
    pg.get_by_text("סכום קבוע", exact=True).click()
    pg.get_by_label(re.compile("סכום הנחה")).fill("50")
    pg.get_by_role("button", name="יצירת המבצע").click()
    seen(pg.get_by_text("המבצע נוצר."), "deal created")
    seen(pg.locator("li").filter(has_text=f"מבצע בדיקה {RUN}").get_by_text("פעיל"), "new deal active")

    # customer: mugs show the deal; cart shows the discount; coupon needs a valid code and the minimum
    be("דנה לוי")
    go(f"{BASE}/v/brandit-promo-demo/branded-mugs")
    seen(pg.get_by_text(re.compile(f"מבצע: מבצע בדיקה {RUN}")), "new deal visible to customers")
    pg.get_by_label(re.compile("כמות")).filter(visible=True).first.fill("100")
    pg.locator("summary").filter(has_text="בריף לספק").filter(visible=True).first.click()
    pg.get_by_label("מה המטרה?").filter(visible=True).first.fill("מתנה ללקוחות בחנות")
    pg.get_by_label("איזה מוצר? (ספל, תיק, חולצה…)").filter(visible=True).first.fill("ספל לבן, לוגו בצבע אחד")
    pg.get_by_role("button", name="הוספה לסל").filter(visible=True).first.click()
    seen(pg.get_by_text(re.compile("נוסף לסל")), "added to cart")
    go(f"{BASE}/cart")
    seen(pg.get_by_text(f"הנחה: מבצע בדיקה {RUN}"), "cart shows the automatic deal")
    box = pg.get_by_label(re.compile("קופון: Brandit"))
    # the cart may hold other businesses' items too: use this business's coupon form
    apply = box.locator("xpath=ancestor::form[1]").get_by_role("button", name="הפעלה")
    box.fill("NOTREAL"); apply.click()
    seen(pg.get_by_role("alert").filter(has_text="הקוד לא תקף"), "invalid coupon refused")
    pg.get_by_label(re.compile("קופון: Brandit")).fill("opening15"); apply.click()
    seen(pg.get_by_text("OPENING15").or_(pg.get_by_text("opening15")), "coupon remembered for this business")
    seen(pg.get_by_text("הנחה: קופון פתיחה"), "coupon beats the smaller deal (15% of ₪2,550 > ₪50)")
    ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "no horizontal scroll in the cart (390px)")

    pg.get_by_text("משלוח", exact=True).first.click()
    for label, value in (("עיר", "חיפה"), ("רחוב ומספר", "הנמל 1"), ("טלפון לשליח", "0500000000")):
        f = pg.get_by_label(label, exact=True)
        if f.count(): f.first.fill(value)
    pg.get_by_role("button", name="שליחת הזמנה לספק").click()
    pg.wait_for_url(re.compile(r"/orders(/[0-9a-f-]{36})?$"), timeout=30000)
    if not re.search(r"/orders/[0-9a-f-]{36}$", pg.url):
        pg.get_by_role("link", name=re.compile("ספלים ממותגים")).first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("הנחה", exact=True), "order keeps the discount line")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E PROMOTIONS PASSED ({checks} checks)")
    b.close()
