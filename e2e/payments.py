"""Payment engine (M29) on the demo — test provider only, no money:
customer declined card → paid by test card → business refunds part → settlement;
bank transfer reported → outdoor company confirms; vendor ledger; TUNNEL finance creates and marks a payout.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/payments.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-pay-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-pay-{checks}.png", full_page=True); raise AssertionError(msg)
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
    def open_order(vendor):
        pg.goto(f"{BASE}/orders", wait_until="networkidle")
        href = pg.locator("a[href*='/orders/']", has_text=vendor).first.get_attribute("href")
        pg.goto(BASE + href, wait_until="networkidle"); return href.rsplit("/", 1)[-1]

    # ---------------- customer pays by test card (declined first)
    be("דנה לוי")
    photo_id = open_order("עומר בן דוד צילום")
    box = pg.get_by_test_id("customer-payment")
    seen(box.get_by_text("מצב בדיקה — אין חיוב אמיתי"), "test-mode notice")
    due = int(box.locator("[data-due]").get_attribute("data-due")); ok(due > 0, "amount due")
    box.get_by_role("button", name="כרטיס בדיקה — נדחה").click()
    seen(box.get_by_text("הכרטיס נדחה. לא בוצע חיוב."), "declined message")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("payments").get_by_text("נכשל"), "failed attempt in history")
    pg.get_by_test_id("customer-payment").get_by_role("button", name="תשלום בכרטיס בדיקה — מאושר").click()
    expect(pg.get_by_role("button", name="תשלום בכרטיס בדיקה — מאושר")).to_have_count(0, timeout=20000)
    pg.reload(wait_until="networkidle")
    ok("payment:" not in pg.locator("main").inner_text(), "no raw payment notes")
    seen(pg.get_by_text("ההזמנה שולמה במלואה."), "fully paid")
    seen(pg.get_by_text("תשלום בכרטיס (בדיקה)"), "payment in timeline")
    ok(pg.get_by_role("button", name="תשלום בכרטיס בדיקה — מאושר").count() == 0, "no second payment")
    seen(pg.get_by_text("אישור תשלום אינו חשבונית מס"), "not a tax invoice")

    # ---------------- customer reports a bank transfer on the outdoor campaign
    open_order("מדיה חוצות ישראל")
    pg.get_by_text("או העברה בנקאית").click()
    pg.get_by_label("מספר אסמכתא").fill("x")
    ok(not pg.get_by_label("מספר אסמכתא").evaluate("e => e.checkValidity()"), "short reference refused")
    pg.get_by_label("מספר אסמכתא").fill("HAP-55120")
    pg.get_by_role("button", name="דיווח על העברה").click()
    pg.wait_for_timeout(1500); pg.reload(wait_until="networkidle")
    seen(pg.get_by_text("העברה בנקאית ממתינה לאישור העסק"), "pending transfer")

    # ---------------- outdoor company confirms the transfer
    be("מירב אלון")
    pg.goto(f"{BASE}/app/outdoor-il-demo/orders?tab=sales", wait_until="networkidle")
    pg.locator("a[href*='/orders/']", has_text="דנה לוי").first.click(); pg.wait_for_load_state("networkidle")
    vp = pg.get_by_test_id("vendor-payment")
    seen(vp.get_by_text("HAP-55120"), "reference visible to the business")
    vp.get_by_role("button", name="הכסף התקבל").click()
    expect(vp.get_by_role("button", name="הכסף התקבל")).to_have_count(0, timeout=20000)
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("payments").get_by_text("הצליח"), "transfer succeeded")
    seen(pg.get_by_test_id("settlement"), "settlement shown")
    ok(pg.get_by_test_id("settlement").locator("[data-status]").get_attribute("data-status") == "pending", "money held until completion")

    # ---------------- photographer refunds part of the card payment
    be("עומר בן דוד")
    pg.goto(f"{BASE}/app/omer-photo-demo/orders/{photo_id}", wait_until="networkidle")
    vp = pg.get_by_test_id("vendor-payment")
    vp.get_by_text("החזר כספי").first.click()
    vp.get_by_label("סכום להחזר (₪)").fill("100")
    vp.get_by_label("סיבה").fill("הנחה על שינוי מועד")
    vp.get_by_role("button", name="ביצוע החזר").click()
    pg.wait_for_timeout(1500)
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("payments").get_by_text(re.compile("הוחזר")), "refund in history")
    seen(pg.get_by_text("החזר כספי").last, "refund in timeline")

    # ---------------- print house ledger and TUNNEL finance payout
    be("אורלי כהן")
    pg.goto(f"{BASE}/app/orly-print-demo/finance/settlements", wait_until="networkidle")
    avail = int(pg.get_by_test_id("ledger-tiles").locator("[data-value]").first.get_attribute("data-value"))
    ok(avail > 0, "available balance from the completed order")
    ok(pg.get_by_test_id("ledger").locator("tbody tr").count() >= 2, "paid orders in ledger")
    be("כספים — TUNNEL")
    pg.goto(f"{BASE}/admin/payouts", wait_until="networkidle")
    seen(pg.get_by_text("אין ספק סליקה מחובר"), "honest provider notice")
    row = pg.get_by_test_id("balances").locator("li", has_text="אורלי")
    row.get_by_role("button", name="יצירת העברה").click()
    pg.wait_for_timeout(1500)
    pg.reload(wait_until="networkidle")
    draft = pg.get_by_test_id("payouts").locator("li", has=pg.locator("[data-status=draft]")).first
    draft.get_by_label("אסמכתת העברה בבנק").fill("BANK-2026-77")
    draft.get_by_role("button", name="סימון כהועבר").click()
    pg.wait_for_timeout(1200); pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("payouts").get_by_text("BANK-2026-77"), "payout marked with reference")
    be("אורלי כהן")
    pg.goto(f"{BASE}/app/orly-print-demo/finance/settlements", wait_until="networkidle")
    seen(pg.get_by_test_id("vendor-payouts").get_by_text("הועברה"), "vendor sees the payout")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"PAYMENTS E2E PASSED ({checks} checks)")
