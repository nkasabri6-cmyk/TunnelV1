"""Brand center (M51) on the demo: the bakery keeps its brand (colors, fonts, guidelines) and uploads a logo and a font,
edits the brand and adds a second one; shares the logo on an order with the designer, who sees exactly that file and
can open it; stops sharing and the designer loses it; the reviewer adds a photo of the result to a review and it shows
on the business page. Run: DEMO_ACCESS_KEY=<key> python3 e2e/brand_center.py"""
import os, re, tempfile, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-brand-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-brand-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

tmp = tempfile.mkdtemp()
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
RUN = str(int(__import__("time").time()))[-6:]  # per-run file names keep reruns independent
logo = os.path.join(tmp, f"bakery-logo-{RUN}.png"); open(logo, "wb").write(PNG)
font = os.path.join(tmp, f"Bakery-Sans-{RUN}.woff2"); open(font, "wb").write(b"wOF2\x00\x01\x00\x00" + b"\x00" * 120)
photo = os.path.join(tmp, "result.png"); open(photo, "wb").write(PNG)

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

    # ---------------- the bakery's brand
    be("יוסי מזרחי")
    B = f"{BASE}/he/app/almond-bakery-demo/brand"
    pg.goto(B, wait_until="networkidle")
    seen(pg.locator("nav a[href$='/brand']"), "brand center in the menu")
    br = pg.get_by_test_id("brand")
    seen(br.get_by_text("#7A3E1D"), "brand colors")
    seen(br.get_by_text("Frank Ruhl Libre"), "brand fonts")
    seen(br.get_by_text("הלוגו תמיד על רקע בהיר"), "guidelines")
    files = pg.get_by_test_id("brand-files")
    # a fresh demo has no brand files; on a rerun only the files this test uploads may be there
    names = [t.strip() for t in files.locator("li").all_inner_texts()]
    ok(files.get_by_text("עוד אין קבצים למותג.").count() == 1 or all(("bakery-logo" in n or "Bakery-Sans" in n) for n in names), "no invented files")
    files.locator("input[type=file]").set_input_files([logo, font])
    expect(files.get_by_text(f"bakery-logo-{RUN}.png").first).to_be_visible(timeout=30000); ok(True, "")
    expect(files.get_by_text(f"Bakery-Sans-{RUN}.woff2").first).to_be_visible(timeout=30000); ok(True, "")
    seen(files.get_by_text("FONT"), "font file recognised")
    ed = pg.get_by_test_id("edit-brand"); ed.locator("summary").click()
    ed.get_by_label("טון דיבור").fill("חם ומשפחתי")
    ed.get_by_role("button", name="שמירה").click()
    expect(ed.get_by_role("status")).to_have_text("המותג נשמר.", timeout=20000); ok(True, "")
    nb = pg.get_by_test_id("new-brand"); nb.locator("summary").click()
    nb.get_by_label("שם המותג").fill("קו קינוחים")
    nb.get_by_label("צבעים (HEX, מופרדים בפסיק)").fill("#zz0000")
    nb.get_by_role("button", name="יצירת מותג").click()
    expect(nb.get_by_role("status")).to_have_text(re.compile("צבע לא תקין"), timeout=20000); ok(True, "")
    nb.get_by_label("צבעים (HEX, מופרדים בפסיק)").fill("#E8B4BC, #351E28")
    nb.get_by_role("button", name="יצירת מותג").click()
    hydration.reload_until(pg, lambda: pg.get_by_role("link", name=re.compile("קו קינוחים")))
    seen(pg.get_by_role("link", name=re.compile("קו קינוחים")), "second brand listed")

    # ---------------- share the logo on the order with the designer
    pg.goto(f"{BASE}/he/orders", wait_until="networkidle")
    pg.locator("a[href*='/orders/']").filter(has_text="נור חטיב").first.click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    oid = pg.url.rstrip("/").split("/")[-1]
    ob = pg.get_by_test_id("order-brand")
    sh = ob.get_by_test_id("share-brand")
    sh.locator("label").filter(has_text=f"bakery-logo-{RUN}").locator("input").check()
    sh.get_by_role("button", name="שיתוף עם העסק").click()
    hydration.reload_until(pg, lambda: pg.get_by_test_id("shared-brand-files").get_by_text(f"bakery-logo-{RUN}"))
    seen(pg.get_by_test_id("shared-brand-files").get_by_text(f"bakery-logo-{RUN}"), "logo shared on the order")
    seen(pg.get_by_text("שותפו 1 קבצי מותג"), "timeline entry")

    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/orders/{oid}", wait_until="networkidle")
    sb = pg.get_by_test_id("shared-brand-files")
    seen(sb.get_by_text(f"bakery-logo-{RUN}"), "designer sees the shared logo")
    ok(sb.get_by_text(f"Bakery-Sans-{RUN}").count() == 0, "designer doesn't see unshared files")
    href = sb.locator("a").first.get_attribute("href")
    r = pg.request.get(BASE + href)
    ok(r.status == 200, f"designer can open the shared file ({r.status})")

    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/orders/{oid}", wait_until="networkidle")
    seen(pg.get_by_test_id("shared-brand-files").get_by_role("button", name="הפסקת שיתוף"), "buyer can stop sharing", timeout=30000)
    pg.get_by_test_id("shared-brand-files").get_by_role("button", name="הפסקת שיתוף").click()
    expect(pg.get_by_test_id("shared-brand-files")).to_have_count(0, timeout=20000); ok(True, "")
    be("נור חטיב")
    pg.goto(f"{BASE}/he/app/nour-design-demo/orders/{oid}", wait_until="networkidle")
    ok(pg.get_by_test_id("shared-brand-files").count() == 0, "unshared: designer lost it")
    r = pg.request.get(BASE + href, max_redirects=0)
    ok(r.status == 404, f"unshared file can't be opened ({r.status})")

    # ---------------- photo on a review
    be("יוסי מזרחי")
    # earlier tests may add newer completed orders with this business: find the one that has the review
    pg.goto(f"{BASE}/he/orders?tab=past", wait_until="networkidle")
    hrefs = [a.get_attribute("href") for a in pg.locator("a[href*='/orders/']").filter(has_text="דפוס אורלי").all()]
    found = False
    for h in hrefs:
        pg.goto(BASE + h if h.startswith("/") else h, wait_until="networkidle")
        if pg.get_by_test_id("review-photos").count(): found = True; break
    ok(found, "completed order with a review")
    pg.get_by_test_id("review-photos").locator("input[type=file]").set_input_files(photo)
    expect(pg.get_by_test_id("review-photos").locator("img")).to_have_count(1, timeout=30000); ok(True, "")
    pg.goto(f"{BASE}/he/v/orly-print-demo", wait_until="networkidle")
    seen(pg.get_by_test_id("review-photo-list").locator("img"), "photo on the public review")

    ok(not errors, f"page errors: {errors}")
    print(f"BRAND CENTER E2E PASSED ({checks} checks)")
    b.close()
