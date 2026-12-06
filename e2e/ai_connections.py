"""AI connections (M36) on the demo: a business creates a key, a real MCP client call works over HTTP, a sensitive
request waits for approval and runs only after a person approves, the integration shows as connected only after a
real call, and revoking ends access. Run: DEMO_ACCESS_KEY=<key> python3 e2e/ai_connections.py"""
import os
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
def seen(loc, msg, timeout=20000):
    global checks
    try: expect(loc.first).to_be_visible(timeout=timeout)
    except AssertionError:
        pg.screenshot(path=f"/tmp/e2e-fail-ai-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1
def ok(c, msg):
    global checks
    if not c: pg.screenshot(path=f"/tmp/e2e-fail-ai-{checks}.png", full_page=True); raise AssertionError(msg)
    checks += 1

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); hydration.install(pg)
    api = p.request.new_context(base_url=BASE)
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    def be(name):
        pg.goto(f"{BASE}/demo", wait_until="networkidle")
        pg.locator("#accounts").evaluate("d => d.open = true")
        pg.locator("#accounts").get_by_role("button", name=f"כניסה: {name}").click()
        pg.wait_for_url(lambda u: not u.rstrip("/").endswith("/demo"), timeout=30000); pg.wait_for_load_state("networkidle")
    def rpc(secret, method, params=None, path=False, i=1):
        url = f"/api/mcp/{secret}" if path else "/api/mcp"
        headers = {"Content-Type": "application/json"} | ({} if path else {"Authorization": f"Bearer {secret}"})
        return api.post(url, data={"jsonrpc": "2.0", "id": i, "method": method, "params": params or {}}, headers=headers)

    # public page explains it
    pg.goto(f"{BASE}/en/ai", wait_until="networkidle")
    seen(pg.get_by_role("heading", name="TUNNEL works with your AI"), "marketing page")

    be("אורלי כהן")
    S = f"{BASE}/he/app/orly-print-demo/integrations"
    pg.goto(S, wait_until="networkidle")
    ok(pg.locator('[data-integration=claude] [data-status]').get_attribute("data-status") == "not_connected", "claude not connected before any call")
    ok(pg.locator('[data-integration=payments] [data-status]').get_attribute("data-status") == "unavailable", "payments not shown as connected")
    pg.locator('[data-integration=claude]').click(); pg.wait_for_load_state("networkidle")
    f = pg.get_by_test_id("new-key")
    f.get_by_label("הרשאה").select_option("act")
    f.get_by_role("button", name="יצירת מפתח").click()
    sec = pg.get_by_test_id("new-secret").locator("[data-secret]")
    seen(sec, "secret shown once")
    secret = sec.get_attribute("data-secret"); ok(secret.startswith("tnl_") and len(secret) == 68, "secret format")
    pg.reload(wait_until="networkidle")
    ok(pg.locator(f"text={secret}").count() == 0, "secret not shown again")
    ok(pg.get_by_test_id("int-status").get_attribute("data-status") == "waiting", "waiting before first call")

    # ---------------- a real MCP client session over HTTP
    r = rpc(secret, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "e2e", "version": "1"}})
    ok(r.ok and r.json()["result"]["serverInfo"]["name"] == "tunnel", "initialize")
    tools = [t["name"] for t in rpc(secret, "tools/list").json()["result"]["tools"]]
    ok({"workspace_summary", "list_orders", "request_order_status", "create_task"} <= set(tools), "tools listed")
    s = rpc(secret, "tools/call", {"name": "workspace_summary", "arguments": {}}).json()["result"]
    ok(not s.get("isError") and s["structuredContent"]["workspace"] == "דפוס אורלי", "summary from real data")
    orders = rpc(secret, "tools/call", {"name": "list_orders", "arguments": {"status": "pending_vendor"}}, path=True).json()["result"]["structuredContent"]["items"]
    ok(len(orders) >= 1, "pending orders via path-key endpoint")
    num = orders[0]["number"]
    t = rpc(secret, "tools/call", {"name": "create_task", "arguments": {"title": "לשלוח הדמיה ללקוח " + num, "priority": "high"}}).json()["result"]
    ok(not t.get("isError") and t["structuredContent"]["created"], "task created by AI")
    q = rpc(secret, "tools/call", {"name": "request_order_status", "arguments": {"number": num, "status": "accepted", "note": "הקבצים תקינים"}}).json()["result"]
    ok(q["structuredContent"]["approval_required"], "status change needs approval")
    ok(rpc("tnl_" + "0" * 64, "tools/list").json().get("error") is not None, "wrong key refused")
    ok(rpc("nope", "tools/list").status == 401, "malformed key 401")

    # ---------------- a person approves in TUNNEL → the order moves
    pg.reload(wait_until="networkidle")
    ok(pg.get_by_test_id("int-status").get_attribute("data-status") == "connected", "connected after a real call")
    ap = pg.get_by_test_id("approvals").locator(f'[data-action^="{num}"]')
    seen(ap, "approval waiting")
    ap.get_by_role("button", name="אישור וביצוע").click()
    expect(pg.get_by_test_id("approvals").locator(f'[data-action^="{num}"]')).to_have_count(0, timeout=20000); ok(True, "")
    det = rpc(secret, "tools/call", {"name": "get_order", "arguments": {"number": num}}).json()["result"]["structuredContent"]
    ok(det["status"] == "accepted", "order accepted after human approval")
    seen(pg.get_by_test_id("calls").get_by_text("request_order_status"), "calls logged")
    pg.goto(f"{BASE}/he/app/orly-print-demo/tasks?view=team", wait_until="networkidle")
    seen(pg.get_by_text("לשלוח הדמיה ללקוח " + num), "AI task visible in Business OS")

    # ---------------- more real actions (M40)
    sm = rpc(secret, "tools/call", {"name": "search_marketplace", "arguments": {"q": "כרטיסי"}}).json()["result"]
    ok(not sm.get("isError") and len(sm["structuredContent"]["items"]) >= 1, "marketplace search")
    pr = rpc(secret, "tools/call", {"name": "create_project", "arguments": {"title": "תוכנית שיווק לרבעון", "tasks": [{"title": "קמפיין פליירים"}, {"title": "פוסטים לחגים"}]}}).json()["result"]
    ok(pr["structuredContent"]["tasks"] == 2, "project with plan tasks")
    up = rpc(secret, "tools/call", {"name": "update_product", "arguments": {"product_id": "00000000-0000-0000-0000-000000000000", "status": "draft"}}).json()["result"]
    ok(up.get("isError"), "unknown product refused")
    pg.goto(f"{BASE}/he/app/orly-print-demo/projects", wait_until="networkidle")
    seen(pg.get_by_text("תוכנית שיווק לרבעון"), "AI project visible in Business OS")

    # ---------------- revoke ends access
    pg.goto(S + "/claude", wait_until="networkidle")
    pg.get_by_test_id("keys").get_by_role("button", name="ביטול").first.click()
    seen(pg.get_by_test_id("keys").get_by_text("בוטל"), "key revoked")
    ok(rpc(secret, "tools/call", {"name": "workspace_summary", "arguments": {}}).json().get("error") is not None, "revoked key refused")

    be("מנהל/ת המערכת")
    pg.goto(f"{BASE}/he/admin/integrations", wait_until="networkidle")
    seen(pg.get_by_test_id("platform-integrations").locator("[data-integration=email]"), "platform integrations")
    ok(pg.locator("[data-integration=payments] [data-status]").get_attribute("data-status") == "not_connected", "payments honest")

    ok(not errors, f"page errors: {errors}")
    print(f"AI CONNECTIONS E2E PASSED ({checks} checks)")
    b.close()
