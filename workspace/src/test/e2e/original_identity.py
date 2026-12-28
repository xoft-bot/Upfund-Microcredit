"""Upfund's own sign-in, checked with the Firebase Auth emulator and the real original backend code on this machine: Google, a second tab,
a used-up token, the original's 60-a-minute limit, and the original app still working beside the new one. Invented accounts only.
Usage: python3 -u original_identity.py <output folder>"""
import asyncio, re, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/browser/original-identity"); OUT.mkdir(parents=True, exist_ok=True)
BASE = "http://127.0.0.1:3100"; APP = f"{BASE}/upfund/"; expect.set_options(timeout=15_000); n = 0
def ok(t):
    global n; n += 1; print(f"check {n} ok: {t}")
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True); page = None
        async def fresh():
            nonlocal page
            ctx = await browser.new_context(viewport={"width": 1280, "height": 1000}); page = await ctx.new_page(); page.on("pageerror", lambda e: print("PAGEERROR", e)); await page.goto(APP, wait_until="domcontentloaded"); return page
        async def google(pg, email):
            async with pg.expect_popup() as info: await pg.get_by_role("button", name="Sign in with Google").click()
            pop = await info.value; await pop.get_by_text("Add new account").click(); await pop.locator("#email-input").fill(email); await pop.locator("#sign-in").click()
        async def mail(pg, who):
            await pg.get_by_label("Email").fill(f"local-{who}@example.test"); await pg.get_by_label("Password").fill("local-check-only"); await pg.get_by_role("button", name="Sign in", exact=True).click(); await expect(pg.get_by_test_id("real-role")).to_be_visible()
        try:
            pg = await fresh()
            async with pg.expect_popup() as info: await pg.get_by_role("button", name="Sign in with Google").click()
            await (await info.value).close(); await expect(pg.get_by_role("button", name="Sign in with Google")).to_be_enabled(); await expect(pg.get_by_role("alert")).to_have_count(0); ok("closing the Google window is not treated as a mistake")
            await google(pg, "local-officer@example.test"); await expect(pg.get_by_test_id("real-role")).to_have_text("officer"); await pg.screenshot(path=str(OUT / "google.png")); ok("Google sign-in opens the same Upfund account that uses that email, with its own role")
            await pg.get_by_role("button", name="Sign out").click(); await mail(pg, "officer"); ok("the same person can still use their password")
            tab = await pg.context.new_page(); await tab.goto(APP); await expect(tab.get_by_test_id("real-role")).to_be_visible(); await tab.get_by_role("button", name="Sign out").click(); await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible(); await expect(pg.get_by_test_id("real-role")).to_have_count(0); ok("signing out in one tab closes the workspace in the other"); await pg.context.close()
            pg = await fresh(); await google(pg, "someone-new@example.test"); await expect(pg.get_by_role("heading", name="No access yet")).to_be_visible(); ok("a Google account Upfund does not know gets no workspace"); await pg.context.close()

            pg = await fresh(); await mail(pg, "manager"); seen = []
            async def once(route):
                seen.append(route.request.headers.get("authorization"))
                if len(seen) == 1: return await route.fulfill(status=401, json={"ok": False, "error": {"code": "UNAUTHENTICATED"}})
                await route.continue_()
            await pg.route("**/api/v1/clients?**", once); await pg.get_by_role("navigation", name="Primary navigation").get_by_role("link", name="Clients").click(); await expect(pg.get_by_text("Nothing here yet.")).to_be_visible(); assert len(seen) == 2; ok("a used-up token is renewed once and the page carries on"); await pg.unroute("**/api/v1/clients?**")
            limited = await pg.evaluate("""async () => { await fetch('/__check/real-limit', { method: 'POST' }); let n = 0; for (let i = 0; i < 62; i++) if ((await fetch('/api/v1/session')).status === 429) n++; return n; }"""); assert limited
            await pg.get_by_role("navigation", name="Primary navigation").get_by_role("link", name="Audit trail").click(); await expect(pg.locator(".state-error").first).to_contain_text("60 requests a minute"); await expect(pg.get_by_role("button", name="Retry").first).to_be_enabled(); await pg.screenshot(path=str(OUT / "limit.png")); ok("the original's request limit is explained, with Retry")

            old = await pg.context.new_page(); await old.goto(BASE + "/"); await expect(old.get_by_role("heading").first).to_be_visible(); await old.wait_for_function("navigator.serviceWorker?.controller || navigator.serviceWorker?.ready.then(() => true)"); await old.screenshot(path=str(OUT / "original_app.png")); ok("the original app still opens at its own address")
            new = await pg.context.new_page(); await new.goto(APP + "?section=settings"); await expect(new).to_have_title(re.compile("Upfund")); await expect(new.locator(".auth-screen, .app-shell").first).to_be_visible(); assert new.url.startswith(APP); ok("its offline helper does not replace the new workspace")
        except Exception:
            print("FAILED at", page.url); print((await page.locator("body").aria_snapshot())[:3000]); await page.screenshot(path=str(OUT / "failure.png")); raise
        await browser.close(); print(f"PASS {n} checks")
asyncio.run(main())
