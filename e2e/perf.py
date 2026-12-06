"""Performance (31.17): loads key pages as a phone with a 4× slower CPU and an empty cache and
checks budgets: server response, Largest Contentful Paint, layout shift and the JavaScript sent.
Run: DEMO_ACCESS_KEY=<key> python3 e2e/perf.py   (numbers are printed; exits non-zero over budget)"""
import gzip, os, sys
from playwright.sync_api import sync_playwright
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
PAGES = ["/", "/search?q=כרטיס", "/c/print", "/v/orly-print-demo", "/v/orly-print-demo/flyers", "/help", "/work"]
BUDGET = {"ttfb": 800, "lcp": 2500, "cls": 0.1, "js_kb": 350}  # JS = gzip size of the page's own script tags
over = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    INIT = """window.__lcp=0; window.__cls=0;
      new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });"""
    def fresh():  # a new phone profile per page: empty cache, slower CPU
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); hydration.install(pg)
        if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
        ctx.new_cdp_session(pg).send("Emulation.setCPUThrottlingRate", {"rate": 4})
        pg.add_init_script(INIT)
        return ctx, pg
    print(f"{'page':34} {'ttfb':>6} {'lcp':>6} {'cls':>6} {'js kB':>7}")
    for path in PAGES:
        ctx, pg = fresh()
        pg.goto(f"{BASE}{path}", wait_until="networkidle"); pg.wait_for_timeout(800)
        m = pg.evaluate("() => { const n = performance.getEntriesByType('navigation')[0]; return { ttfb: n.responseStart - n.requestStart, lcp: window.__lcp, cls: window.__cls, srcs: [...document.scripts].map(s => s.src).filter(Boolean) }; }")
        kb = sum(len(gzip.compress(ctx.request.get(u).body(), 6)) for u in m["srcs"]) / 1024
        print(f"{path:34} {m['ttfb']:6.0f} {m['lcp']:6.0f} {m['cls']:6.3f} {kb:7.0f}")
        for k, v in [("ttfb", m["ttfb"]), ("lcp", m["lcp"]), ("cls", m["cls"]), ("js_kb", kb)]:
            if v > BUDGET[k]: over.append(f"{path} {k} {v:.2f} > {BUDGET[k]}")
        ctx.close()
    b.close()
for o in over: print("OVER BUDGET:", o)
print(f"PERF: {len(PAGES)} pages, {len(over)} over budget")
sys.exit(1 if over else 0)
