"""Team chat (M52) on the demo: the agency owner sees the morning thread in the general channel, writes, opens a topic
channel and drops an image into it; the designer sees the unread badge, the image and replies; a project gets its own
channel from the project page; someone outside the agency can't open it. Run: DEMO_ACCESS_KEY=<key> python3 e2e/team_chat.py"""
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
        pg.screenshot(path=f"/tmp/e2e-fail-chat-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-chat-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

png = os.path.join(tempfile.mkdtemp(), "draft-post.png")
open(png, "wb").write(bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                                    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"))
stamp = str(int(time.time()))[-5:]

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
    C = f"{BASE}/he/app/gal-agency-demo/team-chat"

    be("גל ברק")
    pg.goto(C, wait_until="networkidle")
    seen(pg.locator("nav a[href$='/team-chat']"), "team chat in the menu")
    msgs = pg.get_by_test_id("team-messages")
    seen(msgs.get_by_text("היום סוגרים את הפוסטים של צעד"), "morning thread")
    comp = pg.get_by_test_id("team-composer")
    comp.locator("textarea").fill(f"תזכורת: פגישת סטטוס ב-12 ({stamp})")
    comp.locator("textarea").press("Enter")
    expect(msgs.get_by_text(f"פגישת סטטוס ב-12 ({stamp})")).to_be_visible(timeout=20000); ok(True, "")
    nc = pg.get_by_test_id("new-channel"); nc.locator("summary").click()
    nc.get_by_placeholder("שם הערוץ").fill(f"הפקות {stamp}")
    nc.get_by_role("button", name="יצירת ערוץ").click()
    pg.wait_for_url(re.compile(r"team-chat\?c=[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("team-channel").get_by_text(f"# הפקות {stamp}"), "topic channel open")
    topic_url = pg.url
    at = pg.get_by_test_id("team-attach"); at.locator("summary").click()
    at.locator("input[type=file]").set_input_files(png)
    expect(pg.get_by_test_id("team-messages").locator("img[alt='draft-post.png']")).to_be_visible(timeout=30000); ok(True, "")

    be("נועה פרידמן")
    pg.goto(C, wait_until="networkidle")
    seen(pg.get_by_test_id("channels-channels").get_by_role("link", name=re.compile(f"הפקות {stamp}")).locator("[data-unread]"), "unread badge on the topic channel")
    seen(pg.get_by_test_id("team-messages").get_by_text(f"פגישת סטטוס ב-12 ({stamp})"), "designer sees the owner's message")
    pg.goto(topic_url, wait_until="networkidle")
    img = pg.get_by_test_id("team-messages").locator("img[alt='draft-post.png']")
    seen(img, "designer sees the image")
    ok(img.evaluate("i => i.complete && i.naturalWidth > 0"), "image loads for another member")
    comp = pg.get_by_test_id("team-composer")
    comp.locator("textarea").fill("קיבלתי, מעולה")
    comp.get_by_role("button", name="שליחה").click()
    expect(pg.get_by_test_id("team-messages").get_by_text("קיבלתי, מעולה")).to_be_visible(timeout=20000); ok(True, "")
    pg.goto(C, wait_until="networkidle")
    ok(pg.get_by_test_id("channels-channels").get_by_role("link", name=re.compile(f"הפקות {stamp}")).locator("[data-unread]").count() == 0, "read after opening")

    be("גל ברק")
    pg.goto(f"{BASE}/he/app/gal-agency-demo/projects", wait_until="networkidle")
    pg.locator("a[href*='/projects/']").filter(has_not_text="חדש").first.click()
    pg.wait_for_url(re.compile(r"/projects/[0-9a-f-]{36}$"), timeout=20000); pg.wait_for_load_state("networkidle")
    title = pg.locator("h1").first.inner_text().strip()
    pg.get_by_test_id("project-chat").click()
    pg.wait_for_url(re.compile(r"team-chat\?c="), timeout=20000); pg.wait_for_load_state("networkidle")
    seen(pg.get_by_test_id("channels-projects").get_by_text(title[:20]), "project channel listed under projects")
    seen(pg.get_by_text("רק מי שעובד על הפרויקט רואה את הערוץ הזה."), "project privacy hint")

    be("יוסי מזרחי")
    r = pg.goto(C, wait_until="networkidle")
    ok(r.status == 404 or pg.get_by_test_id("team-messages").count() == 0, "outsider can't open the agency chat")

    ok(not errors, f"page errors: {errors}")
    print(f"TEAM CHAT E2E PASSED ({checks} checks)")
    b.close()
