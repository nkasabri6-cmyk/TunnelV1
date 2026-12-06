"""Files inside the brief (9.8): while filling a product's brief the customer attaches a reference file; it stays private
until the order is sent, then it is on the order for both sides. Run: DEMO_ACCESS_KEY=<key> python3 e2e/brief_files.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-6:]
PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-brieffiles-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=25000):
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

    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/cart", wait_until="networkidle")
    for _ in range(20):
        rm = pg.get_by_role("button", name="Remove")
        if not rm.count(): break
        rm.first.click(); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(500)
    pg.goto(f"{BASE}/en/v/orly-print-demo/business-cards", wait_until="networkidle")
    pg.get_by_text("Brief for the vendor").first.click()
    yes = pg.get_by_role("button", name="Yes", exact=True)
    if yes.count(): yes.first.click()
    bf = pg.get_by_test_id("brief-files"); seen(bf.get_by_text("Files for the business"), "file area in the brief")
    bf.locator("input[type=file]").set_input_files([{"name": f"logo-{RUN}.png", "mimeType": "image/png", "buffer": PNG}])
    # the uploader shows the name at once; wait for the brief's own entry (with Remove), i.e. the file is registered
    seen(bf.locator("li").filter(has_text=f"logo-{RUN}.png").filter(has=pg.get_by_role("button", name="Remove")), "file listed in the brief")
    pg.get_by_role("button", name="Add to cart").click(); seen(pg.get_by_text("Added to cart."), "added with the file")
    pg.goto(f"{BASE}/en/cart", wait_until="networkidle")
    ok(pg.get_by_text("_files").count() == 0, "internal keys never shown")
    pg.get_by_text("Pickup", exact=True).first.click()
    pg.get_by_role("button", name="Send order to vendor").click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=30000)
    oid = pg.url.rsplit("/", 1)[1]
    seen(pg.get_by_role("link", name=re.compile(f"logo-{RUN}")), "file is on the customer's order")

    be("Shai Peretz")
    pg.goto(f"{BASE}/en/app/orly-print-demo/orders/{oid}", wait_until="networkidle")
    seen(pg.get_by_role("link", name=re.compile(f"logo-{RUN}")), "print house sees the brief file")
    ok(pg.get_by_text("_file_names").count() == 0, "no internal keys in the business's brief view")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"brief_files: {checks} checks passed")
