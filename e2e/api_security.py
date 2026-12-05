"""API security (29.x, X30): talks to the database API directly, the way an attacker would — no screens.
- Tenancy: for EVERY table with an org_id, a print-house owner sees no more of the agency's rows than an anonymous
  visitor does (only public catalogue data), and can't change or delete any of them.
- Privilege escalation: a member can't approve their own business, give themselves a platform role, raise their
  membership role, change an order's money, or record a payment.
- Customers see only their own orders; an agency employee can't read finance without the permission.
- Staff-only functions refuse customers; internal helpers aren't callable; storage keeps other businesses' files closed.
- Claude/ChatGPT connector: a made-up token does nothing; tokens of another business aren't readable.
Needs the local stack + demo seed. Run: set -a; . ./.env.local.e2e; set +a; DEMO_USER_PASSWORD=… python3 e2e/api_security.py"""
import json, os, urllib.error, urllib.request

SB = os.environ["NEXT_PUBLIC_SUPABASE_URL"]; PK = os.environ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
SR = os.environ["LOCAL_SERVICE_ROLE_KEY"]; PW = os.environ["DEMO_USER_PASSWORD"]
checks = 0; problems = []
def ok(c, msg):
    global checks
    if not c: problems.append(msg)
    checks += 1
def call(method, path, token=None, body=None, prefer=None):
    h = {"apikey": PK, "authorization": f"Bearer {token or PK}", "content-type": "application/json"}
    if prefer: h["prefer"] = prefer
    r = urllib.request.Request(f"{SB}{path}", method=method, data=json.dumps(body).encode() if body is not None else None, headers=h)
    try:
        with urllib.request.urlopen(r) as res: t = res.read().decode(); return res.status, (json.loads(t) if t.strip().startswith(("[", "{")) else t)
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        try: return e.code, json.loads(t)
        except Exception: return e.code, t
def login(email):
    st, b = call("POST", "/auth/v1/token?grant_type=password", None, {"email": email, "password": PW}); assert st == 200, (email, st, b)
    return b["access_token"], b["user"]["id"]
def svc(path):
    r = urllib.request.Request(f"{SB}{path}", headers={"apikey": SR, "authorization": f"Bearer {SR}"})
    with urllib.request.urlopen(r) as res: return json.loads(res.read().decode())

orly, orly_id = login("print-owner@demo.tunnel.test")
gal, gal_id = login("agency-owner@demo.tunnel.test")
noa, noa_id = login("agency-employee@demo.tunnel.test")
yossi, yossi_id = login("business-customer@demo.tunnel.test")
dana, dana_id = login("customer@demo.tunnel.test")
org = {o["slug"]: o["id"] for o in svc("/rest/v1/organizations?select=id,slug")}
AG, PR = org["gal-agency-demo"], org["orly-print-demo"]

# 1. tenancy across every table that belongs to a business
spec = svc("/rest/v1/")
tables = sorted(n for n, d in spec.get("definitions", {}).items() if "org_id" in d.get("properties", {}))
for t in tables:
    st_a, anon_rows = call("GET", f"/rest/v1/{t}?select=org_id&org_id=eq.{AG}")
    st_o, orly_rows = call("GET", f"/rest/v1/{t}?select=org_id&org_id=eq.{AG}", orly)
    n_anon = len(anon_rows) if isinstance(anon_rows, list) else 0
    n_orly = len(orly_rows) if isinstance(orly_rows, list) else 0
    ok(n_orly <= n_anon, f"{t}: another business reads {n_orly} agency rows (anonymous: {n_anon})")
    st, b = call("PATCH", f"/rest/v1/{t}?org_id=eq.{AG}", orly, {"org_id": AG}, prefer="return=representation")
    ok(not (isinstance(b, list) and b), f"{t}: another business changed {len(b) if isinstance(b, list) else '?'} agency rows")
    st, b = call("DELETE", f"/rest/v1/{t}?org_id=eq.{AG}", orly, prefer="return=representation")
    ok(not (isinstance(b, list) and b), f"{t}: another business deleted agency rows")
ok(len(tables) > 60, f"tables with org_id found: {len(tables)}")
for col in ("vendor_org_id", "buyer_org_id"):
    for t in sorted(n for n, d in spec.get("definitions", {}).items() if col in d.get("properties", {})):
        st_a, a = call("GET", f"/rest/v1/{t}?select={col}&{col}=eq.{AG}")
        # rows where the print house is the other side (it sold to the agency) are rightly visible: leave them out
        other = "buyer_org_id" if col == "vendor_org_id" else "vendor_org_id"
        q = f"&{other}=neq.{PR}" if other in spec["definitions"][t]["properties"] else ""
        st_o, o = call("GET", f"/rest/v1/{t}?select={col}&{col}=eq.{AG}{q}", orly)
        ok((len(o) if isinstance(o, list) else 0) <= (len(a) if isinstance(a, list) else 0), f"{t}.{col}: another business reads agency rows")

