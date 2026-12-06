"""Legal drafts: the index lists every document; each page opens, is marked as a draft, and shows the lawyer checklist where
one exists. Run: DEMO_ACCESS_KEY=<key> python3 e2e/legal.py"""
import os
from playwright.sync_api import sync_playwright, expect
import hydration

BASE = os.environ.get("BASE", "http://localhost:3000")
KEY = os.environ.get("DEMO_ACCESS_KEY", "")
checks = 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_page(); hydration.install(pg); errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    if KEY: pg.goto(f"{BASE}/api/demo/enter?key={KEY}", wait_until="networkidle")
    pg.goto(f"{BASE}/he/legal", wait_until="networkidle")
    links = pg.get_by_test_id("legal-index").locator("a")
    hrefs = [links.nth(i).get_attribute("href") for i in range(links.count())]
    assert len(hrefs) == 18, f"18 documents, got {len(hrefs)}"; checks += 1
    for h in hrefs:
        r = pg.goto(BASE + h, wait_until="networkidle")
        assert r and r.status == 200, h
        expect(pg.get_by_text("טיוטה").first).to_be_visible(); checks += 1
    pg.goto(f"{BASE}/he/legal/esign", wait_until="networkidle")
    expect(pg.get_by_test_id("legal-review")).to_contain_text("חתימה אלקטרונית פשוטה"); checks += 1
    pg.goto(f"{BASE}/en/legal/accessibility", wait_until="networkidle")
    expect(pg.get_by_text("This draft is currently in Hebrew only.")).to_be_visible(); checks += 1
    assert not errors, errors
    print(f"LEGAL E2E PASSED ({checks} checks)")
    b.close()
