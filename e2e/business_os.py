"""
End-to-end test of the Business OS against the local stack (scripts/local-stack/up.sh) and `next dev`.
Covers: sign-up, workspace, contacts/leads, projects, task board, time, quotes with DB totals, print view,
income/expenses/profitability, invitations, role limits and cross-workspace isolation.
Run: python3 e2e/business_os.py   (BASE=http://localhost:3000; writes screenshots to docs/design/screens/biz-*.png)
"""
import os, re, sys, time
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE", "http://localhost:3000")
RUN = str(int(time.time()))[-6:]
SLUG = f"pixel-{RUN}"
SHOTS = os.path.join(os.path.dirname(__file__), "..", "docs", "design", "screens")
checks = 0


def ok(cond, msg):
    global checks
    if not cond:
        raise AssertionError(msg)
    checks += 1


def seen(locator, msg):
    """Waits for the element (pages re-render after server actions)."""
    global checks
    expect(locator.first).to_be_visible(timeout=10000)
    checks += 1


def shot(page, name):
    page.screenshot(path=os.path.join(SHOTS, f"biz-{name}.png"), full_page=True)


def signup(page, name, email):
    page.goto(f"{BASE}/en/signup?as=customer")
    page.get_by_label("Full name", exact=True).fill(name); page.get_by_label("Phone", exact=True).fill("050-123-4567"); page.locator("input[name=terms]").check()
    page.get_by_label("Email", exact=True).fill(email)
    page.get_by_label("Password", exact=True).fill("Tunnel-e2e-pass-1")
    page.get_by_role("button", name="Create account").click()
    page.wait_for_load_state("networkidle")


