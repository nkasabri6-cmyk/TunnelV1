"""Versions and revision rounds (M46): the designer states included rounds (shown on the product page), sends version 1,
the customer asks for changes, version 2 goes out, both sides see every version, its decision and rounds used vs included.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/versions.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
RUN = int(time.time())
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-ver-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-ver-{checks}.png", full_page=True); raise AssertionError(msg)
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
    def upload(name):
        pg.get_by_text("Proof for approval", exact=True).click()
        pg.locator("input[type=file]").set_input_files([{"name": name, "mimeType": "application/pdf", "buffer": PDF}])
        seen(pg.get_by_text("Saved"), f"{name} uploaded")

    be("Nour Khatib")
    pg.goto(f"{BASE}/en/app/nour-design-demo/catalog", wait_until="networkidle")
    pg.goto(BASE + pg.locator("a[href*='/catalog/']").filter(has_text="עיצוב לוגו").first.get_attribute("href"), wait_until="networkidle")
    f = pg.get_by_test_id("revisions-form")
    ok(f.locator("input[name=revisions]").input_value() == "2", "seeded 2 rounds")
    f.locator("input[name=revisions]").fill("1"); f.get_by_role("button", name="Save").click()
    expect(f.get_by_role("status")).to_have_text("Saved.", timeout=20000); checks += 1
    pg.goto(f"{BASE}/en/v/nour-design-demo/logo", wait_until="networkidle")
    seen(pg.get_by_test_id("revisions-chip").get_by_text("1 revision round included"), "chip on the product page")

    pg.goto(f"{BASE}/en/app/nour-design-demo/orders?tab=sales", wait_until="networkidle")
    href = pg.locator("a[href*='/app/nour-design-demo/orders/']").first.get_attribute("href")
    order_id = href.rsplit("/", 1)[1]
    pg.goto(BASE + href, wait_until="networkidle")
    upload(f"logo-v1-{RUN}.pdf")

    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/orders/{order_id}", wait_until="networkidle")
    pg.get_by_role("button", name="Request changes").first.click()
    pg.locator("textarea[name=note]").fill("Make the almond icon bigger")
    pg.get_by_role("button", name="Request changes").last.click(); pg.wait_for_load_state("networkidle")
    v = pg.get_by_test_id("order-versions")
    seen(v.locator('[data-version="1"][data-decision="changes"]'), "v1 changes recorded")
    ok(v.locator("[data-used]").get_attribute("data-used") == "1" and v.locator("[data-used]").get_attribute("data-included") == "3", "1 of 3 rounds (the accepted quote's number wins)")

    be("Nour Khatib")
    pg.goto(BASE + href, wait_until="networkidle")
    upload(f"logo-v2-{RUN}.pdf")
    pg.reload(wait_until="networkidle")
    v = pg.get_by_test_id("order-versions")
    seen(v.locator('[data-version="2"][data-decision="pending"]'), "v2 waiting")
    seen(v.get_by_text("Make the almond icon bigger"), "customer note on v1")

    ok(v.locator("[data-used]").get_attribute("data-used") == "1", "vendor sees rounds used")

    # 13.4 designer cycle to the end: the customer approves v2, the designer sends the source files, the customer gets them
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/orders/{order_id}", wait_until="networkidle")
    pg.get_by_role("button", name=re.compile("^Approve")).first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("order-versions").locator('[data-version="2"][data-decision="approved"]'), "v2 approved")
    be("Nour Khatib")
    pg.goto(BASE + href, wait_until="networkidle")
    pg.get_by_text("Deliverable", exact=True).click()
    pg.locator("input[type=file]").set_input_files([{"name": f"logo-sources-{RUN}.pdf", "mimeType": "application/pdf", "buffer": PDF}])
    seen(pg.get_by_text("Saved"), "source files uploaded as a deliverable")
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/orders/{order_id}", wait_until="networkidle")
    fin = pg.get_by_test_id("order-versions").get_by_role("link", name=f"logo-sources-{RUN}.pdf")
    seen(fin, "customer sees the final files")
    st = pg.request.get(BASE + fin.get_attribute("href"), max_redirects=0).status
    ok(st in (302, 303, 307), f"customer can open the final files: {st}")
    ok(not errors, f"page errors: {errors}")
    print(f"VERSIONS E2E PASSED ({checks} checks)")
    b.close()
