"""Internal approvals, automations and usage rights (Y4.7, Y4.9, Y4.10, M63), through the screens:
an employee asks and can't decide; the owner approves, can't reject without a reason, rejects with one; the employee
sees the outcome; automations are tuned and saved; usage rights show expired / ending soon / valid, can be added and
removed; another business can't open any of it. Run: DEMO_ACCESS_KEY=<key> python3 e2e/ops_suite.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-ops-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
n = str(int(time.time()))[-5:]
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
    A = f"{BASE}/he/app/gal-agency-demo"

    # employee asks
    be("נועה פרידמן")
    pg.goto(f"{A}/approvals", wait_until="networkidle")
    box = pg.get_by_test_id("approvals")
    ok(box.locator("[data-approval]").count() >= 2, "employee sees her own waiting requests")
    ok(box.get_by_role("button", name="אישור").count() == 0, "employee has no approve buttons")
    form = pg.get_by_test_id("approval-form")
    if not form.is_visible(): box.locator("summary", has_text="בקשה חדשה").click()
    form.get_by_label("סוג").select_option("purchase")
    form.get_by_label("מה צריך אישור").fill(f"מצלמת רשת לחדר הישיבות {n}")
    form.get_by_label("סכום (₪, אם יש)").fill("640")
    form.get_by_role("button", name="שליחה לאישור").click()
    expect(form.get_by_role("status")).to_have_text("נשלח לאישור.", timeout=15000); ok(True, "request sent")

    # owner decides
    be("גל ברק")
    pg.goto(f"{A}/approvals", wait_until="networkidle")
    row = pg.locator(f'[data-approval="מצלמת רשת לחדר הישיבות {n}"]'); expect(row).to_be_visible()
    ok("₪" in row.inner_text() and "640" in row.inner_text(), "amount shown")
    rej = row.locator("form").filter(has=pg.get_by_role("button", name="דחייה"))
    rej.get_by_role("button", name="דחייה").click()
    expect(rej.get_by_role("status")).to_have_text("כתבו סיבה לדחייה.", timeout=15000); ok(True, "no rejection without a reason")
    stock = pg.locator('[data-approval="חבילת תמונות מאגר לקמפיין החורף"]')
    stock.locator("form").filter(has=pg.get_by_role("button", name="אישור")).get_by_role("textbox").fill("בתוך התקציב")
    stock.get_by_role("button", name="אישור").click()
    expect(stock).to_have_count(0, timeout=15000); ok(True, "approved leaves the waiting list")
    rej.get_by_role("textbox").fill("נשתמש במצלמה הקיימת")
    rej.get_by_role("button", name="דחייה").click()
    expect(row).to_have_count(0, timeout=15000); ok(True, "rejected with a reason")
    pg.goto(f"{A}/approvals?s=all", wait_until="networkidle")
    ok(pg.locator('[data-approval="חבילת תמונות מאגר לקמפיין החורף"]').get_attribute("data-status") == "approved", "approved in history")
    ok("נשתמש במצלמה הקיימת" in pg.locator(f'[data-approval="מצלמת רשת לחדר הישיבות {n}"]').inner_text(), "reason kept")

    # automations
    pg.goto(f"{A}/automations", wait_until="networkidle")
    auto = pg.get_by_test_id("automations")
    ok(auto.locator('[data-recipe="task_due"]').get_attribute("data-on") == "1", "seeded automation on")
    ok("התראות" in auto.locator('[data-recipe="rights_expiring"]').inner_text(), "rights alerts already ran")
    r = auto.locator('[data-recipe="new_order_task"]'); r.get_by_label("פעילה").check(); r.get_by_role("button", name="שמירה").click()
    expect(r.get_by_role("status")).to_have_text("נשמר.", timeout=15000)
    pg.reload(wait_until="networkidle"); ok(auto.locator('[data-recipe="new_order_task"]').get_attribute("data-on") == "1", "turned on and kept")
    r = auto.locator('[data-recipe="new_order_task"]'); r.get_by_label("פעילה").uncheck(); r.get_by_role("button", name="שמירה").click()
    expect(r.get_by_role("status")).to_have_text("נשמר.", timeout=15000)

    # usage rights
    pg.goto(f"{A}/rights", wait_until="networkidle")
    rights = pg.get_by_test_id("rights")
    for k, v in [("expired", 1), ("soon", 2), ("open", 1)]:
        ok(re.search(rf":\s*{v}\b", rights.locator(f'[data-count="{k}"]').inner_text()) is not None, f"{k} count {v}")
    ok(rights.locator('[data-right="צילומי חנות 2025"]').get_attribute("data-state") == "expired", "expired right marked")
    rights.locator("summary", has_text="הוספת זכות שימוש").click()
    f = pg.get_by_test_id("right-form")
    f.get_by_label("מה (שם הנכס)").fill(f"אייקונים לאתר {n}")
    f.get_by_label("מקור").select_option("licensed"); f.get_by_label("סוג").select_option("design")
    f.get_by_label("מתאריך").fill("2026-12-10"); f.get_by_label("עד תאריך").fill("2026-12-01")
    f.get_by_role("button", name="שמירה").click()
    expect(f.get_by_role("status")).to_have_text("תאריך הסיום לפני ההתחלה.", timeout=15000); ok(True, "end before start refused")
    f.get_by_label("עד תאריך").fill("2027-12-01"); f.get_by_role("button", name="שמירה").click()
    expect(f.get_by_role("status")).to_have_text("נוסף.", timeout=15000)
    item = pg.locator(f'[data-right="אייקונים לאתר {n}"]'); expect(item).to_be_visible(); ok(item.get_attribute("data-state") == "valid", "added as valid")
    item.get_by_role("button", name="מחיקה").click(); expect(item).to_have_count(0, timeout=15000); ok(True, "deleted")

    # the employee sees the outcome; another business can't open any of it
    be("נועה פרידמן")
    pg.goto(f"{A}/approvals?s=all", wait_until="networkidle")
    ok(pg.locator(f'[data-approval="מצלמת רשת לחדר הישיבות {n}"]').get_attribute("data-status") == "rejected", "employee sees the rejection")
    pg.goto(f"{BASE}/he/notifications", wait_until="networkidle")
    ok(pg.get_by_text(f"הבקשה שלך: מצלמת רשת לחדר הישיבות {n}").count() >= 1, "employee notified with the request name")
    be("אורלי כהן")
    for path in ["approvals", "automations", "rights"]:
        resp = pg.goto(f"{A}/{path}", wait_until="networkidle")
        ok(resp.status == 404 or "gal-agency-demo" not in pg.url or pg.get_by_test_id(path).count() == 0, f"another business can't open {path}")
    pg.goto(f"{BASE}/en/app/orly-print-demo/approvals", wait_until="networkidle"); ok(pg.get_by_role("heading", name="Internal approvals").is_visible(), "English")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"ops_suite: {checks} checks passed")
