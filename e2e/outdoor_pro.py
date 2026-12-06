"""TUNNEL Outdoor, complete (M26) on the demo:
pricing rules shown in the price → compare → proposal request → company answers with discount + alternative →
customer compares and accepts → installation photo uploaded by the company, hidden until approved → approved photo in the
customer's order and in the branded proof report → landowners/contracts/permits/rent → screens stay "not connected".
Run: DEMO_ACCESS_KEY=<key> python3 e2e/outdoor_pro.py"""
import os, re, tempfile, base64
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c:
        pg.screenshot(path=f"/tmp/e2e-fail-outdoorpro-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-outdoorpro-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1366, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    def card(i=0):
        pg.get_by_test_id("site-card").nth(i).wait_for(timeout=15000)
        pg.get_by_test_id("site-card").nth(i).evaluate("e => e.click()")
        seen(pg.get_by_test_id("site-sheet"), "site sheet")

    # ---------------- customer: rules in the price, compare, proposal request
    be("יוסי מזרחי")
    pg.evaluate("localStorage.clear()")
    pg.goto(f"{BASE}/outdoor", wait_until="networkidle"); pg.wait_for_timeout(1200)
    pg.get_by_label("עיר", exact=True).select_option("נצרת")
    pg.locator("input[aria-label='מתאריך']").fill(re.sub(r"T.*", "", pg.evaluate("new Date(Date.now()+30*864e5).toISOString()")))
    pg.locator("input[aria-label='עד תאריך']").fill(re.sub(r"T.*", "", pg.evaluate("new Date(Date.now()+(30+34)*864e5).toISOString()")))
    pg.wait_for_timeout(800)
    card(0)
    seen(pg.get_by_test_id("rule-line").filter(has_text="חודש ומעלה"), "length-of-booking rule shown in the price")
    seen(pg.get_by_text(re.compile("עוד שלטים מאותה חברה")), "volume hint")
    pg.get_by_role("button", name="להשוואה").click()
    pg.get_by_role("button", name="הוספה לקמפיין").click()
    card(1)
    pg.get_by_role("button", name="להשוואה").click()
    pg.get_by_role("button", name="הוספה לקמפיין").click()
    card(2)
    pg.get_by_role("button", name="הוספה לקמפיין").click()
    seen(pg.get_by_test_id("compare-link"), "compare link with 2 sites")
    pg.get_by_test_id("compare-link").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("compare-table"), "comparison table")
    ok(pg.get_by_test_id("compare-table").locator("thead th img").count() == 2, "two sites compared side by side")
    seen(pg.get_by_test_id("compare-table").get_by_text("ליום"), "price per day row")
    pg.goto(f"{BASE}/outdoor/campaign", wait_until="networkidle")
    expect(pg.get_by_test_id("campaign-row")).to_have_count(3, timeout=20000)
    pg.get_by_label("שם הקמפיין").fill("E2E — הצעת מחיר נצרת")
    btn = pg.get_by_role("button", name="בקשת הצעת מחיר מהחברות")
    try: expect(btn).to_be_enabled(timeout=20000)
    except AssertionError: pg.screenshot(path="/tmp/e2e-fail-outdoorpro-ask.png", full_page=True); raise
    btn.click()
    pg.wait_for_url(re.compile(r"/outdoor/campaigns/[0-9a-f-]{36}"), timeout=30000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("proposal").get_by_text("ממתינה להצעה"), "proposal requested")
    ok(pg.get_by_test_id("campaign-order").count() == 0, "a proposal request creates no order and holds nothing")
    camp_url = pg.url.split("?")[0]

    # ---------------- company answers with a discount and an alternative
    be("מירב אלון")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/proposals", wait_until="networkidle")
    pg.get_by_test_id("proposal-row").filter(has_text="E2E — הצעת מחיר נצרת").click(); pg.wait_for_load_state("networkidle")
    expect(pg.get_by_test_id("proposal-item")).to_have_count(3, timeout=20000)
    first = pg.get_by_test_id("price-input").first
    first.fill(str(int(float(first.input_value()) * 0.8)))
    pg.get_by_test_id("alt-select").select_option(index=1)
    pg.get_by_role("button", name="הוספה", exact=True).click()
    expect(pg.get_by_test_id("proposal-item")).to_have_count(4)
    seen(pg.get_by_text(re.compile("הנחה של")), "discount shown against list price")
    pg.get_by_label("הודעה ללקוח").fill("20% הנחה על השלט הראשון וחלופה")
    pg.get_by_role("button", name="שליחת ההצעה").click()
    seen(pg.get_by_text("ההצעה נשלחה ללקוח."), "proposal sent")
    # rules page and leases
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/pricing", wait_until="networkidle")
    ok(pg.get_by_test_id("rules").locator("li").count() >= 6, "pricing rules listed")
    f = pg.get_by_test_id("rule-form")
    f.locator("#f-name").fill("E2E חג"); f.locator("#f-kind").select_option("holiday"); f.locator("#f-percent").fill("30")
    f.get_by_role("button", name="הוספת כלל").click()
    seen(pg.get_by_role("alert").or_(pg.get_by_text("בדקו את התאריכים.")), "holiday without dates refused")
    f = pg.get_by_test_id("rule-form")
    ok(f.locator("#f-name").input_value() == "E2E חג", "typed values kept after an error")
    f.locator("#f-starts").fill("2030-04-01"); f.locator("#f-ends").fill("2030-04-08")
    f.get_by_role("button", name="הוספת כלל").click()
    seen(pg.get_by_text("הכלל נשמר."), "holiday rule saved")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/landowners", wait_until="networkidle")
    seen(pg.get_by_text("תשלומים באיחור"), "rent KPIs")
    ok(pg.get_by_test_id("rent-list").locator("li").count() >= 3, "rent schedule")
    row = pg.get_by_test_id("rent-list").locator("li").filter(has=pg.get_by_role("button", name="סימון כשולם")).first
    row.get_by_label("אסמכתא").fill("E2E-777"); row.get_by_role("button", name="סימון כשולם").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("E2E-777"), "rent marked paid with reference")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/landowners?t=permits", wait_until="networkidle")
    seen(pg.get_by_text("עיריית באר שבע"), "permits listed")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/landowners?t=contracts", wait_until="networkidle")
    cf = pg.get_by_test_id("contract-form")
    cf.locator("#f-rent").fill("2500"); cf.get_by_role("button", name="הוספת חוזה").click()
    seen(pg.get_by_text("החוזה נשמר ולוח התשלומים נוצר."), "contract with schedule")

    # ---------------- customer compares and accepts part of the proposal
    be("יוסי מזרחי")
    pg.goto(camp_url, wait_until="networkidle")
    seen(pg.get_by_test_id("proposal").get_by_text("התקבלה הצעה"), "proposal received")
    seen(pg.get_by_test_id("proposal-compare").locator("s"), "list price struck through next to the offer")
    seen(pg.get_by_text("20% הנחה על השלט הראשון וחלופה"), "company note")
    seen(pg.get_by_text(re.compile("חיסכון")), "saving shown")
    pg.get_by_role("button", name="אישור והזמנה").click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}"), timeout=30000); pg.wait_for_load_state("networkidle")
    order_id = pg.url.rstrip("/").split("/")[-1]
    seen(pg.get_by_text("אושרה").or_(pg.get_by_text("ההזמנה אושרה")), "accepted order created from the proposal")

    # ---------------- installation photo: uploaded, hidden, approved, visible, report
    be("מירב אלון")
    pg.goto(f"{BASE}/app/outdoor-il-demo/orders/{order_id}", wait_until="networkidle")
    d = tempfile.mkdtemp(); path = os.path.join(d, "pop.png"); open(path, "wb").write(PNG)
    pg.locator("input[type=file]").first.set_input_files(path)
    seen(pg.locator("a[href^='/api/files/']").filter(has_text=re.compile(".")), "photo uploaded and registered on the order (first purpose: proof photo)")
    seen(pg.get_by_text("צילום הוכחה / תיעוד").first, "purpose: proof photo")
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/orders/{order_id}", wait_until="networkidle")
    ok(pg.get_by_text("pop.png").count() == 0 and pg.locator("a[href^='/api/files/']").count() == 0, "customer can't see the photo before approval")
    be("מירב אלון")
    pg.goto(f"{BASE}/app/outdoor-il-demo/outdoor/proofs", wait_until="networkidle")
    seen(pg.get_by_test_id("proof"), "photo waiting for review")
    pg.get_by_test_id("proof").first.get_by_role("button", name="אישור והצגה ללקוח").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("אין צילומים שממתינים לאישור."), "photo approved (queue empty)")
    be("יוסי מזרחי")
    pg.goto(f"{BASE}/orders/{order_id}", wait_until="networkidle")
    ok(pg.locator("a[href^='/api/files/'], img[src^='/api/files/']").count() >= 1, "approved photo visible to the customer")
    pg.goto(f"{camp_url}/report", wait_until="networkidle")
    seen(pg.get_by_test_id("pop-report"), "branded proof report")
    seen(pg.get_by_test_id("pop-site").locator("img[src^='/api/files/']"), "approved photo in the report")
    seen(pg.get_by_role("button", name="שמירה כ-PDF / הדפסה"), "save as PDF")

    # ---------------- screens: never connected without a real adapter
    be("רוני בן דוד")
    pg.goto(f"{BASE}/app/metro-screens-demo/outdoor/screens", wait_until="networkidle")
    seen(pg.get_by_test_id("integrations").get_by_text("לא מחובר"), "integration not connected")
    pg.get_by_test_id("integrations").get_by_role("button", name="בדיקת חיבור").first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("הבדיקה נכשלה"), "honest failed test")
    ok(pg.get_by_test_id("integrations").get_by_text("מחובר", exact=True).count() == 0, "never shown as connected")
    seen(pg.get_by_text(re.compile("דיווח ידני — לא מאומת")), "manual plays marked unverified")
    # dense inventory pages
    pg.goto(f"{BASE}/app/metro-screens-demo/outdoor", wait_until="networkidle")
    ok(pg.locator("tbody tr").count() == 100, "inventory shows the first 100 rows")
    seen(pg.get_by_role("button", name=re.compile("הצגת עוד")), "show more rows")

    ok(not errors, f"no page errors: {errors[:3]}")
    b.close()
print(f"E2E OUTDOOR PRO PASSED ({checks} checks)")
