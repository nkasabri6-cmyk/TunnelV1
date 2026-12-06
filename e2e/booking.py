"""Booking by date E2E on the demo: the picker shows real availability (booked and blocked days disabled), a customer books a day,
the order shows the date, the same day is then taken for others; the business sees its booking settings and blocked days.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/booking.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-booking-{checks}.png", full_page=True); raise AssertionError(msg)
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
    def panel():
        return pg.locator("[role=radiogroup]").filter(visible=True).first

    be("יוסי מזרחי")
    # start from an empty cart (earlier suites may leave items from vendors that can't be checked out together)
    pg.goto(f"{BASE}/cart", wait_until="networkidle")
    for _ in range(20):
        rm = pg.get_by_role("button", name="הסרה").filter(visible=True)
        if rm.count() == 0: break
        rm.first.click(); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(300)
    pg.goto(f"{BASE}/v/omer-photo-demo/events", wait_until="networkidle")
    seen(pg.get_by_text("בחירת תאריך").filter(visible=True), "date picker on a bookable product")
    days = panel().get_by_role("radio")
    expect(days.first).to_be_visible(timeout=20000)
    n_disabled = days.evaluate_all("els => els.filter(e => e.disabled).length")
    ok(n_disabled >= 3, f"notice, closed weekdays, the booked day and the blocked day are disabled ({n_disabled})")
    taken = days.evaluate_all("els => els.filter(e => e.disabled && /לא פנוי/.test(e.getAttribute('aria-label'))).map(e => e.getAttribute('aria-label'))")
    add = pg.get_by_role("button", name="הוספה לסל").filter(visible=True).first
    ok(add.is_disabled(), "cannot add to cart before choosing a date")
    free = days.filter(has_not=pg.locator("[disabled]")).evaluate_all("els => els.filter(e => !e.disabled).map(e => e.getAttribute('aria-label'))")
    ok(len(free) > 5, "free days offered")
    chosen = free[2]
    panel().get_by_role("radio", name=chosen, exact=True).click()
    seen(pg.get_by_text(re.compile("^נבחר:")).filter(visible=True), "chosen date confirmed")

    # fill the required brief fields of this category
    pg.locator("summary").filter(has_text="בריף לספק").filter(visible=True).first.click()
    brief = pg.locator("details").filter(has=pg.locator("summary", has_text="בריף לספק")).filter(visible=True).first
    for el in brief.locator("textarea, input[type=text], input:not([type])").all():
        if el.is_visible(): el.fill("השקה בחנות")
    for el in brief.locator("input[type=number]").all():
        if el.is_visible(): el.fill("3")
    for el in brief.locator("input[type=date]").all():
        if el.is_visible(): el.fill("2027-01-20")
    for el in brief.locator("select").all():
        if el.is_visible(): el.select_option(index=1)
    for fs in brief.locator("fieldset").all():
        btn = fs.locator("button[aria-pressed]")
        if btn.count() and btn.first.is_visible() and btn.first.get_attribute("aria-pressed") != "true": btn.first.click()
    add.click()
    seen(pg.get_by_text(re.compile("נוסף לסל")).filter(visible=True), "booked day added to cart")
    pg.goto(f"{BASE}/cart", wait_until="networkidle")
    seen(pg.get_by_role("button", name="שליחת הזמנה לספק"), "checkout button in the cart")
    pg.get_by_role("button", name="שליחת הזמנה לספק").first.click()
    pg.wait_for_url(re.compile(r"/orders(/[0-9a-f-]{36})?$"), timeout=30000); pg.wait_for_load_state("networkidle")
    if not re.search(r"/orders/[0-9a-f-]{36}$", pg.url):
        pg.get_by_role("link", name=re.compile("צילום אירוע")).first.click(); pg.wait_for_load_state("networkidle")
    day_num = re.search(r"(\d+)", chosen).group(1)
    seen(pg.get_by_text(re.compile(rf"תאריך: .*{day_num}")), "order shows the booked date")

    # the same day is now taken for another customer
    be("דנה לוי")
    pg.goto(f"{BASE}/v/omer-photo-demo/events", wait_until="networkidle")
    expect(panel().get_by_role("radio").first).to_be_visible(timeout=20000)
    label_taken = panel().get_by_role("radio", name=f"{chosen} — לא פנוי", exact=True)
    seen(label_taken, "booked day now unavailable to others")
    ok(label_taken.is_disabled(), "booked day disabled")

    # the business sees its booking settings and blocked days
    be("עומר בן דוד")
    pg.goto(f"{BASE}/app/omer-photo-demo/catalog", wait_until="networkidle")
    pg.get_by_role("link", name=re.compile("צילום אירוע עסקי")).first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name="הזמנה לפי תאריך"), "booking settings on the product")
    ok(pg.get_by_label("ללקוח יש לבחור תאריך").is_checked(), "booking enabled")
    seen(pg.get_by_text("חופשה"), "blocked day listed")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E BOOKING PASSED ({checks} checks)")
    b.close()
