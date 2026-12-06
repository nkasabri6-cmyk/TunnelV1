"""Box sizes and price formulas (8.4, 8.25): a mailer box is priced by its unfolded board area from width, height and
depth (depth out of range is refused); booklets are priced by the print house's own formula over pages and quantity;
in the product editor a broken formula is flagged before saving. Run: DEMO_ACCESS_KEY=<key> python3 e2e/pricing_formula.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-formula-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    price = lambda: pg.locator("span.text-3xl[dir=ltr]").first
    def qty(n): pg.locator("input[type=number][inputmode=numeric]").first.fill(str(n))

    # ---- box: three sizes, price by unfolded area; minimum order protects the vendor
    pg.goto(f"{BASE}/en/v/orly-print-demo/mailer-boxes", wait_until="networkidle")
    for lab, v in (("Width", "20"), ("Height", "10"), ("Depth", "5")):
        pg.get_by_label(re.compile(rf"^{lab} \(cm\)")).fill(v)
    qty(100); expect(price()).to_contain_text("600"); ok(True, "100 boxes: minimum order applies")
    qty(1000); expect(price()).to_contain_text("740"); ok(True, "1000 boxes: 70 m² × ₪7 + setup")
    pg.get_by_label(re.compile(r"^Depth \(cm\)")).fill("80")
    expect(pg.get_by_text("Depth 3–40 cm.")).to_be_visible(); ok(True, "depth out of range refused")
    ok(pg.get_by_text("Priced by the box's unfolded board area").is_visible(), "box pricing explained")

    # ---- formula: pages and quantity
    pg.goto(f"{BASE}/en/v/orly-print-demo/booklets-a5", wait_until="networkidle")
    pg.get_by_label("Pages").fill("16"); qty(100)
    expect(price()).to_contain_text("450"); ok(True, "minimum from the formula")
    pg.get_by_label("Pages").fill("32"); qty(500)
    expect(price()).to_contain_text("1,640"); ok(True, "per page above the minimum")
    pg.get_by_role("button", name="Laminated cover").or_(pg.get_by_label("Laminated cover")).first.click()
    expect(price()).to_contain_text("1,765"); ok(True, "yes/no option inside the formula")

    # ---- the print house edits the formula: a broken one is flagged
    pg.goto(f"{BASE}/en/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name=re.compile(r": Orly Cohen$")).click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
    pg.goto(f"{BASE}/en/app/orly-print-demo/catalog", wait_until="networkidle")
    pg.locator("a[href*='/catalog/']").filter(has_text="חוברות A5").first.click()
    pg.wait_for_url(re.compile(r"/catalog/[0-9a-f-]{36}$")); pg.reload(wait_until="networkidle")
    f = pg.get_by_test_id("formula"); inp = f.locator("input")
    ok(inp.input_value().startswith("max(qty"), "formula shown in the editor")
    expect(f.get_by_role("status")).to_contain_text("Formula OK"); ok(True, "valid formula confirmed")
    inp.fill("qty * pagez"); expect(f.get_by_role("status")).to_contain_text("isn't valid"); ok(True, "unknown variable flagged")
    inp.fill("qty / (pages - pages)"); expect(f.get_by_role("status")).to_contain_text("isn't valid"); ok(True, "division by zero flagged")
    pg.goto(f"{BASE}/he/v/orly-print-demo/mailer-boxes", wait_until="networkidle")
    ok(pg.get_by_text("עומק").first.is_visible(), "Hebrew depth field")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"pricing_formula: {checks} checks passed")
