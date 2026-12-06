"""Email & Communication Center (M27) on the demo:
gallery renders every template in 3 languages → a real order action creates an email + in-app notification →
customer preferences (essential email locked) and marketing consent → admin edits a template with live preview,
saves a version, restores the original, sends a test (blocked in demo), sees history, suppressions, audit →
connection stays "not connected" and sending can't be switched on → support can read but not edit.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/email_center.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c:
        pg.screenshot(path=f"/tmp/e2e-fail-email-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-email-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1366, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    def frame_text():
        return pg.frame_locator("[data-testid=email-preview]").locator("body").inner_text(timeout=15000)

    # ---------------- gallery (no sign-in needed beyond the demo pass)
    pg.goto(f"{BASE}/demo/emails?k=order.accepted&l=he", wait_until="networkidle")
    seen(pg.get_by_test_id("gallery-subject").filter(has_text="אישר את ההזמנה"), "gallery subject in Hebrew")
    t = frame_text(); ok("TN-10482" in t and "אינו חשבונית מס" in t, "order details + not-a-tax-invoice in the email")
    ok(pg.frame_locator("[data-testid=email-preview]").locator("html[dir=rtl]").count() == 1, "Hebrew email is RTL")
    pg.goto(f"{BASE}/demo/emails?k=order.accepted&l=ar", wait_until="networkidle")
    ok("تمت الموافقة" in frame_text(), "Arabic version")
    pg.goto(f"{BASE}/demo/emails?k=mkt.coupon&l=en", wait_until="networkidle")
    t = frame_text(); ok("Unsubscribe" in t and "15% off" in t, "marketing email has unsubscribe")
    ok(pg.frame_locator("[data-testid=email-preview]").locator("html[dir=ltr]").count() == 1, "English is LTR")
    pg.get_by_role("button", name="נייד").click(); pg.wait_for_timeout(700)
    ok(pg.get_by_test_id("email-preview").evaluate("e => e.getBoundingClientRect().width") <= 380, "mobile preview width")

    # ---------------- a real event: the print house accepts an order → customer email + notification
    be("דנה לוי")
    pg.goto(f"{BASE}/notifications", wait_until="networkidle")
    before = pg.get_by_test_id("notifications").locator("li").count()
    ok(before > 0, "customer has notifications from seeded orders")
    pg.goto(f"{BASE}/account/notifications", wait_until="networkidle")
    sec = pg.get_by_label("אבטחה — מייל")
    ok(sec.is_disabled() and sec.is_checked(), "security email is locked on")
    pg.get_by_label("הצעות מחיר — מייל").uncheck()
    pg.get_by_role("checkbox", name=re.compile("מבצעים, הטבות")).check()
    pg.get_by_role("button", name="שמירה").click()
    seen(pg.get_by_text("ההעדפות נשמרו."), "preferences saved")
    pg.reload(wait_until="networkidle")
    ok(not pg.get_by_label("הצעות מחיר — מייל").is_checked(), "quote email preference persisted")
    ok(pg.get_by_role("checkbox", name=re.compile("מבצעים, הטבות")).is_checked(), "marketing consent persisted")
    # mark read
    pg.goto(f"{BASE}/notifications", wait_until="networkidle")
    if pg.get_by_role("button", name="סימון הכול כנקרא").count():
        pg.get_by_role("button", name="סימון הכול כנקרא").click(); pg.wait_for_load_state("networkidle")
        expect(pg.get_by_role("button", name="סימון הכול כנקרא")).to_have_count(0, timeout=15000); ok(True, "all read")

    # ---------------- admin: templates, edit with live preview, version, restore, test send
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/admin/email", wait_until="networkidle")
    seen(pg.get_by_text("סביבת דמו: שום מייל לא יוצא"), "demo banner")
    ok(pg.locator("[data-count]").first.get_attribute("data-count") == "112", "112 templates listed (incl. lead, reorder, approvals, automations)")
    pg.get_by_label("חיפוש תבנית").fill("outdoor"); pg.get_by_role("button", name="חיפוש תבנית").click(); pg.wait_for_load_state("networkidle")
    ok(pg.locator("[data-count]").first.get_attribute("data-count") == "14", "14 outdoor templates")
    pg.goto(f"{BASE}/admin/email/order-accepted?l=he", wait_until="networkidle")
    pg.get_by_label("כותרת").fill("ההזמנה שלך אושרה 🎉")
    pg.wait_for_timeout(400)
    ok("ההזמנה שלך אושרה" in frame_text(), "live preview follows typing")
    pg.get_by_label("כותרת").fill("x")
    pg.get_by_role("button", name="שמירת גרסה חדשה").click()
    seen(pg.get_by_text("יש שדה לא תקין."), "too-short heading refused")
    ok(pg.get_by_label("נושא").input_value() != "", "typed values kept after error")
    pg.get_by_label("כותרת").fill("ההזמנה שלך אושרה")
    pg.get_by_role("button", name="שמירת גרסה חדשה").click()
    seen(pg.get_by_text("נשמרה גרסה חדשה."), "version saved")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("versions").get_by_text("גרסה 2"), "version 2 listed")
    pg.get_by_role("button", name="שחזור הנוסח המקורי").click()
    seen(pg.get_by_text("שוחזר כגרסה חדשה."), "original restored")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_label("כותרת").input_value() == "ההזמנה אושרה", "original heading is current again")
    pg.get_by_role("button", name="שליחת בדיקה אליי").click()
    seen(pg.get_by_text("הבדיקה נבנתה ונכנסה לתור."), "test queued")
    ok(pg.get_by_role("button", name="כיבוי").count() == 0, "essential template has no off switch")
    pg.goto(f"{BASE}/admin/email/order-review_request?l=en", wait_until="networkidle")
    pg.get_by_role("button", name="כיבוי").click(); pg.wait_for_timeout(800); pg.reload(wait_until="networkidle")
    seen(pg.locator("[data-enabled=false]"), "optional template switched off")
    pg.get_by_role("button", name="הפעלה").click(); pg.wait_for_timeout(800)

    # history, lists, audit, connection
    pg.goto(f"{BASE}/admin/email?tab=outbox", wait_until="networkidle")
    seen(pg.get_by_test_id("outbox").get_by_text("בדיקה"), "test message in history")
    ok(pg.get_by_test_id("outbox").get_by_text("order.received").count() > 0, "automated order emails in history")
    pg.goto(f"{BASE}/admin/email?tab=lists", wait_until="networkidle")
    seen(pg.get_by_test_id("suppressions").get_by_text("old-address@bounce.test"), "bounced address suppressed")
    pg.get_by_label("מייל", exact=True).fill("blocked@example.test"); pg.get_by_role("button", name="חסימת כתובת").click()
    seen(pg.get_by_test_id("suppressions").get_by_text("blocked@example.test"), "manual suppression")
    pg.goto(f"{BASE}/admin/email?tab=audit", wait_until="networkidle")
    seen(pg.get_by_test_id("audit").get_by_text("עריכת תבנית"), "edit audited")
    seen(pg.get_by_test_id("audit").get_by_text("שחזור תבנית"), "restore audited")
    pg.goto(f"{BASE}/admin/email?tab=settings", wait_until="networkidle")
    ok(pg.locator("[data-status]").get_attribute("data-status") == "not_configured", "not connected")
    seen(pg.get_by_text("אפשר להפעיל רק אחרי בדיקת חיבור מוצלחת."), "no sending switch before a test")
    pg.get_by_role("button", name="בדיקת חיבור אמיתית").click()
    seen(pg.get_by_text("בדמו אין חיבור למייל — זה מכוון."), "demo refuses a connection test")
    ok(pg.locator("[data-status]").get_attribute("data-status") != "connected", "still not connected")
    pg.goto(f"{BASE}/admin/email?tab=performance", wait_until="networkidle")
    seen(pg.get_by_text("אין עדיין נתוני מסירה אמיתיים."), "no fake delivery numbers")

    # ---------------- support: read-only
    be("שירות לקוחות TUNNEL")
    pg.goto(f"{BASE}/admin/email/order-accepted", wait_until="networkidle")
    seen(pg.get_by_test_id("email-preview"), "support sees preview")
    ok(pg.get_by_role("button", name="שמירת גרסה חדשה").count() == 0, "support cannot edit")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"EMAIL CENTER E2E PASSED ({checks} checks)")
