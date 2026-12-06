"""Businesses join by application (Addendum 5): apply without an account → Super Admin reviews (assign, note, approve)
→ one-time invite link → the applicant creates the account with the applied email → workspace → onboarding checklist.
Bypass checks: no account before the invite, a stranger can't redeem, a used/old link is dead, the store isn't public yet.
Production mode, local database (auth.signup_open may be on or off). Run: BASE=http://localhost:3000 python3 e2e/applications.py"""
import os, re, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
RUN = str(int(time.time()))
PASSWORD = "Tunnel-e2e-pass-1"  # same as the other production-mode suites (shared local admin)
ADMIN_EMAIL = "nkasabri6@gmail.com"  # bootstrap super admin; exists only in the local test database
n = 0
def ok(c, label):
    global n
    if not c: raise AssertionError(label)
    n += 1
def seen(loc, label, timeout=15000):
    global n
    expect(loc.first).to_be_visible(timeout=timeout); n += 1

def login_or_signup(pg, name, email):
    pg.goto(f"{BASE}/en/signup?as=customer")
    pg.get_by_label("Full name", exact=True).fill(name); pg.get_by_label("Phone", exact=True).fill("050-123-4567")
    pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.locator("input[name=terms]").check(); pg.get_by_role("button", name="Create account").click(); pg.wait_for_load_state("networkidle")
    if "/signup" in pg.url:
        pg.goto(f"{BASE}/en/login"); pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Password", exact=True).fill(PASSWORD)
        pg.get_by_role("button", name="Log in").click(); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000, wait_until="commit"); pg.wait_for_load_state("networkidle")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    email = f"studio-{RUN}@apply.test"
    # ---- 1. apply without an account
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    pg.goto(f"{BASE}/en/sell", wait_until="networkidle")
    seen(pg.get_by_role("heading", name="Join TUNNEL as a business"), "application page")
    pg.get_by_label("Business name").fill(f"Studio {RUN}"); pg.get_by_label("Contact name").fill("Dana Apply")
    pg.get_by_label("Email", exact=True).fill(email); pg.get_by_label("Phone", exact=True).fill("050-765-4321")
    pg.locator("input[name=tax_id]").fill("000000018")
    pg.locator("input[name=terms]").check()
    pg.get_by_role("button", name="Send application").click()
    seen(pg.get_by_text("Choose at least one business type."), "business type required (server-side)")
    pg.locator("label", has_text="Graphic designer").first.click()
    pg.locator("input[name=category_ids]").first.check(force=True)
    pg.locator("input[name=terms]").check()
    pg.get_by_role("button", name="Send application").click()
    seen(pg.get_by_role("status").get_by_text("Application received"), "application received")
    # a second live application with the same email is refused
    pg.goto(f"{BASE}/en/sell", wait_until="networkidle")
    pg.get_by_label("Business name").fill("Dup"); pg.get_by_label("Contact name").fill("Dana Apply")
    pg.get_by_label("Email", exact=True).fill(email.upper()); pg.get_by_label("Phone", exact=True).fill("050-765-4321")
    pg.locator("input[name=tax_id]").fill("000000018")
    pg.locator("input[name=business_types]").first.check(force=True); pg.locator("input[name=category_ids]").first.check(force=True); pg.locator("input[name=terms]").check()
    pg.get_by_role("button", name="Send application").click()
    seen(pg.get_by_role("alert").get_by_text("There's already an active application."), "duplicate application refused")

    # ---- 2. Super Admin: assign, note, approve, invite
    a = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    login_or_signup(a, "Nader Admin", ADMIN_EMAIL)
    a.goto(f"{BASE}/en/admin/applications", wait_until="networkidle")
    seen(a.get_by_role("link", name=re.compile(f"Studio {RUN}")), "application listed")
    a.get_by_role("link", name=re.compile(f"Studio {RUN}")).click(); a.wait_for_load_state("networkidle")
    seen(a.get_by_text("Application submitted"), "history starts with the submission")
    seen(a.get_by_text("You can send an invite only after approval."), "no invite before approval")
    a.locator("#assignee").select_option(index=1); a.get_by_role("button", name="Save reviewer").click()
    seen(a.get_by_text("Assigned"), "assignment in the history")
    a.locator("#note").fill("Portfolio checked by phone"); a.get_by_role("button", name="Add note").click()
    seen(a.get_by_text("Portfolio checked by phone"), "internal note")
    a.locator("#status").select_option("rejected"); a.get_by_role("button", name="Save decision").click()
    seen(a.get_by_role("alert").get_by_text("Write a note explaining the decision."), "rejecting needs a note")
    a.locator("#status").select_option("approved"); a.get_by_role("button", name="Save decision").click(); a.wait_for_load_state("networkidle")
    seen(a.get_by_text("Status: Approved"), "approved")
    a.get_by_role("button", name="Create invite link").click()
    link1 = a.get_by_test_id("invite-link").inner_text().strip()
    ok(re.search(r"/join/[0-9a-f]{64}$", link1) is not None, "one-time invite link")
    a.get_by_role("button", name=re.compile("New link")).click()
    expect(a.get_by_test_id("invite-link")).not_to_have_text(link1, timeout=15000)
    link2 = a.get_by_test_id("invite-link").inner_text().strip(); n += 1

    # ---- 3. the old link is dead; a stranger cannot redeem; the applicant joins
    s = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    s.goto(link1.replace("http://localhost:3000", BASE), wait_until="networkidle")
    seen(s.get_by_text("This link isn't valid"), "replaced link no longer works")
    login_or_signup(s, "Stranger", f"stranger-{RUN}@apply.test")
    s.goto(link2.replace("http://localhost:3000", BASE), wait_until="networkidle")
    s.get_by_label("Store address").fill(f"stolen-{RUN}"); s.get_by_role("button", name="Open my business account").click()
    seen(s.get_by_role("alert").get_by_text(re.compile("different email")), "a stranger cannot redeem the invite")

    j = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    j.goto(link2.replace("http://localhost:3000", BASE), wait_until="networkidle")
    seen(j.get_by_text(f"Welcome, Studio {RUN}"), "invite shows the business")
    seen(j.get_by_text(re.compile(r"st•••@apply\.test")), "email is masked")
    j.get_by_label("Full name", exact=True).fill("Dana Apply"); j.get_by_label("Phone", exact=True).fill("050-765-4321")
    j.get_by_label("Email", exact=True).fill(email); j.get_by_label("Password", exact=True).fill(PASSWORD); j.locator("input[name=terms]").check()
    j.get_by_role("button", name="Create account").click(); j.wait_for_load_state("networkidle")
    if "/join/" not in j.url: j.goto(link2.replace("http://localhost:3000", BASE), wait_until="networkidle")
    j.get_by_label("Store address").fill(f"studio-{RUN}"); j.get_by_role("button", name="Open my business account").click()
    j.wait_for_url(re.compile(r"/app/studio-\d+/onboarding"), timeout=20000); j.wait_for_load_state("networkidle")
    seen(j.get_by_text("Awaiting review"), "onboarding: store awaits its own review")
    seen(j.get_by_text("First product or service"), "onboarding checklist")
    # the link is spent
    j.goto(link2.replace("http://localhost:3000", BASE), wait_until="networkidle")
    seen(j.get_by_text("This link isn't valid"), "invite can't be used twice")
    # store is not public yet
    r = j.request.get(f"{BASE}/en/v/studio-{RUN}")
    ok(r.status == 404, f"store not public before review ({r.status})")
    a.reload(wait_until="networkidle")
    seen(a.get_by_text("Business opened its account"), "admin history shows the join")
    b.close()
print(f"E2E APPLICATIONS PASSED ({n} checks)")
