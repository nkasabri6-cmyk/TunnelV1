"""Store visibility and TUNNEL revenue (Y6.7, Y6.9): the print house sees where each published product sits in its
category list (matching the public category page), and a six-month table of orders, revenue, new customers and
commission from TUNNEL, split by marketplace / quotes / Outdoor, consistent with its own orders list.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/store_insights.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-insights-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name="כניסה: אורלי כהן").click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
    pg.goto(f"{BASE}/he/app/orly-print-demo/store?tab=performance", wait_until="networkidle")
    vis = pg.get_by_test_id("visibility"); expect(vis).to_be_visible()
    rows = vis.locator("[data-vis]"); ok(rows.count() >= 6, f"published products listed: {rows.count()}")
    menus = vis.locator('[data-vis="תפריטים למסעדות"]')
    rank = menus.locator("[data-rank]").get_attribute("data-rank"); ok(re.fullmatch(r"\d+/\d+", rank or "") is not None, f"rank shown: {rank}")
    pos, of = map(int, rank.split("/"))
    href = menus.get_by_role("link").get_attribute("href"); pg.goto(f"{BASE}{href}", wait_until="networkidle")
    cards = pg.locator("main section a[href*='/v/']")
    titles = [c.inner_text() for c in cards.all()]
    idx = next((i for i, t in enumerate(titles) if "תפריטים למסעדות" in t), -1)
    ok(idx + 1 == pos and len(titles) == of, f"rank matches the public category page: {idx + 1}/{len(titles)} vs {pos}/{of}")
    pg.go_back(wait_until="networkidle")
    rev = pg.get_by_test_id("tunnel-revenue"); expect(rev).to_be_visible()
    ok(rev.locator("[data-month]").count() == 6, "six months")
    total = int(rev.locator("[data-total-orders]").get_attribute("data-total-orders"))
    ok(total == sum(int(x.get_attribute("data-orders")) for x in rev.locator("[data-orders]").all()), "months add up to the total")
    srcs = {s.get_attribute("data-src"): int(re.search(r":\s*(\d+)", s.inner_text()).group(1)) for s in rev.locator("[data-src]").all()}
    ok(sum(srcs.values()) == total and srcs.get("marketplace", 0) > 0, f"sources add up: {srcs} = {total}")
    ok("עמלת TUNNEL" in rev.inner_text() and "אינו מסמך חשבונאי" in rev.inner_text(), "commission column and honest note")
    pg.goto(f"{BASE}/en/app/orly-print-demo/store?tab=performance", wait_until="networkidle")
    ok(pg.get_by_test_id("tunnel-revenue").get_by_role("heading", name="Revenue, customers and orders through TUNNEL").is_visible(), "English")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"store_insights: {checks} checks passed")
