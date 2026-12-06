"""Stock, variants and digital delivery (7.3, 7.9, 7.12): the shop sees stock per size and colour; the customer can't
order a sold-out combination or more than is left; the studio attaches files to a digital product and the buyer can
download them only once the order is ready. Run: DEMO_ACCESS_KEY=<key> python3 e2e/inventory.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-6:]
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-inventory-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=20000):
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError: ok(False, msg)
    ok(True, msg)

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
    def editor(org, title):
        pg.goto(f"{BASE}/en/app/{org}/catalog", wait_until="networkidle")
        pg.locator("a[href*='/catalog/']").filter(has_text=title).first.click()
        pg.wait_for_url(re.compile(r"/catalog/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
        pg.reload(wait_until="networkidle")

    # ---- the shop: stock per size and colour
    be("Ronit Edri")
    editor("brandit-promo-demo", "חולצות טי ממותגות")
    inv = pg.get_by_test_id("inventory"); seen(inv.get_by_role("heading", name="Stock and variants"), "inventory section")
    seen(inv.locator('[data-variant="TS-XL-BK"]').get_by_text("Sold out"), "sold-out variant marked")
    vf = pg.get_by_test_id("variant-form")
    vf.get_by_label("Size").select_option("l"); vf.get_by_label("Colour").select_option("black")
    vf.get_by_label("SKU").fill("TS-L-BK"); vf.get_by_label("Stock").fill("40")
    vf.get_by_role("button", name="Save variant").click()
    seen(vf.get_by_role("status").filter(has_text="Saved"), "variant saved (same combination updates)")
    ok(inv.locator('[data-variant="TS-L-BK"]').count() == 1, "no duplicate variant")
    vf.get_by_label("Size").select_option(""); vf.get_by_label("Colour").select_option("")
    vf.get_by_role("button", name="Save variant").click()
    seen(vf.get_by_role("status").filter(has_text="Pick at least one value"), "empty combination refused")

    # ---- the customer: sold out, too many, then a valid order line
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/v/brandit-promo-demo/branded-shirts", wait_until="networkidle")
    pg.get_by_role("button", name="XL", exact=True).click(); pg.get_by_role("button", name="Black", exact=True).click()
    st = pg.get_by_test_id("stock"); expect(st).to_have_text("Sold out in this option"); ok(True, "sold out shown")
    add = pg.get_by_role("button", name="Add to cart"); ok(add.is_disabled(), "can't add a sold-out option")
    pg.get_by_role("button", name="L", exact=True).click()
    expect(st).to_have_attribute("data-available", "40"); ok(True, "40 left in L black")
    qty = pg.locator("input[type=number][inputmode=numeric]").first
    qty.fill("50"); expect(st).to_have_text("Only 40 left in this option"); ok(add.is_disabled(), "more than stock refused")
    qty.fill("20"); expect(add).to_be_enabled(); add.click()
    seen(pg.get_by_text("Added to cart."), "valid quantity added")
    pg.goto(f"{BASE}/ar/v/brandit-promo-demo/branded-shirts", wait_until="networkidle")
    seen(pg.get_by_test_id("stock"), "Arabic stock line")

    # ---- the studio attaches the files of a digital product
    be("Nour Khatib")
    editor("nour-design-demo", "ערכת תבניות לאינסטגרם")
    dl = pg.get_by_test_id("digital-files"); seen(dl.get_by_role("heading", name="Download files (digital product)"), "digital files section")
    dl.locator("input[type=file]").set_input_files([{"name": f"templates-{RUN}.zip", "mimeType": "application/zip", "buffer": b"PK\x03\x04" + b"\x00" * 200}])
    # the name shows while uploading; wait for the registered file (its download link) before leaving the page
    seen(dl.get_by_role("link", name=re.compile(f"templates-{RUN}")), "file attached to the product", timeout=40000)

    # ---- the customer buys it: files appear only when the order is ready
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/cart", wait_until="networkidle")
    for _ in range(20):
        rm = pg.get_by_role("button", name="Remove")
        if not rm.count(): break
        rm.first.click(); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(500)
    pg.goto(f"{BASE}/en/v/nour-design-demo/insta-templates", wait_until="networkidle")
    seen(pg.get_by_test_id("digital-note"), "digital product explained")
    pg.get_by_text("Brief for the vendor").first.click()
    pg.get_by_role("button", name="Social templates", exact=True).click()
    pg.get_by_label("Which tool? (Canva, Figma…)").fill("Canva")
    pg.locator("fieldset", has_text="Language").get_by_role("button", name="Hebrew", exact=True).click()
    pg.get_by_role("button", name="Add to cart").click(); seen(pg.get_by_text("Added to cart."), "digital product in the cart")
    pg.goto(f"{BASE}/en/cart", wait_until="networkidle")
    dig = pg.get_by_text("Digital", exact=True)
    if dig.count(): dig.first.click()
    pg.get_by_role("button", name="Send order to vendor").click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=30000)
    order_id = pg.url.rsplit("/", 1)[1]
    d = pg.get_by_test_id("downloads"); seen(d.get_by_text("The files appear here once the business marks the order ready."), "files held until ready")
    ok(d.get_by_text(f"templates-{RUN}.zip").count() == 0, "no file before ready")

    be("Nour Khatib")
    pg.goto(f"{BASE}/en/app/nour-design-demo/orders/{order_id}", wait_until="networkidle")
    for step, nxt in (("Accept order", "Start production"), ("Start production", "Mark ready"), ("Mark ready", "Mark delivered")):
        pg.get_by_role("button", name=step).click()
        ok(hydration.reload_until(pg, lambda: pg.get_by_role("button", name=nxt)), f"{step} done")

    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/orders/{order_id}", wait_until="networkidle")
    link = pg.get_by_test_id("downloads").get_by_role("link", name=re.compile(f"templates-{RUN}"))
    hydration.reload_until(pg, lambda: link)
    seen(link, "buyer sees the file once ready")
    r = pg.request.get(BASE + link.first.get_attribute("href"), max_redirects=0)
    ok(r.status in (200, 302, 303, 307), f"download allowed ({r.status})")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"inventory: {checks} checks passed")
