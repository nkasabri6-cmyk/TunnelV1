"""Site content (M54) on the demo: the home banner leads to a published landing page with categories and real
businesses; business-type and promotion pages render; a TUNNEL admin adds a banner (external links refused) and
publishes a new landing page (drafts stay private); support staff can't edit content.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/site_content.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-site-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-site-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

n = str(int(time.time()))[-5:]
slug = f"e2e-page-{n}"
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

    # ---------------- public: banner → landing page
    pg.goto(f"{BASE}/he", wait_until="networkidle")
    top = pg.get_by_test_id("banners-home_top")
    seen(top.get_by_text("פותחים עסק? מתחילים כאן"), "home banner")
    top.get_by_role("link", name="לכל הפרטים").click()
    pg.wait_for_url(re.compile(r"/l/open-a-business$"), timeout=20000); pg.wait_for_load_state("networkidle")
    lp = pg.get_by_test_id("landing")
    seen(lp.locator("h1").filter(has_text="פותחים עסק"), "landing title")
    seen(lp.locator("a[href*='/c/']"), "categories block")
    seen(lp.locator("a[href*='/v/']"), "real businesses on the page")
    pg.goto(f"{BASE}/en/l/open-a-business", wait_until="networkidle")
    seen(pg.locator("h1").filter(has_text="Opening a business"), "English text")
    pg.goto(f"{BASE}/he/l/print-houses", wait_until="networkidle")
    seen(pg.get_by_test_id("landing").locator("a[href*='/v/orly-print-demo']"), "print houses page lists a print house")
    r = pg.goto(f"{BASE}/he/l/winter-deals", wait_until="networkidle")
    ok(r.status == 200, "promotion page")

    # ---------------- admin: banner and a new page
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/content", wait_until="networkidle")
    seen(pg.locator("nav a[href$='/admin/content']"), "content in the admin menu")
    seen(pg.get_by_test_id("pages").locator('[data-page="open-a-business"]'), "seeded pages listed")
    nb = pg.get_by_test_id("new-banner"); nb.locator("summary").click()
    nb.locator("select[name=placement]").select_option("home_mid")
    nb.locator("input[name=title_he]").fill(f"באנר בדיקה {n}")
    nb.locator("input[name=cta_he]").fill("לפרטים")
    nb.locator("input[name=href]").fill("https://example.com")
    nb.locator("input[name=active]").check()
    nb.get_by_role("button", name="יצירה").click()
    expect(nb.get_by_role("status")).to_have_text(re.compile("פנימי"), timeout=20000); ok(True, "")
    nb.locator("input[name=href]").fill("/l/winter-deals")
    nb.get_by_role("button", name="יצירה").click()
    expect(nb.get_by_role("status")).to_have_text("נוצר.", timeout=20000); ok(True, "")

    pg.get_by_test_id("new-page").click()
    pg.wait_for_url(re.compile(r"/admin/content/pages/new$"), timeout=20000); pg.wait_for_load_state("networkidle")
    f = pg.get_by_test_id("landing-form")
    f.locator("input[name=slug]").fill(slug)
    f.locator("input[name=title_he]").fill(f"דף בדיקה {n}")
    f.locator("textarea[name=text1_he]").fill("פסקת פתיחה לבדיקה")
    f.locator("input[name=types][value=photographer]").check()
    f.get_by_role("button", name="שמירה").click()
    pg.wait_for_url(re.compile(r"/admin/content/pages/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    anon = b.new_context().new_page()
    anon.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    r = anon.goto(f"{BASE}/he/l/{slug}", wait_until="networkidle")
    ok(r.status == 404, f"draft page is private ({r.status})")  # admins see a preview; visitors don't
    f = pg.get_by_test_id("landing-form")
    f.locator("select[name=status]").select_option("published")
    f.get_by_role("button", name="שמירה").click()
    expect(f.get_by_role("status")).to_have_text("נשמר.", timeout=20000); ok(True, "")
    anon.goto(f"{BASE}/he/l/{slug}", wait_until="networkidle")
    seen(anon.locator("h1").filter(has_text=f"דף בדיקה {n}"), "published page is public")
    seen(anon.get_by_text("פסקת פתיחה לבדיקה"), "text block")
    pg.goto(f"{BASE}/he", wait_until="networkidle")
    seen(pg.get_by_test_id("banners-home_mid").get_by_text(f"באנר בדיקה {n}"), "new banner on the home page")
    pg.goto(f"{BASE}/he/admin/audit", wait_until="networkidle")
    seen(pg.get_by_text("content.insert"), "changes in the activity log")

    be("שירות לקוחות TUNNEL")
    r = pg.goto(f"{BASE}/he/admin/content", wait_until="networkidle")
    ok(r.status == 404, "support can't edit site content")

    ok(not errors, f"page errors: {errors}")
    print(f"SITE CONTENT E2E PASSED ({checks} checks)")
    b.close()
