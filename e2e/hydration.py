"""Shared fix for a class of flaky E2E failures: typing into a server-rendered form before React hydrates it loses
the input (React resets controlled fields), so a later step waits for a button or value that never appears.
install(page) makes page.goto / page.reload also wait until the app marks <html data-hydrated> (HydrationMark)."""
from playwright.sync_api import Error as PwError

def _wait(page):
    if "/api/" in page.url: return
    try: page.wait_for_selector("html[data-hydrated]", state="attached", timeout=15000)
    except PwError: pass  # non-app pages (files, JSON) never hydrate

def install(page):
    goto, reload = page.goto, page.reload
    def g(*a, **k): r = goto(*a, **k); _wait(page); return r
    def rl(*a, **k): r = reload(*a, **k); _wait(page); return r
    page.goto, page.reload = g, rl
    return page

def reload_until(page, locate, timeout=20000, step=1000):
    """Instead of sleeping a fixed time after a server action and reloading once (a race on a slow runner),
    reload until what the action should produce is visible, or fail after `timeout` ms."""
    import time
    end = time.monotonic() + timeout / 1000
    while True:
        try:
            if locate().first.is_visible(): return True
        except PwError: pass
        if time.monotonic() > end: return False
        page.wait_for_timeout(step); page.reload(wait_until="networkidle")
