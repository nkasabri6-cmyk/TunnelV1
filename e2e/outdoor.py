"""TUNNEL Outdoor E2E on the demo, end to end:
customer map + filters + availability → site card → multi-company campaign → server prices → send (one order per company)
→ double booking refused → company accepts (calendar confirmed) → bulk price change, manual booking, occupancy grid,
Excel/CSV import, CSV export, fault for the field crew, reports → installer sees his fault → Super Admin oversight.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/outdoor.py"""
import os, re, tempfile
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c:
        pg.screenshot(path=f"/tmp/e2e-fail-outdoor-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-outdoor-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    pg = ctx.new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    def count():
        pg.wait_for_timeout(300)
        return int(pg.get_by_test_id("outdoor-count").get_attribute("data-count"))
    def open_card(i=0):
        try: pg.get_by_test_id("site-card").nth(i).wait_for(timeout=15000)
        except Exception: pg.screenshot(path="/tmp/e2e-fail-outdoor-card.png", full_page=True); raise
        pg.get_by_test_id("site-card").nth(i).evaluate("e => e.click()")
        seen(pg.get_by_test_id("site-sheet"), "site sheet opens")
        expect(pg.get_by_test_id("availability").locator("button")).to_have_count(12, timeout=20000)

    # ------------------------------------------------------------------ customer: map, filters, availability
    be("דנה לוי")
    pg.evaluate("localStorage.removeItem('tunnel.outdoor.campaign.v1')")
    pg.goto(f"{BASE}/outdoor", wait_until="networkidle")
    seen(pg.get_by_role("heading", name="שלטי חוצות ומסכים"), "outdoor page")
    seen(pg.get_by_test_id("outdoor-map"), "interactive map")
    expect(pg.locator(".tn-pin, .tn-cluster").first).to_be_visible(timeout=20000)
    ok(pg.locator(".tn-cluster").count() >= 1, "pins are clustered at country zoom")
    clusters = pg.locator(".tn-cluster").count()
    pg.locator(".tn-cluster").first.evaluate("e => e.click()"); pg.wait_for_timeout(1500)
    ok(pg.locator(".tn-pin, .tn-cluster").count() >= 1, "clicking a cluster zooms in to its sites")
    pg.wait_for_timeout(1500)
    free_n = count()
    pg.get_by_role("button", name="פנויים בתאריכים").click()
    all_n = count()
    ok(all_n >= 45 and all_n > free_n, f"availability filter hides taken sites ({free_n} free of {all_n})")
    pg.get_by_role("button", name="פנויים בתאריכים").click()
    pg.get_by_label("עיר", exact=True).select_option("תל אביב")
    tlv = count(); ok(0 < tlv < free_n, f"city filter ({tlv})")
    pg.get_by_role("button", name="דיגיטליים").click()
    ok(0 < count() <= tlv, "digital filter")
    pg.get_by_role("button", name="דיגיטליים").click()

    # pick a Tel Aviv site (screens company) and a Haifa site (outdoor company)
    open_card(0)
    seen(pg.get_by_test_id("site-total"), "period price in the card")
    pg.get_by_role("button", name="הוספה לקמפיין").click()
    seen(pg.get_by_test_id("campaign-tray").get_by_text("שלט אחד בקמפיין"), "tray shows one site")
    pg.get_by_label("עיר", exact=True).select_option("ירושלים")
    ok(count() >= 1, "free Jerusalem sites")
    open_card(0)
    pg.get_by_role("button", name="הוספה לקמפיין").click()
    seen(pg.get_by_test_id("campaign-tray").get_by_text("2 שלטים בקמפיין"), "tray shows two sites")

    # ------------------------------------------------------------------ campaign review and send
    pg.get_by_role("link", name="לסקירת הקמפיין").click(); pg.wait_for_load_state("networkidle")
    expect(pg.get_by_test_id("campaign-row")).to_have_count(2, timeout=20000)
    seen(pg.get_by_text("2 חברות"), "two companies in one campaign")
    seen(pg.get_by_test_id("campaign-total"), "campaign total with VAT")
    pg.get_by_label("שם הקמפיין").fill("E2E — קמפיין חיפה ותל אביב")
    pg.get_by_role("button", name="שליחת הקמפיין לחברות").click()
    pg.wait_for_url(re.compile(r"/outdoor/campaigns/[0-9a-f-]{36}"), timeout=30000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("הקמפיין נשלח ל-2 חברות"), "sent to two companies")
    expect(pg.get_by_test_id("campaign-order")).to_have_count(2, timeout=20000)
    ok(pg.get_by_text("ממתינה לאישור הספק").count() == 2, "both orders wait for the companies")
    campaign_url = pg.url.split("?")[0]

    # ------------------------------------------------------------------ the same site cannot be taken twice
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/outdoor", wait_until="networkidle"); pg.wait_for_timeout(1500)
    ok(count() < free_n, "the campaign's sites are no longer free on those dates")
    ok(pg.get_by_test_id("campaign-tray").count() == 0, "the sent campaign left the tray")
    pg.get_by_role("button", name="פנויים בתאריכים").click()
    pg.get_by_label("עיר", exact=True).select_option("ירושלים")
    pg.get_by_test_id("site-card").filter(has_text="תפוס בתאריכים שבחרתם").first.evaluate("e => e.click()")
    seen(pg.get_by_text("השלט תפוס בחלק מהתאריכים"), "taken dates explained in the card")
    ok(pg.get_by_test_id("site-sheet").get_by_role("button", name=re.compile("לקמפיין")).is_disabled(), "cannot add a taken site")
    pg.keyboard.press("Escape")

    # ------------------------------------------------------------------ outdoor company
    be("מירב אלון")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor", wait_until="networkidle")
    seen(pg.get_by_text("תפוסה היום"), "occupancy KPI")
    seen(pg.get_by_text("בקשות ממתינות"), "pending requests KPI")
    rows = pg.locator("tbody tr"); ok(rows.count() >= 30, f"inventory table ({rows.count()})")
    first_price = rows.nth(0).locator("td").nth(5).inner_text()
    rows.nth(0).locator("input[type=checkbox]").check(); rows.nth(1).locator("input[type=checkbox]").check()
    seen(pg.get_by_test_id("bulk-bar").get_by_text("2 נבחרו"), "bulk selection")
    pg.get_by_test_id("bulk-bar").get_by_label("אחוז (למשל 10 או ‎-5)").fill("10")
    pg.get_by_test_id("bulk-bar").get_by_role("button", name="ביצוע").click()
    seen(pg.get_by_text("2 שלטים עודכנו."), "bulk price change")
    pg.reload(wait_until="networkidle")
    ok(pg.locator("tbody tr").nth(0).locator("td").nth(5).inner_text() != first_price, "price changed in the table")

    # the new campaign order: accept it → calendar confirmed
    pg.goto(campaign_url, wait_until="networkidle")  # the company may read the campaign it is part of
    order_link = pg.get_by_test_id("campaign-order").filter(has_text="מדיה חוצות ישראל").get_by_role("link", name="פרטי ההזמנה")
    oid = order_link.get_attribute("href").rstrip("/").split("/")[-1]
    pg.goto(f"{BASE}/app/outdoor-il-demo/orders/{oid}", wait_until="networkidle")
    seen(pg.get_by_text("תקופה:").or_(pg.get_by_text("תקופה")), "order shows the booking period")
    pg.get_by_role("button", name="אישור ההזמנה").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("button", name="הדפסה והתקנה בתהליך"), "outdoor next step after accepting")

    # one site: add a manual booking, calendar strip
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor", wait_until="networkidle")
    pg.locator("tbody tr").nth(3).locator("a").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("site-calendar"), "site occupancy strip")
    before = pg.get_by_test_id("booking-row").count()
    pg.locator("#bk-kind").select_option("manual"); pg.locator("#bk-client").fill("לקוח טלפוני E2E")
    pg.locator("#bk-starts").fill("2030-03-01"); pg.locator("#bk-ends").fill("2030-03-14")
    pg.get_by_role("button", name="הוספה ליומן").click()
    seen(pg.get_by_text("נוספה הזמנה אחת."), "manual booking added")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("booking-row").count() == before + 1, "booking listed")
    pg.locator("#bk-kind").select_option("block")
    pg.locator("#bk-starts").fill("2030-03-05"); pg.locator("#bk-ends").fill("2030-03-07")
    pg.get_by_role("button", name="הוספה ליומן").click()
    seen(pg.get_by_text("השלט תפוס בתאריכים האלה."), "double booking refused for the company too")

    # occupancy grid, reports
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/calendar", wait_until="networkidle")
    seen(pg.get_by_test_id("occupancy-grid"), "occupancy grid")
    ok(pg.get_by_test_id("occupancy-grid").locator("tbody tr").count() >= 25, "every site in the grid")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/reports?p=next90", wait_until="networkidle")
    seen(pg.get_by_test_id("report-kpis").get_by_text("עמלת TUNNEL"), "reports with commission")
    seen(pg.get_by_role("heading", name="לפי עיר"), "report by city")

    # import from Excel (CSV) with a bad row; export
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/import", wait_until="networkidle")
    f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8")
    f.write("קוד,שם,עיר,מחיר לשבוע,סוג,קו רוחב,קו אורך\nE2E-001,שלט ייבוא,טבריה,2400,billboard,32.79,35.53\nE2E-002,שורה שגויה,טבריה,abc,zeppelin,,\n"); f.close()
    pg.get_by_test_id("import-file").set_input_files(f.name)
    seen(pg.get_by_text("1 שורות מוכנות · 1 עם בעיות"), "import preview with problems")
    pg.get_by_role("button", name="ייבוא 1 שלטים").click()
    seen(pg.get_by_text("נוספו 1, עודכנו 0."), "import done")
    csv = pg.request.get(f"{BASE}/he/app/outdoor-il-demo/outdoor/export")
    body = csv.text()
    ok(csv.status == 200 and "E2E-001" in body and body.lstrip("﻿").startswith("code,name"), "CSV export with the imported site")
    other = pg.request.get(f"{BASE}/he/app/metro-screens-demo/outdoor/export")
    ok(other.status == 404, "cannot export another company's inventory")

    # fault for the field crew
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/issues", wait_until="networkidle")
    pg.locator("#is-kind").select_option("damage"); pg.locator("#is-title").fill("E2E — שלט קרוע")
    crew = pg.locator("#is-assignee option").evaluate_all("os => os.filter(o => /סאמר|سامر|Samer/.test(o.textContent)).map(o => o.value)")
    ok(len(crew) == 1, "field crew member in the assignee list")
    pg.locator("#is-assignee").select_option(crew[0])
    pg.get_by_role("button", name="דיווח תקלה").click()
    seen(pg.get_by_text("התקלה נרשמה."), "fault reported")

    # ------------------------------------------------------------------ customer sees the confirmation
    be("דנה לוי")
    pg.goto(campaign_url, wait_until="networkidle")
    seen(pg.get_by_test_id("campaign-order").filter(has_text="מדיה חוצות ישראל").get_by_text("אושרה"), "customer sees the company confirmed")
    seen(pg.get_by_role("button", name="הדפסה / PDF"), "printable proposal")

    # ------------------------------------------------------------------ installer and Super Admin
    be("סאמר עודה")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/issues", wait_until="networkidle")
    seen(pg.get_by_test_id("issue").filter(has_text="E2E — שלט קרוע").get_by_text("שלי"), "installer sees his fault")
    ok(pg.get_by_role("link", name="הוספת שלט").count() == 0, "installer cannot add sites")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/import", wait_until="networkidle")
    ok(pg.get_by_test_id("import-file").count() == 0, "installer cannot import")
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/admin/outdoor", wait_until="networkidle")
    ok(pg.get_by_test_id("admin-outdoor-companies").locator("tbody tr").count() >= 2, "Super Admin sees both companies")
    seen(pg.get_by_text("עמלה").first, "commission column")

    ok(not errors, f"no page errors: {errors[:3]}")
    b.close()
print(f"E2E OUTDOOR PASSED ({checks} checks)")
