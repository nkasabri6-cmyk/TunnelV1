"""Payments completion (M35) on the demo: the customer pays, opens a dispute, the business replies, the customer asks
TUNNEL to decide, TUNNEL finance refunds part with a reason; the business records the credit note; reconciliation
stays clean and the monthly report shows the money. Run: DEMO_ACCESS_KEY=<key> python3 e2e/disputes.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-disputes-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-disputes-{checks}.png", full_page=True); raise AssertionError(msg)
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

    # ---------------- customer pays, then opens a dispute
    be("דנה לוי")
    pg.goto(f"{BASE}/he/orders", wait_until="networkidle")
    href = pg.locator("a[href*='/orders/']", has_text="עומר בן דוד צילום").first.get_attribute("href")
    oid = href.rsplit("/", 1)[-1]
    pg.goto(BASE + href, wait_until="networkidle")
    box = pg.get_by_test_id("customer-payment")
    if box.get_by_role("button", name="תשלום בכרטיס בדיקה — מאושר").count():
        box.get_by_role("button", name="תשלום בכרטיס בדיקה — מאושר").click()
        expect(pg.get_by_role("button", name="תשלום בכרטיס בדיקה — מאושר")).to_have_count(0, timeout=20000)
        pg.reload(wait_until="networkidle")
    d = pg.get_by_test_id("customer-dispute")
    d.get_by_text("יש בעיה עם ההזמנה או התשלום?").click()
    f = pg.get_by_test_id("dispute-form")
    f.get_by_label("מה הבעיה?").select_option("quality")
    f.get_by_label("פרטים").fill("קצר")
    f.get_by_label("סכום מבוקש (₪)").fill("200")
    f.get_by_role("button", name="פתיחת מחלוקת").click()
    ok(not f.get_by_label("פרטים").evaluate("e => e.checkValidity()"), "short details refused by the form")
    f.get_by_label("פרטים").fill("חצי מהתמונות יצאו חשוכות ולא לפי מה שסוכם")
    f.get_by_role("button", name="פתיחת מחלוקת").click()
    seen(pg.locator("[data-dispute-status=open]"), "dispute opened")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_text("נפתחה מחלוקת"), "dispute in the order timeline")

    # ---------------- business replies (no refund)
    be("עומר בן דוד")
    pg.goto(f"{BASE}/he/app/omer-photo-demo/orders/{oid}", wait_until="networkidle")
    vd = pg.get_by_test_id("vendor-dispute")
    seen(vd.get_by_text("חצי מהתמונות יצאו חשוכות"), "business sees the dispute")
    seen(vd.get_by_text("כל עוד המחלוקת פתוחה"), "held note")
    vd.get_by_label("תשובה ללקוח").fill("התאורה באולם הייתה חלשה, סיכמנו על כך מראש")
    vd.get_by_role("button", name="שליחת תשובה").click()
    seen(pg.locator("[data-dispute-status=vendor_replied]"), "reply sent")

    # ---------------- customer escalates
    be("דנה לוי")
    pg.goto(f"{BASE}/he/orders/{oid}", wait_until="networkidle")
    seen(pg.get_by_text("התאורה באולם הייתה חלשה"), "customer sees reply")
    pg.get_by_role("button", name="לבקש החלטה מ-TUNNEL").click()
    seen(pg.locator("[data-dispute-status=escalated]"), "escalated")

    # ---------------- TUNNEL finance decides: partial refund with a reason
    be("כספים — TUNNEL")
    pg.goto(f"{BASE}/he/admin/disputes", wait_until="networkidle")
    card = pg.get_by_test_id("active-disputes").locator("li").filter(has_text="חצי מהתמונות").first
    seen(card.get_by_text("ממתינה להחלטת TUNNEL"), "escalated dispute in admin")
    card.get_by_label("נימוק ההחלטה (נשלח ללקוח)").fill("חלק מהתמונות אכן לא שמישות — החזר חלקי")
    card.get_by_label("החזר (₪) — השאירו ריק לדחייה").fill("120")
    card.get_by_role("button", name="החלטה").click()
    expect(pg.get_by_test_id("active-disputes").locator("li").filter(has_text="חצי מהתמונות")).to_have_count(0, timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_text("חלק מהתמונות אכן לא שמישות"), "refund decided and listed as closed")
    pg.goto(f"{BASE}/he/admin/payouts", wait_until="networkidle")
    seen(pg.get_by_test_id("reconcile").get_by_text("הכול מתאים"), "reconciliation clean")
    seen(pg.get_by_test_id("pay-report"), "platform report")

    # ---------------- customer sees decision; business records the credit note
    be("דנה לוי")
    pg.goto(f"{BASE}/he/orders/{oid}", wait_until="networkidle")
    seen(pg.locator("[data-dispute-status=resolved_refund]"), "customer sees refund decision")
    seen(pg.get_by_text("חלק מהתמונות אכן לא שמישות"), "decision reason shown")
    be("עומר בן דוד")
    pg.goto(f"{BASE}/he/app/omer-photo-demo/orders/{oid}", wait_until="networkidle")
    cn = pg.get_by_test_id("credit-notes")
    seen(cn.get_by_text("ממתין לזיכוי ממערכת החשבונות"), "credit note awaited")
    cn.get_by_label("מספר זיכוי").fill("ZK-2041")
    cn.get_by_role("button", name="שמירה").click()
    pg.wait_for_timeout(1500); pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("credit-notes").get_by_text("ZK-2041"), "credit note number shown")
    pg.goto(f"{BASE}/he/app/omer-photo-demo/finance/settlements", wait_until="networkidle")
    seen(pg.get_by_test_id("reconcile"), "business reconciliation")
    seen(pg.get_by_test_id("pay-report").locator("tbody tr"), "business monthly report")

    ok(not errors, f"page errors: {errors}")
    print(f"DISPUTES E2E PASSED ({checks} checks)")
    b.close()
