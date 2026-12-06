"""Quote request to completion (10.17): the customer asks one studio for a quote with the field's brief; the studio sends
an offer; the customer accepts it, which opens an order; the studio takes it through production, ready and delivered;
the customer completes it and is invited to review. Run: DEMO_ACCESS_KEY=<key> python3 e2e/rfq_cycle.py"""
import os, re, time, datetime
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-6:]
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-rfq-{checks}.png", full_page=True); raise AssertionError(msg)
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

    # ---- customer: request a quote from one studio, with the logo brief
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/v/nour-design-demo/logo", wait_until="networkidle")
    pg.get_by_role("link", name=re.compile("Ask this vendor for a quote")).first.click()
    pg.wait_for_url(re.compile(r"/request\?"), timeout=20000); pg.wait_for_load_state("networkidle"); pg.reload(wait_until="networkidle")
    seen(pg.get_by_text(re.compile("This request goes only to")), "request addressed to the studio only")
    title = f"Logo for the new branch {RUN}"
    pg.get_by_label("Short title").fill(title)
    pg.get_by_role("button", name="Send request").click()
    seen(pg.locator("[aria-invalid=true]"), "required brief fields enforced before sending")
    pg.get_by_label("Business name").fill("Almond Bakery")
    pg.get_by_label("Industry").fill("Bakery and café")
    pg.get_by_label("What is this work for?").fill("A fresh mark for the second branch")
    pg.locator("fieldset", has_text="Where it will be used").get_by_role("button").first.click()
    pg.get_by_role("button", name="Send request").click()
    pg.wait_for_url(re.compile(r"/quotes/[0-9a-f-]{36}$"), timeout=30000)
    rfq = pg.url.rsplit("/", 1)[1]; ok("/app/" not in pg.url, "customer follows the request in the customer app")

    # ---- studio: sees the request with the brief, sends an offer
    be("Nour Khatib")
    pg.goto(f"{BASE}/en/app/nour-design-demo/requests/{rfq}", wait_until="networkidle")
    seen(pg.get_by_text(title), "studio sees the request"); seen(pg.get_by_text("Bakery and café"), "studio sees the brief")
    pg.get_by_label("Price before VAT (₪)").fill("1650"); pg.get_by_label("Turnaround (days)").fill("8")
    pg.get_by_label("Valid until").fill((datetime.date.today() + datetime.timedelta(days=10)).isoformat())
    pg.get_by_label("What's included").fill("3 concepts, 2 revision rounds, final files in all formats")
    pg.get_by_role("button", name="Send a quote").click()
    seen(pg.get_by_text("Quote sent to the customer."), "offer sent")

    # ---- customer: accepts the offer, which opens an order
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/quotes/{rfq}", wait_until="networkidle")
    seen(pg.get_by_text(re.compile("1,650")), "customer sees the offer price")
    pg.get_by_role("button", name="Accept quote").first.click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=30000)
    oid = pg.url.rsplit("/", 1)[1]; ok(True, "accepting opened an order")

    # ---- studio: every status to delivered
    be("Nour Khatib")
    pg.goto(f"{BASE}/en/app/nour-design-demo/orders/{oid}", wait_until="networkidle")
    for _ in range(6):
        step = next((s for s in ("Accept order", "Start production", "Mark ready", "Mark delivered") if pg.get_by_role("button", name=s).count()), None)
        if not step: break
        pg.get_by_role("button", name=step).click(); pg.wait_for_load_state("networkidle")
        expect(pg.get_by_role("button", name=step)).to_have_count(0, timeout=20000)
    seen(pg.get_by_text("Delivered"), "order delivered")

    # ---- customer: completes and is invited to review
    be("Yossi Mizrahi")
    pg.goto(f"{BASE}/en/orders/{oid}", wait_until="networkidle")
    pg.get_by_role("button", name="Received — complete order").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name="How did it go?"), "completed and invited to review")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"rfq_cycle: {checks} checks passed")