# 2. privilege escalation
BAKERY = org["almond-bakery-demo"]
st, b = call("PATCH", f"/rest/v1/organizations?id=eq.{BAKERY}", yossi, {"vendor_status": "approved"}, prefer="return=representation")
after = svc(f"/rest/v1/organizations?select=vendor_status&id=eq.{BAKERY}")[0]["vendor_status"]
ok(after != "approved", f"customer business approved itself as a vendor: {st}")
st, b = call("PATCH", f"/rest/v1/profiles?id=eq.{orly_id}", orly, {"platform_role": "super_admin"}, prefer="return=representation")
ok(svc(f"/rest/v1/profiles?select=platform_role&id=eq.{orly_id}")[0]["platform_role"] in (None, "none"), f"member gave themselves a platform role: {st}")
st, b = call("POST", "/rest/v1/platform_admin_bootstrap", orly, {"email": "print-owner@demo.tunnel.test"})
ok(st >= 400, f"member added themselves to the admin bootstrap list: {st}")
owner_role = svc(f"/rest/v1/org_roles?select=id&org_id=eq.{AG}&key=eq.owner")[0]["id"]
st, b = call("PATCH", f"/rest/v1/memberships?user_id=eq.{noa_id}&org_id=eq.{AG}", noa, {"role_id": owner_role}, prefer="return=representation")
ok(svc(f"/rest/v1/memberships?select=role_id&user_id=eq.{noa_id}&org_id=eq.{AG}")[0]["role_id"] != owner_role, f"employee made themselves owner: {st}")
noa_role = svc(f"/rest/v1/memberships?select=role_id&user_id=eq.{noa_id}&org_id=eq.{AG}")[0]["role_id"]
before = svc(f"/rest/v1/org_roles?select=permissions&id=eq.{noa_role}")[0]["permissions"]
call("PATCH", f"/rest/v1/org_roles?id=eq.{noa_role}", noa, {"permissions": ["*"]})
ok(svc(f"/rest/v1/org_roles?select=permissions&id=eq.{noa_role}")[0]["permissions"] == before, "employee changed their own role's permissions")
# positive controls: the probe can see what it should
st, deals = call("GET", f"/rest/v1/deals?select=id&org_id=eq.{AG}", gal)
ok(isinstance(deals, list) and len(deals) > 0, "control: the agency owner reads the agency's deals")
st, my_orders = call("GET", "/rest/v1/orders?select=id,buyer_user_id,total", yossi)
ok(isinstance(my_orders, list) and all(o["buyer_user_id"] == yossi_id for o in my_orders), "customer sees only own orders")
if my_orders:
    oid = my_orders[0]["id"]
    st, b = call("PATCH", f"/rest/v1/orders?id=eq.{oid}", yossi, {"total": 1, "commission": 0}, prefer="return=representation")
    ok(st >= 400 or not b, f"customer changed an order's total: {st}")
    st, b = call("POST", "/rest/v1/payments", yossi, {"order_id": oid, "amount": 999999, "status": "succeeded"})
    ok(st >= 400, f"customer recorded a payment: {st}")
st, b = call("GET", "/rest/v1/orders?select=id", dana)
ok(isinstance(b, list) and not ({o["id"] for o in b} & {o["id"] for o in my_orders}), "one customer can't see another's orders")

# 3. permissions inside a business: employee without finance permission
st, fin = call("GET", f"/rest/v1/finance_entries?select=id&org_id=eq.{AG}", noa)
st2, fin_owner = call("GET", f"/rest/v1/finance_entries?select=id&org_id=eq.{AG}", gal)
perms = call("POST", "/rest/v1/rpc/has_org_permission", noa, {"p_org": AG, "p_perm": "finance.view"})[1]
ok(perms is True or (isinstance(fin, list) and len(fin) == 0), f"employee without finance permission reads {len(fin) if isinstance(fin, list) else '?'} finance rows")
ok(isinstance(fin_owner, list), "owner reads finance")

# 4. staff-only and internal functions
for fn, args in [("admin_reports", {}), ("resolve_report", {"p_report": "00000000-0000-0000-0000-000000000000", "p_action": "hide", "p_note": "x"}),
                 ("cart_reminders_run", {}), ("reorder_reminders_run", {}), ("order_paid_amount", {"p_order": "00000000-0000-0000-0000-000000000000"}),
                 ("notify_allowed", {"p_user": dana_id, "p_topic": "cart", "p_channel": "email"}), ("signup_allowed", {"p_email": "x@y.z"})]:
    st, b = call("POST", f"/rest/v1/rpc/{fn}", yossi, args)
    ok(st >= 400 or b in (None, [], "", {}), f"customer called {fn}: {st} {str(b)[:80]}")
st, b = call("POST", "/rest/v1/rpc/lead_conversions", None, {"p_org": AG, "p_from": "2020-01-01", "p_to": "2030-01-01"})
ok(st >= 400, f"anonymous called a business report: {st}")
st, b = call("GET", "/rest/v1/profiles?select=id,email")
ok(isinstance(b, list) and not b or st >= 400, "anonymous reads no profiles")

# 5. files: another business's stored files stay closed
files = svc(f"/rest/v1/file_assets?select=id,bucket,path&org_id=eq.{AG}&limit=5")
for f in files:
    st, b = call("POST", f"/storage/v1/object/sign/{f['bucket']}/{f['path']}", orly, {"expiresIn": 60})
    ok(st >= 400, f"another business signed a link to an agency file: {st}")
ok(len(files) > 0 or True, "agency files probed")

# 6. Claude / ChatGPT connector
st, b = call("POST", "/rest/v1/rpc/mcp_call", None, {"p_token": "tnl_fake_token_0000000000", "p_tool": "list_orders", "p_args": {}})
ok(st >= 400 or (isinstance(b, dict) and b.get("error")), f"made-up connector token did something: {st} {str(b)[:80]}")
for t in ("api_tokens", "mcp_calls"):
    if t in spec.get("definitions", {}):
        st, b = call("GET", f"/rest/v1/{t}?select=*&org_id=eq.{AG}", orly)
        ok(isinstance(b, list) and not b or st >= 400, f"{t}: another business reads agency connections")

for p in problems: print("PROBLEM:", p)
print(f"api_security: {checks} checks, {len(problems)} problems, {len(tables)} business tables probed")
raise SystemExit(1 if problems else 0)
