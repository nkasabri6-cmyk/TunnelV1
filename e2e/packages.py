"""Monthly packages (M47): the package page shows what each month includes and that the ad budget is separate; the business
edits its terms; a customer orders 3 months; when the business accepts, the client gets a 3-month service plan in the
business's client center. Run: DEMO_ACCESS_KEY=<key> python3 e2e/packages.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-pk-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/en/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=re.compile(rf": {re.escape(name)}$")).click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")

    be("Linoy Ashkenazi")
    pg.goto(f"{BASE}/en/app/linoy-social-demo/catalog", wait_until="networkidle")
    pg.goto(BASE + pg.locator("a[href*='/catalog/']").filter(has_text="ניהול אינסטגרם").first.get_attribute("href"), wait_until="networkidle")
    f = pg.get_by_test_id("package-form")
    f.locator("input[name=min_months]").fill("2"); f.get_by_role("button", name="Save").click()
    expect(f.get_by_role("status")).to_have_text("Saved.", timeout=20000); checks += 1

    be("Dana Levi")
    # earlier tests may leave items in Dana's cart (other vendors, other delivery methods): start from an empty cart
    pg.goto(f"{BASE}/en/cart", wait_until="networkidle")
    for _ in range(20):
        rm = pg.get_by_role("button", name="Remove", exact=True)
        if not rm.count(): break
        rm.first.click(); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(600)
    pg.goto(f"{BASE}/en/v/linoy-social-demo/monthly", wait_until="networkidle")
    box = pg.get_by_test_id("package-box")
    seen(box.get_by_text("פוסטים"), "included items")
    seen(box.get_by_text("2 months"), "edited minimum period")
    seen(box.get_by_test_id("ad-budget").get_by_text("paid separately"), "ad budget shown as separate")
    pg.locator("fieldset", has_text="Number of months").locator("input[type=number]").fill("3")
    if not pg.get_by_label("How many pages / brands").is_visible(): pg.get_by_text("Brief for the vendor").first.click()
    pg.get_by_label("How many pages / brands").fill("1")
    pg.get_by_role("button", name="Instagram", exact=True).click()
    pg.get_by_label("Posts per month").fill("12")
    pg.get_by_label("What is this work for?").fill("ניהול העמוד של הסטודיו")
    pg.get_by_role("button", name="Add to cart").click()
    seen(pg.get_by_text("Added to cart."), "added to cart")
    pg.goto(f"{BASE}/en/cart", wait_until="networkidle")
    dig = pg.get_by_text("Digital", exact=True)
    if dig.count(): dig.first.click()
    pg.get_by_role("button", name="Send order to vendor").click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=30000)
    order_id = pg.url.rsplit("/", 1)[1]

    be("Linoy Ashkenazi")
    pg.goto(f"{BASE}/en/app/linoy-social-demo/orders/{order_id}", wait_until="networkidle")
    pg.get_by_role("button", name="Accept order").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("button", name="Start production").or_(pg.get_by_test_id("order-stages")), "accepted")
    pg.goto(f"{BASE}/en/app/linoy-social-demo/clients?kind=client", wait_until="networkidle")
    pg.goto(BASE + pg.get_by_role("link", name=re.compile("דנה|Dana")).first.get_attribute("href") + "/plans", wait_until="networkidle")
    plan = pg.locator('[data-plan="ניהול אינסטגרם ופייסבוק — חודש"]')
    seen(plan.locator('tr[data-item="פוסטים"]'), "service plan from the package")
    seen(plan.get_by_text(re.compile(r"3,500")), "monthly fee")
    assert not errors, errors
    print(f"PACKAGES E2E PASSED ({checks} checks)")
    b.close()
