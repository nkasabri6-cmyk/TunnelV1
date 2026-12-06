"""Orders from several businesses and commissions (7.17, 7.18, 22.2–22.8): Super Admin adds a special 8% agreement for
one print house and a future category change; a customer checks out one cart holding two businesses' items; the
cart splits into one order per business; each order carries the commission that applies to it (8% special, 10%
default), and the future rule does not apply yet. Needs the local stack. Run:
  set -a; . ./.env.local.e2e; set +a; DEMO_ACCESS_KEY=<key> python3 e2e/multi_vendor.py"""
import datetime, json, os, re, time, urllib.request
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000"); KEY = os.environ.get("DEMO_ACCESS_KEY", "")
SB = os.environ["NEXT_PUBLIC_SUPABASE_URL"]; SR = os.environ["LOCAL_SERVICE_ROLE_KEY"]
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-mv-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def svc(method, path, body=None):
    r = urllib.request.Request(f"{SB}/rest/v1/{path}", method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"apikey": SR, "authorization": f"Bearer {SR}", "content-type": "application/json", "prefer": "return=representation"})
    with urllib.request.urlopen(r) as res: t = res.read().decode(); return json.loads(t) if t else None
today = datetime.date.today(); later = today + datetime.timedelta(days=30)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    tag = str(int(time.time()))[-5:]
    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/commissions", wait_until="networkidle")
    def add_rule(scope, rate, start, note, vendor=None):
        f = pg.locator("form").filter(has=pg.get_by_label("שיעור (%)")).first
        f.get_by_label("סוג כלל").select_option(scope)
        if vendor: f.get_by_label("ספק (כתובת סביבת העבודה)").fill(vendor)
        f.get_by_label("שיעור (%)").fill(str(rate))
        f.get_by_label("מתאריך").fill(start.isoformat())
        f.get_by_label("הערה").fill(note)
        f.get_by_role("button", name="הוספת כלל").click(); pg.wait_for_load_state("networkidle")
        expect(pg.get_by_text(note)).to_be_visible(timeout=15000)
    add_rule("vendor", 8, today, f"הסכם מיוחד {tag}", "orly-print-demo"); ok(True, "special agreement added")
    add_rule("category", 12, later, f"שינוי עתידי {tag}"); ok(True, "future rule added")

    # the customer's cart: two print products from one business (seeded) + one service from another
    yael = svc("GET", "profiles?select=id&email=eq.copy-owner@demo.tunnel.test")[0]["id"]
    # a physical item from a second business (both can be picked up), with a valid selection built from its own form
    mug = svc("GET", "offerings?select=id,config&slug=eq.branded-mugs")[0]
    q = mug["config"]["pricing"].get("quantity", {}).get("min", 1)
    opts = {o["key"]: o["choices"][0]["value"] for o in mug["config"].get("options", []) if o["type"] == "select" and o.get("required", True)}
    svc("POST", "cart_items", {"user_id": yael, "offering_id": mug["id"], "selection": {"quantity": q, "options": opts}, "brief": {}})
    # the mug brief: fill every required field of its template with a valid value
    cat = svc("GET", f"offerings?select=category_id,categories(parent_id)&id=eq.{mug['id']}")[0]
    tpl = (svc("GET", f"brief_templates?select=fields&category_id=eq.{cat['category_id']}") or svc("GET", f"brief_templates?select=fields&category_id=eq.{cat['categories']['parent_id']}"))[0]["fields"]
    brief = {f["key"]: (f["choices"][0]["value"] if f.get("choices") else ([f["choices"][0]["value"]] if f["type"] == "multiselect" else "בדיקה")) for f in tpl if f.get("required")}
    svc("PATCH", f"cart_items?user_id=eq.{yael}&offering_id=eq.{mug['id']}", {"brief": brief})
    be("יעל שגיא")
    pg.goto(f"{BASE}/cart", wait_until="networkidle")
    main = pg.locator("main"); ok(main.get_by_text("פוסטרים 50×70").count() >= 1 and main.get_by_text("ספלים ממותגים").count() >= 1, "cart holds two businesses' items")
    before = {o["id"] for o in svc("GET", f"orders?select=id&buyer_user_id=eq.{yael}")}
    ok("מתפצלת להזמנה נפרדת לכל ספק" in main.inner_text(), "the cart explains the split")
    cont = pg.get_by_role("button", name="המשך להזמנה")
    if cont.count(): cont.click(); pg.wait_for_load_state("networkidle")
    pickup = pg.get_by_text("איסוף", exact=False)
    if pickup.count(): pickup.first.click()
    for label, value in (("עיר", "תל אביב"), ("רחוב ומספר", "הירקון 1"), ("טלפון לשליח", "0500000000")):
        f = pg.get_by_label(label, exact=True)
        if f.count() and f.first.is_visible(): f.first.fill(value)
    send = pg.get_by_role("button", name=re.compile("שליחת הזמנה"))
    expect(send.first).to_be_visible(timeout=15000); send.first.click()
    pg.wait_for_url(re.compile(r"/orders"), timeout=30000); pg.wait_for_load_state("networkidle")
    new = [o for o in svc("GET", f"orders?select=id,vendor_org_id,commission_bps,organizations!orders_vendor_org_id_fkey(slug)&buyer_user_id=eq.{yael}") if o["id"] not in before]
    by = {o["organizations"]["slug"]: o["commission_bps"] for o in new}
    ok(len(new) >= 2 and len(by) >= 2, f"one order per business: {by}")
    ok(by.get("orly-print-demo") == 800, f"special agreement applied: {by}")
    ok(all(v == 1000 for k, v in by.items() if k != "orly-print-demo"), f"default 10% elsewhere, future rule not yet: {by}")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"multi_vendor: {checks} checks passed")
