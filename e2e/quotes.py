"""Customer quotes E2E on the demo data: list of my requests with offer counts, offers as cards with badges, the brief in plain
words, accepting an offer lands on the customer's own order tracking. Run: DEMO_ACCESS_KEY=<key> python3 e2e/quotes.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-quotes-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name="כניסה: יוסי מזרחי").click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)

    pg.goto(f"{BASE}/orders", wait_until="networkidle")
    pg.get_by_role("link", name="הצעות מחיר").first.click(); pg.wait_for_url(re.compile(r"/quotes$")); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", level=1, name="הצעות מחיר"), "quotes page in the customer app")
    ok("/app/" not in pg.url, "no business screen for the customer")
    seen(pg.get_by_role("link", name=re.compile("סרטון לפתיחת הסניף החדש.*הצעה אחת")), "request listed with its offer count")
    seen(pg.get_by_role("link", name=re.compile("מיתוג מחדש למאפייה.*נבחרה הצעה")), "awarded request shows the choice")

    pg.get_by_role("link", name=re.compile("סרטון לפתיחת הסניף החדש")).click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", level=2, name="הצעה אחת"), "one offer")
    seen(pg.get_by_role("link", name="פריים הפקות"), "offer shows the business")
    seen(pg.get_by_text("כולל מע״מ").or_(pg.get_by_text(re.compile("לפני מע״מ"))), "price shown with VAT explained")
    pg.locator("details summary", has_text="מה ביקשתם").click()
    seen(pg.get_by_text("מה המטרה של העבודה?").or_(pg.get_by_text(re.compile("מטרה"))), "brief shown with field labels")
    ok(pg.get_by_text("goal", exact=True).count() == 0, "no raw field keys")
    ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "no horizontal scroll (390px)")

    pg.get_by_role("button", name="בחירת ההצעה: פריים הפקות").click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=30000)
    ok("/app/" not in pg.url, "accepting lands on the customer's order tracking")
    seen(pg.get_by_text("פריים הפקות").first, "the new order is with the chosen business")

    pg.goto(f"{BASE}/quotes", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile("סרטון לפתיחת הסניף החדש.*נבחרה הצעה")), "request now awarded")

    # a new request from the customer app (no business screens)
    pg.goto(f"{BASE}/quotes", wait_until="networkidle")
    pg.get_by_role("link", name="בקשה חדשה").click(); pg.wait_for_url(re.compile(r"/request")); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", level=1, name="בקשת הצעת מחיר חדשה"), "request form in the customer app")
    sel = pg.get_by_label("תחום")
    val = sel.evaluate("(s) => [...s.options].find(o => /דפי נחיתה/.test(o.text))?.value")
    sel.select_option(val); pg.wait_for_url(re.compile(r"category=")); pg.wait_for_load_state("networkidle")
    pg.get_by_label("כותרת קצרה").fill("דף נחיתה למבצע אביב")
    pg.get_by_label(re.compile("מה המטרה")).fill("להביא הזמנות לעוגות אביב מהאתר")
    pg.get_by_role("button", name="שליחת הבקשה").click()
    pg.wait_for_url(re.compile(r"/quotes/[0-9a-f-]{36}$"), timeout=30000)
    seen(pg.get_by_role("heading", level=1, name="דף נחיתה למבצע אביב"), "new request opens in the customer app")
    seen(pg.get_by_text("ממתינה להצעות"), "waiting for offers")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E QUOTES PASSED ({checks} checks)")
    b.close()
