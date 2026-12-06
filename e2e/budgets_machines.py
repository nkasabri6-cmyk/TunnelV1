"""Project budgets and machine assignment (13.1, 13.3, 13.6, 13.9 — M64): the agency's campaign shows planned vs
actual per line, a line is added and removed; the print house assigns a production run to a free machine
automatically, and a second click is not offered. Run: DEMO_ACCESS_KEY=<key> python3 e2e/budgets_machines.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-budget-{checks}.png", full_page=True); raise AssertionError(msg)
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
    be("גל ברק")
    pg.goto(f"{BASE}/he/app/gal-agency-demo/projects", wait_until="networkidle")
    pg.get_by_role("link", name=re.compile("קמפיין חורף — רשת צעד")).first.click(); pg.wait_for_url(re.compile(r"/projects/[0-9a-f-]{36}")); pg.wait_for_load_state("networkidle")
    bud = pg.get_by_test_id("project-budget"); expect(bud).to_be_visible()
    ok(bud.locator("[data-budget]").count() >= 4, "seeded budget lines")
    planned = int(bud.locator("[data-total-planned]").get_attribute("data-total-planned"))
    ok(planned == 2750000, f"planned total ₪27,500: {planned}")
    f = pg.get_by_test_id("budget-form")
    f.get_by_label("קטגוריה").select_option("location"); f.get_by_label("שורה").fill(f"סטודיו ליום צילום {n}"); f.get_by_label("מתוכנן (₪)").fill("1800")
    f.get_by_role("button", name="הוספת שורה").click()
    row = bud.locator(f'[data-budget="סטודיו ליום צילום {n}"]'); expect(row).to_be_visible(timeout=15000)
    ok(int(bud.locator("[data-total-planned]").get_attribute("data-total-planned")) == planned + 180000, "total grows by the new line")
    row.get_by_role("button", name="מחיקה").click(); expect(row).to_have_count(0, timeout=15000); ok(True, "line removed")

    be("אורלי כהן")
    # the seeded run is a day or two ahead: this week's schedule, or next week's on Fridays and Saturdays
    for w in ("0", "1"):
        pg.goto(f"{BASE}/he/app/orly-print-demo/operations?w={w}", wait_until="networkidle")
        link = pg.locator("a[href*='/operations/job/']").filter(has_text="הדפסת כרטיסי ביקור")
        if link.count(): break
    pg.goto(BASE + link.first.get_attribute("href"), wait_until="networkidle")
    res = pg.get_by_test_id("job-resources")
    # the seed already put this run on a machine: take it off, then let the system choose
    for _ in range(3):
        mrow = res.locator("li").filter(has=pg.locator("span", has_text="מכונה"))
        if not mrow.count(): break
        k = mrow.count(); mrow.first.get_by_role("button", name="הסרה").click(); expect(mrow).to_have_count(k - 1, timeout=15000)
    form = pg.get_by_test_id("assign-machine"); expect(form).to_be_visible()
    form.get_by_role("button", name="שיבוץ אוטומטי למכונה").click()
    # on success the button goes away (the run has a machine now), so check the result rather than the message
    expect(pg.get_by_test_id("assign-machine")).to_have_count(0, timeout=15000); ok(True, "assigned")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("job-resources").get_by_text(re.compile("Indigo|גיליוטינה")).count() >= 1, "machine now on the job")
    ok(pg.get_by_test_id("assign-machine").count() == 0, "no second automatic assignment offered")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"budgets_machines: {checks} checks passed")
