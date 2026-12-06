"""TUNNEL Demo Center E2E. Needs the app running with TUNNEL_ENV=demo against a database seeded with supabase/demo/*.sql.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/demo_center.py
With MODE=prod (normal deployment) it only checks that every demo route is absent."""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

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
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-demo-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); hydration.install(pg)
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
    for g in ("Marketplace — לקוחות", "Business Center — עסקים", "Employee Center — עובדים", "מערכות נוספות"):
        seen(pg.get_by_role("heading", level=2, name=g), f"group: {g}")
    ok(pg.get_by_text(re.compile(r"דרישות הושלמו")).count() == 0, "no development percentages on the main page")
    pg.goto(f"{BASE}/demo/status", wait_until="networkidle")
    seen(pg.get_by_role("heading", name="מוכנות המודולים"), "module readiness on the status page")
    ok(int(re.search(r"[\d,]+", pg.locator("#ready ~ p").first.inner_text()).group().replace(",", "")) >= 1023, "readiness covers every tracked requirement")
    ok(pg.get_by_text(re.compile(r"\d+ מתוך \d+ דרישות הושלמו ונבדקו")).count() >= 11, "each system shows real tracker status")
    pg.goto(f"{BASE}/demo", wait_until="networkidle")

    def go(url):
        for attempt in range(3):  # a dev server may abort the first hit of a route while compiling it
            try: return pg.goto(url, wait_until="networkidle")
            except Exception:
                if attempt == 2: raise
                pg.wait_for_timeout(1500)

    def enter_as(name):
        go(f"{BASE}/demo")
        pg.locator("#accounts > summary").click()
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        try: pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
        except Exception:
            pg.screenshot(path="/tmp/e2e-fail-demo-switch.png", full_page=True); raise
        pg.wait_for_load_state("networkidle")

    # ---- system cards: every system, its status from the tracker, and a role picker
    for name in ("לקוחה פרטית", "לקוח עסקי", "בית דפוס", "משרד פרסום", "סטודיו לעיצוב", "TUNNEL Outdoor — שלטי חוצות", "חברת שילוט", "צלם", "חברת הפקות", "סושיאל ויוצרי תוכן", "פרסום דיגיטלי", "עיצוב והפקת אירועים", "בניית אתרים", "מוצרי פרסום", "קופירייטינג ותרגום", "Super Admin"):
        seen(pg.get_by_role("heading", level=3, name=name, exact=True), f"system card: {name}")
    seen(pg.get_by_text("עוד לא נבנה"), "unbuilt systems are labelled honestly, with no enter button")
    ok(pg.locator("li", has=pg.get_by_role("heading", name="Marketing Center")).get_by_role("button").count() == 0, "no fake enter button")
    seen(pg.locator("#g-employee ~ div").get_by_text("עובד שטח"), "employee center lists the field worker role")
    card = pg.locator("li", has=pg.get_by_role("heading", level=3, name="בית דפוס"))
    card.get_by_label("כניסה בתור").select_option("print_finance")
    card.get_by_role("button", name="כניסה למערכת: בית דפוס").click()
    pg.wait_for_url(re.compile(r"/app/orly-print-demo$"), timeout=30000)
    seen(pg.get_by_text("מחובר/ת כ: אילנה"), "role picker signs in as the chosen employee")

    # ---- scenario: every step signs in as the right person and opens the exact screen
    go(f"{BASE}/demo/s/print")
    seen(pg.get_by_role("heading", level=1, name="הזמנת כרטיסי ביקור מקצה לקצה"), "print scenario page")
    ok(pg.locator("ol > li").count() == 11, "print scenario has 11 steps")
    pg.get_by_role("button", name="פתיחה בתור שי פרץ — 5", exact=True).click()
    pg.wait_for_url(re.compile(r"/app/orly-print-demo/orders\?tab=sales$"), timeout=30000)
    seen(pg.get_by_text("מחובר/ת כ: שי פרץ"), "scenario step switched to sales")
    go(f"{BASE}/demo/s/print")
    pg.get_by_role("button", name="בוצע").first.click()
    pg.reload(); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_role("button", name="בוצע").first.get_attribute("aria-pressed") == "true", "step ticks are remembered")

    # ---- floating dock: back to the Demo Center and quick switch from any page
    go(f"{BASE}/c/print")
    pg.locator("#demo-dock > summary").click()
    pg.locator("#demo-dock").get_by_role("button", name="כניסה: דנה לוי").click()
    pg.wait_for_url(lambda u: "/c/print" not in u, timeout=30000)
    seen(pg.get_by_text("מחובר/ת כ: דנה לוי"), "dock switches account in one tap")
    pg.locator("#demo-dock > summary").click()
    pg.locator("#demo-dock").get_by_role("link", name="למרכז הדמו").click()
    pg.wait_for_url(re.compile(r"/demo$"))

    # ---- one click: print sales manager sees the waiting order and accepts it
    enter_as("שי פרץ")
    ok(re.search(r"/app/orly-print-demo$", pg.url), f"sales lands in the print workspace ({pg.url})")
    seen(pg.get_by_text("מחובר/ת כ: שי פרץ"), "banner names the current account")
    go(f"{BASE}/app/orly-print-demo/orders")
    seen(pg.get_by_text("מדבקות בחיתוך"), "sales sees the sticker order")
    seen(pg.get_by_text("כרטיסי ביקור פרימיום"), "sales sees the completed business-card order")

    # ---- production worker: only his tasks, no finance
    enter_as("מוחמד עאסי")
    seen(pg.get_by_role("heading", level=1, name=re.compile("זה היום שלך")), "employee lands on My day")
    seen(pg.get_by_role("heading", level=3, name="הדפסה וחיתוך"), "My day lists his own task")
    ok(pg.get_by_text("רווח החודש").count() == 0 and pg.get_by_text("בדרך לסביבת העבודה שלכם").count() == 0, "no business dashboard for an employee")
    pg.get_by_role("button", name="סיימתי: הדפסה וחיתוך").click(); pg.wait_for_load_state("networkidle")
    expect(pg.get_by_role("heading", level=3, name="הדפסה וחיתוך")).to_have_count(0, timeout=15000); ok(True, "done task leaves My day")
    go(f"{BASE}/app/orly-print-demo/tasks")
    seen(pg.get_by_text("הדפסה וחיתוך"), "production worker sees his task (now done)")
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

    # ---- newer business types: web studio order with steps, developer's day, customer progress
    enter_as("דניאל כץ")
    seen(pg.get_by_role("heading", level=3, name="עיצוב"), "developer sees his assigned step on My day")
    enter_as("דנה לוי")
    go(f"{BASE}/orders")
    pg.get_by_role("link", name=re.compile("דף נחיתה")).first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("התקדמות העבודה: 1 מתוך 5 שלבים"), "customer sees progress on the web order")
    go(f"{BASE}/v/brandit-promo-demo")
    seen(pg.get_by_role("heading", level=1, name=re.compile("Brandit")), "promo products store")
    go(f"{BASE}/c/events")
    seen(pg.get_by_text("דוכן תערוכה 3×3 מ׳"), "events category lists the booth")

    # ---- super admin: the pending vendor application
    enter_as("מנהל/ת המערכת")
    ok(re.search(r"/admin$", pg.url), f"super admin lands in admin ({pg.url})")
    go(f"{BASE}/admin/vendors")
    seen(pg.get_by_text("דנה — איור ועיצוב"), "pending vendor application waiting for review")

    # ---- switching languages keeps the demo
    go(f"{BASE}/ar/demo")
    seen(pg.get_by_text("بيئة عرض").first, "Arabic banner")
    seen(pg.get_by_text("الآن: مدير/ة النظام"), "Arabic Demo Center knows the current account")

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
