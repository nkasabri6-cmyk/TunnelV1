"""Support completion (M50) on the demo: the customer attaches a file to a support request and escalates it to a
manager; TUNNEL sees it as escalated and resolves it; the customer rates the help once; managers see the service rating.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/support_plus.py"""
import os, re, tempfile
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-sup-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-sup-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

shot = os.path.join(tempfile.mkdtemp(), "screenshot-invite-error.png")
with open(shot, "wb") as f:  # 1×1 PNG
    f.write(bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                          "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"))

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

    # ---------------- customer: attach and escalate
    be("דנה לוי")
    pg.goto(f"{BASE}/he/app/dana-levi-demo/support", wait_until="networkidle")
    pg.get_by_role("link", name=re.compile("איך מוסיפים עוד משתמש")).first.click()
    pg.wait_for_url(re.compile(r"/support/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    url = pg.url
    files = pg.get_by_test_id("ticket-files")
    seen(files.get_by_text("אין קבצים מצורפים."), "no files yet")
    files.locator("input[type=file]").set_input_files(shot)
    expect(files.get_by_text("screenshot-invite-error.png")).to_be_visible(timeout=30000); ok(True, "")
    esc = pg.get_by_test_id("escalate")
    esc.locator("summary").click()
    esc.get_by_role("button", name="העברה למנהל").click()
    pg.wait_for_timeout(500)
    ok(esc.locator("textarea").evaluate("e => !e.checkValidity()"), "reason required")
    esc.locator("textarea").fill("כבר יומיים בלי פתרון, צריך מישהו שיבדוק את ההרשאות")
    esc.get_by_role("button", name="העברה למנהל").click()
    pg.wait_for_timeout(1500); pg.reload(wait_until="networkidle")  # the form leaves the page once the request is escalated
    seen(pg.get_by_test_id("escalated"), "escalated badge")
    seen(pg.get_by_text("⚑ כבר יומיים בלי פתרון"), "reason in the thread")
    ok(pg.get_by_test_id("escalate").count() == 0, "can't escalate twice")

    # ---------------- TUNNEL: escalated filter, resolve
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/support?status=active&esc=1", wait_until="networkidle")
    row = pg.get_by_role("link").filter(has_text="איך מוסיפים עוד משתמש")
    seen(row.get_by_text("הועבר למנהל"), "escalated in the TUNNEL list")
    row.first.click()
    pg.wait_for_url(re.compile(r"/admin/support/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("ticket-files").get_by_text("screenshot-invite-error.png"), "TUNNEL sees the attachment")
    seen(pg.get_by_text("סיבת ההעברה"), "escalation reason for TUNNEL")
    pg.get_by_role("button", name="הבעיה נפתרה").first.click()
    pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(800)

    # ---------------- customer rates once
    be("דנה לוי")
    pg.goto(url, wait_until="networkidle")
    rf = pg.get_by_test_id("rate-form")
    rf.locator("label").filter(has_text="5 ★").click()
    rf.locator("textarea").fill("טיפול מהיר אחרי ההעברה")
    rf.get_by_role("button", name="שליחת דירוג").click()
    pg.wait_for_timeout(1500)
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("ticket-rated").get_by_text("דירגתם 5 מתוך 5"), "rating kept, no second form")
    ok(pg.get_by_test_id("rate-form").count() == 0, "can't rate twice")

    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/support", wait_until="networkidle")
    seen(pg.get_by_test_id("support-quality").get_by_text(re.compile(r"מתוך 5")), "service rating for TUNNEL")

    ok(not errors, f"page errors: {errors}")
    print(f"SUPPORT PLUS E2E PASSED ({checks} checks)")
    b.close()
