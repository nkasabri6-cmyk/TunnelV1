"""TUNNEL Demo Center E2E. Needs the app running with TUNNEL_ENV=demo against a database seeded with supabase/demo/*.sql.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/demo_center.py
With MODE=prod (normal deployment) it only checks that every demo route is absent."""
import os, re
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def seen(loc, msg):
    global checks
    try: expect(loc.first).to_be_visible(timeout=20000)
    except AssertionError: raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))

    if os.environ.get("MODE") == "prod":
        for path in ("/demo", "/en/demo", "/api/demo/enter?key=x"):
            r = pg.request.get(f"{BASE}{path}", max_redirects=0)
            ok(r.status == 404, f"{path} must not exist in production (got {r.status})")
        pg.goto(f"{BASE}/", wait_until="networkidle")
        ok(pg.get_by_text("סביבת הדגמה").count() == 0 and pg.get_by_role("link", name="החלפת משתמש").count() == 0, "production home has no demo banner")
        print(f"E2E DEMO (production checks) PASSED ({checks} checks)"); b.close(); raise SystemExit

    # ---- private gate
    r = pg.request.get(f"{BASE}/", max_redirects=0)
    ok(r.status == 401 and "TUNNEL Demo Center" in r.text() and "noindex" in r.headers.get("x-robots-tag", ""), "locked without the pass")
    for path in ("/he/admin", "/app/orly-print-demo", "/en/c/print"):
        ok(pg.request.get(f"{BASE}{path}", max_redirects=0).status == 401, f"{path} locked")
    pg.goto(f"{BASE}/")
    pg.get_by_label("קוד גישה").fill("wrong-key")
    pg.get_by_role("button", name="כניסה").click()
    seen(pg.get_by_role("alert"), "wrong key is rejected with a message")
    pg.get_by_label("קוד גישה").fill(KEY)
    pg.get_by_role("button", name="כניסה").click()
    pg.wait_for_url(re.compile(r"/demo$"))
    seen(pg.get_by_role("heading", level=1, name="TUNNEL Demo Center"), "Demo Center opens with the right key")
    ok(pg.context.cookies()[0]["httpOnly"], "pass cookie is httpOnly")
    seen(pg.get_by_text("סביבת הדגמה").first, "demo banner shown")
    ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "no horizontal scroll on the Demo Center (390px)")
    seen(pg.get_by_role("heading", name="מוכנות המודולים"), "module readiness section")
    ok("921" in pg.locator("#ready ~ p").first.inner_text(), "readiness covers all 921 requirements")

    def go(url):
        for attempt in range(3):  # a dev server may abort the first hit of a route while compiling it
            try: return pg.goto(url, wait_until="networkidle")
            except Exception:
                if attempt == 2: raise
                pg.wait_for_timeout(1500)

    def enter_as(name):
        go(f"{BASE}/demo")
        pg.locator("#accounts ~ div").get_by_role("button", name=f"כניסה: {name}").click()
        try: pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
        except Exception:
            pg.screenshot(path="/tmp/e2e-fail-demo-switch.png", full_page=True); raise
        pg.wait_for_load_state("networkidle")

    # ---- one click: print sales manager sees the waiting order and accepts it
    enter_as("שי פרץ")
    ok(re.search(r"/app/orly-print-demo$", pg.url), f"sales lands in the print workspace ({pg.url})")
    seen(pg.get_by_text("מחובר/ת כ: שי פרץ"), "banner names the current account")
    go(f"{BASE}/app/orly-print-demo/orders")
    seen(pg.get_by_text("מדבקות בחיתוך"), "sales sees the sticker order")
    seen(pg.get_by_text("כרטיסי ביקור פרימיום"), "sales sees the completed business-card order")

    # ---- production worker: only his tasks, no finance
    enter_as("מוחמד עאסי")
    go(f"{BASE}/app/orly-print-demo/tasks")
    seen(pg.get_by_text("הדפסה וחיתוך"), "production worker sees his task")
    ok(pg.get_by_text("עיצוב פלייר והכנה לדפוס").count() == 0, "production worker does not see the designer's task")
    ok(pg.get_by_text("הזמנת נייר 400 גרם").count() == 0, "production worker does not see the owner's task")
    r = go(f"{BASE}/app/orly-print-demo/finance")
    ok(r.status == 404 or pg.get_by_text("שכירות מפעל").count() == 0, "production worker has no finance access")

    # ---- business customer: order history, quote waiting
    enter_as("יוסי מזרחי")
    go(f"{BASE}/app/almond-bakery-demo/orders")
    seen(pg.get_by_text("כרטיסי ביקור פרימיום"), "customer sees his orders")
    go(f"{BASE}/app/almond-bakery-demo/requests")
    seen(pg.get_by_text("סרטון לפתיחת הסניף החדש"), "customer sees the open quote request")

    # ---- super admin: the pending vendor application
    enter_as("מנהל/ת המערכת")
    ok(re.search(r"/admin$", pg.url), f"super admin lands in admin ({pg.url})")
    go(f"{BASE}/admin/vendors")
    seen(pg.get_by_text("דנה — איור ועיצוב"), "pending vendor application waiting for review")

    # ---- switching languages keeps the demo
    go(f"{BASE}/ar/demo")
    seen(pg.get_by_text("بيئة عرض").first, "Arabic banner")
    seen(pg.get_by_text("أنت متصل الآن كـمدير/ة النظام"), "Arabic Demo Center knows the current account")

    # ---- reset
    go(f"{BASE}/demo")
    btn = pg.get_by_role("button", name="איפוס ובנייה מחדש")
    ok(btn.is_disabled(), "reset needs explicit confirmation")
    pg.get_by_label("כן, לאפס את כל נתוני הבדיקה").check()
    btn.click()
    pg.wait_for_url(re.compile(r"/demo\?reset=1$"), timeout=60000)
    seen(pg.get_by_text("הסביבה אופסה ונבנתה מחדש."), "reset rebuilds the scenario")
    enter_as("שי פרץ")
    go(f"{BASE}/app/orly-print-demo/orders")
    seen(pg.get_by_text("מדבקות בחיתוך"), "data is back after the reset")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E DEMO CENTER PASSED ({checks} checks)")
    b.close()
