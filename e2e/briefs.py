"""Dedicated briefs and the brief workflow (6.4–6.17, 9.7, 9.9): each creative field asks its own questions; a brief
being filled is kept as a draft and restored; the business asks the customer for missing details and the customer
completes the brief on the order page (required fields enforced); both appear in the order timeline.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/briefs.py"""
import os, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-briefs-{checks}.png", full_page=True); raise AssertionError(msg)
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
    def pick_category(text):
        sel = pg.locator("main select").first
        value = sel.locator("option").filter(has_text=text).first.get_attribute("value")
        sel.select_option(value); pg.wait_for_url(lambda u: value in u, timeout=20000); pg.wait_for_load_state("networkidle")
    tag = str(int(time.time()))[-5:]

    # 1. dedicated questions per field + draft kept across a reload (9.7)
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/request", wait_until="networkidle")
    pick_category("עיצוב גרפי / מצגות")
    ok(pg.get_by_label("כמה שקפים?").is_visible(), "presentations ask for the slide count")
    goal = pg.get_by_label("מה המטרה?"); goal.fill(f"מצגת למשקיעים {tag}")
    pg.wait_for_timeout(300); pg.reload(wait_until="networkidle")
    expect(pg.get_by_test_id("brief-draft")).to_be_visible(); ok(pg.get_by_label("מה המטרה?").input_value() == f"מצגת למשקיעים {tag}", "draft restored")
    pg.get_by_test_id("brief-draft").get_by_role("button", name="ניקוי הטיוטה").click()
    ok(pg.get_by_label("מה המטרה?").input_value() == "", "draft cleared")
    pg.reload(wait_until="networkidle"); ok(pg.get_by_test_id("brief-draft").count() == 0, "cleared draft stays cleared")
    pick_category("עיצוב גרפי / מיתוג ושפה גרפית")
    ok(pg.get_by_label("שם העסק").is_visible() and pg.get_by_label("כמה שקפים?").count() == 0, "branding asks its own questions")
    pg.goto(f"{BASE}/en/request", wait_until="networkidle")
    ok(pg.get_by_text("Field", exact=True).count() >= 1 and pg.locator("main select option").filter(has_text="Presentations").count() >= 1, "English request form")

    # 2. the studio asks the customer for missing details (9.9)
    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/orders", wait_until="networkidle")
    pg.locator('a[href*="/orders/"]').filter(has_text="מיתוג מחדש למאפייה").first.click(); pg.wait_for_url("**/orders/*", timeout=30000); pg.wait_for_load_state("networkidle")
    order_path = pg.url.split("/orders/")[1].split("?")[0]
    box = pg.get_by_test_id("info-request"); box.locator("summary").click()
    box.get_by_label("מה חסר?").fill(f"אילו צבעים אסור להשתמש? {tag}")
    box.get_by_role("button", name="שליחה ללקוח").click()
    expect(pg.get_by_text("העסק ביקש השלמת פרטים").first).to_be_visible(timeout=20000); ok(True, "request in the timeline")

    # 3. the customer sees the request and completes the brief on the order page
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/orders/{order_path}", wait_until="networkidle")
    expect(pg.get_by_test_id("info-banner")).to_contain_text(tag); ok(True, "customer sees what is missing")
    ed = pg.get_by_test_id("brief-editor"); ok(ed.get_attribute("open") is not None, "editor opened for the request")
    name = ed.get_by_label("שם העסק"); old = name.input_value(); name.fill("")
    ed.get_by_role("button", name="שמירת הבריף").click()
    expect(ed.get_by_role("status")).to_contain_text("השלימו את שדות החובה"); ok(True, "required field enforced")
    name.fill(old); ed.get_by_label("צבעים מועדפים או אסורים").fill(f"בלי ירוק {tag}")
    ed.get_by_role("button", name="שמירת הבריף").click()
    expect(pg.get_by_text("הבריף עודכן").first).to_be_visible(timeout=20000); ok(True, "brief saved")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("info-banner").count() == 0, "answered request no longer shown")
    ok(pg.get_by_test_id("brief-editor").get_by_label("צבעים מועדפים או אסורים").input_value() == f"בלי ירוק {tag}", "brief persisted")

    # 4. the studio sees the update
    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/orders/{order_path}", wait_until="networkidle")
    ok(pg.get_by_text(f"בלי ירוק {tag}").count() >= 1, "studio sees the updated brief")
    ok(pg.get_by_text("הבריף עודכן").count() >= 1, "update in the studio timeline")
    pg.goto(f"{BASE}/ar/app/nour-design-demo/orders/{order_path}", wait_until="networkidle")
    ok(pg.get_by_test_id("info-request").get_by_text("طلب استكمال تفاصيل من الزبون").is_visible(), "Arabic")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"briefs: {checks} checks passed")
