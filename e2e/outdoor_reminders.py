"""Outdoor reminders (M49) on the demo: the daily run (done by the seed, like the scheduler) gave the customer a
"campaign starts" reminder in-app; the outdoor company changes its reminder settings and they stick; a field installer
has no access to the settings. Run: DEMO_ACCESS_KEY=<key> python3 e2e/outdoor_reminders.py"""
import os
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-orem-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-orem-{checks}.png", full_page=True); raise AssertionError(msg)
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

    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/notifications", wait_until="networkidle")
    seen(pg.get_by_text("עוד מעט באוויר"), "customer got the 'campaign starts' reminder in-app")

    be("מירב אלון")
    R = f"{BASE}/he/app/outdoor-il-demo/outdoor/reminders"
    pg.goto(R, wait_until="networkidle")
    seen(pg.locator("nav a[href$='/outdoor/reminders'][aria-current=page]"), "reminders tab")
    f = pg.get_by_test_id("reminders-form")
    ok(f.get_by_label("תזכורות אוטומטיות פעילות").is_checked(), "on by default")
    f.get_by_label("הקמפיין מסתיים — ימים לפני").fill("21")
    f.get_by_label("התראה לנו כשהתקנה לא בוצעה בזמן").uncheck()
    f.get_by_role("button", name="שמירת התזכורות").click()
    seen(pg.get_by_text("התזכורות נשמרו."), "saved")
    pg.reload(wait_until="networkidle")
    f = pg.get_by_test_id("reminders-form")
    ok(f.get_by_label("הקמפיין מסתיים — ימים לפני").input_value() == "21", "days kept")
    ok(not f.get_by_label("התראה לנו כשהתקנה לא בוצעה בזמן").is_checked(), "late alert off kept")
    f.get_by_label("הקמפיין מסתיים — ימים לפני").fill("99")
    f.get_by_role("button", name="שמירת התזכורות").click()
    pg.wait_for_timeout(800)
    ok(pg.get_by_text("התזכורות נשמרו.").count() == 0, "out-of-range days refused")

    be("חאלד נסאר")
    r = pg.goto(R, wait_until="networkidle")
    ok(pg.get_by_test_id("reminders-form").count() == 0, "installer can't open the settings")

    ok(not errors, f"page errors: {errors}")
    print(f"OUTDOOR REMINDERS E2E PASSED ({checks} checks)")
    b.close()
