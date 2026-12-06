"""Client center (M43) on the demo, as the agency owner: pipeline (won deal turns the lead into a client), renewals,
a contract sent by private link and signed by the client, plan usage with overage, timeline and brands, the client
portal (approve work, accept a quote, monthly report), and access limits. Run: DEMO_ACCESS_KEY=<key> python3 e2e/client_center.py"""
import os, re
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-cc-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-cc-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def status(form, text):
    global checks
    expect(form.get_by_role("status")).to_contain_text(text, timeout=20000); checks += 1
def link_of(form):
    loc = form.get_by_test_id("private-link").locator("input")
    expect(loc).to_be_visible(timeout=20000)
    return loc.input_value()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    C = f"{BASE}/he/app/gal-agency-demo/clients"
    be("גל ברק")

    # ---------------- pipeline
    pg.goto(C + "/pipeline", wait_until="networkidle")
    seen(pg.get_by_test_id("clients-nav").get_by_role("link", name="משפך מכירות"), "clients nav")
    before = int(pg.locator("[data-pipeline]").get_attribute("data-pipeline"))
    ok(before == 1350000 + 360000 + 900000 + 9600000, f"open pipeline {before}")
    won_before = int(pg.locator("[data-won]").get_attribute("data-won") or 0)  # other demo deals may already be won this month
    card = pg.get_by_test_id("pipeline").locator('[data-deal="קמפיין פתיחה למוסך"]')
    card.locator("select").select_option("won"); card.get_by_role("button", name="העברה").click()
    seen(pg.locator('[data-stage="won"] [data-deal="קמפיין פתיחה למוסך"]'), "deal moved to won")
    ok(int(pg.locator("[data-won]").get_attribute("data-won")) == won_before + 900000, "won this month")
    df = pg.get_by_test_id("deal-form")
    df.get_by_label("על מה העסקה").fill("צילומי מוצר לקטלוג"); df.get_by_label("לקוח / ליד").select_option(label="מיכל דהן · סטודיו פילאטיס")
    df.get_by_label("שווי לפני מע״מ ₪").fill("2400"); df.get_by_role("button", name="הוספה למשפך").click(); status(df, "העסקה נוספה.")
    pg.goto(C + "?kind=client", wait_until="networkidle")
    seen(pg.get_by_text("אחמד זועבי"), "won lead is now a client")

    # ---------------- renewals
    pg.goto(C + "/contracts", wait_until="networkidle")
    r = pg.get_by_test_id("renewals").locator('[data-renew="ריטיינר סושיאל — צעד 2026"]')
    seen(r.get_by_text("מסתיים בעוד"), "renewal listed")
    r.get_by_role("button", name="הכנת חוזה חידוש").click()
    expect(pg.get_by_test_id("renewals").locator('[data-renew="ריטיינר סושיאל — צעד 2026"]')).to_have_count(0, timeout=20000); checks += 1

    # ---------------- contract sent and signed by the client
    bakery = pg.get_by_test_id("contracts").locator('[data-contract="הקמת דף נחיתה לסניף החדש"]').get_by_role("link").get_attribute("href")
    pg.goto(BASE + bakery, wait_until="networkidle")
    k = pg.get_by_test_id("client-contracts").locator('[data-contract="הקמת דף נחיתה לסניף החדש"]')
    sf = k.locator('[data-testid^="send-"]')
    sf.get_by_role("button", name="יצירת קישור לחתימה").click()
    sign = link_of(sf)
    ok(re.search(r"/he/sign/ct_[a-f0-9]{64}$", sign) is not None, "signing link")
    signer = ctx.new_page(); signer.goto(sign, wait_until="networkidle")
    expect(signer.get_by_test_id("terms")).to_contain_text("שני סבבי תיקונים", timeout=20000); checks += 1
    form = signer.get_by_test_id("sign-form")
    form.get_by_label("שם מלא").first.fill("יוסי מזרחי")
    form.get_by_role("button", name="אישור וחתימה").click()
    ok(signer.evaluate("() => document.querySelector('[data-testid=sign-form] input[name=agree]').validity.valid") is False, "consent required in the browser")
    form.get_by_label("קראתי את הנוסח המלא").check(); form.get_by_role("button", name="אישור וחתימה").click()
    expect(form.get_by_role("status").first).to_have_text("החוזה אושר ונחתם. תודה!", timeout=20000); checks += 1
    signer.reload(wait_until="networkidle")
    seen(signer.get_by_test_id("sign-done").get_by_text("אושר על ידי יוסי מזרחי"), "signed state on the link")
    signer.close()
    pg.reload(wait_until="networkidle")
    k = pg.get_by_test_id("client-contracts").locator('[data-contract="הקמת דף נחיתה לסניף החדש"]')
    ok(k.get_attribute("data-status") == "signed", "contract signed in workspace")
    seen(k.get_by_test_id("signed-by").get_by_text("דרך קישור חתימה"), "signed via link")
    ok(k.get_by_text("עריכה").count() == 0, "signed contract can't be edited")

    # ---------------- plan usage
    shoes = pg.goto(C + "?kind=client", wait_until="networkidle")
    shoes_href = pg.get_by_role("link", name=re.compile("רינת שגב")).first.get_attribute("href")
    pg.goto(BASE + shoes_href + "/plans", wait_until="networkidle")
    plan = pg.locator('[data-plan="ריטיינר סושיאל — צעד"]')
    ok(plan.locator('tr[data-item="ריילס"]').get_attribute("data-overage") == "1", "reels over the plan")
    uf = plan.locator("form").filter(has=pg.get_by_role("button", name="רישום")).last
    uf.get_by_label("פריט").select_option(label="פוסטים"); uf.get_by_label("כמות").fill("2"); uf.get_by_label("הערה").fill("פוסטים לחנוכה")
    uf.get_by_role("button", name="רישום").click(); status(uf, "נרשם.")
    pg.reload(wait_until="networkidle")
    ok(pg.locator('[data-plan="ריטיינר סושיאל — צעד"] tr[data-item="פוסטים"]').get_attribute("data-remaining") == "1", "posts remaining")

    # ---------------- timeline, brand, portal
    pg.goto(BASE + shoes_href, wait_until="networkidle")
    seen(pg.get_by_test_id("timeline").get_by_text("רינת ביקשה 2 ריילס נוספים"), "seeded timeline")
    af = pg.get_by_test_id("activity-form"); af.get_by_label("פרטים").fill("שלחנו את לוח התוכן לינואר.")
    af.get_by_role("button", name="הוספה לציר הזמן").click(); status(af, "נוסף לציר הזמן.")
    pg.get_by_test_id("brands").get_by_text("הוספת מותג").click()
    bf = pg.get_by_test_id("brand-form"); bf.get_by_label("שם המותג").fill("צעד ספורט"); bf.get_by_label("צבעים (HEX, מופרדים בפסיק)").fill("#0B6E4F, zzz")
    bf.get_by_role("button", name="שמירת המותג").click(); status(bf, "#RRGGBB")
    bf.get_by_label("צבעים (HEX, מופרדים בפסיק)").fill("#0B6E4F, #F4F1DE"); bf.get_by_role("button", name="שמירת המותג").click()
    seen(pg.get_by_test_id("brands").locator('[data-brand="צעד ספורט"]'), "brand added")
    pc = pg.get_by_test_id("portal-create"); pc.get_by_role("button", name="יצירת קישור לפורטל").click()
    portal = link_of(pc)
    ok(re.search(r"/he/portal/pt_[a-f0-9]{64}$", portal) is not None, "portal link")
    cl = ctx.new_page(); cl.goto(portal, wait_until="networkidle")
    seen(cl.get_by_test_id("portal-client").get_by_text("רשת צעד — נעליים"), "portal shows the client")
    w = cl.locator('[data-work="פוסטים"]').first
    w.get_by_label("שם מלא").fill("רינת שגב"); w.get_by_role("button", name="אישור").click()
    seen(cl.get_by_test_id("portal-done").get_by_text("העבודה אושרה."), "work approved in portal")
    cl.get_by_role("link", name="לצפייה בדוח").click(); cl.wait_for_load_state("networkidle")
    seen(cl.get_by_test_id("client-report").get_by_text("דוח חודשי — רשת צעד — נעליים"), "portal report")
    cl.close()
    pg.goto(BASE + shoes_href + "/plans", wait_until="networkidle")
    seen(pg.locator('[data-plan="ריטיינר סושיאל — צעד"]').get_by_text("אושר ע״י רינת שגב").nth(2), "approval visible to the business")
    pg.goto(BASE + shoes_href + "/report", wait_until="networkidle")
    seen(pg.get_by_test_id("client-report").locator("[data-used]"), "staff report")

    # quote accepted in the clinic's portal
    pg.goto(C + "?kind=lead", wait_until="networkidle")
    clinic = pg.get_by_role("link", name=re.compile("ד״ר סמיר עודה")).first.get_attribute("href")
    pg.goto(BASE + clinic, wait_until="networkidle")
    pc = pg.get_by_test_id("portal-create"); pc.get_by_role("button", name="יצירת קישור לפורטל").click()
    cp = link_of(pc)
    cl = ctx.new_page(); cl.goto(cp, wait_until="networkidle")
    q = cl.locator("[data-quote]").first
    q.get_by_label("שם מלא").first.fill("סמיר עודה"); q.get_by_role("button", name="אישור ההצעה").click()
    seen(cl.get_by_test_id("portal-done").get_by_text("הצעת המחיר אושרה"), "quote accepted")
    ok(cl.locator("[data-quote]").count() == 0, "no open quotes left")
    cl.close()
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("timeline").get_by_text("הצעת מחיר אושרה בפורטל"), "quote decision on the timeline")
    # revoke
    pg.get_by_test_id("portal-box").get_by_role("button", name="ביטול הגישה").click()
    seen(pg.locator('[data-portal="none"]'), "portal revoked")
    cl = ctx.new_page(); cl.goto(cp, wait_until="networkidle"); seen(cl.get_by_test_id("portal-invalid"), "revoked link dead"); cl.close()

    # ---------------- designer: no client center
    be("נועה פרידמן")
    pg.goto(C + "/pipeline", wait_until="networkidle")
    seen(pg.get_by_text("אין לך הרשאה ללקוחות"), "designer blocked")

    ok(not errors, f"page errors: {errors}")
    print(f"CLIENT CENTER E2E PASSED ({checks} checks)")
    b.close()
