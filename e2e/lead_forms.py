"""Lead forms (M57) on the demo: the agency sees conversions by source (with the won deal) and cost per customer;
builds a tracked link; a visitor opens it, the hidden source is kept, the form validates the phone and sends; the
lead shows up in the CRM with its source and in the conversions table; a new form can be created.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/lead_forms.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-lead-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-lead-{checks}.png", full_page=True); raise AssertionError(msg)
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
    F = f"{BASE}/he/app/gal-agency-demo/clients/forms"

    be("גל ברק")
    pg.goto(F, wait_until="networkidle")
    seen(pg.get_by_test_id("clients-nav").locator("a[aria-current=page]").filter(has_text="טפסי לידים"), "forms tab")
    conv = pg.get_by_test_id("conversions")
    row = conv.locator('tr[data-source="instagram"]')
    seen(row, "instagram source")
    ok("2" in row.locator("td").nth(2).inner_text() and "1" in row.locator("td").nth(3).inner_text(), "2 leads, 1 won from instagram")
    seen(conv.locator('tr[data-source="google"]'), "google source")
    ub = pg.get_by_test_id("lead-forms").locator('[data-form="instagram-audit"]').get_by_test_id("utm-builder")
    ub.get_by_label("קמפיין (campaign)").fill(f"spring{n}")
    url = ub.get_by_test_id("utm-url").inner_text()
    ok(f"utm_campaign=spring{n}" in url and "utm_source=instagram" in url, "tracked link built")

    # a visitor arrives through the tracked link (a fresh browser, not signed in)
    v = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    v.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    v.goto(f"{BASE}/he/f/gal-agency-demo/instagram-audit?utm_source=tiktok&utm_medium=social&utm_campaign=spring{n}", wait_until="networkidle")
    expect(v.locator("h1")).to_contain_text("בדיקת אינסטגרם"); ok(True, "")
    lf = v.get_by_test_id("lead-form")
    lf.get_by_label("שם מלא").fill(f"קפה בדיקה {n}")
    lf.get_by_label("טלפון").fill("abc")
    lf.get_by_role("button", name="שליחה").click()
    ok(lf.get_by_label("טלפון").evaluate("e => !e.checkValidity()"), "phone validated")
    lf.get_by_label("טלפון").fill("050-5550000")
    lf.get_by_role("button", name="שליחה").click()
    expect(v.get_by_test_id("lead-thanks")).to_contain_text("נחזור אליכם", timeout=20000); ok(True, "")
    v.close()

    pg.goto(F, wait_until="networkidle")
    seen(pg.get_by_test_id("conversions").locator('tr[data-source="tiktok"]').filter(has_text=f"spring{n}"), "new lead counted under its source and campaign")
    pg.goto(f"{BASE}/he/app/gal-agency-demo/clients/pipeline", wait_until="networkidle")
    seen(pg.get_by_text(f"קפה בדיקה {n}"), "lead in the pipeline")

    pg.goto(F, wait_until="networkidle")
    nf = pg.get_by_test_id("new-form"); nf.locator("summary").click()
    nf.get_by_label("כותרת").fill(f"מבצע אביב {n}")
    nf.get_by_label("כתובת (אותיות לטיניות)").fill(f"spring-{n}")
    nf.get_by_role("button", name="יצירת טופס").click()
    expect(nf.get_by_role("status")).to_have_text("הטופס נוצר.", timeout=20000); ok(True, "")
    r = pg.goto(f"{BASE}/he/f/gal-agency-demo/spring-{n}", wait_until="networkidle")
    ok(r.status == 200, "new form page is live")
    r = pg.goto(f"{BASE}/he/f/gal-agency-demo/does-not-exist", wait_until="networkidle")
    ok(r.status == 404, "unknown form is 404")

    ok(not errors, f"page errors: {errors}")
    print(f"LEAD FORMS E2E PASSED ({checks} checks)")
    b.close()
