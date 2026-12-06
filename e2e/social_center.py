"""Marketing & Social center (M38) on the demo: planner with per-network limits and previews, client approval by a
private link (no account), changes → edit → approval, manual publishing log, results typed in (labelled manual),
reports, accounts never shown as connected. Run: DEMO_ACCESS_KEY=<key> python3 e2e/social_center.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-sc-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-sc-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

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
    S = f"{BASE}/he/app/linoy-social-demo/social"
    be("לינוי אשכנזי")

    # seeded data: calendar, published post with manual results, accounts not connected
    pg.goto(S, wait_until="networkidle")
    seen(pg.get_by_test_id("calendar"), "calendar")
    pg.goto(S + "?tab=posts", wait_until="networkidle")
    seen(pg.get_by_test_id("post-list").get_by_text("תפריט החורף"), "seeded posts listed")
    pg.goto(S + "?tab=accounts", wait_until="networkidle")
    ok(pg.get_by_test_id("accounts").locator("[data-status=connected]").count() == 0, "no account shown as connected")
    seen(pg.get_by_test_id("accounts").get_by_text("רשום — לא מחובר"), "accounts listed honestly")
    pg.goto(S + "?tab=reports&from=2020-01-01&to=2030-12-31", wait_until="networkidle")
    seen(pg.get_by_test_id("report").get_by_text("(ידני)"), "report labels manual results")

    # ---------------- create a post: limits per network
    pg.goto(S + "/post/new", wait_until="networkidle")
    f = pg.get_by_test_id("post-form")
    name = f"השקת קפה קר {int(time.time()) % 100000}"
    f.get_by_label("שם פנימי").fill(name)
    f.get_by_label("מותג / לקוח").select_option(label="קפה נחת")
    f.locator("label", has_text="X").first.click()
    f.get_by_label("טקסט משותף").fill("קפה קר חדש " * 30)
    seen(f.locator("[data-counter=x]").get_by_text("ארוך מדי ל-X"), "X limit shown live")
    seen(f.locator("[data-preview=instagram]"), "instagram preview")
    f.locator("summary", has_text="טקסט ל-X").click()
    f.get_by_label("טקסט ל-X (לא חובה — אחרת המשותף)").fill("קפה קר חדש בנחת ☕ רק השבוע")
    f.get_by_label("מתי לפרסם").fill("2026-12-20T09:30")
    f.get_by_role("button", name="יצירת הפוסט").click()
    pg.wait_for_url(re.compile(r"/social/post/[0-9a-f-]{36}$"), timeout=30000); pg.wait_for_load_state("networkidle")
    ok(pg.get_by_test_id("post-status").get_attribute("data-status") == "draft", "created as draft")
    post_url = pg.url

    # ---------------- client review: changes, then approval
    pg.get_by_test_id("send-review").get_by_role("button").click()
    link = pg.get_by_test_id("review-link").locator("[data-link]")
    seen(link, "review link shown once")
    review = link.get_attribute("data-link")
    rv = ctx.new_page()
    rv.goto(review, wait_until="networkidle")
    expect(rv.get_by_text(f"אישור פוסט: {name}")).to_be_visible(); ok(True, "")
    ok(rv.locator("[data-network=x]").inner_text().count("רק השבוע") == 1, "client sees the X text")
    rv.get_by_text("לבקש שינויים").first.click()
    cf = rv.get_by_test_id("changes-form")
    cf.get_by_label("השם שלכם").fill("נטע"); cf.get_by_label("הערות (חובה כשמבקשים שינויים)").fill("להוסיף את המחיר")
    cf.get_by_role("button", name="לבקש שינויים").click()
    expect(rv.get_by_text("תודה! הבקשה נשלחה לצוות.")).to_be_visible(timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("post-status").get_attribute("data-status") == "changes_requested", "changes requested")
    seen(pg.get_by_test_id("feedback").get_by_text("להוסיף את המחיר"), "feedback visible to team")
    f = pg.get_by_test_id("post-form")
    f.get_by_label("טקסט משותף").fill("קפה קר חדש בנחת — 16 ₪ בלבד ☕")
    f.get_by_role("button", name="שמירה").click()
    expect(f.get_by_role("status")).to_have_text("נשמר.", timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    pg.get_by_test_id("send-review").get_by_role("button").click()
    review2 = pg.get_by_test_id("review-link").locator("[data-link]").get_attribute("data-link")
    rv.goto(review, wait_until="networkidle")
    seen(rv.get_by_test_id("review-form").or_(rv.get_by_test_id("review-invalid")), "old link page renders")
    rv.goto(review2, wait_until="networkidle")
    rf = rv.get_by_test_id("review-form")
    rf.get_by_label("השם שלכם").first.fill("נטע")
    rf.get_by_role("button", name="מאשר/ת").click()
    expect(rv.get_by_text("תודה! הפוסט אושר והצוות קיבל עדכון.")).to_be_visible(timeout=20000); ok(True, "")
    rv.reload(wait_until="networkidle")
    seen(rv.get_by_text("ההחלטה על הפוסט כבר התקבלה."), "link can't be used twice")

    # ---------------- publish by hand, then results
    pg.goto(post_url, wait_until="networkidle")
    ok(pg.get_by_test_id("post-status").get_attribute("data-status") == "approved", "approved by client")
    for n, u in [("instagram", "https://instagram.com/p/cold-brew"), ("x", "https://x.com/nachat/status/1")]:
        box = pg.get_by_test_id("publishing").locator(f"[data-network={n}]")
        box.get_by_label("קישור לפוסט").fill(u)
        box.get_by_role("button", name="סימון כפורסם").click()
        expect(pg.get_by_test_id("publishing").locator(f"[data-network={n}]").get_by_text(re.compile("פורסם ב-"))).to_be_visible(timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("post-status").get_attribute("data-status") == "published", "published on all networks")
    box = pg.get_by_test_id("publishing").locator("[data-network=instagram]")
    box.locator("summary").click()
    m = pg.get_by_test_id("metrics-instagram")
    m.get_by_label("חשיפה").fill("2400"); m.get_by_label("לייקים").fill("150")
    m.get_by_role("button", name="שמירת תוצאות").click()
    expect(m.get_by_role("status")).to_have_text("התוצאות נשמרו.", timeout=20000); ok(True, "")
    pg.reload(wait_until="networkidle")
    seen(pg.get_by_test_id("metrics").get_by_text("ידני"), "results shown as manual")

    # ---------------- add an account: listed, not connected
    pg.goto(S + "?tab=accounts", wait_until="networkidle")
    a = pg.get_by_test_id("account-form")
    a.get_by_label("רשת").select_option("linkedin"); a.get_by_label("שם משתמש").fill("nachat-cafe")
    a.get_by_role("button", name="הוספת חשבון").click()
    expect(pg.get_by_test_id("accounts").get_by_text("@nachat-cafe")).to_be_visible(timeout=20000); ok(True, "")
    ok(pg.get_by_test_id("accounts").locator("[data-status=connected]").count() == 0, "still nothing connected")

    ok(not errors, f"page errors: {errors}")
    print(f"SOCIAL CENTER E2E PASSED ({checks} checks)")
    b.close()
