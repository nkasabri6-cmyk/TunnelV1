"""App bridge (3.4, X29.5, M65): inside the iOS/Android shell (simulated here with the same Capacitor plugin calls the
app makes), a signed-in person is asked for notification permission, the push token is saved to their account,
and tapping a notification opens its page; outside the app nothing happens. Run (local stack):
  set -a; . ./.env.local.e2e; set +a; DEMO_ACCESS_KEY=<key> python3 e2e/native_bridge.py"""
import json, os, time, urllib.request
from playwright.sync_api import sync_playwright
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000"); KEY = os.environ.get("DEMO_ACCESS_KEY", "")
SB = os.environ["NEXT_PUBLIC_SUPABASE_URL"]; SR = os.environ["LOCAL_SERVICE_ROLE_KEY"]
checks = 0
def ok(c, msg):
    global checks
    if not c: raise AssertionError(msg)
    checks += 1
def svc(path):
    r = urllib.request.Request(f"{SB}/rest/v1/{path}", headers={"apikey": SR, "authorization": f"Bearer {SR}"})
    with urllib.request.urlopen(r) as res: return json.loads(res.read().decode())
TOKEN = f"fcm-test-token-{int(time.time())}-abcdefghijklmnop"
FAKE = """window.__asked = 0; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { PushNotifications: {
  checkPermissions: async () => ({ receive: 'prompt' }), requestPermissions: async () => { window.__asked++; return { receive: 'granted' }; },
  _l: {}, addListener: async function (e, cb) { this._l[e] = cb; return {}; },
  register: async function () { setTimeout(() => this._l.registration && this._l.registration({ value: '%s' }), 50); } } } };
window.__tap = (link) => window.Capacitor.Plugins.PushNotifications._l.pushNotificationActionPerformed({ notification: { data: { link } } });""" % TOKEN
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    app = b.new_context(viewport={"width": 390, "height": 844}); app.add_init_script(FAKE); pg = app.new_page(); hydration.install(pg)
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/", wait_until="networkidle"); pg.wait_for_timeout(500)
    ok(pg.evaluate("window.__asked") == 0, "not asked before signing in")
    pg.goto(f"{BASE}/demo", wait_until="networkidle")
    pg.locator("#accounts").evaluate("d => d.open = true")
    pg.locator("#accounts").get_by_role("button", name="כניסה: דנה לוי").click()
    pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(1500)
    ok(pg.evaluate("window.__asked") >= 1, "asked for notification permission in the app")
    rows = []
    for _ in range(20):
        rows = svc(f"push_devices?select=platform,user_id,profiles(email)&token=eq.{TOKEN}")
        if rows: break
        time.sleep(0.5)
    ok(len(rows) == 1 and rows[0]["platform"] == "android" and rows[0]["profiles"]["email"] == "customer@demo.tunnel.test", f"token saved for the person: {rows}")
    # the page may reload after sign-in; tap only once this page's app bridge is listening again
    pg.wait_for_function("() => !!window.Capacitor.Plugins.PushNotifications._l.pushNotificationActionPerformed", timeout=15000)
    pg.evaluate("window.__tap('/orders')"); pg.wait_for_url(lambda u: "/orders" in u, timeout=15000); ok(True, "tapping a notification opens its page")
    pg.evaluate("window.__tap('https://evil.example/x')"); pg.wait_for_timeout(800); ok("evil.example" not in pg.url, "outside links from a notification are ignored")
    web = b.new_context(); wp = web.new_page(); wp.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    ok(wp.evaluate("typeof window.Capacitor") == "undefined", "in a normal browser there is no app bridge")
    b.close()
print(f"native_bridge: {checks} checks passed")
