"""Project milestones (M53) on the demo: the agency sees the campaign's three stages (one paid, one done, one planned)
with totals; adds a stage, marks it done and bills it; records the client's payment on the collection document; the
stage turns paid by itself; a designer on the team can't bill. Run: DEMO_ACCESS_KEY=<key> python3 e2e/milestones.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-ms-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-ms-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

stage = f"התאמות לאתר {str(int(time.time()))[-4:]}"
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
    def open_project():
        pg.goto(f"{BASE}/he/app/gal-agency-demo/projects", wait_until="networkidle")
        pg.locator("a[href*='/projects/']").filter(has_text="קמפיין חורף").first.click()
        pg.wait_for_url(re.compile(r"/projects/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")

    be("גל ברק")
    open_project()
    project_url = pg.url
    ms = pg.get_by_test_id("milestones")
    seen(ms.locator('[data-milestone="קונספט וקריאייטיב"][data-status=paid]'), "seeded stage paid")
    seen(ms.locator('[data-milestone="הפקת סרטון ובאנרים"][data-status=done]'), "seeded stage done")
    seen(ms.locator('[data-milestone="הרצה ודוח ביצועים"][data-status=planned]'), "seeded stage planned")
    seen(pg.get_by_test_id("ms-summary").get_by_text("₪"), "totals")
    add = pg.get_by_test_id("ms-add"); add.locator("summary").click()
    add.get_by_label("שם השלב").fill(stage)
    add.get_by_label("סכום (₪, לפני מע״מ)").fill("1000")
    add.get_by_role("button", name="הוספה").click()
    row = ms.locator(f'[data-milestone="{stage}"]')
    expect(row).to_have_attribute("data-status", "planned", timeout=20000); ok(True, "")
    row.get_by_role("button", name="סימון כהושלם").click()
    expect(row).to_have_attribute("data-status", "done", timeout=20000); ok(True, "")
    row.get_by_role("button", name="חיוב השלב").click()
    expect(row).to_have_attribute("data-status", "billed", timeout=20000); ok(True, "")
    row.get_by_role("link", name="מסמך הגבייה").click()
    pg.wait_for_url(re.compile(r"/documents/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    ok(pg.locator("input").evaluate_all(f"els => els.some(e => (e.value || '').includes('{stage}'))"), "document line names the stage")
    seen(pg.get_by_text(re.compile(r"1,180")), "amount with VAT")
    pf = pg.get_by_test_id("doc-pay-form")
    pf.get_by_role("button", name="רישום התשלום").click()
    pg.wait_for_timeout(1500)
    pg.goto(project_url, wait_until="networkidle")
    expect(pg.get_by_test_id("milestones").locator(f'[data-milestone="{stage}"]')).to_have_attribute("data-status", "paid", timeout=20000); ok(True, "")

    be("נועה פרידמן")
    pg.goto(project_url, wait_until="networkidle")
    ms = pg.get_by_test_id("milestones")
    if ms.count():
        ok(ms.get_by_role("button", name="חיוב השלב").count() == 0, "designer can't bill")
        ok(pg.get_by_test_id("ms-add").count() == 0, "designer can't plan")

    ok(not errors, f"page errors: {errors}")
    print(f"MILESTONES E2E PASSED ({checks} checks)")
    b.close()
