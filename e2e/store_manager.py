"""Store Manager (M30) on the demo: business page, logo upload, videos, gallery, featured + order, collections, bundles,
performance and quality → the public store shows it → a customer requests a bundle → it lands as a quote request.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/store_manager.py"""
import os, re, struct, zlib, tempfile
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def png(path, w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
tmp = tempfile.mkdtemp(); LOGO = f"{tmp}/logo.png"; PIC = f"{tmp}/pic.png"
png(LOGO, 200, 200, (47, 58, 181)); png(PIC, 400, 300, (230, 120, 60))
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-store-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-store-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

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
    S = f"{BASE}/app/orly-print-demo/store"

    be("אורלי כהן")
    # ---------------- quality before
    pg.goto(f"{S}?tab=quality", wait_until="networkidle")
    before = int(pg.locator("[data-score]").get_attribute("data-score"))
    seen(pg.get_by_text("לכתוב אודות של 120 תווים לפחות"), "about is missing")
    # ---------------- business page
    pg.goto(S, wait_until="networkidle")
    form = pg.get_by_test_id("page-form")
    form.get_by_role("textbox", name="אודות").fill("בית דפוס משפחתי בחיפה מאז 1998. כרטיסי ביקור, פליירים, מדבקות ופוסטרים — עם הגהה לפני כל הדפסה, ייעוץ בבחירת נייר ומשלוח לכל הארץ תוך ימים ספורים.")
    form.get_by_label("וואטסאפ (מספר בינלאומי)").fill("abc")
    form.get_by_role("button", name="שמירה").click()
    seen(form.get_by_text("יש שדה לא תקין."), "bad WhatsApp refused")
    ok(form.get_by_role("textbox", name="אודות").input_value().startswith("בית דפוס"), "typed text kept")
    form.get_by_label("וואטסאפ (מספר בינלאומי)").fill("972500000001")
    form.get_by_label("שישי").fill("08:00-14:00")
    form.locator("#sec-videos").check() if not form.locator("#sec-videos").is_checked() else None
    form.get_by_role("button", name="שמירה").click()
    seen(form.get_by_text("נשמר."), "page saved")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_label("שישי").input_value() == "08:00-14:00", "hours persisted")
    # logo upload
    pg.get_by_label("לוגו — העלאת תמונה").set_input_files(LOGO)
    expect(pg.get_by_role("img", name="לוגו")).to_have_attribute("src", re.compile("/portfolio/.+/store/"), timeout=30000); ok(True, "logo uploaded")
    # ---------------- media
    pg.goto(f"{S}?tab=media", wait_until="networkidle")
    vf = pg.get_by_test_id("video-form")
    vf.get_by_label("קישור לסרטון").fill("https://evil.example/clip.mp4")
    vf.get_by_role("button", name="הוספת סרטון").click()
    seen(vf.get_by_text("רק קישור YouTube או Vimeo."), "non-YouTube link refused")
    vf.get_by_label("קישור לסרטון").fill("https://vimeo.com/76979871")
    vf.get_by_label("כותרת").fill("סיור בבית הדפוס")
    vf.get_by_role("button", name="הוספת סרטון").click()
    pg.wait_for_timeout(1200); pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("videos").get_by_text("סיור בבית הדפוס"), "video listed")
    n0 = pg.get_by_test_id("gallery-editor").locator("img").count()
    pg.get_by_label("גלריה — העלאת תמונה").set_input_files(PIC)
    expect(pg.get_by_test_id("gallery-editor").locator("img")).to_have_count(n0 + 1, timeout=30000); ok(True, "gallery picture added")
    # ---------------- products: feature posters and move it first
    pg.goto(f"{S}?tab=products", wait_until="networkidle")
    row = pg.get_by_test_id("product-order").locator("li", has_text="פוסטרים")
    row.get_by_role("button", name="להמליץ").click()
    for _ in range(4):
        up = pg.get_by_test_id("product-order").locator("li", has_text="פוסטרים").get_by_role("button", name=re.compile("למעלה"))
        if up.is_enabled(): up.click()
    pg.get_by_test_id("product-order").locator("..").get_by_role("button", name="שמירה").first.click()
    pg.wait_for_timeout(1200); pg.reload(wait_until="networkidle")
    ok("פוסטרים" in pg.get_by_test_id("product-order").locator("li").first.inner_text(), "posters moved first")
    # collection
    pg.get_by_label("שם אוסף חדש").fill("פוסטרים גדולים")
    pg.get_by_role("button", name="הוספת אוסף").click()
    pg.wait_for_timeout(1200); pg.reload(wait_until="networkidle")
    col = pg.get_by_test_id("collections").locator("li", has_text="פוסטרים גדולים")
    col.get_by_label("פוסטרים 50×70").check()
    col.get_by_role("button", name="שמירה").click()
    seen(col.get_by_text("נשמר."), "collection items saved")
    # ---------------- bundle
    pg.goto(f"{S}?tab=packages", wait_until="networkidle")
    f = pg.get_by_test_id("package-form")
    f.get_by_label("שם החבילה").fill("חבילת אירוע")
    f.get_by_label("מחיר לפני מע״מ (₪)").fill("149")
    f.get_by_label("מוצר 1").select_option(label="פוסטרים 50×70")
    f.get_by_role("button", name="יצירת חבילה").click()
    seen(f.get_by_text("חבילה צריכה לפחות שני מוצרים."), "one-product bundle refused")
    f.get_by_label("מוצר 2").select_option(label="פליירים A5 / A4")
    f.locator("input[name=qty]").nth(1).fill("500")
    f.get_by_role("button", name="יצירת חבילה").click()
    pg.wait_for_timeout(1200); pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("packages").get_by_text("חבילת אירוע"), "bundle created")
    # ---------------- performance and quality after
    pg.goto(f"{S}?tab=performance", wait_until="networkidle")
    seen(pg.get_by_test_id("perf").get_by_text("צפיות"), "performance tiles")
    seen(pg.get_by_text("צפיות נספרות כמספר בלבד"), "privacy note")
    pg.goto(f"{S}?tab=quality", wait_until="networkidle")
    after = int(pg.locator("[data-score]").get_attribute("data-score"))
    ok(after > before, f"quality improved {before} → {after}")

    # ---------------- public store
    pg.goto(f"{BASE}/v/orly-print-demo", wait_until="networkidle")
    seen(pg.get_by_test_id("store-featured").get_by_text("פוסטרים 50×70"), "featured on the public page")
    seen(pg.get_by_test_id("store-collections").get_by_role("heading", name="פוסטרים גדולים"), "collection on the public page")
    ok(pg.locator("iframe[src^='https://player.vimeo.com/video/76979871']").count() == 1, "video embedded (privacy mode)")
    ok(pg.locator("a[href='https://wa.me/972500000001']").count() == 1, "WhatsApp button")
    seen(pg.get_by_test_id("store-hours").get_by_text("08:00-14:00"), "hours shown")

    # ---------------- customer requests a bundle → quote request
    be("דנה לוי")
    pg.goto(f"{BASE}/v/orly-print-demo#packages", wait_until="networkidle")
    card = pg.get_by_test_id("store-packages").locator("li", has_text="חבילת אירוע")
    if card.locator("summary").count():  # bundles that can be bought outright keep "request" one click away
        card.locator("summary").first.click()
    card.get_by_label("הערה לעסק (לא חובה)").fill("לאירוע ב-20 לחודש")
    card.get_by_role("button", name="בקשת החבילה").click()
    seen(card.get_by_text("הבקשה נשלחה לעסק."), "bundle requested")
    pg.goto(f"{BASE}/quotes", wait_until="networkidle")
    seen(pg.get_by_text("חבילת אירוע"), "request in the customer's quotes")
    be("אורלי כהן")
    pg.goto(f"{BASE}/app/orly-print-demo/requests", wait_until="networkidle")
    seen(pg.get_by_text("חבילת אירוע"), "request reached the business")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"STORE MANAGER E2E PASSED ({checks} checks)")
