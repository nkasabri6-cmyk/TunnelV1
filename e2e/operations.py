"""Operations (M41) on the demo: a signage business plans a measurement with sizes and area, books a van (no
double-booking), uses materials that come off stock when the job is done, sees crew workload; an installer sees only
his jobs; an influencer publishes a media kit with self-reported numbers. Run: DEMO_ACCESS_KEY=<key> python3 e2e/operations.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-ops-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-ops-{checks}.png", full_page=True); raise AssertionError(msg)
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
    O = f"{BASE}/he/app/north-signs-demo/operations"
    be("אבי שטרן")
    pg.goto(f"{BASE}/he/app/north-signs-demo", wait_until="networkidle")
    seen(pg.locator("nav a[href$='/operations']"), "operations in the signage menu")
    # the seeded jobs are 1–2 days ahead: on a Friday or Saturday they fall in next week
    found = 0
    for w in ("0", "1"):
        pg.goto(O + "?w=" + w, wait_until="networkidle")
        found = pg.get_by_test_id("schedule").locator("[data-job]").count()
        if found: break
    ok(found > 0, "seeded jobs in this week or the next")

    # ---------------- new measurement job with sizes → area
    pg.goto(O + "/job/new", wait_until="networkidle")
    f = pg.get_by_test_id("job-form")
    f.get_by_label("שם העבודה").fill("מדידה — קפה נחת")
    f.get_by_label("סוג").select_option("measurement")
    f.get_by_label("התחלה").fill("2027-01-05T09:00"); f.get_by_label("סיום").fill("2027-01-05T10:00")
    f.get_by_label("מקום / כתובת").fill("רחוב הרצל 5, חיפה")
    m = f.get_by_test_id("measurements")
    m.get_by_role("button", name="הוספת מידה").click()
    m.get_by_label("מיקום").fill("חזית"); m.get_by_label("רוחב (ס״מ)").fill("400"); m.get_by_label("גובה (ס״מ)").fill("100"); m.get_by_label("כמות").fill("2")
    seen(m.locator("[data-area='8.00']"), "area computed 8 m²")
    c = f.get_by_test_id("checklist")
    c.get_by_label("פריט חדש").fill("צילום החזית"); c.get_by_role("button", name="+").click()
    f.get_by_role("button", name="יצירת העבודה").click()
    pg.wait_for_url(re.compile(r"/operations/job/[0-9a-f-]{36}$"), timeout=30000); pg.wait_for_load_state("networkidle")
    job_url = pg.url
    seen(pg.get_by_text("מדידה — קפה נחת"), "job created")

    # ---------------- van double-booking refused; vinyl taken off stock when done
    pg.goto(O + "/job/new", wait_until="networkidle")
    f = pg.get_by_test_id("job-form")
    f.get_by_label("שם העבודה").fill("התקנה חופפת"); f.get_by_label("סוג").select_option("installation")
    pg.goto(O + "?tab=resources", wait_until="networkidle")
    vinyl_before = float(pg.get_by_test_id("resources").locator('[data-resource="ויניל מודבק"] [data-stock]').get_attribute("data-stock"))
    seen(pg.get_by_test_id("resources").locator('[data-resource="לוח PVC 5 מ״מ"]').get_by_text("מלאי נמוך"), "low stock flagged")
    inst = None
    for w in ("0", "1"):
        pg.goto(O + "?w=" + w, wait_until="networkidle")
        loc = pg.get_by_test_id("schedule").locator("[data-job='התקנת שלט — מספרת הדר']")
        if loc.count(): inst = loc.first.get_attribute("href"); break
    ok(inst is not None, "installation job found")
    pg.goto(job_url, wait_until="networkidle")
    # put the van on this new job at the same time as the installation → move job to the installation's slot to collide
    pg.goto(BASE + inst, wait_until="networkidle")
    starts = pg.get_by_test_id("job-form").get_by_label("התחלה").input_value(); ends = pg.get_by_test_id("job-form").get_by_label("סיום").input_value()
    pg.goto(job_url, wait_until="networkidle")
    ar = pg.get_by_test_id("add-resource")
    ar.locator("select").select_option(label="רכב · רכב התקנות"); ar.get_by_role("button", name="שיוך").click()
    expect(pg.get_by_test_id("job-resources").locator("li", has_text="רכב התקנות")).to_be_visible(timeout=20000); ok(True, "")
    f = pg.get_by_test_id("job-form")
    f.get_by_label("התחלה").fill(starts); f.get_by_label("סיום").fill(ends)
    f.get_by_role("button", name="שמירה").click()
    expect(f.get_by_role("status")).to_contain_text("תפוס בזמן הזה", timeout=20000); ok(True, "double booking refused")
    pg.reload(wait_until="networkidle")
    ar = pg.get_by_test_id("add-resource")
    ar.locator("select").select_option(label="חומר · ויניל מודבק"); ar.locator("input[name=qty]").fill("8")
    ar.get_by_role("button", name="שיוך").click()
    expect(pg.get_by_test_id("job-resources").locator("li", has_text="ויניל מודבק")).to_be_visible(timeout=20000); ok(True, "")
    f = pg.get_by_test_id("job-form"); f.get_by_label("סטטוס").select_option("done"); f.get_by_role("button", name="שמירה").click()
    expect(f.get_by_role("status")).to_have_text("נשמר.", timeout=20000); ok(True, "")
    pg.goto(O + "?tab=resources", wait_until="networkidle")
    after = float(pg.get_by_test_id("resources").locator('[data-resource="ויניל מודבק"] [data-stock]').get_attribute("data-stock"))
    ok(abs(vinyl_before - 8 - after) < 0.001, f"vinyl off stock ({vinyl_before}→{after})")

    # ---------------- time and workload
    pg.goto(job_url, wait_until="networkidle")
    t = pg.get_by_test_id("job-time"); t.get_by_label("דקות").fill("90"); t.get_by_role("button", name="רישום שעות").click()
    expect(t.get_by_role("status")).to_have_text("נשמר.", timeout=20000); ok(True, "")
    pg.goto(O + "?tab=workload", wait_until="networkidle")
    seen(pg.get_by_test_id("workload").get_by_text("אבי שטרן"), "workload table")

    # ---------------- installer sees only his jobs
    be("חאלד נסאר")
    seen_jobs = []
    for w in ("0", "1"):
        pg.goto(O + "?w=" + w, wait_until="networkidle")
        seen_jobs += [x.get_attribute("data-job") for x in pg.get_by_test_id("schedule").locator("[data-job]").all()]
    ok("התקנת שלט — מספרת הדר" in seen_jobs and "מדידת חזית — מאפיית השקד" not in seen_jobs, f"installer sees only his jobs {seen_jobs}")

    # ---------------- influencer media kit
    be("מאיה טל")
    pg.goto(f"{BASE}/he/app/maya-tal-demo/media-kit", wait_until="networkidle")
    k = pg.get_by_test_id("kit-form")
    k.get_by_label("כותרת").fill("אוכל, טיולים ומשפחה בגליל — 2027")
    k.get_by_role("button", name="שמירה").click()
    expect(k.get_by_role("status")).to_have_text("נשמר.", timeout=20000); ok(True, "")
    pg.goto(f"{BASE}/he/v/maya-tal-demo/kit", wait_until="networkidle")
    seen(pg.get_by_text("אוכל, טיולים ומשפחה בגליל — 2027"), "public kit updated")
    seen(pg.get_by_text("נתונים שמדווחים על ידי היוצר/ת"), "self-reported label")
    seen(pg.get_by_test_id("kit-rates").locator("li"), "rates listed")

    ok(not errors, f"page errors: {errors}")
    print(f"OPERATIONS E2E PASSED ({checks} checks)")
    b.close()
