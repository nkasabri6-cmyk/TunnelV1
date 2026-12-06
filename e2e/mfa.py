"""Two-step verification (29.3): a person turns on an authenticator app (QR + key + code), signs out, signs in with
the password and is stopped at the code screen — every page leads there until the right code is typed; a wrong code
is refused; the right one lets them in; they turn it off and the next sign-in needs only the password.
Uses a throwaway account made with the local service key. Run (local stack):
  set -a; . ./.env.local.e2e; set +a; DEMO_ACCESS_KEY=<key> python3 e2e/mfa.py"""
import base64, hashlib, hmac, json, os, struct, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
SB = os.environ["NEXT_PUBLIC_SUPABASE_URL"]; SR = os.environ["LOCAL_SERVICE_ROLE_KEY"]
checks = 0
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-mfa-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def totp(secret, step=0):
    k = base64.b32decode(secret + "=" * (-len(secret) % 8)); c = int(time.time() // 30) + step
    h = hmac.new(k, struct.pack(">Q", c), hashlib.sha1).digest(); o = h[-1] & 15
    return str((struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 1000000).zfill(6)

email = f"mfa-{int(time.time())}@e2e.test"; pw = "Tunnel-mfa-pass-1"
req = urllib.request.Request(f"{SB}/auth/v1/admin/users", method="POST", data=json.dumps({"email": email, "password": pw, "email_confirm": True, "user_metadata": {"full_name": "MFA Tester"}}).encode(),
    headers={"apikey": SR, "authorization": f"Bearer {SR}", "content-type": "application/json"})
# sign-up is closed: put the address on the early-access list first (local test database only)
urllib.request.urlopen(urllib.request.Request(f"{SB}/rest/v1/early_access", method="POST", data=json.dumps({"email": email, "note": "e2e mfa"}).encode(),
    headers={"apikey": SR, "authorization": f"Bearer {SR}", "content-type": "application/json"})).read()
urllib.request.urlopen(req).read()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}); pg = ctx.new_page(); hydration.install(pg)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def login():
        pg.goto(f"{BASE}/en/login?next=/account", wait_until="networkidle")
        pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Password", exact=True).fill(pw)
        pg.get_by_role("button", name="Log in").click(); pg.wait_for_url(lambda u: "/login" not in u, timeout=20000); pg.wait_for_load_state("networkidle")
    def logout():
        pg.goto(f"{BASE}/en/account", wait_until="networkidle")
        pg.get_by_role("button", name="Log out").click(); pg.wait_for_load_state("networkidle")

    login()
    pg.get_by_role("link", name="Security and two-step verification").click(); pg.wait_for_load_state("networkidle")
    expect(pg.locator("[data-mfa=off]")).to_be_visible(timeout=15000); ok(True, "off at first")
    pg.get_by_role("button", name="Turn on two-step verification").click()
    expect(pg.get_by_test_id("mfa-enroll")).to_be_visible(timeout=15000)
    ok(pg.get_by_role("img", name="QR code for the authenticator app").is_visible(), "QR shown")
    secret = pg.get_by_test_id("mfa-secret").inner_text().strip(); ok(len(secret) >= 16, "manual key shown")
    code = pg.get_by_test_id("mfa-enroll").get_by_label("6-digit code")
    code.fill("000000" if totp(secret) != "000000" else "111111"); pg.get_by_role("button", name="Confirm and turn on").click()
    expect(pg.get_by_role("status")).to_contain_text("wrong or expired", timeout=15000); ok(True, "wrong code refused when turning on")
    code.fill(totp(secret)); pg.get_by_role("button", name="Confirm and turn on").click()
    expect(pg.locator("[data-mfa=on]")).to_be_visible(timeout=15000); ok(True, "turned on")

    # the database and API, not only the screens: a password-only session is refused everywhere
    PK = os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
    def call(method, path, token, body=None):
        r = urllib.request.Request(f"{SB}{path}", method=method, data=json.dumps(body).encode() if body is not None else None,
            headers={"apikey": PK, "authorization": f"Bearer {token}", "content-type": "application/json"})
        try:
            with urllib.request.urlopen(r) as res: return res.status, res.read().decode()
        except urllib.error.HTTPError as e: return e.code, e.read().decode()
    st, body = call("POST", "/auth/v1/token?grant_type=password", PK, {"email": email, "password": pw}); aal1 = json.loads(body)["access_token"]
    for path, what in [("/rest/v1/profiles?select=id", "own profile"), ("/rest/v1/organizations?select=id", "workspaces"), ("/rest/v1/notifications?select=id", "notifications")]:
        st, body = call("GET", path, aal1); ok(st == 401 and "mfa_required" in body, f"API refuses {what} without the code: {st} {body[:80]}")
    st, body = call("POST", "/rest/v1/rpc/cart_discounts", aal1, {}); ok(st == 401, f"functions refused before they run: {st}")
    st, body = call("PATCH", "/rest/v1/profiles?id=not.is.null", aal1, {"full_name": "Hacked"}); ok(st == 401, f"writes refused: {st}")
    st, body = call("POST", "/storage/v1/object/list/files", aal1, {"prefix": ""}); ok(st != 200 or body.strip() in ("[]", ""), f"storage shows nothing: {st} {body[:80]}")
    st, body = call("GET", "/auth/v1/user", aal1); fid = [f for f in json.loads(body)["factors"] if f["status"] == "verified"][0]["id"]
    st, body = call("POST", f"/auth/v1/factors/{fid}/challenge", aal1, {}); cid = json.loads(body)["id"]
    time.sleep(31 - time.time() % 30)
    st, body = call("POST", f"/auth/v1/factors/{fid}/verify", aal1, {"challenge_id": cid, "code": totp(secret)}); aal2 = json.loads(body)["access_token"]
    st, body = call("GET", "/rest/v1/profiles?select=full_name", aal2); ok(st == 200 and "MFA Tester" in body, f"with the code the API answers: {st}")

    logout(); login()
    ok("/en/mfa" in pg.url and "next=" in pg.url, f"password alone stops at the code screen: {pg.url}")
    for path in ["/en/account", "/en/orders", "/en/messages"]:
        pg.goto(f"{BASE}{path}", wait_until="networkidle"); ok("/en/mfa" in pg.url, f"{path} leads to the code screen")
    pg.goto(f"{BASE}/en/help", wait_until="networkidle"); ok("/en/help" in pg.url, "help stays open")
    pg.goto(f"{BASE}/en/mfa?next=/account", wait_until="networkidle")
    box = pg.get_by_test_id("mfa-challenge"); f = box.get_by_label("6-digit code")
    f.fill("000000" if totp(secret) != "000000" else "111111"); box.get_by_role("button", name="Sign in").click()
    expect(pg.get_by_role("status")).to_contain_text("wrong or expired", timeout=15000); ok("/en/mfa" in pg.url, "wrong code stays")
    time.sleep(31 - time.time() % 30)  # a fresh time window, so the code isn't the one already used
    f.fill(totp(secret)); box.get_by_role("button", name="Sign in").click()
    pg.wait_for_url(lambda u: "/mfa" not in u, timeout=20000); pg.wait_for_load_state("networkidle")
    ok(pg.url.rstrip("/").endswith("/en/account"), f"right code goes to the requested page: {pg.url}")
    pg.goto(f"{BASE}/en/orders", wait_until="networkidle"); ok("/mfa" not in pg.url, "other pages open after the code")

    pg.goto(f"{BASE}/en/account/security", wait_until="networkidle")
    pg.get_by_role("button", name="Turn off").click()
    expect(pg.locator("[data-mfa=off]")).to_be_visible(timeout=15000); ok(True, "turned off")
    logout(); login(); ok("/mfa" not in pg.url, "after turning off, the password is enough")

    pg.goto(f"{BASE}/he/account/security", wait_until="networkidle"); ok(pg.get_by_role("heading", name="אבטחה ואימות דו-שלבי").is_visible(), "Hebrew")
    pg.goto(f"{BASE}/ar/account/security", wait_until="networkidle"); ok(pg.get_by_role("heading", name="الأمان والتحقق بخطوتين").is_visible(), "Arabic")
    ok(not errors, f"page errors: {errors}")
    b.close()
print(f"mfa: {checks} checks passed")
