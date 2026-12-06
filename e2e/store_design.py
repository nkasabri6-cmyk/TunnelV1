"""Store design (7.1): the print house uploads a cover image and picks its brand colour; the public store shows both,
next to the logo, font, featured products, collections and in-store search tested elsewhere.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/store_design.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000002000000010802000000f4789fe50000000f49444154789c63f8cfc0f09f818101000c0503016d8ea5a20000000049454e44ae426082")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-store-design-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/en/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name=re.compile(r": Orly Cohen$")).click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
    pg.goto(f"{BASE}/en/app/orly-print-demo/store", wait_until="networkidle")
    pg.get_by_label("Cover image — Upload").or_(pg.get_by_label("Cover image — Change")).first.set_input_files([{"name": "cover.png", "mimeType": "image/png", "buffer": PNG}])
    expect(pg.get_by_role("img", name="Cover image")).to_be_visible(timeout=30000); ok(True, "cover uploaded")
    form = pg.get_by_test_id("page-form")
    form.locator("input[type=color][name=accent]").fill("#351e28")
    form.get_by_role("button", name="Save").click()
    expect(form.get_by_role("status")).to_have_text("Saved.", timeout=20000); ok(True, "brand colour saved")

    pg.goto(f"{BASE}/en/v/orly-print-demo", wait_until="networkidle")
    cover = pg.locator("main img.object-cover").first
    ok(cover.is_visible() and "/demo-assets/" not in (cover.get_attribute("src") or ""), "public store shows the uploaded cover")
    bar = pg.locator("main span[aria-hidden][style*='background']").first
    ok(bar.evaluate("e => getComputedStyle(e).backgroundColor") == "rgb(53, 30, 40)", "public store uses the brand colour")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"store_design: {checks} checks passed")
