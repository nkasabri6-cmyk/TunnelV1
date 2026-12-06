"""Sign-in / sign-up / password-reset E2E (production mode, local database with auth.signup_open).
Run: BASE=http://localhost:3000 python3 e2e/auth.py"""
import os, re, time
from playwright.sync_api import sync_playwright
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
RUN = str(int(time.time()))
n = 0
def ok(c, label):
    global n
    assert c, label
    n += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    # two-way choice
    pg.goto(f"{BASE}/en/signup", wait_until="networkidle")
    ok(pg.get_by_role("link", name=re.compile("I'm a customer")).is_visible(), "customer choice shown")
    biz = pg.get_by_role("link", name=re.compile("I run a business"))
    ok(biz.get_attribute("href").endswith("/sell"), "business choice leads to the application, not a self-made account")
    pg.get_by_role("link", name=re.compile("I'm a customer")).click(); pg.wait_for_url(re.compile(r"as=customer"))
    # terms are required (server side too: remove the attribute and submit)
    email = f"auth-{RUN}@e2e.test"
    pg.get_by_label("Full name", exact=True).fill("Auth Tester"); pg.get_by_label("Phone", exact=True).fill("050-765-4321")
    pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Password", exact=True).fill("Tunnel-auth-pass-1")
    pg.evaluate("document.querySelector('input[name=terms]').removeAttribute('required')")
    pg.get_by_role("button", name="Create account").click(); pg.wait_for_load_state("networkidle")
    pg.get_by_text("Please accept the terms of use.").wait_for(timeout=10000)
    ok(pg.get_by_text("Please accept the terms of use.").is_visible(), "server refuses sign-up without accepting the terms")
    # show password toggle
    pg.get_by_label("Password", exact=True).fill("Tunnel-auth-pass-1")
    pg.get_by_role("button", name="Show").click()
    ok(pg.get_attribute("input[name=password]", "type") == "text", "show password reveals it")
    pg.get_by_role("button", name="Hide").click()
    ok(pg.get_attribute("input[name=password]", "type") == "password", "hide password masks it again")
    pg.locator("input[name=terms]").check(); pg.get_by_role("button", name="Create account").click()
    pg.wait_for_url(lambda u: "/signup" not in u, timeout=15000, wait_until="commit")
    ok("/signup" not in pg.url, "customer account created")
    # customer lands in the marketplace after logging in
    pg.context.clear_cookies()
    pg.goto(f"{BASE}/en/login", wait_until="networkidle")
    pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Password", exact=True).fill("Tunnel-auth-pass-1")
    pg.get_by_role("button", name="Log in").click(); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000, wait_until="commit")
    ok(re.search(r"/en/?$", pg.url) is not None, "customer lands in the marketplace, not a business workspace")
    # wrong password
    pg.context.clear_cookies(); pg.goto(f"{BASE}/en/login", wait_until="networkidle")
    pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Password", exact=True).fill("wrong-password-1")
    pg.get_by_role("button", name="Log in").click(); pg.wait_for_load_state("networkidle")
    pg.get_by_role("alert").first.wait_for(timeout=10000)
    ok("/login" in pg.url, "wrong password stays on login with a message")
    # forgot password: same answer whether or not the email exists
    for addr in (email, f"nobody-{RUN}@e2e.test"):
        pg.goto(f"{BASE}/en/forgot", wait_until="networkidle")
        pg.get_by_label("Email", exact=True).fill(addr); pg.get_by_role("button", name="Send reset link").click()
        pg.get_by_role("status").get_by_text("Check your inbox").wait_for(timeout=10000)
        ok(pg.get_by_role("status").get_by_text("Check your inbox").is_visible(), f"reset request answered neutrally ({'known' if addr == email else 'unknown'})")
    # reset page without a recovery session
    pg.goto(f"{BASE}/en/reset", wait_until="networkidle")
    ok(pg.get_by_text("This link has expired").is_visible(), "reset page refuses without a recovery link")
    pg.goto(f"{BASE}/en/login?next=/en/cart", wait_until="networkidle")
    ok(pg.get_by_role("link", name="Forgot password?").is_visible(), "forgot-password link on login")
    b.close()
print(f"E2E AUTH PASSED ({n} checks)")
