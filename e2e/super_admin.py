"""Super Admin (M45) on the demo: suspend a person (they land on the suspended page) and restore; set a staff role and
take it back; open a business and an order only after writing a reason (it shows in the activity log); suspend a business
(its owner loses access) and restore; add a sub-category; publish a document version.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/super_admin.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-sa-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-sa-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def status(form, text):
    global checks
    expect(form.get_by_role("status")).to_contain_text(text, timeout=20000); checks += 1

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
    A = f"{BASE}/he/admin"
    be("מנהל/ת המערכת")

    # ---------------- people: suspend and restore
    pg.goto(A + "/users?q=customer@demo", wait_until="networkidle")
    row = pg.get_by_test_id("people").locator('[data-person="customer@demo.tunnel.test"]')
    sf = row.get_by_test_id("suspend-customer@demo.tunnel.test")
    sf.locator("input[name=reason]").fill("בדיקת השעיה בדמו"); sf.get_by_role("button", name="השעיה").click()
    seen(pg.get_by_test_id("people").locator('[data-person="customer@demo.tunnel.test"] [data-suspended]'), "suspended shown")
    be("דנה לוי")
    pg.goto(f"{BASE}/he/orders", wait_until="networkidle")
    ok("/suspended" in pg.url, f"suspended person redirected ({pg.url})")
    seen(pg.get_by_text("החשבון מושעה"), "suspended page")
    be("מנהל/ת המערכת")
    pg.goto(A + "/users?q=customer@demo", wait_until="networkidle")
    pg.get_by_test_id("people").locator('[data-person="customer@demo.tunnel.test"]').get_by_role("button", name="שחזור").click()
    expect(pg.get_by_test_id("people").locator('[data-person="customer@demo.tunnel.test"] [data-suspended]')).to_have_count(0, timeout=20000); checks += 1
    be("דנה לוי")
    pg.goto(f"{BASE}/he/orders", wait_until="networkidle")
    ok("/suspended" not in pg.url, "restored person gets in")

    # ---------------- staff role: give and take back
    be("מנהל/ת המערכת")
    pg.goto(A + "/users?q=customer@demo", wait_until="networkidle")
    rf = pg.get_by_test_id("role-customer@demo.tunnel.test"); rf.locator("select").select_option("moderator"); rf.get_by_role("button", name="שמירת תפקיד").click()
    status(rf, "התפקיד נשמר.")
    pg.goto(A + "/users?staff=1", wait_until="networkidle")
    seen(pg.get_by_test_id("people").locator('[data-person="customer@demo.tunnel.test"]').get_by_text("מודרציה"), "now staff")
    rf = pg.get_by_test_id("role-customer@demo.tunnel.test"); rf.locator("select").select_option("none"); rf.get_by_role("button", name="שמירת תפקיד").click()
    expect(pg.get_by_test_id("people").locator('[data-person="customer@demo.tunnel.test"]')).to_have_count(0, timeout=20000); checks += 1
    ok(pg.get_by_test_id("role-super-admin@demo.tunnel.test").count() == 0, "can't edit own role")

    # ---------------- business data behind a reason
    pg.goto(A + "/businesses?q=orly", wait_until="networkidle")
    biz = pg.get_by_test_id("businesses").locator('[data-org="orly-print-demo"]')
    biz.get_by_text("צפייה בנתונים פרטיים").click()
    af = biz.get_by_test_id("access-orly-print-demo"); af.get_by_label("למה צריך לראות את זה?").fill("פנייה של לקוח על איחור במשלוח")
    af.get_by_role("button", name="פתיחה ותיעוד").click()
    pg.wait_for_url(re.compile(r"/admin/businesses/[0-9a-f-]{36}$"), timeout=30000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("access-logged"), "access logged banner")
    seen(pg.get_by_test_id("members").get_by_text("orly-print-owner", exact=False).or_(pg.get_by_test_id("members").locator("li")), "members listed")
    order_href = pg.get_by_role("link", name=re.compile(r"^TN-")).first.get_attribute("href")
    pg.goto(BASE + order_href, wait_until="networkidle")
    gate = pg.get_by_test_id("access-gate"); gate.get_by_label("למה צריך לראות את זה?").fill("בדיקת מחלוקת על ההזמנה")
    gate.get_by_role("button", name="פתיחה ותיעוד").click()
    seen(pg.get_by_test_id("access-logged"), "order opened after reason")
    pg.goto(A + "/audit?a=staff.", wait_until="networkidle")
    seen(pg.get_by_test_id("audit").get_by_text("סיבה: פנייה של לקוח על איחור במשלוח"), "reason in activity log")
    seen(pg.get_by_test_id("audit").get_by_text("סיבה: בדיקת מחלוקת על ההזמנה"), "order reason in activity log")

    # ---------------- suspend a business
    pg.goto(A + "/businesses?q=north-signs", wait_until="networkidle")
    so = pg.get_by_test_id("suspend-org-north-signs-demo"); so.locator("input[name=reason]").fill("בדיקה בדמו"); so.get_by_role("button", name="השעיית העסק").click()
    seen(pg.get_by_test_id("businesses").locator('[data-org="north-signs-demo"]').get_by_text("מושעה"), "business suspended")
    be("אבי שטרן")
    pg.goto(f"{BASE}/he/app/north-signs-demo/finance", wait_until="networkidle")
    ok(pg.get_by_text("אין לך הרשאה").count() > 0 or pg.locator("[data-testid=finance-nav]").count() == 0, "suspended business loses access")
    be("מנהל/ת המערכת")
    pg.goto(A + "/businesses?q=north-signs", wait_until="networkidle")
    pg.get_by_test_id("businesses").locator('[data-org="north-signs-demo"]').get_by_role("button", name="שחזור").click()
    seen(pg.get_by_test_id("businesses").locator('[data-org="north-signs-demo"]').get_by_text("פעיל"), "business restored")

    # ---------------- categories and documents
    slug = f"e2e-labels-{int(time.time())}"
    pg.goto(A + "/categories", wait_until="networkidle")
    cat = pg.get_by_test_id("categories").locator('li[data-category="print"]').first
    cat.locator("summary").first.click()
    add = cat.get_by_test_id("addsub-print")
    add.locator("input[name=slug]").fill(slug); add.locator("input[name=he]").fill("תוויות בדיקה"); add.locator("input[name=ar]").fill("ملصقات اختبار"); add.locator("input[name=en]").fill("Test labels")
    add.get_by_role("button", name="הוספת תת־קטגוריה").click(); status(add, "הקטגוריה נשמרה.")
    pg.reload(wait_until="networkidle")
    ok(pg.locator(f'li[data-category="{slug}"]').count() == 1, "sub-category added")
    version = f"2027-01-01.{int(time.time()) % 100000}"
    pg.goto(A + "/terms", wait_until="networkidle")
    pf = pg.get_by_test_id("publish-privacy"); pf.locator("input[name=version]").fill(version); pf.get_by_role("button", name="פרסום גרסה חדשה").click()
    status(pf, "הגרסה פורסמה.")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("terms").locator('[data-doc="privacy"] [data-current]').get_attribute("data-current") == version, "new current version")

    ok(not errors, f"page errors: {errors}")
    print(f"SUPER ADMIN E2E PASSED ({checks} checks)")
    b.close()
