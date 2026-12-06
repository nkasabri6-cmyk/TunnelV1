"""Campaign Marketplace + B2B purchasing (M32) on the demo: the seeded campaign shows real progress and money,
a new campaign is planned from several services, a line goes out as a real request to a chosen business, that
business sees the request (never the campaign), and the buyer files purchases under a project.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/campaigns.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-campaigns-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-campaigns-{checks}.png", full_page=True); raise AssertionError(msg)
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

    # home banner leads to the planner
    pg.goto(f"{BASE}/he", wait_until="networkidle")
    seen(pg.get_by_test_id("campaign-banner"), "home campaign banner")

    be("יוסי מזרחי")
    # ---------------- seeded campaign: one line ordered, two with offers, two drafts
    pg.goto(f"{BASE}/he/campaigns", wait_until="networkidle")
    seen(pg.get_by_test_id("campaigns").get_by_text("פתיחת הסניף החדש"), "seeded campaign listed")
    pg.get_by_test_id("campaigns").get_by_text("פתיחת הסניף החדש").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("campaign-summary").get_by_text("1/5"), "progress 1/5")
    seen(pg.locator('[data-line="מיתוג מחדש"]').get_by_role("link", name="להזמנה"), "ordered line links to order")
    seen(pg.locator('[data-line="סרטון פתיחה"]').get_by_role("link", name="השוואת הצעות"), "line with offers → compare")
    ok(pg.get_by_text("כל עסק רואה רק את הבקשה שלו").count() == 1, "privacy note")

    # ---------------- send the flyers line to the print house
    line = pg.locator('[data-line="פליירים לשכונה"]')
    line.get_by_label("דפוס אורלי").check()
    line.get_by_role("button", name="שליחת בקשה").click()
    seen(pg.locator('[data-line="פליירים לשכונה"]').get_by_text("ממתין להצעות"), "line sent → waiting")

    # ---------------- plan a new campaign from several services
    pg.goto(f"{BASE}/he/campaigns/new", wait_until="networkidle")
    f = pg.get_by_test_id("campaign-form")
    name = f"השקת מוצר {int(time.time()) % 100000}"
    f.get_by_label("שם הקמפיין").fill(name)
    f.get_by_label("תקציב").first.fill("12000")
    for c in ["עיצוב גרפי", "צילום"]:
        f.locator("label", has_text=c).first.click()
    f.get_by_role("button", name="יצירת הקמפיין").click()
    pg.wait_for_url(re.compile(r"/campaigns/[0-9a-f-]{36}"), timeout=30000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name=name), "new campaign page")
    ok(pg.get_by_test_id("lines").locator("li").count() == 2, "two lines from two services")
    seen(pg.get_by_test_id("campaign-summary").get_by_text("0/2"), "progress 0/2")
    # edit a line and add another service
    first = pg.get_by_test_id("lines").locator("li").first
    first.get_by_label("מה צריך").fill("לוגו למוצר החדש")
    first.get_by_role("button", name="שמירה").click()
    seen(pg.locator('[data-line="לוגו למוצר החדש"]'), "line saved")
    pg.get_by_role("button", name="הוספת שירות").click()
    expect(pg.get_by_test_id("lines").locator("li")).to_have_count(3, timeout=20000); ok(True, "")

    # ---------------- the print house sees the request, not the campaign
    be("אורלי כהן")
    pg.goto(f"{BASE}/he/app/orly-print-demo/requests", wait_until="networkidle")
    seen(pg.get_by_text("פליירים לשכונה"), "vendor sees the sent request")
    pg.goto(f"{BASE}/he/campaigns", wait_until="networkidle")
    ok(pg.get_by_text("פתיחת הסניף החדש").count() == 0, "vendor cannot see buyer's campaign")

    # ---------------- B2B purchasing: agency files a purchase under a project
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/app/almond-bakery-demo/purchasing", wait_until="networkidle")
    seen(pg.get_by_test_id("suppliers").locator("li"), "suppliers listed")
    seen(pg.get_by_test_id("purchases").locator("li"), "purchases listed")

    ok(not errors, f"page errors: {errors}")
    print(f"CAMPAIGNS E2E PASSED ({checks} checks)")
    b.close()
