"""Creative Network (M39) on the demo: explore real work, appreciate, save to a collection, follow, comment, credits
shown only when accepted, and go from a piece of work to ordering a similar service.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/creative_network.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-net-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-net-{checks}.png", full_page=True); raise AssertionError(msg)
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

    # anonymous explore (demo access only, not signed in)
    pg.goto(f"{BASE}/he/work", wait_until="networkidle")
    seen(pg.get_by_test_id("work-feed").locator("li"), "feed has real work")
    pg.goto(f"{BASE}/he/work?sort=popular", wait_until="networkidle")
    first = pg.get_by_test_id("work-feed").locator("li").first
    ok(int((re.match(r"\s*(\d+)", first.locator("a[title], button[data-like]").first.inner_text()) or [0, 0])[1]) >= 1, "popular sorts by appreciations")

    be("יוסי מזרחי")
    # a work by Nour: credits accepted, comment, order similar
    pg.goto(f"{BASE}/he/v/nour-design-demo", wait_until="networkidle")
    seen(pg.get_by_test_id("store-followers"), "store shows followers")
    pg.goto(f"{BASE}/he/work?q=" + "נור חטיב", wait_until="networkidle")  # earlier tests add newer work: search for Nour's
    card = pg.get_by_test_id("work-feed").locator("li").filter(has=pg.locator("a[href*='/v/nour-design-demo']")).first
    work_url = BASE + "/he" + card.locator("a[href*='/work/']").first.get_attribute("href").replace("/he", "", 1)
    pg.goto(work_url, wait_until="networkidle")
    seen(pg.get_by_test_id("work-media").locator("img"), "work images")
    seen(pg.get_by_test_id("order-similar"), "order similar CTA")

    # appreciate toggles with real count
    like = pg.locator("button[data-like]").first
    before = int(re.findall(r"\d+", like.inner_text())[-1]); was = like.get_attribute("aria-pressed") == "true"
    like.click(); pg.wait_for_timeout(1200); pg.reload(wait_until="networkidle")
    like = pg.locator("button[data-like]").first
    after = int(re.findall(r"\d+", like.inner_text())[-1])
    ok(after == before + (-1 if was else 1), f"appreciation saved ({before}→{after})")
    # comment
    txt = f"איזה יופי של עבודה {int(time.time()) % 10000}"
    cf = pg.get_by_test_id("comment-form"); cf.locator("textarea").fill(txt); cf.get_by_role("button", name="שליחה").click()
    expect(pg.get_by_test_id("comments").get_by_text(txt)).to_be_visible(timeout=20000); ok(True, "")
    # save to a new collection
    sf = pg.get_by_test_id("save-form")
    if sf.locator("select").count(): sf.locator("select").select_option("")
    sf.get_by_placeholder("אוסף חדש").fill("השראה למאפייה")
    sf.get_by_role("button", name="שמירה לאוסף").click()
    expect(sf.get_by_role("status")).to_have_text("נשמר באוסף.", timeout=20000); ok(True, "")
    pg.goto(f"{BASE}/he/work/collections", wait_until="networkidle")
    seen(pg.locator('[data-collection="השראה למאפייה"]'), "collection listed")
    # order similar leads to the business
    pg.goto(work_url, wait_until="networkidle")
    seen(pg.get_by_test_id("order-similar"), "order CTA after actions")
    pg.get_by_test_id("order-similar").click()
    pg.wait_for_url(re.compile(r"/v/nour-design-demo|/request"), timeout=20000); ok(True, "order similar goes to the business")

    # ---------------- credits: Nour credits Omer → hidden until Omer accepts
    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/portfolio", wait_until="networkidle")
    item_url = BASE + pg.locator("a[href*='/portfolio/']").filter(has_not_text="חדש").last.get_attribute("href")
    pg.goto(item_url, wait_until="networkidle")
    cm = pg.get_by_test_id("credits-manage")
    cm.get_by_label("כתובת העסק ב-TUNNEL (למשל orly-print-demo)").fill("omer-photo-demo")
    cm.get_by_label("תפקיד").fill("צילום")
    cm.get_by_role("button", name="קרדיט לעסק שותף").click()
    expect(cm.get_by_role("status")).to_have_text("נשלח לאישור העסק השותף.", timeout=20000); ok(True, "")
    work_id = item_url.rstrip("/").rsplit("/", 1)[-1]
    pg.goto(f"{BASE}/he/work/{work_id}", wait_until="networkidle")
    ok(pg.get_by_test_id("credits").get_by_text("עומר בן דוד צילום").count() == 0, "pending credit not public")
    be("עומר בן דוד")
    pg.goto(f"{BASE}/he/app/omer-photo-demo/portfolio", wait_until="networkidle")
    pc = pg.get_by_test_id("pending-credits")
    seen(pc, "pending credit for the partner")
    pc.get_by_role("button", name="אישור").first.click()
    expect(pg.get_by_test_id("pending-credits")).to_have_count(0, timeout=20000); ok(True, "")
    pg.goto(f"{BASE}/he/work/{work_id}", wait_until="networkidle")
    seen(pg.get_by_test_id("credits").get_by_text("צילום"), "accepted credit is public")

    ok(not errors, f"page errors: {errors}")
    print(f"CREATIVE NETWORK E2E PASSED ({checks} checks)")
    b.close()