def create_workspace(page, name, slug):
    page.goto(f"{BASE}/en/app/new")
    page.get_by_label("Business name", exact=True).fill(name) if page.get_by_label("Business name", exact=True).count() else page.locator("input[name=name]").fill(name)
    page.locator("input[name=slug]").fill(slug)
    page.get_by_role("button", name="Create workspace").click()
    page.wait_for_url(re.compile(rf"/app/{slug}$"))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    owner_ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = owner_ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    # --- owner + workspace
    signup(page, "Noa Owner", f"owner-{RUN}@e2e.test")
    create_workspace(page, f"Pixel Print {RUN}", SLUG)
    app = f"{BASE}/en/app/{SLUG}"
    nav = page.get_by_role("navigation").last
    for label in ["My tasks", "Projects", "Clients & suppliers", "Quotes & documents", "Income & expenses"]:
        ok(page.get_by_role("link", name=label).count() > 0, f"owner nav has {label}")

    # --- contacts
    page.goto(f"{app}/clients/new?kind=client")
    page.get_by_label("Name", exact=True).fill("Yossi Cohen")
    page.get_by_label("Company", exact=True).fill("Cafe Yafo")
    page.get_by_label("Email", exact=True).fill("yossi@cafe.test")
    page.get_by_label("Tags", exact=True).fill("vip, food")
    page.get_by_role("button", name="Add contact").click()
    page.wait_for_url(re.compile(r"/clients/[0-9a-f-]{36}$"))
    client_url = page.url
    seen(page.get_by_role("heading", name="Yossi Cohen"), "contact page shows name")

    page.goto(f"{app}/clients/new?kind=lead")
    page.get_by_label("Name", exact=True).fill("Dana Lead")
    page.get_by_role("button", name="Add contact").click()
    page.wait_for_url(re.compile(r"/clients/[0-9a-f-]{36}$"))
    page.goto(f"{app}/clients?kind=lead")
    seen(page.get_by_role("link", name=re.compile("Dana Lead")), "lead shows in pipeline")
    page.goto(f"{app}/clients")
    seen(page.get_by_text("Cafe Yafo"), "client listed")
    page.get_by_placeholder("Search by name, company or email").fill("nomatch-xyz")
    page.get_by_role("button", name="Search").click()
    seen(page.get_by_text("No contacts match your search."), "search empty state")
    shot(page, "clients-empty-search")
    page.goto(f"{app}/clients")
    shot(page, "clients")

    # --- project
    page.goto(f"{app}/projects/new")
    page.get_by_label("Project name", exact=True).fill("Spring campaign")
    page.get_by_label("Client", exact=True).select_option(label="Yossi Cohen · Cafe Yafo")
    page.get_by_label("Budget", exact=True).fill("5000")
    page.get_by_role("button", name="Create project").click()
    page.wait_for_url(re.compile(r"/projects/[0-9a-f-]{36}$"))
    project_url = page.url
    project_id = project_url.rsplit("/", 1)[1]

    page.get_by_text("+ Add task").click()
    page.get_by_label("What needs doing?", exact=True).fill("Design menu cover")
    page.get_by_label("Assignee", exact=True).select_option(label="Noa Owner")
    page.get_by_label("Priority", exact=True).select_option("high")
    page.get_by_role("button", name="Add task").click()
    expect(page.get_by_text("Task added.")).to_be_visible()
    page.reload()
    todo = page.get_by_role("region", name="To do")
    seen(todo.get_by_text("Design menu cover"), "task in To do")
    todo.get_by_role("button", name=re.compile("Move forward")).click()
    page.wait_for_load_state("networkidle")
    page.reload()
    seen(page.get_by_role("region", name="In progress").get_by_text("Design menu cover"), "task moved to In progress")

    # project files: owner uploads; later the designer sees them only after joining the project
    pdf = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "design", "font-specimen.png")
    page.wait_for_load_state("networkidle")
    page.locator("input[type=file]").set_input_files(pdf)
    seen(page.get_by_text("Saved"), "project file uploaded")
    page.reload()
    seen(page.get_by_role("link", name="font-specimen.png"), "project file listed")

    page.get_by_label("Hours", exact=True).fill("2.5")
    page.get_by_role("button", name="Log time").click()
    expect(page.get_by_text("Time logged.")).to_be_visible()
    page.reload()
    seen(page.get_by_text("2:30").first, "time total 2:30")

    # --- quote with live totals; the DB recomputes the same numbers
    page.goto(f"{app}/documents/new?kind=quote&project={project_id}")
    page.get_by_label("Client", exact=True).select_option(label="Yossi Cohen · Cafe Yafo")
    page.get_by_label("Description", exact=True).first.fill("Logo design")
    page.get_by_label("Qty", exact=True).first.fill("1")
    page.get_by_label("Unit price", exact=True).first.fill("1000")
    page.get_by_role("button", name="+ Line").click()
    page.get_by_label("Description", exact=True).nth(1).fill("Flyers A5")
    page.get_by_label("Qty", exact=True).nth(1).fill("500")
    page.get_by_label("Unit price", exact=True).nth(1).fill("0.5")
    page.get_by_label("Discount (₪)", exact=True).fill("50")
    seen(page.get_by_text("₪1,416.00"), "live total 1,416")
    shot(page, "quote-editor")
    page.get_by_role("button", name="Create document").click()
    page.wait_for_url(re.compile(r"/documents/[0-9a-f-]{36}$"))
    seen(page.get_by_role("heading", name=re.compile(r"Quote\s+1")), "quote numbered 1")
    page.get_by_role("link", name="Print view").click()
    page.wait_for_url(re.compile(r"/print$"))
    seen(page.get_by_text("₪1,416.00"), "print total from DB")
    seen(page.get_by_text("₪1,200.00"), "print subtotal from DB")
    seen(page.get_by_text("This document is not a tax invoice."), "not-a-tax-invoice footer")
    shot(page, "quote-print")

    # --- finance
    page.goto(f"{app}/finance")
    form = page.locator("form").filter(has=page.get_by_role("button", name="Record income or expense"))
    form.get_by_label("Type", exact=True).select_option("income")
    form.get_by_label("Category", exact=True).select_option("services")
    form.get_by_label("Amount (₪)", exact=True).fill("1180")
    form.get_by_label("Project", exact=True).select_option(label="Spring campaign")
    form.get_by_label("Description", exact=True).fill("Deposit")
    form.get_by_role("button", name="Record income or expense").click()
    expect(page.get_by_text("Entry added.")).to_be_visible()
    form.get_by_label("Type", exact=True).select_option("expense")
    form.get_by_label("Category", exact=True).select_option("printing" if False else "materials")
    form.get_by_label("Amount (₪)", exact=True).fill("236")
    form.get_by_label("Project", exact=True).select_option(label="Spring campaign")
    form.get_by_role("button", name="Record income or expense").click()
    page.wait_for_timeout(800)
    page.reload()
    try: expect(page.get_by_text("₪800.00").first).to_be_visible(timeout=10000)
    except AssertionError: page.screenshot(path="/tmp/e2e-fail-bos-finance.png", full_page=True); raise
    seen(page.get_by_text("₪800.00").first, "net profit 800 (VAT separated)")
    seen(page.get_by_role("cell", name="₪800.00"), "project profitability 800")
    shot(page, "finance")
    page.goto(project_url)
    seen(page.get_by_text("₪800.00"), "project page shows profit")
    shot(page, "project")
    page.goto(client_url)
    seen(page.get_by_text("Spring campaign"), "client page lists project")

    # --- invite a designer
    page.goto(f"{app}/team")
    page.get_by_label("Email", exact=True).fill(f"designer-{RUN}@e2e.test")
    page.get_by_label("Role", exact=True).select_option(label="Designer")
    page.get_by_role("button", name="Create invitation").click()
    invite = page.locator("code").first.inner_text()
    ok("/invite/" in invite, "invite link created")

    dctx = browser.new_context(viewport={"width": 1280, "height": 900})
    d = dctx.new_page()
    signup(d, "Dor Designer", f"designer-{RUN}@e2e.test")
    d.goto(invite.replace("http://localhost:3000", BASE).replace("/invite/", "/en/invite/") if "/en/" not in invite else invite)
    d.get_by_role("button", name="Join").click()
    d.wait_for_url(re.compile(rf"/app/{SLUG}"))
    ok(d.get_by_role("link", name="Clients & suppliers").count() == 0, "designer has no clients nav")
    ok(d.get_by_role("link", name="Income & expenses").count() == 0, "designer has no finance nav")
    d.goto(f"{app}/finance")
    seen(d.get_by_text("Your role doesn't have access to this screen."), "finance blocked for designer")
    d.goto(client_url)
    seen(d.get_by_text("Your role doesn't have access to this screen."), "client blocked for designer")
    d.goto(project_url)
    seen(d.get_by_role("heading", name="Page not found"), "project hidden before joining team")

    # owner adds designer to the project and assigns a task
    page.goto(project_url)
    row = page.locator("li").filter(has_text="Dor Designer")
    row.get_by_role("button", name="Add").click()
    page.wait_for_timeout(600)
    page.get_by_text("+ Add task").click()
    page.get_by_label("What needs doing?", exact=True).fill("Prepare print files")
    page.get_by_label("Assignee", exact=True).select_option(label="Dor Designer")
    page.get_by_role("button", name="Add task").click()
    expect(page.get_by_text("Task added.")).to_be_visible()

    d.goto(f"{app}/tasks")
    card = d.get_by_role("region", name="To do").locator("article").filter(has_text="Prepare print files")
    seen(card, "designer sees assigned task")
    ok(card.get_by_role("button", name="Delete").count() == 0, "designer cannot delete")
    card.get_by_role("button", name=re.compile("Move forward")).click()
    d.wait_for_load_state("networkidle")
    d.reload()
    seen(d.get_by_role("region", name="In progress").get_by_text("Prepare print files"), "designer moved own task")
    d.goto(project_url)
    seen(d.get_by_role("heading", name="Spring campaign"), "project visible once on team")
    seen(d.get_by_role("link", name="font-specimen.png"), "project member sees project files")
    ok(d.get_by_text("Edit project details").count() == 0, "designer cannot edit project")
    shot(d, "designer-tasks")

    # --- isolation: designer's own workspace can't reach the owner's records
    create_workspace(d, f"Dor Studio {RUN}", f"dor-{RUN}")
    contact_id = client_url.rsplit("/", 1)[1]
    d.goto(f"{BASE}/en/app/dor-{RUN}/clients/{contact_id}")
    seen(d.get_by_role("heading", name="Page not found"), "other workspace's contact is 404")
    d.goto(f"{BASE}/en/app/dor-{RUN}/projects/{project_id}")
    seen(d.get_by_role("heading", name="Page not found"), "other workspace's project is 404")

    # --- overview snapshot
    page.goto(app)
    seen(page.get_by_role("link", name=re.compile("My open tasks")), "overview tasks tile")
    seen(page.get_by_role("link", name=re.compile("Profit this month.*800")), "overview month profit tile")
    shot(page, "overview")

    # --- Hebrew + Arabic render (RTL)
    page.goto(f"{BASE}/app/{SLUG}/finance")
    ok(page.locator("html").get_attribute("dir") == "rtl", "Hebrew is RTL")
    shot(page, "finance-he")
    page.goto(f"{BASE}/ar/app/{SLUG}/projects/{project_id}")
    ok(page.locator("html").get_attribute("dir") == "rtl", "Arabic is RTL")
    shot(page, "project-ar")

    ok(not errors, f"no page errors: {errors}")
    browser.close()

print(f"E2E BUSINESS OS PASSED ({checks} checks)")
