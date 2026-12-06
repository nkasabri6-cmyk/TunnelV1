"""Print engine on real product pages (8.2, 8.5–8.23, 8.26–8.29, 8.43, 8.44): each product shows its own form;
the price appears only when required choices are made and updates live with quantity, material, finish, die-cut,
design and rush; volume tiers lower the unit price; turnaround changes with rush and die-cut; impossible
combinations are refused; quantities below the minimum are refused; boxes are priced by length, width and height;
a priced item goes to the cart at the same price with its shipping fee; a quote-only service asks for a quote.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/print_engine.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
import json as _j
_he = _j.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "messages", "he.json")))
ADD, ADDED = _he["orders"]["addToCart"], _he["orders"]["added"]
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-print-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def box(): return pg.locator("[aria-live=polite]").filter(has_text=re.compile("מחיר|השלימו|השילוב")).first
def total():
    t = box().inner_text().replace("‏", "").replace("‎", "").replace("\xa0", " ")
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*₪|₪\s*([\d,]+(?:\.\d+)?)", t)
    return float((m.group(1) or m.group(2)).replace(",", "")) if m else None
def days():
    m = re.search(r"(\d+) ימי עסקים|יום עסקים אחד", box().inner_text()); return (int(m.group(1)) if m and m.group(1) else 1) if m else None
def chip(fs, name): pg.locator("fieldset").filter(has=pg.locator("legend", has_text=fs)).get_by_role("button", name=name, exact=True).click()
def settle(): pg.wait_for_timeout(250)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")

    # magnets: required choices → price; tiers; die-cut adds a fixed fee and days; rush shortens
    pg.goto(f"{BASE}/v/orly-print-demo/magnets", wait_until="networkidle")
    ok(box().count() == 1, "the product shows its own price box")
    for fs, name in [("גודל", "כרטיס ביקור 9×5"), ("עובי", "0.4 מ״מ"), ("צורה", "מלבן")]: chip(fs, name)
    settle(); t100 = total(); d0 = days(); ok(t100 and t100 > 0, f"price appears: {t100}")
    pg.locator("fieldset").filter(has=pg.locator("legend", has_text="כמות")).get_by_role("button", name="1,000").click(); settle()
    t1000 = total(); ok(t1000 > t100 and t1000 / 1000 < t100 / 100, f"volume tier lowers the unit price: {t100}/100 → {t1000}/1000")
    chip("עובי", "0.8 מ״מ (חזק)"); settle(); ok(total() > t1000, "thicker material costs more")
    t_thick = total(); chip("צורה", "חיתוך בצורה"); settle()
    ok(abs(total() - t_thick - 120) < 0.6 and days() == d0 + 2, f"die-cut: +₪120 fixed and +2 days ({total() - t_thick}, {days()})")
    rush = pg.locator("fieldset").filter(has=pg.locator("legend", has_text="זמן ייצור"))
    if rush.count():
        before_d, before_t = days(), total(); rush.get_by_role("button").last.click(); settle()
        ok(days() < before_d and total() > before_t, f"rush: faster and pricier ({before_d}→{days()}, {before_t}→{total()})")
    before = total(); pg.get_by_label("צריך גם עיצוב").check(); settle(); ok(total() > before, "design add-on")
    q = pg.locator("fieldset").filter(has=pg.locator("legend", has_text="כמות")).locator("input[type=number]")
    q.fill("50"); settle(); ok(total() is None and "בין" in pg.locator("fieldset").filter(has=pg.locator("legend", has_text="כמות")).inner_text() or "השלימו" in box().inner_text(), "below the minimum quantity is refused")

    # boxes: three dimensions drive the price; rigid + window is impossible
    pg.goto(f"{BASE}/v/orly-print-demo/custom-boxes", wait_until="networkidle")
    for lab, v in [("אורך (ס״מ)", "20"), ("רוחב (ס״מ)", "15"), ("גובה (ס״מ)", "8")]: pg.get_by_label(lab).fill(v)
    chip("חומר", "קרטון דופלקס"); chip("הדפסה", "מבחוץ")
    pg.locator("fieldset").filter(has=pg.locator("legend", has_text="כמות")).get_by_role("button", name="1,000").click(); settle()  # above the minimum order total
    small = total(); ok(small and small > 0, f"box priced: {small}")
    pg.get_by_label("גובה (ס״מ)").fill("20"); settle(); ok(total() > small, "taller box costs more")
    pg.get_by_label("חלון שקוף").check(); chip("חומר", "קשיח (יוקרה)"); settle()
    ok("השילוב הזה לא אפשרי" in pg.locator("main").inner_text() and total() is None, "rigid with a window is refused")
    pg.get_by_label("חלון שקוף").uncheck(); settle(); ok(total() is not None, "fixed by removing the window")
    pg.get_by_label("גובה (ס״מ)").fill("90"); settle(); ok(total() is None, "out-of-range size refused")

    # menus: price in the cart equals the page; shipping fee is added at checkout
    pg.goto(f"{BASE}/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name="כניסה: מירב אלון").click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
    pg.goto(f"{BASE}/v/orly-print-demo/menus", wait_until="networkidle")
    for fs, name in [("פורמט", "A4 מקופל (4 עמודים)"), ("גימור", "למינציה עמידה למים"), ("הדפסה", "דו־צדדי")]:
        try: chip(fs, name)
        except Exception: pg.locator("fieldset").filter(has=pg.locator("legend", has_text=fs)).get_by_role("button").first.click()
    settle(); page_total = total(); ok(page_total is not None, f"menu priced: {page_total}")
    add = pg.get_by_role("button", name=ADD, exact=True); add.click()
    expect(add).to_be_enabled(timeout=15000); pg.wait_for_timeout(300)
    if pg.get_by_text(ADDED).count() == 0:  # the print brief has required fields: fill them and add again
        pg.get_by_role("button", name="כן", exact=True).first.click()  # "a print-ready file?" — yes
        add.click()
    expect(pg.get_by_text(ADDED)).to_be_visible(timeout=15000)
    pg.goto(f"{BASE}/cart", wait_until="networkidle")
    row = pg.locator("main").get_by_text("תפריטים למסעדות").first; expect(row).to_be_visible()
    item = pg.locator("main li, main article, main section").filter(has_text="תפריטים למסעדות").last
    nums = [float(x.replace(",", "")) for x in re.findall(r"([\d,]+(?:\.\d+)?)\s*₪", item.inner_text().replace("\u200f", "").replace("\xa0", " "))]
    ok(any(abs(x - page_total) < 0.01 or abs(x - round(page_total * 1.18, 2)) < 0.01 for x in nums), f"cart keeps the page price {page_total} (or with VAT): {nums}")
    ok("משלוח" in pg.locator("main").inner_text(), "shipping fee shown")

    # a service without automatic pricing asks for a quote
    pg.goto(f"{BASE}/v/frame-films-demo/commercial", wait_until="networkidle")
    ok(pg.get_by_role("link", name=re.compile("הצעת מחיר")).count() + pg.get_by_role("button", name=re.compile("הצעת מחיר")).count() >= 1, "quote request instead of a price")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"print_engine: {checks} checks passed")
