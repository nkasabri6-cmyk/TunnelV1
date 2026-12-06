"""Print-file check (M55) on the demo: the customer attaches an A5 flyer PDF with bleed in CMYK — the check passes;
then an A4 RGB file without bleed and with a font that isn't embedded — the check lists what to fix; the print house
sees the same check and asks for a fixed file; the customer sees the request in the order timeline.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/preflight.py"""
import os, re, subprocess, tempfile
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-pf-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-pf-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

tmp = tempfile.mkdtemp()
gen = os.path.join(tmp, "gen.mjs")
open(gen, "w").write(f'''
import {{ PDFDocument, cmyk, rgb, PDFName }} from "{ROOT}/node_modules/pdf-lib/cjs/index.js";
import fs from "fs";
const mm = (v) => (v / 25.4) * 72;
const good = await PDFDocument.create(); const p = good.addPage([mm(154), mm(216)]); p.setTrimBox(mm(3), mm(3), mm(148), mm(210));
p.drawRectangle({{ x: 0, y: 0, width: mm(154), height: mm(216), color: cmyk(0, 0.2, 0.6, 0) }});
fs.writeFileSync("{tmp}/flyer-good.pdf", await good.save({{ useObjectStreams: false }}));
const bad = await PDFDocument.create(); const q = bad.addPage([mm(210), mm(297)]); q.drawRectangle({{ x: 20, y: 20, width: 200, height: 200, color: rgb(1, 0, 0) }});
bad.context.register(bad.context.obj({{ Type: PDFName.of("FontDescriptor"), FontName: PDFName.of("Brand-Bold") }}));
fs.writeFileSync("{tmp}/flyer-bad.pdf", await bad.save({{ useObjectStreams: false }}));
''')
subprocess.run(["node", gen], check=True)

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
    def upload(path):
        pg.wait_for_load_state("networkidle")
        pg.get_by_text("קובץ לדפוס", exact=True).first.click()
        pg.locator("input[type=file]").first.set_input_files(path)

    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/orders", wait_until="networkidle")
    pg.locator("a[href*='/orders/']").filter(has_text="פליירים").first.click()
    pg.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    oid = pg.url.rstrip("/").split("/")[-1]
    upload(os.path.join(tmp, "flyer-good.pdf"))
    good = pg.locator("li").filter(has_text="flyer-good").locator("[data-preflight]")
    expect(good).to_have_attribute("data-preflight", "ok", timeout=40000); ok(True, "")
    upload(os.path.join(tmp, "flyer-bad.pdf"))
    bad = pg.locator("li").filter(has_text="flyer-bad").locator("[data-preflight]")
    expect(bad).to_have_attribute("data-preflight", "fail", timeout=40000); ok(True, "")
    bad.locator("summary").click()
    ok(bad.locator('[data-check=size][data-status=fail]').count() == 1, "wrong size flagged")
    ok(bad.locator('[data-check=bleed][data-status=warn]').count() == 1, "missing bleed flagged")
    ok(bad.locator('[data-check=fonts][data-status=fail]').count() == 1, "font not embedded flagged")
    ok(bad.locator('[data-check=color][data-status=warn]').count() == 1, "RGB flagged")
    seen(bad.get_by_text("הוסיפו 3 מ״מ גלישה"), "how to fix")
    seen(bad.get_by_text("העסק בודק את הקובץ"), "advice, not a decision")

    be("אורלי כהן")
    pg.goto(f"{BASE}/he/app/orly-print-demo/orders/{oid}", wait_until="networkidle")
    row = pg.locator("li").filter(has_text="flyer-bad")
    expect(row.locator("[data-preflight]")).to_have_attribute("data-preflight", "fail", timeout=20000); ok(True, "")
    fx = row.get_by_test_id("fix-request"); fx.locator("summary").click()
    fx.locator("textarea").fill("נא לייצא ב-A5 עם 3 מ״מ גלישה וגופנים מוטמעים")
    fx.get_by_role("button", name="שליחה ללקוח").click()
    expect(row.get_by_role("status")).to_have_text("הבקשה נשלחה ללקוח.", timeout=20000); ok(True, "")

    be("יוסי מזרחי")
    pg.goto(f"{BASE}/he/orders/{oid}", wait_until="networkidle")
    seen(pg.get_by_text("העסק ביקש קובץ מתוקן:"), "customer sees the request in the timeline")
    seen(pg.get_by_text("נא לייצא ב-A5 עם 3 מ״מ גלישה"), "with the note")

    # 8.36 preview: the PDF opens inside the page, through the private link
    prow = pg.locator("li").filter(has_text="flyer-bad").first
    prow.get_by_role("button", name="תצוגה מקדימה").click()
    dlg = pg.get_by_role("dialog", name=re.compile("תצוגה מקדימה: .*flyer-bad"))
    expect(dlg).to_be_visible(); frame = dlg.locator("iframe")
    expect(frame).to_have_attribute("src", re.compile(r"^/api/files/[0-9a-f-]{36}$")); ok(True, "preview dialog with the file")
    with pg.expect_response(lambda r: "/storage/v1/object/sign/" in r.url and r.status == 200, timeout=20000) as rr:
        pg.evaluate("src => fetch(src).then(r => r.status)", frame.get_attribute("src"))
    ok(rr.value.headers.get("content-type", "").startswith("application/pdf"), "the private link serves the PDF")
    dlg.get_by_role("button", name="סגירה").click(); expect(dlg).to_be_hidden(); ok(True, "preview closes")

    ok(not errors, f"page errors: {errors}")
    print(f"PREFLIGHT E2E PASSED ({checks} checks)")
    b.close()
