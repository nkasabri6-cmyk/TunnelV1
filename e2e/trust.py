"""Trust and safety (M48) on the demo: a customer reports a work and a comment (once — a second report is noted, not
duplicated); TUNNEL's moderator hides the comment and dismisses the work report; the comment disappears from the site;
a customer blocks a conversation and the business can no longer write there until it is unblocked; report links on the
business and product pages. Run: DEMO_ACCESS_KEY=<key> python3 e2e/trust.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-trust-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-trust-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

def report(scope, reason, note=None):
    scope.locator("summary").first.click()
    form = scope.locator("form").first
    form.locator("select[name=reason]").select_option(reason)
    if note: form.locator("textarea[name=note]").fill(note)
    form.get_by_role("button", name="שליחת דיווח").click()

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

    # ---------------- Dana: comment, then report the work (twice)
    be("דנה לוי")
    pg.goto(f"{BASE}/he/work?q=" + "נור חטיב", wait_until="networkidle")  # earlier tests add newer work: search for Nour's
    card = pg.get_by_test_id("work-feed").locator("li").filter(has=pg.locator("a[href*='/v/nour-design-demo']")).first
    work_url = BASE + "/he" + card.locator("a[href*='/work/']").first.get_attribute("href").replace("/he", "", 1)
    pg.goto(work_url, wait_until="networkidle")
    seen(pg.locator("button[data-share]"), "share button on the work")
    txt = f"תגובה לבדיקת דיווח {int(time.time())}"
    cf = pg.get_by_test_id("comment-form"); cf.locator("textarea").fill(txt); cf.get_by_role("button", name="שליחה").click()
    expect(pg.get_by_test_id("comments").get_by_text(txt)).to_be_visible(timeout=20000); ok(True, "")
    rw = pg.get_by_test_id("report-work")
    report(rw, "copyright", "נראה כמו לוגו שלנו")
    expect(rw.get_by_role("status")).to_have_text("הדיווח נשלח. תודה.", timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    report(pg.get_by_test_id("report-work"), "spam")
    expect(pg.get_by_test_id("report-work").get_by_role("status")).to_have_text("כבר דיווחתם על זה. הדיווח בטיפול.", timeout=20000); ok(True, "")
    pg.goto(f"{BASE}/he/v/orly-print-demo", wait_until="networkidle")
    seen(pg.get_by_test_id("report-business").locator("summary"), "report link on the business page")
    pg.goto(f"{BASE}/he/v/orly-print-demo/business-cards", wait_until="networkidle")
    seen(pg.get_by_test_id("report-offering").locator("summary"), "report link on the product page")

    # ---------------- Yossi reports Dana's comment
    be("יוסי מזרחי")
    pg.goto(work_url, wait_until="networkidle")
    li = pg.get_by_test_id("comments").locator("li").filter(has_text=txt)
    report(li, "spam", "תגובה לא קשורה")
    expect(li.get_by_role("status")).to_have_text("הדיווח נשלח. תודה.", timeout=20000); ok(True, "")

    # ---------------- moderator: hide the comment, dismiss the work report
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/reports", wait_until="networkidle")
    seen(pg.locator("nav a[href$='/admin/reports']"), "reports in the admin menu")
    rows = pg.get_by_test_id("reports")
    c_row = rows.locator("li[data-kind=comment]").filter(has_text=txt[:40]).first
    seen(c_row.get_by_text("ספאם"), "comment report with reason")
    w_row = rows.locator("li[data-kind=work]").filter(has_text="נראה כמו לוגו שלנו").first
    seen(w_row.get_by_text("הפרת זכויות יוצרים"), "work report with reason and note")
    c_row.get_by_placeholder("נימוק (נשמר ביומן)").fill("תגובת ספאם")
    c_row.get_by_role("button", name="הסתרה מהאתר").click()
    expect(rows.locator("li[data-kind=comment]").filter(has_text=txt[:40])).to_have_count(0, timeout=20000); ok(True, "")
    w_row = rows.locator("li[data-kind=work]").filter(has_text="נראה כמו לוגו שלנו").first
    w_row.get_by_role("button", name="דחיית הדיווח").click()
    expect(rows.locator("li[data-kind=work]").filter(has_text="נראה כמו לוגו שלנו")).to_have_count(0, timeout=20000); ok(True, "")
    pg.goto(f"{BASE}/he/admin/reports?s=actioned", wait_until="networkidle")
    seen(pg.get_by_test_id("reports").get_by_text("תגובת ספאם"), "decision note in the hidden tab")
    pg.goto(f"{BASE}/he/admin/reports?s=dismissed", wait_until="networkidle")
    seen(pg.get_by_test_id("reports").locator("li[data-kind=work]"), "dismissed tab")
    pg.goto(f"{BASE}/he/admin/audit", wait_until="networkidle")
    seen(pg.get_by_text("moderation.hide"), "decision in the activity log")

    # ---------------- the comment is gone, the work stays
    be("דנה לוי")
    pg.goto(work_url, wait_until="networkidle")
    seen(pg.get_by_test_id("work-media").locator("img"), "work still published")
    ok(pg.get_by_test_id("comments").get_by_text(txt).count() == 0, "hidden comment not shown")

    # ---------------- blocking a conversation
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/messages", wait_until="networkidle")
    pg.get_by_role("link", name=re.compile("שאלה על אריזות")).first.click()
    pg.wait_for_url(re.compile(r"/messages/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    conv = pg.url.rstrip("/").split("/")[-1]
    pg.get_by_test_id("conv-safety").get_by_role("button", name="חסימת השיחה").click()
    expect(pg.get_by_test_id("conv-safety").get_by_role("status")).to_have_text("השיחה נחסמה.", timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("blocked-by-me"), "blocker sees the notice")
    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/messages/{conv}", wait_until="networkidle")
    seen(pg.get_by_test_id("blocked-by-them"), "business can't write in a blocked conversation")
    ok(pg.locator("textarea[name=body]").count() == 0, "no message box while blocked")
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/messages/{conv}", wait_until="networkidle")
    pg.get_by_test_id("conv-safety").get_by_role("button", name="ביטול החסימה").click()
    expect(pg.get_by_test_id("conv-safety").get_by_role("status")).to_have_text("החסימה בוטלה.", timeout=20000); ok(True, "")
    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/messages/{conv}", wait_until="networkidle")
    ok(pg.get_by_test_id("blocked-by-them").count() == 0, "unblocked: business can write again")

    ok(not errors, f"page errors: {errors}")
    print(f"TRUST E2E PASSED ({checks} checks)")
    b.close()
