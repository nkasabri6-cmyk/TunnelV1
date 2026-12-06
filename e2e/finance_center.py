"""Finance center (M42) on the demo, as the agency owner: collection (record a payment, reminders), supplier bills
(pay, add), recurring items (add and post), budget vs actual, cash-flow forecast, reports with the media budget kept
apart, CSV export, the payment block on a document; a designer has no access. Run: DEMO_ACCESS_KEY=<key> python3 e2e/finance_center.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-fin-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-fin-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def status(form, text):
    global checks
    expect(form.get_by_role("status")).to_contain_text(text, timeout=20000); checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    F = f"{BASE}/he/app/gal-agency-demo/finance"
    be("גל ברק")
    pg.goto(F, wait_until="networkidle")
    nav = pg.get_by_test_id("finance-nav")
    for tab in ["גבייה", "תשלומים לספקים", "קבועים ומנויים", "תקציב מול ביצוע", "תזרים צפוי", "דוחות"]:
        seen(nav.get_by_role("link", name=tab), f"tab {tab}")

    # ---------------- collection
    pg.goto(F + "/receivables", wait_until="networkidle")
    total = int(pg.locator("[data-total]").get_attribute("data-total"))
    ok(total == 590000 + 472000, f"outstanding {total}")
    seen(pg.locator('[data-bucket="late30"]').get_by_text("₪"), "late bucket")
    late = pg.get_by_test_id("receivables").locator("li").filter(has_text="ימי איחור").first
    seen(late.get_by_text("תזכורת אחת"), "seeded phone reminder")
    late.get_by_text("רישום תשלום שהתקבל").click()
    f = late.locator("form").first
    f.get_by_label("אסמכתא").fill("העברה 5120")
    f.get_by_role("button", name="רישום התשלום").click()
    # paid in full: the record leaves the list
    expect(pg.get_by_test_id("receivables").locator("li").filter(has_text="ימי איחור")).to_have_count(0, timeout=20000); checks += 1
    pg.reload(wait_until="networkidle")
    ok(int(pg.locator("[data-total]").get_attribute("data-total")) == 472000, "paid off the list")
    bakery = pg.get_by_test_id("receivables").locator("li").filter(has_text="יוסי מזרחי").first
    bakery.get_by_text("תזכורת תשלום").click()
    r = bakery.locator("form").nth(1)
    r.get_by_role("button", name="שליחה / רישום תזכורת").click()
    status(r, "התזכורת נכנסה לתור השליחה.")
    r.get_by_role("button", name="שליחה / רישום תזכורת").click()
    status(r, "כבר נשלח מייל תזכורת היום")
    # partial payment shows on the document, with the internal-record notice
    href = bakery.get_by_role("link", name=re.compile("רישום חשבונית")).get_attribute("href")
    pg.goto(BASE + href, wait_until="networkidle")
    d = pg.get_by_test_id("doc-payments")
    seen(d.get_by_text("אינו חשבונית מס"), "not a tax invoice")
    pf = pg.get_by_test_id("doc-pay-form"); pf.get_by_label("סכום שהתקבל (כולל מע״מ) ₪").fill("2000")
    pf.get_by_role("button", name="רישום התשלום").click(); status(pf, "התשלום נרשם.")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("doc-payments").locator("[data-balance]").get_attribute("data-balance") == "272000", "balance after partial")
    pf = pg.get_by_test_id("doc-pay-form"); pf.get_by_label("סכום שהתקבל (כולל מע״מ) ₪").fill("5000")
    pf.get_by_role("button", name="רישום התשלום").click(); status(pf, "גבוה מהיתרה")

    # ---------------- bills
    pg.goto(F + "/bills", wait_until="networkidle")
    seen(pg.get_by_test_id("bills").locator('[data-bill="עריכת 8 ריילס"]').get_by_text("באיחור"), "late bill")
    pb = pg.get_by_test_id("bills").locator('[data-bill="עריכת 8 ריילס"]').locator("form").first
    pb.get_by_role("button", name="סימון כשולם").click()
    expect(pg.get_by_test_id("bills").locator('[data-bill="עריכת 8 ריילס"]')).to_have_count(0, timeout=20000); checks += 1
    pg.goto(F + "/bills?show=paid", wait_until="networkidle")
    seen(pg.get_by_test_id("bills").locator('[data-bill="עריכת 8 ריילס"]'), "bill in paid list")
    pg.goto(F + "/bills", wait_until="networkidle")
    bf = pg.get_by_test_id("bill-form")
    bf.get_by_label("על מה").fill("צילום מוצר — סדרה 2"); bf.get_by_label("סכום ₪").fill("1180")
    bf.get_by_label("לתשלום עד").fill("2030-01-15")
    bf.get_by_role("button", name="שמירת החשבון").click(); status(bf, "החשבון נשמר.")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("bills").locator('[data-bill="צילום מוצר — סדרה 2"]').get_by_text(re.compile(r"1,180\.00")), "new bill listed with VAT")

    # ---------------- recurring
    pg.goto(F + "/recurring", wait_until="networkidle")
    rf = pg.get_by_test_id("recurring-form")
    rf.get_by_label("שם (למשל").fill("Figma Professional"); rf.get_by_label("סכום לפני מע״מ ₪").fill("60")
    rf.get_by_label("קטגוריה").select_option("software"); rf.get_by_label("מנוי לתוכנה או שירות").check()
    rf.get_by_role("button", name="שמירה").click(); status(rf, "הפריט החוזר נשמר.")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_text("פריט אחד הגיע מועדו"), "one item due")
    pr = pg.get_by_test_id("post-recurring"); pr.get_by_role("button", name="רישום עכשיו").click()
    seen(pg.get_by_text("הכול רשום עד היום."), "nothing left to post")
    seen(pg.get_by_test_id("recurring").locator('[data-item="ריטיינר חודשי — רשת צעד"]').get_by_text("מפיק רישום חשבונית"), "retainer issues documents")
    pg.goto(F, wait_until="networkidle")
    seen(pg.locator("li", has_text="Figma Professional").get_by_text("קבוע"), "posted entry in the ledger")

    # ---------------- budget
    pg.goto(F + "/budget", wait_until="networkidle")
    sw = pg.get_by_test_id("budget-expense").locator('[data-category="software"]')
    seen(sw, "software budget row")
    bud = pg.get_by_test_id("budget-form"); bud.get_by_label("קטגוריה").select_option("advertising"); bud.get_by_label("תקציב לפני מע״מ ₪").fill("1000")
    bud.get_by_role("button", name="שמירת התקציב").click(); status(bud, "התקציב נשמר.")
    pg.reload(wait_until="networkidle")
    adv = pg.get_by_test_id("budget-expense").locator('[data-category="advertising"]')
    ok(adv.count() == 1 and adv.get_attribute("data-pct") == "0", "media spend not counted in budget actuals")

    # ---------------- cash flow
    pg.goto(F + "/cashflow?months=3&opening=10000", wait_until="networkidle")
    rows = pg.get_by_test_id("cashflow").locator("tbody tr")
    ok(rows.count() == 3, "three months")
    ok(int(rows.first.get_attribute("data-in")) >= 272000, "open balance expected this month")

    # ---------------- reports + export
    pg.goto(F + "/reports", wait_until="networkidle")
    held = pg.get_by_test_id("media-summary").locator("[data-held]").get_attribute("data-held")
    ok(held == "500000", f"media held {held}")
    seen(pg.get_by_test_id("report-contact-income").get_by_text("רינת שגב"), "income by client")
    exp = pg.get_by_test_id("export-csv").get_attribute("href")
    res = ctx.request.get(BASE + exp)
    body = res.text()
    ok(res.status == 200 and "text/csv" in res.headers.get("content-type", "") and body.lstrip("﻿").startswith("date,kind,category"), "csv export")
    ok("Meta Ads" in body and ",yes" in body, "media rows flagged in export")

    # ---------------- designer has no finance access
    be("נועה פרידמן")
    pg.goto(F + "/receivables", wait_until="networkidle")
    seen(pg.get_by_text("אין לך הרשאה לכספים"), "designer blocked")
    res = ctx.request.get(BASE + exp)
    ok(res.status == 403 or "Meta Ads" not in res.text(), "designer can't export")

    ok(not errors, f"page errors: {errors}")
    print(f"FINANCE CENTER E2E PASSED ({checks} checks)")
    b.close()
