"""The release as it would be published, opened at Upfund's real address with every reply invented here: launch, sign-in, Demo.
Nothing leaves this machine: the browser is handed the built files, and any address not listed below is refused.
Usage: python3 -u launch.py <client/dist> [output folder]      (build first: npm run build:cloudflare:production)"""
import asyncio, base64, json, mimetypes, sys, time
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect
DIST = Path(sys.argv[1]).resolve(); OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "/tmp/browser/launch"); OUT.mkdir(parents=True, exist_ok=True)
SITE = "https://upfund.microcredit.workers.dev"; expect.set_options(timeout=15_000); n = 0
def ok(t):
    global n; n += 1; print(f"check {n} ok: {t}")
def part(v): return base64.urlsafe_b64encode(json.dumps(v).encode()).decode().rstrip("=")
async def main():
    asked, api, refused, notes = [], [], [], []
    known = {"on": True}
    async def answer(route):
        r = route.request; u = urlparse(r.url); now = int(time.time())
        if u.scheme in ("data", "blob"): return await route.continue_()
        if u.netloc == "identitytoolkit.googleapis.com":
            asked.append(u.path + "?" + u.query)
            if u.path.endswith("accounts:signInWithPassword"):
                b = r.post_data_json
                if b["password"] != "right-password": return await route.fulfill(status=400, json={"error": {"code": 400, "message": "INVALID_LOGIN_CREDENTIALS"}})
                token = f'{part({"alg": "RS256", "kid": "x"})}.{part({"sub": "u1", "user_id": "u1", "iat": now, "auth_time": now, "exp": now + 3600, "email": b["email"]})}.AAAA'
                return await route.fulfill(json={"idToken": token, "refreshToken": "r", "expiresIn": "3600", "localId": "u1", "email": b["email"]})
            if u.path.endswith("accounts:lookup"): return await route.fulfill(json={"users": [{"localId": "u1", "email": "manager@example.test", "providerUserInfo": []}]})
        if f"{u.scheme}://{u.netloc}" == SITE:
            if u.path == "/health": return await route.fulfill(json={"ok": True, "data": {"database": "up"}})
            if u.path.startswith("/api/"):
                api.append((u.path, r.headers.get("authorization", "")))
                if u.path == "/api/v1/session":
                    if not known["on"]: return await route.fulfill(status=403, json={"ok": False, "error": {"code": "USER_NOT_FOUND", "message": "No active Upfund user"}})
                    return await route.fulfill(json={"ok": True, "data": {"userId": "00000000-0000-4000-8000-000000000001", "role": "manager", "branchId": "00000000-0000-4000-8000-000000000002", "clientId": None, "permissions": []}})
                if u.path == "/api/v1/reports/collector":
                    late = [{"clientId": f"c{i}", "clientName": who, "loanId": f"l{i}", "daysOverdue": d, "overdueAmount": a, "routeCode": "R1", "oldestDueOn": "2026-12-20"} for i, (who, d, a) in enumerate([("Example One", 3, 850000), ("Example Two", 6, 420000), ("Example Three", 20, 900000)])]
                    return await route.fulfill(json={"ok": True, "data": {"filters": {}, "targetProgress": {}, "routes": [], "assignedClientSchedules": [], "overdueWatchlist": late, "paymentMethods": [], "offlineQueue": []}})
                return await route.fulfill(status=503, json={"ok": False, "error": {"code": "BACKEND_UNAVAILABLE", "message": "Not part of this check"}})
            f = DIST / u.path.lstrip("/")
            if f.is_dir(): f = f / "index.html"
            if not f.is_file(): f = DIST / "index.html"
            return await route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        if u.path == "/api/public/overdue-summary":
            cors = {"access-control-allow-origin": SITE, "access-control-allow-headers": "authorization, content-type"}
            if r.method == "OPTIONS": return await route.fulfill(status=204, headers=cors)
            notes.append(r.post_data_json); return await route.fulfill(headers=cors, json={"text": "2 loans became overdue in the last 7 days."})
        refused.append(u.netloc); await route.abort()
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True); page = None
        async def fresh(w=1440, h=900):
            nonlocal page
            ctx = await browser.new_context(viewport={"width": w, "height": h}, service_workers="block"); await ctx.route("**/*", answer); page = await ctx.new_page(); page.on("pageerror", lambda e: print("PAGEERROR", e)); return page
        try:
            pg = await fresh(); await pg.goto(SITE + "/"); await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible()
            assert pg.url.startswith(SITE + "/upfund/"), pg.url; ok("the main address opens the one staff sign-in screen")
            await expect(pg.locator(".launch")).to_be_hidden(); await pg.screenshot(path=str(OUT / "signin-desktop.png")); ok("the opening animation ends by itself")
            await pg.reload(); await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible(); assert not await pg.evaluate("document.documentElement.classList.contains('launching')"); ok("it plays once per visit")
            await expect(pg.get_by_role("button", name="Sign in with Google")).to_be_enabled()
            email, password, go = pg.get_by_label("Email"), pg.get_by_label("Password"), pg.get_by_role("button", name="Sign in", exact=True)
            await email.fill("manager@example.test"); await password.fill("wrong"); await go.click(); await expect(pg.get_by_role("alert")).to_have_text("The email or password is incorrect."); ok("a wrong password is explained")
            worker = json.loads((Path(__file__).resolve().parents[4] / "wrangler.jsonc").read_text())["vars"] if (Path(__file__).resolve().parents[4] / "wrangler.jsonc").exists() else None
            if worker: assert all(f"key={worker['FIREBASE_API_KEY']}" in a for a in asked); ok("the pages use the Worker's own Firebase project")
            await password.fill("right-password"); await go.click(); await expect(pg.get_by_role("navigation", name="Primary navigation")).to_be_visible(); assert all(t.startswith("Bearer ") for _, t in api); ok("the right password opens the redesigned workspace, and every request carries the person's own token")
            note = pg.get_by_test_id("overdue-summary"); await expect(note).to_contain_text("2 loans became overdue in the last 7 days."); await expect(note).to_contain_text("Example One"); await expect(note).not_to_contain_text("Example Three")
            assert notes and "Example" not in json.dumps(notes) and notes[0]["newAmount"] == 1270000 and notes[0]["allCount"] == 3, notes; ok("the overdue note is written from totals only: no name leaves Upfund")
            await pg.screenshot(path=str(OUT / "signed-in.png")); await pg.reload(); await expect(pg.get_by_role("navigation", name="Primary navigation")).to_be_visible(); ok("a reload keeps the person signed in")
            old = await pg.context.new_page(); await old.goto(SITE + "/"); await expect(old.get_by_text("Could not load your authorized workspace").or_(old.get_by_role("navigation").first)).to_be_visible(); assert urlparse(old.url).path == "/", old.url; ok("someone signed in can still open the original app, without a second sign-in"); await old.close()
            await pg.get_by_role("button", name="Sign out").click(); await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible(); ok("signing out returns to the sign-in screen")
            known["on"] = False; await pg.get_by_label("Email").fill("stranger@example.test"); await pg.get_by_label("Password").fill("right-password"); await pg.get_by_role("button", name="Sign in", exact=True).click(); await expect(pg.get_by_role("heading", name="No access yet")).to_be_visible(); ok("an account Upfund does not know gets no workspace"); await pg.context.close()

            pg = await fresh(390, 844); await pg.goto(SITE + "/upfund/"); demo = pg.get_by_role("link", name="Demo", exact=True); await expect(demo).to_be_visible(); await expect(pg.locator(".launch")).to_be_hidden(); await pg.screenshot(path=str(OUT / "signin-phone.png"))
            assert await pg.evaluate("document.documentElement.scrollWidth <= innerWidth"); before = len(api); await demo.click(); await expect(pg.get_by_role("heading", name="Demo workspace")).to_be_visible(); assert "/demo/" in pg.url; ok("the Demo button opens the demo, on a phone too")
            await pg.screenshot(path=str(OUT / "demo-phone.png")); await pg.get_by_test_id("enter-st-manager").click(); await expect(pg.get_by_test_id("trial-marker")).to_be_visible(); await pg.reload(); await expect(pg.get_by_test_id("trial-marker")).to_be_visible(); assert len(api) == before; ok("the demo is labelled, survives a reload and asks Upfund for nothing")
            await pg.goto(SITE + "/demo/"); await pg.goto(SITE + "/demo/#/trial"); await pg.get_by_role("link", name="Back to staff sign-in").click(); await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible(); ok("the demo leads back to the staff sign-in")
        except Exception:
            print(page.url, (await page.locator("body").aria_snapshot())[:3000]); await page.screenshot(path=str(OUT / "failed.png")); raise
        finally: await browser.close()
    print(f"{n} checks passed. Refused addresses: {sorted(set(refused))}")
asyncio.run(main())
