"""Customer home feed E2E (demo build, freshly reset data): rails from real data, area, favorites, order again.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/feed.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-feed-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def go(url):
        for attempt in range(3):
            try: return pg.goto(url, wait_until="networkidle")
            except Exception:
                if attempt == 2: raise
                pg.wait_for_timeout(1500)
    def be(name):
        go(f"{BASE}/demo")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    rail = lambda title: pg.locator("section").filter(has=pg.get_by_role("heading", name=title, exact=True))
    def no_hscroll(where):
        ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), f"no horizontal scroll: {where}")

    # ---- visitor (not signed in)
    go(f"{BASE}/")
    no_hscroll("home")
    seen(rail("דירוג גבוה מלקוחות").get_by_text("דפוס אורלי"), "top rated comes from real reviews")
    ok(rail("דירוג גבוה מלקוחות").get_by_text("שלטי הצפון").count() == 0, "a business without reviews is not 'top rated'")
    seen(rail("הוזמנו הכי הרבה").get_by_text("צילומי מוצר"), "most ordered comes from delivered orders")
    ok(rail("הוזמנו הכי הרבה").get_by_text("מדבקות בחיתוך").count() == 0, "a pending order doesn't count as popular")
    seen(rail("שירותים דיגיטליים מכל הארץ").locator("a[href*='/v/']"), "digital services rail")
    ok(rail("שירותים דיגיטליים מכל הארץ").get_by_text("כרטיסי ביקור").count() == 0, "a pickup-only print product isn't in the digital rail")
    seen(rail("חדשים ב-TUNNEL"), "new businesses rail")
    ok(pg.get_by_role("heading", name="המועדפים שלך").count() == 0 and pg.get_by_role("heading", name="להזמין שוב").count() == 0, "no personal rails for visitors")

    # ---- area: south gets only nationwide businesses; north gets the northern sign company
    pg.get_by_role("button", name="דרום").click(); pg.wait_for_load_state("networkidle")
    near = rail("עסקים שמגיעים אליך · דרום")
    seen(near.get_by_text("מדיה חוצות ישראל"), "nationwide business serves the south")
    ok(near.get_by_text("שלטי הצפון").count() == 0, "a northern business doesn't appear in the south")
    ok(pg.get_by_role("button", name="דרום").get_attribute("aria-pressed") == "true", "chosen area is marked")
    pg.get_by_role("button", name="צפון").click(); pg.wait_for_load_state("networkidle")
    seen(rail("עסקים שמגיעים אליך · צפון").get_by_text("שלטי הצפון"), "northern business near a northern visitor")
    go(f"{BASE}/")
    seen(pg.get_by_role("heading", name="עסקים שמגיעים אליך · צפון"), "area is remembered")
    no_hscroll("home with area")

    # ---- favorites (visitor is sent to log in)
    go(f"{BASE}/v/rami-ugc-demo")
    pg.get_by_role("button", name="שמירה למועדפים").click()
    pg.wait_for_url(re.compile(r"/login\?next="), timeout=20000); ok(True, "saving a favorite asks visitors to log in")
    be("דנה לוי")
    go(f"{BASE}/v/rami-ugc-demo")
    pg.get_by_role("button", name="שמירה למועדפים").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("button", name="נשמר במועדפים"), "favorite saved")
    go(f"{BASE}/")
    seen(rail("המועדפים שלך").get_by_text("ראמי חדאד UGC"), "favorites rail on home")
    rail("המועדפים שלך").get_by_role("button", name="נשמר במועדפים").first.click(); pg.wait_for_load_state("networkidle")
    expect(pg.get_by_role("heading", name="המועדפים שלך")).to_have_count(0, timeout=20000); ok(True, "removing the last favorite hides the rail")

    # ---- order again
    be("יוסי מזרחי")
    go(f"{BASE}/")
    again = rail("להזמין שוב")
    seen(again.get_by_text("כרטיסי ביקור פרימיום"), "completed order offered again")
    again.locator("form").filter(has_text="כרטיסי ביקור פרימיום").get_by_role("button", name="להזמין שוב").click()
    pg.wait_for_url(re.compile(r"/cart\?again=1$"), timeout=30000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("הפריטים מההזמנה הקודמת נוספו לסל"), "cart confirms the re-order")
    seen(pg.locator("main").get_by_text("כרטיסי ביקור פרימיום"), "same item is in the cart")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E FEED PASSED ({checks} checks)")
    b.close()
