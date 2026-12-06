"""Accessibility (31.16): axe-core on the main public pages, a customer's pages and a business's pages, in Hebrew,
Arabic and English. Fails on any serious or critical violation (WCAG 2.1 A/AA rules).
Run: DEMO_ACCESS_KEY=<key> python3 e2e/a11y.py   (PAGES=/,/help to limit)"""
import json, os, pathlib, sys
from playwright.sync_api import sync_playwright
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
AXE = pathlib.Path(__file__).resolve().parents[1].joinpath("node_modules/axe-core/axe.min.js").read_text()
PUBLIC = ["/", "/search?q=כרטיס", "/c/print", "/v/orly-print-demo", "/help", "/login", "/sell", "/legal", "/work"]
CUSTOMER = ["/account", "/orders", "/cart", "/messages", "/account/security"]
AGENCY = ["/app/gal-agency-demo/projects", "/app/gal-agency-demo/team-chat", "/app/gal-agency-demo/clients/forms", "/app/gal-agency-demo/social", "/app/gal-agency-demo/brand", "/app/gal-agency-demo/approvals", "/app/gal-agency-demo/automations", "/app/gal-agency-demo/rights"]
ADMIN = ["/admin", "/admin/reports", "/admin/content", "/admin/support"]
BUSINESS = ["/app/orly-print-demo", "/app/orly-print-demo/catalog", "/app/orly-print-demo/orders", "/app/orly-print-demo/clients", "/app/orly-print-demo/finance"]
only = [p for p in os.environ.get("PAGES", "").split(",") if p]
found = []; pages = 0

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page(); hydration.install(pg)
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000)
    def audit(paths):
        global pages
        for path in paths:
            if only and path not in only: continue
            for loc in ["", "/ar", "/en"]:
                pg.goto(f"{BASE}{loc}{path}", wait_until="networkidle"); pages += 1
                pg.add_script_tag(content=AXE)
                r = pg.evaluate("""async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } }))
                  .violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
                  .map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => n.target.join(' ') + ' :: ' + n.failureSummary.split('\\n')[1]) }))""")
                for v in r: found.append({"page": f"{loc}{path}", **v})
    audit(PUBLIC)
    if KEY:
        be("יוסי מזרחי"); audit(CUSTOMER)
        be("אורלי כהן"); audit(BUSINESS)
        be("גל ברק"); audit(AGENCY)
        be("מנהל/ת המערכת"); audit(ADMIN)
    b.close()

for f in found:
    print(f"[{f['impact']}] {f['page']}: {f['id']} — {f['help']}")
    for n in f["nodes"]: print("     ", n)
print(f"A11Y: {len(found)} serious/critical findings across {pages} page views")
sys.exit(1 if found else 0)
