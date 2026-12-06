"""Departments, task templates with dependencies, attendance and subcontractors (Y4.1, Y4.2, Y4.5, 12.20).
Run: DEMO_ACCESS_KEY=<key> python3 e2e/team_structure.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-5:]
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-team-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=20000):
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError: ok(False, msg)
    ok(True, msg)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/en/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=re.compile(rf": {re.escape(name)}$")).click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    O = f"{BASE}/en/app/orly-print-demo"

    # ---- owner: departments, filter, attendance report
    be("Orly Cohen")
    pg.goto(f"{O}/team", wait_until="networkidle")
    deps = pg.get_by_test_id("departments")
    seen(deps.locator('[data-dept="ייצור"]').get_by_text("1 people"), "production department with its member")
    f = pg.get_by_test_id("department-form"); f.get_by_label("Department name").fill(f"QA {RUN}"); f.get_by_role("button", name="Add department").click()
    seen(deps.locator(f'[data-dept="QA {RUN}"]'), "department added")
    f.get_by_label("Department name").fill("ייצור"); f.get_by_role("button", name="Add department").click()
    seen(f.get_by_role("status").filter(has_text="already exists"), "duplicate department refused")
    pg.get_by_test_id("dept-filter").get_by_role("link", name="ייצור").click(); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_test_id("members").locator("li").count() == 1 and pg.get_by_test_id("members").get_by_text(re.compile("محمد|מוחמד|Mohammad")).count() >= 1, "filter shows only production")
    rep = pg.get_by_test_id("attendance-report")
    row = rep.locator("li").filter(has_text=re.compile("محمد|מוחמד|Mohammad")).first
    ok(int(row.locator("[data-minutes]").get_attribute("data-minutes")) >= 900, "attendance report counts the week's shifts")
    deps.locator(f'[data-dept="QA {RUN}"]').get_by_role("button").click(); pg.wait_for_load_state("networkidle")
    expect(deps.locator(f'[data-dept="QA {RUN}"]')).to_have_count(0); ok(True, "department removed")

    # ---- task templates: built-in for the business type, own template, line validation
    pg.goto(f"{O}/tasks", wait_until="networkidle")
    tp = pg.get_by_test_id("templates")
    seen(tp.get_by_text("Standard print order"), "built-in template for a print house")
    ok(tp.get_by_text("Branding project").count() == 0, "templates of other business types not offered")
    tf = pg.get_by_test_id("template-form")
    tf.get_by_label("Template name").fill(f"Rush job {RUN}")
    tf.get_by_label("Steps — one per line").fill("Check files | 0\nPrint | 1 | 3")
    tf.get_by_role("button", name="Save template").click()
    seen(tf.get_by_role("status").filter(has_text="isn't valid"), "dependency on a later step refused")
    tf.get_by_label("Steps — one per line").fill("Check files | 0\nPrint | 1 | 1\nDeliver | 2 | 2")
    tf.get_by_role("button", name="Save template").click()
    seen(tp.locator(f'[data-template="Rush job {RUN}"]').get_by_text("3 steps"), "own template saved")

    # ---- apply a template to a project; dependencies block finishing out of order
    pg.goto(f"{O}/projects", wait_until="networkidle")
    pg.locator("a[href*='/projects/']").filter(has_not_text="+").filter(has=pg.locator("h2, h3")).first.click()
    pg.wait_for_url(re.compile(r"/projects/[0-9a-f-]{36}$")); pg.wait_for_load_state("networkidle")
    pg.get_by_text("+ Add task").click()
    ap = pg.get_by_test_id("apply-template"); ap.get_by_label("Task template").select_option(label=f"Rush job {RUN}")
    ap.get_by_role("button", name="Create tasks from template").click()
    seen(ap.get_by_role("status").filter(has_text="3 tasks created"), "tasks created from the template")
    pg.reload(wait_until="networkidle")
    card = pg.locator("article").filter(has_text="Print").filter(has=pg.get_by_test_id("blocked")).first
    seen(card.get_by_text("Waiting for: Check files"), "dependent task shows what it waits for")

    # ---- an employee clocks in and out
    be("Mohammad Assi")
    clock = pg.get_by_test_id("clock"); seen(clock, "clock on My day")
    if clock.locator("[data-state=in]").count(): clock.get_by_role("button", name="Clock out").click(); pg.wait_for_load_state("networkidle")
    clock.get_by_role("button", name="Clock in").click()
    seen(clock.get_by_text(re.compile("On shift since")), "clocked in")
    clock.get_by_role("button", name="Clock out").click()
    seen(clock.get_by_text("Off shift"), "clocked out")

    # ---- subcontractor: one project only, nothing else in the agency
    be("Rami Haddad")
    pg.goto(f"{BASE}/en/app/gal-agency-demo/projects", wait_until="networkidle")
    seen(pg.get_by_text("קמפיין חורף — רשת צעד"), "subcontractor sees the project he works on")
    ok(pg.get_by_text("דף נחיתה לסניף החדש").count() == 0, "but not the agency's other projects")
    pg.goto(f"{BASE}/en/app/gal-agency-demo/clients", wait_until="networkidle")
    seen(pg.get_by_text("Your role doesn't have access to this screen"), "no access to the agency's clients")
    pg.goto(f"{BASE}/en/app/gal-agency-demo/tasks", wait_until="networkidle")
    seen(pg.get_by_text("צילום 8 ריילס בחנויות"), "his task on the agency board")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"team_structure: {checks} checks passed")
