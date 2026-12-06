"""
End-to-end: vendor application with documents -> admin approval -> product from a template -> customer order with brief
-> print files and proofs exchanged on the order -> content checks -> access control for files.
Runs against the local stack (scripts/local-stack/up.sh, which includes Supabase Storage) and `next dev`/`next start`.
Needs the local-only flags: auth.signup_open and marketplace.orders (see .github/workflows/ci.yml).
Run: python3 e2e/marketplace_files.py
"""
import os, re, tempfile, time
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
RUN = str(int(time.time()))[-6:]
PASSWORD = "Tunnel-e2e-pass-1"
ADMIN_EMAIL = "nkasabri6@gmail.com"  # bootstrap super admin; exists only in the local test database
SHOTS = os.path.join(os.path.dirname(__file__), "..", "docs", "design", "screens")
checks = 0


def ok(cond, msg):
    global checks
    if not cond:
        raise AssertionError(msg)
    checks += 1


def seen(locator, msg, timeout=15000):
    global checks
    expect(locator.first).to_be_visible(timeout=timeout)
    checks += 1


def account(page, name, email):
    """Sign up, or log in if this email already exists in the local database."""
    page.goto(f"{BASE}/en/signup?as=customer")
    page.get_by_label("Full name", exact=True).fill(name); page.get_by_label("Phone", exact=True).fill("050-123-4567"); page.locator("input[name=terms]").check()
    page.get_by_label("Email", exact=True).fill(email)
    page.get_by_label("Password", exact=True).fill(PASSWORD)
    page.get_by_role("button", name="Create account").click()
    page.wait_for_load_state("networkidle")
    if "/signup" in page.url:
        page.goto(f"{BASE}/en/login")
        page.get_by_label("Email", exact=True).fill(email)
        page.get_by_label("Password", exact=True).fill(PASSWORD)
        page.get_by_role("button", name="Log in").click()
        page.wait_for_load_state("networkidle")


def workspace(page, name, slug):
    page.goto(f"{BASE}/en/app/new")
    page.locator("input[name=name]").fill(name)
    page.locator("input[name=slug]").fill(slug)
    page.get_by_role("button", name="Create workspace").click()
    page.wait_for_url(re.compile(rf"/app/{slug}$"))


def upload(page, path, purpose=None):
    page.wait_for_load_state("networkidle")  # the uploader is a client component: wait for hydration
    if purpose:
        page.get_by_text(purpose, exact=True).click()
    page.locator("input[type=file]").set_input_files(path)


tmp = tempfile.mkdtemp()
def make(name, data):
    p = os.path.join(tmp, name)
    with open(p, "wb") as f:
        f.write(data)
    return p

PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
print_pdf = make("כרטיסי ביקור - סופי.pdf", PDF)
proof_pdf = make("proof-v1.pdf", PDF)
licence_pdf = make("licence.pdf", PDF)
fake_pdf = make("fake.pdf", b"\x89PNG\r\n\x1a\n" + b"\x00" * 64)
exe = make("tool.exe", b"MZ" + b"\x00" * 64)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    errors = []
    pages = []
    def ctx():
        c = browser.new_context(viewport={"width": 1366, "height": 950})
        pg = c.new_page(); hydration.install(pg)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pages.append(pg)
        return pg

    def debug_shots():
        for i, pg in enumerate(pages):
            try: pg.screenshot(path=f"/tmp/e2e-fail-{i}.png", full_page=True); print("debug", i, pg.url)
            except Exception: pass

    try:
      run_flow = True

      # ---------------- vendor applies and attaches a document
      v = ctx()
      account(v, "Vered Vendor", f"vendor-{RUN}@e2e.test")
      vslug = f"print-{RUN}"
      workspace(v, f"Print House {RUN}", vslug)
      v.goto(f"{BASE}/en/app/{vslug}/sell")
      v.get_by_label("Business / company number", exact=True).fill("123456782")
      v.get_by_label("Registered name", exact=True).fill(f"Print House {RUN} Ltd")
      v.get_by_label("Owner name", exact=True).fill("Vered Vendor")
      v.get_by_label("Contact email", exact=True).fill(f"vendor-{RUN}@e2e.test")
      v.get_by_label("Phone", exact=True).fill("0501234567")
      v.locator("label").filter(has_text=re.compile(r"^Print house$")).first.click()
      v.locator("label").filter(has_text=re.compile(r"^Business cards$")).first.click()
      v.locator("input[name=accept_terms]").check()
      v.get_by_role("button", name="Send application").click()
      seen(v.get_by_text("We've received your application."), "application submitted and confirmed")
      v.reload()
      seen(v.get_by_role("heading", name="Application documents"), "documents section on pending application")
      upload(v, licence_pdf)
      seen(v.get_by_text("Saved"), "application document uploaded")
      v.reload()
      seen(v.get_by_role("link", name="licence.pdf"), "document listed for applicant")

      # ---------------- admin sees the document and approves
      a = ctx()
      account(a, "Nader Admin", ADMIN_EMAIL)
      a.goto(f"{BASE}/en/admin/vendors")
      card = a.locator("li").filter(has_text=f"Print House {RUN} Ltd")
      seen(card.get_by_role("link", name="licence.pdf"), "admin sees application document")
      card.get_by_role("button", name="Save decision").click()
      a.wait_for_load_state("networkidle")
      a.goto(f"{BASE}/en/admin/vendors")
      ok(a.locator("li").filter(has_text=f"Print House {RUN} Ltd").count() == 0, "application left the queue")

      # ---------------- vendor publishes business cards from the template
      v.goto(f"{BASE}/en/app/{vslug}/catalog")
      v.get_by_role("button", name=re.compile("Business cards")).first.click()
      v.wait_for_url(re.compile(r"/catalog/[0-9a-f-]{36}$"))
      v.get_by_role("button", name="Publish").click()
      seen(v.get_by_text("Published. Customers can see it now."), "offering published")
      public_href = v.get_by_role("link", name="View public page").get_attribute("href")

      # ---------------- customer orders with a brief
      b = ctx()
      account(b, "Bina Buyer", f"buyer-{RUN}@e2e.test")
      bslug = f"cafe-{RUN}"
      workspace(b, f"Cafe {RUN}", bslug)
      b.goto(f"{BASE}{public_href}" if public_href.startswith("/") else public_href)
      b.wait_for_load_state("networkidle")
      b.get_by_text("Brief for the vendor").click()
      b.get_by_role("button", name="Yes", exact=True).click()
      b.get_by_role("button", name="Add to cart").click()
      seen(b.get_by_text("Added to cart."), "added to cart")
      b.goto(f"{BASE}/en/cart")
      b.get_by_text("Pickup", exact=True).first.click()
      b.get_by_role("button", name="Send order to vendor").click()
      b.wait_for_url(re.compile(r"/orders/[0-9a-f-]{36}$"), timeout=20000)
      order_path = re.sub(r"^https?://[^/]+", "", b.url)
      order_id = order_path.rsplit("/", 1)[1]
      seen(b.get_by_role("heading", name="Files"), "files section on order")

      # buyer: real print file, a disguised file, a forbidden type
      upload(b, print_pdf)
      seen(b.get_by_text("Saved"), "print file uploaded")
      upload(b, fake_pdf)
      seen(b.get_by_text("doesn't match its type"), "disguised file rejected")
      upload(b, exe)
      seen(b.get_by_text("File type not supported"), "executable rejected before upload")
      b.reload()
      link = b.get_by_role("link", name="כרטיסי ביקור - סופי.pdf")
      seen(link, "print file listed with its Hebrew name")
      ok(b.get_by_role("link", name="fake.pdf").count() == 0, "disguised file not listed")
      seen(b.get_by_text("Print file added:"), "print file on the order timeline")
      file_href = link.get_attribute("href")
      resp = b.request.get(f"{BASE}{file_href}")
      ok(resp.ok and resp.body().startswith(b"%PDF"), "buyer downloads the real file through a signed link")
      ok(b.get_by_text("Proof for approval", exact=True).count() == 0, "buyer cannot choose proof")
      shot_path = os.path.join(SHOTS, "files-order-buyer.png")
      b.screenshot(path=shot_path, full_page=True)

      # vendor: sees the print file and sends a proof
      v.goto(f"{BASE}/en/app/{vslug}/orders/{order_id}")
      seen(v.get_by_role("link", name="כרטיסי ביקור - סופי.pdf"), "vendor sees buyer print file")
      v.get_by_text("Brief", exact=True).click()
      seen(v.get_by_text("Do you have a print-ready file?"), "vendor sees the brief question in their language")
      seen(v.locator("dd").filter(has_text=re.compile(r"^Yes$")), "vendor sees the brief answer label")
      seen(v.get_by_text(re.compile(r"Paper:\s*350gsm silk")), "vendor sees option labels, not raw keys")
      upload(v, proof_pdf, purpose="Proof for approval")
      seen(v.get_by_text("Saved"), "proof uploaded")
      v.reload()
      seen(v.get_by_text("Proof sent for approval:"), "proof on the order timeline")
      v.screenshot(path=os.path.join(SHOTS, "files-order-vendor.png"), full_page=True)
      b.reload()
      seen(b.get_by_role("link", name="proof-v1.pdf"), "buyer sees the proof")

      # outsider: the admin is not a party to the order
      r = a.request.get(f"{BASE}{file_href}", max_redirects=0)
      ok(r.status == 404, f"outsider cannot open the file (got {r.status})")
      r = a.request.get(f"{BASE}/en/app/{bslug}/orders/{order_id}")
      ok(r.status in (404, 307, 308) or "Page not found" in r.text(), "outsider cannot open the order")
      anon = browser.new_context().request.get(f"{BASE}{file_href}", max_redirects=0)
      ok(anon.status == 404, "logged-out visitor cannot open the file")

      # Hebrew view of the order files
      b.goto(f"{BASE}/app/{bslug}/orders/{order_id}")
      ok(b.locator("html").get_attribute("dir") == "rtl", "Hebrew order page is RTL")
      seen(b.get_by_role("heading", name="קבצים"), "Hebrew files heading")
      b.screenshot(path=os.path.join(SHOTS, "files-order-he.png"), full_page=True)

      ok(not errors, f"no page errors: {errors}")
    except Exception:
        debug_shots()
        raise
    browser.close()

print(f"E2E MARKETPLACE + FILES PASSED ({checks} checks)")
