"""Store Manager completion (M33) on the demo: a customer buys a bundle straight to the cart at its bundle price;
the business sets availability and policies and sees new vs returning customers; Super Admin sees store quality.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/store_complete.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-storec-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-storec-{checks}.png", full_page=True); raise AssertionError(msg)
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
    STORE = f"{BASE}/he/v/orly-print-demo"

    # ---------------- customer: bundle → cart at the bundle price
    be("דנה לוי")
    pg.goto(f"{BASE}/he/cart", wait_until="networkidle")
    for _ in range(20):
        btn = pg.get_by_role("button", name="הסרה")
        if btn.count() == 0: break
        btn.first.click(); pg.wait_for_load_state("networkidle")
    pg.goto(STORE + "#packages", wait_until="networkidle")
    seen(pg.get_by_test_id("pkg-saving"), "bundle saving shown")
    seen(pg.get_by_test_id("store-policies"), "policies on the store page")
    buy = pg.get_by_test_id("package-buy").first
    buy.get_by_role("button", name="הוספת החבילה לסל").click()
    seen(buy.get_by_text("כמה פרטים לחבילה"), "bundle questions open")
    buy.get_by_role("button", name="הוספת החבילה לסל").click()
    seen(buy.locator("fieldset[aria-invalid=true]"), "required question flagged")
    buy.get_by_role("button", name="כן", exact=True).first.click()
    buy.get_by_role("button", name="הוספת החבילה לסל").click()
    seen(pg.get_by_text("החבילה בסל."), "bundle added")
    pg.get_by_role("link", name="לסל").first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("מחיר חבילה: חבילת פתיחת עסק"), "cart shows bundle price line")
    ok(pg.get_by_text("חלק מחבילה").count() == 3, "three bundle items in cart")

    # ---------------- business: availability, policies, customers
    be("אורלי כהן")
    pg.goto(f"{BASE}/he/app/orly-print-demo/store?tab=page", wait_until="networkidle")
    f = pg.get_by_test_id("page-form")
    f.get_by_label("זמינות").select_option("busy")
    f.get_by_label("ביטולים").fill("ביטול חינם עד אישור ההדמיה.")
    f.get_by_test_id("font-picker").locator("label", has_text="Secular One").click()
    f.get_by_role("button", name="שמירה").click()
    seen(pg.get_by_test_id("page-form").get_by_role("status"), "page saved")
    pg.goto(STORE, wait_until="networkidle")
    seen(pg.get_by_test_id("store-availability").get_by_text("עמוס"), "busy badge on public page")
    seen(pg.get_by_test_id("store-policies").get_by_text("ביטול חינם עד אישור ההדמיה."), "updated policy shown")
    ok(pg.locator("main[data-store-font=secular-one]").count() == 1, "store uses its chosen font")
    ok(pg.request.get(f"{BASE}/fonts/secular-one/font.css").ok and "Secular One" in pg.request.get(f"{BASE}/fonts/secular-one/font.css").text(), "font served from our own server")
    ok("Secular One" in pg.locator("main").evaluate("e => getComputedStyle(e).fontFamily"), "font applied")
    pg.goto(f"{BASE}/he/app/orly-print-demo/store?tab=performance", wait_until="networkidle")
    seen(pg.get_by_test_id("customers").get_by_text("לקוחות חדשים"), "new vs returning customers")
    # restore
    pg.goto(f"{BASE}/he/app/orly-print-demo/store?tab=page", wait_until="networkidle")
    pg.get_by_test_id("page-form").get_by_label("זמינות").select_option("open")
    pg.get_by_test_id("font-picker").get_by_label("ברירת המחדל של TUNNEL (Rubik)").check()
    pg.get_by_test_id("page-form").get_by_role("button", name="שמירה").click()
    seen(pg.get_by_test_id("page-form").get_by_role("status"), "restored")

    pg.goto(f"{BASE}/he/demo/brand", wait_until="networkidle")
    ok(pg.get_by_test_id("store-fonts").locator("li").count() == 16, "16 store fonts in the brand lab")
    # ---------------- Super Admin quality center
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/stores", wait_until="networkidle")
    seen(pg.get_by_test_id("store-quality").locator('[data-store="orly-print-demo"]'), "store in quality center")

    ok(not errors, f"page errors: {errors}")
    print(f"STORE COMPLETE E2E PASSED ({checks} checks)")
    b.close()
