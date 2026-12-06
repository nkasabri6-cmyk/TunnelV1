"""Messages, support, reviews E2E — runs on a demo build (seeded accounts), right after a reset.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/social.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
RUN = str(int(time.time()))[-5:]
checks = 0
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-social-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")

    def go(url):
        for attempt in range(3):
            try: return pg.goto(url, wait_until="networkidle")
            except Exception:
                if attempt == 2: raise
                pg.wait_for_timeout(1500)
    def be(name):
        go(f"{BASE}/demo")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")

    # ---------------- messages: customer ↔ print house on an order, unread badge, reply
    be("יוסי מזרחי")
    go(f"{BASE}/app/almond-bakery-demo/messages")
    seen(pg.get_by_role("link", name=re.compile("דפוס אורלי")), "customer inbox lists the order conversation")
    seen(pg.get_by_role("link", name=re.compile("נור חטיב")), "customer inbox lists the direct conversation")
    pg.get_by_role("link", name=re.compile("דפוס אורלי")).first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("עדי מעדכנת את הקובץ"), "conversation shows the vendor's message")
    seen(pg.get_by_role("link", name="לפרטי ההזמנה"), "order conversation links to the order")
    msg = f"אפשר גם 500 עותקים נוספים? ({RUN})"
    pg.get_by_label("כתיבת הודעה").fill(msg); pg.get_by_role("button", name="שליחה").click()
    seen(pg.locator("li").filter(has_text=msg), "sent message appears in the thread")
    ok(pg.get_by_label("כתיבת הודעה").input_value() == "", "composer clears after sending")

    be("שי פרץ")
    go(f"{BASE}/app/orly-print-demo/messages")
    row = pg.get_by_role("link", name=re.compile("מאפיית השקד"))
    seen(row.locator("[aria-label*='הודעה חדשה'], [aria-label*='הודעות חדשות']"), "vendor sees an unread badge")
    row.first.click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text(msg), "vendor sees the customer's message")
    pg.get_by_label("כתיבת הודעה").fill(f"כן, מוסיפים להזמנה ({RUN})"); pg.keyboard.press("Enter")
    seen(pg.get_by_text(f"כן, מוסיפים להזמנה ({RUN})"), "Enter sends")
    go(f"{BASE}/app/orly-print-demo/messages")
    ok(pg.get_by_role("link", name=re.compile("מאפיית השקד")).locator("[aria-label*='חדש']").count() == 0, "badge clears once read")

    # order page opens the same conversation
    go(f"{BASE}/app/orly-print-demo/orders?tab=sales")
    pg.get_by_role("link", name=re.compile("מדבקות בחיתוך")).click(); pg.wait_for_load_state("networkidle")
    pg.get_by_role("button", name="שיחה על ההזמנה").click()
    pg.wait_for_url(re.compile(r"/messages/[0-9a-f-]{36}$")); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name="דנה לוי"), "order chat opens with the buyer")

    # ---------------- contact a business from its public page
    be("דנה לוי")
    go(f"{BASE}/v/rami-ugc-demo")
    seen(pg.get_by_label("נושא"), "contact form on the store page")
    pg.get_by_label("נושא").fill("סרטונים לחנוכה")
    pg.get_by_label("הודעה", exact=True).fill(f"אפשר עוד 3 סרטונים לחנוכה? ({RUN})")
    pg.get_by_label("שליחה בשם").select_option(label="דנה לוי")
    pg.get_by_role("button", name="שליחה").click()
    pg.wait_for_url(re.compile(r"/app/dana-levi-demo/messages/"), timeout=30000)
    seen(pg.get_by_text(f"אפשר עוד 3 סרטונים לחנוכה? ({RUN})"), "contact form opens a conversation with the message")

    # ---------------- support: customer opens a ticket from an order, staff answers with an internal note
    go(f"{BASE}/app/dana-levi-demo/orders")
    pg.get_by_role("link", name=re.compile("מדבקות בחיתוך")).click(); pg.wait_for_load_state("networkidle")
    pg.locator("a[href*='/support/new?order=']").click(); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_label("הזמנה קשורה (לא חובה)").input_value() != "", "ticket form preselects the order")
    pg.get_by_label("נושא", exact=True).fill(f"ההזמנה עדיין לא אושרה {RUN}")
    pg.get_by_label("תיאור").fill("עברו יומיים ואין תשובה מהדפוס.")
    pg.get_by_role("button", name="שליחת הפנייה").click()
    pg.wait_for_url(re.compile(r"/support/[0-9a-f-]{36}$")); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name=f"ההזמנה עדיין לא אושרה {RUN}"), "ticket page opens")
    seen(pg.get_by_text("פתוחה").first, "new ticket is open")

    be("שירות לקוחות TUNNEL")
    go(f"{BASE}/admin/support")
    pg.get_by_role("link", name=re.compile(f"ההזמנה עדיין לא אושרה {RUN}")).click(); pg.wait_for_load_state("networkidle")
    pg.get_by_role("button", name="שיוך אליי").click(); pg.wait_for_load_state("networkidle")
    seen(pg.locator("aside").get_by_text("את/ה"), "ticket assigned to me")
    pg.get_by_label("תגובה").fill("בדקנו מול הדפוס — יאשרו היום."); pg.get_by_role("button", name="שליחת תגובה").click()
    seen(pg.get_by_text("בדקנו מול הדפוס — יאשרו היום."), "staff reply posted")
    pg.get_by_label("תגובה").fill(f"פנימי: לבדוק עומס בדפוס {RUN}"); pg.get_by_label("הערה פנימית (רק צוות TUNNEL רואה)").check()
    pg.get_by_role("button", name="שליחת תגובה").click()
    seen(pg.get_by_text(f"פנימי: לבדוק עומס בדפוס {RUN}"), "internal note posted")

    be("דנה לוי")
    go(f"{BASE}/app/dana-levi-demo/support")
    seen(pg.get_by_text("ממתינה לתגובתך"), "customer sees the ticket is waiting for her")
    pg.get_by_role("link", name=re.compile(f"ההזמנה עדיין לא אושרה {RUN}")).click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("בדקנו מול הדפוס — יאשרו היום."), "customer sees the staff reply")
    ok(pg.get_by_text(f"פנימי: לבדוק עומס בדפוס {RUN}").count() == 0, "customer never sees internal notes")
    pg.get_by_role("button", name="הבעיה נפתרה").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_text("נפתרה").first, "customer marks it resolved")

    # ---------------- reviews: complete a delivered order, review it, vendor replies, public page, moderation
    be("יוסי מזרחי")
    go(f"{BASE}/app/almond-bakery-demo/orders")
    pg.get_by_role("link", name=re.compile("צילומי מוצר")).click(); pg.wait_for_load_state("networkidle")
    pg.get_by_role("button", name="קיבלתי — סגירת ההזמנה").click(); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_role("heading", name="איך היה?"), "review form appears after completion")
    ok(pg.get_by_role("button", name="פרסום הביקורת").is_disabled(), "review needs a rating")
    pg.locator("label").filter(has_text="5 כוכבים").click()
    pg.get_by_label("מה כדאי שאחרים יידעו? (לא חובה)").fill(f"תמונות חדות ומסירה מהירה {RUN}")
    pg.get_by_role("button", name="פרסום הביקורת").click()
    seen(pg.get_by_role("heading", name="הביקורת שלך"), "review published and shown on the order")
    seen(pg.get_by_text(f"תמונות חדות ומסירה מהירה {RUN}"), "review text on the order")

    be("עומר בן דוד")
    go(f"{BASE}/app/omer-photo-demo/orders?tab=sales")
    pg.get_by_role("link", name=re.compile("צילומי מוצר")).click(); pg.wait_for_load_state("networkidle")
    pg.get_by_label("תגובת העסק").fill("תודה! נשמח לצלם את הקולקציה הבאה."); pg.get_by_role("button", name="פרסום תגובה").click()
    seen(pg.locator("#review ~ div").get_by_text("תודה! נשמח לצלם את הקולקציה הבאה."), "vendor reply published on the order")

    go(f"{BASE}/v/omer-photo-demo")
    seen(pg.get_by_text(f"תמונות חדות ומסירה מהירה {RUN}"), "review appears on the public page")
    seen(pg.get_by_text("תודה! נשמח לצלם את הקולקציה הבאה."), "vendor reply appears publicly")
    seen(pg.get_by_text("ביקורת אחת"), "rating summary counts the review")

    be("מנהל/ת המערכת")
    go(f"{BASE}/admin/reviews")
    card = pg.locator("li").filter(has_text=f"תמונות חדות ומסירה מהירה {RUN}")
    card.get_by_role("button", name="הסתרה").click(); pg.wait_for_load_state("networkidle")
    seen(pg.locator("li").filter(has_text=f"תמונות חדות ומסירה מהירה {RUN}").get_by_text("מוסתרת"), "review hidden by moderation")
    go(f"{BASE}/v/omer-photo-demo")
    ok(pg.get_by_text(f"תמונות חדות ומסירה מהירה {RUN}").count() == 0, "hidden review disappears from the public page")

    # ---------------- portfolio: upload, reject a disguised file, publish, public page, delete
    import io, struct, zlib
    def png(color):
        raw = b"".join(b"\x00" + bytes(color) * 40 for _ in range(30))
        chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
        return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 40, 30, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
    be("אורלי כהן")
    go(f"{BASE}/app/orly-print-demo/portfolio")
    seen(pg.get_by_text("כרטיסי ביקור עם הטבעה").first, "seeded portfolio projects listed for the owner")
    pg.get_by_role("link", name="פרויקט חדש").click(); pg.wait_for_load_state("networkidle")
    pg.get_by_label("שם הפרויקט").fill(f"כרטיסי ביקור עם הטבעה בזהב {RUN}")
    pg.get_by_label("תיאור").fill("נייר 400 גרם, סופט-טאץ׳ והטבעה בזהב חם.")
    pg.get_by_label("לקוח (לא חובה)").fill("מאפיית השקד"); pg.get_by_label("שנה").fill("2026")
    files = pg.locator("input[type=file]")
    files.set_input_files([{"name": "a.png", "mimeType": "image/png", "buffer": png((47, 58, 181))},
                           {"name": "b.png", "mimeType": "image/png", "buffer": png((242, 242, 242))}])
    expect(pg.locator("img[alt='תמונה 2']")).to_be_visible(timeout=20000); ok(True, "two images uploaded with previews")
    seen(pg.get_by_text("שער"), "first image marked as cover")
    files.set_input_files([{"name": "evil.png", "mimeType": "image/png", "buffer": b"<html><script>alert(1)</script></html>"}])
    expect(pg.locator("img[alt='תמונה 3']")).to_be_attached(timeout=20000)
    pg.get_by_role("button", name="יצירת הפרויקט").click()
    seen(pg.get_by_text("אחת התמונות אינה קובץ תמונה תקין והוסרה."), "disguised file rejected on save")
    ok(pg.get_by_label("שם הפרויקט").input_value() == f"כרטיסי ביקור עם הטבעה בזהב {RUN}", "typed fields survive a failed save")
    expect(pg.locator("img[alt='תמונה 3']")).to_have_count(0); ok(True, "rejected image drops out of the editor")
    pg.get_by_role("button", name="יצירת הפרויקט").click()
    try: pg.wait_for_url(re.compile(r"/portfolio\?saved=1$"), timeout=30000)
    except Exception: pg.screenshot(path="/tmp/e2e-fail-portfolio.png", full_page=True); raise
    seen(pg.get_by_text(f"כרטיסי ביקור עם הטבעה בזהב {RUN}"), "project listed")
    seen(pg.get_by_text("מפורסם"), "project published")
    go(f"{BASE}/v/orly-print-demo")
    seen(pg.get_by_role("heading", name="תיק עבודות"), "portfolio section on the public page")
    seen(pg.get_by_role("img", name=f"כרטיסי ביקור עם הטבעה בזהב {RUN}"), "cover image shown publicly")
    pg.evaluate("() => document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager')")
    pg.wait_for_function("() => [...document.images].filter(i => i.src.includes('/portfolio/')).every(i => i.complete)", timeout=20000)
    ok(pg.evaluate("() => [...document.images].filter(i => i.src.includes('/portfolio/')).every(i => i.complete && i.naturalWidth > 0)"), "portfolio images load")
    be("מוחמד עאסי")
    # a streamed page can answer 200 before notFound() renders; what matters is that no editor is served
    r = pg.goto(f"{BASE}/app/orly-print-demo/portfolio/new", wait_until="networkidle")
    ok(r.status == 404 or (pg.get_by_role("button", name="יצירת הפרויקט").count() == 0 and pg.locator("input[type=file]").count() == 0),
       "production worker cannot edit the portfolio")
    be("אורלי כהן")
    go(f"{BASE}/app/orly-print-demo/portfolio")
    row = pg.locator("li").filter(has_text=f"כרטיסי ביקור עם הטבעה בזהב {RUN}").last
    row.get_by_role("button", name="הסתרה מהדף").click(); pg.wait_for_load_state("networkidle")
    seen(pg.locator("li").filter(has_text=f"כרטיסי ביקור עם הטבעה בזהב {RUN}").last.get_by_text("טיוטה"), "unpublished back to draft")
    go(f"{BASE}/v/orly-print-demo")
    ok(pg.get_by_role("img", name=f"כרטיסי ביקור עם הטבעה בזהב {RUN}").count() == 0, "draft disappears from the public page")

    ok(not errors, f"no page errors: {errors[:3]}")
    print(f"E2E SOCIAL PASSED ({checks} checks)")
    b.close()
