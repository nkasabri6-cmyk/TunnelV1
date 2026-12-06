"""Order stages per field (M44) on the demo: a print house moves an order to quality check (the status follows), the
customer sees the stage; a photographer asks for the customer's review (waiting on the customer) and the customer sees
"waiting for you"; you can't go back to an earlier status. Run: DEMO_ACCESS_KEY=<key> python3 e2e/order_stages.py"""
import os
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-st-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-st-{checks}.png", full_page=True); raise AssertionError(msg)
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
    def open_sale(slug, buyer, status_text):
        pg.goto(f"{BASE}/he/app/{slug}/orders?tab=sales", wait_until="networkidle")
        row = pg.locator(f"a[href*='/app/{slug}/orders/']").filter(has_text=buyer).filter(has_text=status_text).first
        href = row.get_attribute("href"); pg.goto(BASE + href, wait_until="networkidle"); return href

    # ---------------- print: in production → quality check
    be("אורלי כהן")
    href = open_sale("orly-print-demo", "מאפיית השקד", "בייצור")
    st = pg.get_by_test_id("order-stages")
    ok(st.get_attribute("data-current") == "in_production", "print order in production")
    seen(st.locator('[data-stage="awaiting_file"][data-state="done"]'), "earlier stages done")
    f = pg.get_by_test_id("stage-form")
    ok(f.locator('option[value="file_check"]').count() == 0, "earlier status stages not offered")
    f.locator("select").select_option("quality_check"); f.locator("input[name=note]").fill("בדקנו צבעים מול ההגהה")
    f.get_by_role("button", name="עדכון השלב").click()
    expect(pg.get_by_test_id("order-stages")).to_have_attribute("data-current", "quality_check", timeout=20000); checks += 1
    seen(pg.get_by_text("עבר לשלב: בקרת איכות"), "stage on the timeline")
    order_id = href.rsplit("/", 1)[1]
    pg.get_by_test_id("stage-form").locator("select").select_option("shipped"); pg.get_by_test_id("stage-form").get_by_role("button", name="עדכון השלב").click()
    expect(pg.get_by_test_id("order-stages")).to_have_attribute("data-current", "shipped", timeout=20000); checks += 1
    seen(pg.get_by_text("עבר לשלב: במשלוח"), "shipped via ready")

    # customer sees it
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/orders/{order_id}", wait_until="networkidle")
    st = pg.get_by_test_id("order-stages")
    ok(st.get_attribute("data-current") == "shipped", "customer sees the stage")
    ok(pg.get_by_test_id("stage-form").count() == 0, "customer can't move stages")
    seen(pg.get_by_text("בדקנו צבעים מול ההגהה"), "vendor note visible to customer")

    # ---------------- photo/video: review waits on the customer
    be("עומר בן דוד")
    href = open_sale("omer-photo-demo", "דנה", "אושרה")
    f = pg.get_by_test_id("stage-form"); f.locator("select").select_option("review"); f.get_by_role("button", name="עדכון השלב").click()
    expect(pg.get_by_test_id("order-stages")).to_have_attribute("data-current", "review", timeout=20000); checks += 1
    seen(pg.get_by_test_id("order-stages").locator('[data-waiting="customer"]').get_by_text("ממתין ללקוח"), "vendor sees waiting on customer")
    photo_id = href.rsplit("/", 1)[1]
    be("דנה לוי")
    pg.goto(f"{BASE}/he/orders/{photo_id}", wait_until="networkidle")
    seen(pg.get_by_test_id("order-stages").get_by_text("ממתין לכם"), "customer sees waiting for you")
    seen(pg.get_by_test_id("order-stages").get_by_text("צפו בטיוטה ושלחו הערות."), "stage explanation")

    ok(not errors, f"page errors: {errors}")
    print(f"ORDER STAGES E2E PASSED ({checks} checks)")
    b.close()
