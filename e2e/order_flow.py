"""Full print order in the demo: customer orders business cards → uploads a print file → print house accepts → owner assigns a task
→ sales sends a proof → customer approves on the tracking page → production → delivered → customer completes and is invited to review.
Needs the demo build (TUNNEL_ENV=demo) and the demo seed. Run: DEMO_ACCESS_KEY=<key> python3 e2e/order_flow.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-6:]
checks = 0
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def seen(loc, msg):
    global checks
    try: expect(loc.first).to_be_visible(timeout=20000)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-flow-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

WORKER = "Mohammad Assi"
VENDOR = re.compile(r"Orly|אורלי")
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 252 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")

    def go(url):
        for attempt in range(3):
            try: return pg.goto(url, wait_until="networkidle")
            except Exception:
                if attempt == 2: raise
                pg.wait_for_timeout(1500)
    def be(name):
        go(f"{BASE}/en/demo")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=re.compile(rf": {re.escape(name)}$")).click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    def upload(purpose, name):
        pg.wait_for_load_state("networkidle")
        if purpose: pg.get_by_text(purpose, exact=True).click()
        pg.locator("input[type=file]").set_input_files([{"name": name, "mimeType": "application/pdf", "buffer": PDF}])
        seen(pg.get_by_text("Saved"), f"{name} uploaded")

    # ---- customer: order business cards on the phone
    be("Yossi Mizrahi")
    go(f"{BASE}/en/v/orly-print-demo/business-cards")
    seen(pg.get_by_role("heading", level=1), "product page")
    for label in ("Paper", "Finish", "Sides"):
        sel = pg.get_by_label(label, exact=True)
        if sel.count() and sel.first.evaluate("e => e.tagName") == "SELECT":
            opts = sel.first.locator("option:not([value=''])")
            sel.first.select_option(opts.first.get_attribute("value"))
    brief = pg.get_by_text("Brief for the vendor")
    if brief.count(): brief.first.click()
    yes = pg.get_by_role("button", name="Yes", exact=True)
    if yes.count(): yes.first.click()
    pg.get_by_role("button", name="Add to cart").click()
    seen(pg.get_by_text("Added to cart."), "added to cart")
    go(f"{BASE}/en/cart")
    pg.get_by_text("Pickup", exact=True).first.click()
    pg.get_by_role("button", name="Send order to vendor").click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=30000)
    order_id = pg.url.rsplit("/", 1)[1]
    ok("/app/" not in pg.url, "customer tracks the order in the customer app, not in a business screen")
    seen(pg.get_by_text("Waiting for the business").or_(pg.get_by_text("Sent")), "status hero shows the order was sent")
    ok(pg.locator("#bottom-nav").is_visible(), "customer tab bar on the tracking page")
    upload("Print file", f"cards-{RUN}.pdf")

    # ---- print house sales: accept, then send a proof
    be("Shai Peretz")
    go(f"{BASE}/en/app/orly-print-demo/orders/{order_id}")
    seen(pg.get_by_role("link", name=f"cards-{RUN}.pdf"), "print house sees the customer's file")
    pg.get_by_role("button", name="Accept order").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("button", name="Start production"), "order accepted")

    # ---- owner: open work on the order, assign the print step to the production worker
    be("Orly Cohen")
    go(f"{BASE}/en/app/orly-print-demo/orders/{order_id}")
    seen(pg.get_by_role("heading", name="Work on this order"), "work section on the order")
    pg.get_by_role("button", name="Start work on this order").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("0 of 5 steps done"), "project with 5 print steps opened")
    sel = pg.get_by_label("Assignee: Print", exact=True)
    val = sel.evaluate("(s) => [...s.options].find(o => /Mohammad|מוחמד|محمد/.test(o.text))?.value")
    ok(bool(val), "production worker listed as a possible assignee"); sel.select_option(val)
    pg.get_by_role("button", name="Save: Print", exact=True).click()
    seen(pg.get_by_role("status").filter(has_text="Saved"), "step assigned")
    go(f"{BASE}/en/app/orly-print-demo/clients")
    seen(pg.get_by_text("Almond Bakery").or_(pg.get_by_text("מאפיית השקד")), "buyer added to the business's clients")

    # ---- production worker finishes his step from My day
    be(WORKER)
    seen(pg.get_by_role("heading", level=3, name="Print", exact=True), "assigned step on the worker's My day")
    pg.get_by_role("button", name="Done: Print", exact=True).click()
    expect(pg.get_by_role("heading", level=3, name="Print", exact=True)).to_have_count(0, timeout=15000); ok(True, "worker finished the step")

    be("Shai Peretz")
    go(f"{BASE}/en/app/orly-print-demo/orders/{order_id}")
    upload("Proof for approval", f"proof-{RUN}.pdf")

    # ---- customer approves the proof on the tracking page
    be("Yossi Mizrahi")
    go(f"{BASE}/en/orders/{order_id}")
    seen(pg.get_by_role("heading", name="A proof is waiting for you"), "proof card on the tracking page")
    seen(pg.get_by_text("Work progress: 1 of 5 steps"), "customer sees work progress (counts only)")
    pg.get_by_role("button", name="Approve — go ahead").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("You approved the proof"), "approval recorded")
    ok(pg.get_by_role("heading", name="A proof is waiting for you").count() == 0, "proof card gone after approval")

    # ---- print house: production → ready → delivered; the approval shows in its history
    be("Shai Peretz")
    go(f"{BASE}/en/app/orly-print-demo/orders/{order_id}")
    seen(pg.get_by_text("You approved the proof").or_(pg.get_by_text(f"proof-{RUN}.pdf")), "print house sees the proof decision in the history")
    for step in ("Start production", "Mark ready", "Mark delivered"):
        pg.get_by_role("button", name=step).click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("Delivered").first, "delivered")

    # ---- customer completes and reviews
    be("Yossi Mizrahi")
    go(f"{BASE}/en/orders/{order_id}")
    pg.get_by_role("button", name="Received — complete order").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name="How did it go?"), "review invitation after completion")
    number = re.search(r"[A-Z]+-\d+", pg.locator("main").inner_text()).group(0)
    go(f"{BASE}/en/orders")
    pg.get_by_role("tab", name=re.compile("Past")).or_(pg.get_by_role("link", name=re.compile("Past"))).first.click()
    pg.wait_for_load_state("networkidle")
    seen(pg.locator(f"a[href$='/orders/{order_id}']"), "completed order listed under past orders")
    ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "no horizontal scroll (390px)")

    # ---- Super Admin sees the transaction and TUNNEL's commission
    be("Platform owner")
    pg.wait_for_url(re.compile(r"/admin$"), timeout=30000)
    go(f"{BASE}/en/admin/revenue?p=30")
    row = pg.locator("li").filter(has_text=number)
    seen(row, "admin sees the new transaction")
    seen(row.get_by_text("Completed"), "transaction shows as completed")
    ok("commission" in row.first.inner_text(), "transaction shows TUNNEL's commission")
    seen(pg.get_by_text("TUNNEL commission — completed"), "earned commission total")
    seen(pg.locator("table").first.locator("td").filter(has_text=re.compile(r"Print", re.I)), "revenue by category")
    seen(pg.locator("table").nth(1).locator("td").filter(has_text=VENDOR), "print house among top vendors")
    ok(pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "revenue page has no horizontal scroll (390px)")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E ORDER FLOW PASSED ({checks} checks)")
    b.close()
