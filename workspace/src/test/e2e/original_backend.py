"""The real workspace driven in a browser against the REAL original backend code (its Worker router, services and migrations),
running on this machine with an embedded throwaway database and the Firebase Auth emulator. Every person and amount is invented.
Start integration/local-original first (see its README). Usage: python3 -u original_backend.py <output folder>"""
import asyncio, json, re, sys, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/browser/original-backend"); OUT.mkdir(parents=True, exist_ok=True)
BASE = "http://127.0.0.1:3100"; APP = f"{BASE}/upfund/"; PASSWORD = "local-check-only"
expect.set_options(timeout=15_000)
checks = []
def ok(text): checks.append(text); print(f"check {len(checks)} ok: {text}")
def sql(q):
    r = urllib.request.Request(f"{BASE}/__check/sql", data=q.encode(), method="POST"); return json.load(urllib.request.urlopen(r))
def fault(path, kind): urllib.request.urlopen(urllib.request.Request(f"{BASE}/__check/fault?path={path}&kind={kind}", method="POST"))
ugx = lambda n: f"UGX {int(n):,}"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        foreign, errors, replies = [], [], []
        page = None
        async def person(who=None, width=1280, dark=False):
            nonlocal page
            ctx = await browser.new_context(viewport={"width": width, "height": 1800 if width > 500 else 844})
            async def guard(route):
                u = route.request.url
                if u.startswith((BASE, "http://127.0.0.1:9099", "data:", "blob:")): return await route.continue_()
                if u.startswith(("https://fonts.googleapis.com", "https://fonts.gstatic.com")): return await route.continue_()
                foreign.append(u); await route.abort()
            await ctx.route("**/*", guard)
            if who: await ctx.add_init_script("if(location.port==='3100')sessionStorage.setItem('upfund-launched','1')")
            pg = page = await ctx.new_page()
            pg.on("pageerror", lambda e: errors.append(str(e)))
            async def keep(r):
                if "/api/v1/" in r.url:
                    try: replies.append((r.request.method, r.url.split("/api/v1/")[1], r.status, await r.json()))
                    except Exception: pass
            pg.on("response", keep)
            await pg.goto(APP, wait_until="domcontentloaded")
            if dark: await pg.evaluate("localStorage.setItem('upfund-theme','dark')"); await pg.reload()
            if who: await sign_in(pg, who)
            return pg
        async def sign_in(pg, who):
            await pg.get_by_label("Email").fill(f"local-{who}@example.test"); await pg.get_by_label("Password").fill(PASSWORD)
            await pg.get_by_role("button", name="Sign in", exact=True).click()
            await expect(pg.get_by_role("button", name="Sign out")).to_be_attached()
        async def go(pg, name):
            if pg.viewport_size["width"] < 800: await pg.get_by_role("button", name="Open navigation").click()
            await pg.get_by_role("navigation", name="Primary navigation").get_by_role("link", name=re.compile(f"^{name}")).click()
            await expect(pg.get_by_role("heading", name=name, exact=True).first).to_be_visible()
        async def fact(pg, term, value): await expect(pg.locator("dl > div").filter(has=pg.locator("dt", has_text=re.compile(f"^{term}$"))).locator("dd")).to_have_text(value)
        dialog = lambda pg: pg.get_by_role("dialog").last
        async def pick(pg, label, typed, option):
            box = dialog(pg).get_by_role("combobox", name=label); await box.click(); await box.press_sequentially(typed); await pg.get_by_role("option", name=re.compile(option)).first.click()
        try:
            # ---------------------------------------------------------------- Sign-in
            pg = await person()
            await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible()
            assert not [r for r in replies]; ok("no record is asked for before signing in")
            await pg.get_by_label("Email").fill("local-officer@example.test"); await pg.get_by_label("Password").fill("wrong-password")
            await pg.get_by_role("button", name="Sign in", exact=True).click()
            await expect(pg.get_by_role("alert")).to_have_text("The email or password is incorrect."); ok("a wrong password is explained"); await expect(pg.locator("html")).not_to_have_class(re.compile("launching")); await pg.screenshot(path=str(OUT / "01_sign_in.png"))
            await pg.get_by_label("Email").fill("local-stranger@example.test"); await pg.get_by_label("Password").fill(PASSWORD); await pg.get_by_role("button", name="Sign in", exact=True).click()
            await expect(pg.get_by_role("heading", name="No access yet")).to_be_visible(); await expect(pg.get_by_role("alert")).to_contain_text("not linked to an active Upfund account"); ok("an account Upfund does not know gets no workspace")
            await pg.get_by_role("button", name="Use another account").click()

            # ---------------------------------------------------------------- Officer: client, application
            await sign_in(pg, "officer")
            await expect(pg.get_by_test_id("real-role")).to_have_text("officer"); ok("officer signs in; the role comes from Upfund")
            for hidden in ["Approvals", "Payouts", "Assignments", "Reconciliation", "Accounting"]: await expect(pg.get_by_role("navigation", name="Primary navigation").get_by_role("link", name=hidden)).to_have_count(0)
            ok("officer does not see manager and accountant screens")
            await go(pg, "Clients")
            for n, ref in [("Nakato Example", "EX-001"), ("Okello Example", "EX-002")]:
                await pg.get_by_role("button", name="New client").click(); await dialog(pg).get_by_label("Full name").fill(n); await dialog(pg).get_by_label("Client reference").fill(ref); await dialog(pg).get_by_role("button", name="Add client").click()
                await expect(pg.get_by_text("Client added.")).to_be_visible()
            assert [r["external_ref"] for r in sql("select external_ref from clients order by external_ref")] == ["EX-001", "EX-002"]; ok("clients are saved by Upfund")
            await pg.get_by_role("searchbox", name="Search clients").fill("nakato"); await expect(pg.get_by_role("table", name="Clients").locator("tbody tr")).to_have_count(1); ok("client search is answered by Upfund")
            await pg.screenshot(path=str(OUT / "02_clients.png"))
            await pg.get_by_role("link", name="Open", exact=True).click(); await expect(pg.get_by_role("heading", name="Nakato Example")).to_be_visible()
            await pg.get_by_role("button", name="New application").click(); await pick(pg, "Loan product", "monthly", "Example monthly loan"); await dialog(pg).get_by_label("Amount").fill("900000")
            await dialog(pg).get_by_role("button", name="Save draft").click(); await pg.get_by_role("link", name="Open application").click()
            await fact(pg, "Requested", ugx(900000)); await fact(pg, "Stage", "draft"); ok("application draft shows Upfund's amount and stage")
            app_url = pg.url
            await pg.get_by_role("button", name="Add guarantor").click(); d = dialog(pg)
            for l, v in [("Full name", "Grace Example"), ("Phone", "0772000001"), ("Relationship", "Sister"), ("How consent was given", "Signed form")]: await d.get_by_label(l).fill(v)
            await d.get_by_label("They agreed").check(); await d.get_by_role("button", name="Add guarantor").click(); await expect(pg.get_by_text("Grace Example")).to_be_visible()
            await pg.get_by_role("button", name="Add collateral").click(); d = dialog(pg); await d.get_by_label("Type").fill("Motorcycle"); await d.get_by_label("Description").fill("Bajaj Boxer, invented"); await d.get_by_label("Estimated value").fill("1500000"); await d.get_by_role("button", name="Add collateral").click(); await expect(pg.get_by_text(ugx(1500000))).to_be_visible()
            ok("guarantor and collateral are saved on the draft")
            await pg.get_by_role("button", name="Submit", exact=True).click(); await dialog(pg).get_by_role("button", name="Submit", exact=True).click(); await fact(pg, "Stage", "submitted")
            await pg.get_by_role("button", name="Identity check").click(); d = dialog(pg); await d.get_by_label("What was seen").fill("Invented ID seen in person"); await d.get_by_role("button", name="Save").click(); await fact(pg, "Stage", "kyc verified")
            await pg.get_by_role("button", name="Risk assessment").click(); d = dialog(pg)
            for l, v in [("Score", "78"), ("Grade", "B"), ("Policy version", "v1"), ("Reasons", "Steady invented income")]: await d.get_by_label(l).fill(v)
            await d.get_by_role("button", name="Save").click(); await fact(pg, "Stage", "risk assessed"); ok("submit, identity and risk are three separate steps, as in Upfund")
            await pg.screenshot(path=str(OUT / "03_application.png"))
            await expect(pg.get_by_role("button", name="Decide")).to_have_count(0); ok("an officer is not offered the decision")

            # ---------------------------------------------------------------- One person's screens never reach the next
            await pg.goto(app_url); await expect(pg.get_by_role("heading", name="Nakato Example")).to_be_visible()
            await pg.get_by_role("button", name="Sign out").click(); await expect(pg.get_by_role("heading", name="Sign in to Upfund")).to_be_visible(); await expect(pg.get_by_text("Nakato Example")).to_have_count(0)
            before = len(replies); await sign_in(pg, "east-officer"); await expect(pg.get_by_role("alert").first).to_contain_text("not found"); await expect(pg.get_by_text(ugx(900000))).to_have_count(0)
            assert any(r[1].startswith("session") for r in replies[before:]); ok("another branch's officer opens the same address and gets nothing of it")
            await pg.get_by_role("button", name="Sign out").click(); await sign_in(pg, "manager"); await expect(pg.get_by_role("heading", name="Nakato Example")).to_be_visible()
            await pg.reload(); await expect(pg.get_by_role("heading", name="Nakato Example")).to_be_visible(); ok("a reload keeps the person signed in on the same record")

            # ---------------------------------------------------------------- Manager: decide, pay out
            await pg.get_by_role("button", name="Review", exact=True).click(); d = dialog(pg); await d.get_by_label("Reason").fill("Papers seen"); await d.get_by_role("button", name="Save decision").click()
            await expect(pg.get_by_role("dialog")).to_have_count(0)
            await go(pg, "Approvals"); await expect(pg.get_by_role("table", name="Applications")).to_contain_text("Nakato Example"); await pg.get_by_role("link", name="Open", exact=True).click()
            await pg.get_by_role("button", name="Decide").click(); d = dialog(pg); await d.get_by_label("Reason").fill("Within policy"); await d.get_by_role("button", name="Save decision").click()
            await expect(pg.get_by_text("Approved. The loan is ready to pay out.")).to_be_visible(); await pg.get_by_role("status").get_by_role("link", name="Open loan").click()
            loan = sql("select id, principal_amount, status from loans")[0]; assert loan["id"] in pg.url; ok("approval makes Upfund's own loan and links to it")
            fault("disburse", "after"); await pg.get_by_role("button", name="Pay out").click(); await dialog(pg).get_by_role("button", name="Pay out").click()
            await expect(dialog(pg).get_by_role("alert")).to_contain_text("interrupted"); await dialog(pg).get_by_role("button", name="Send again").click()
            await expect(pg.get_by_text("It was not paid twice.")).to_be_visible(); assert sql("select count(*)::int n from loan_disbursements")[0]["n"] == 1; ok("a payout whose reply was lost is sent again and paid once")
            sched = await api(pg, f"loans/{loan['id']}/schedule"); rows = pg.get_by_role("table", name="Instalments").locator("tbody tr"); await expect(rows).to_have_count(3)
            for i, s in enumerate(sched["installments"]):
                for v in (s["principalDue"], s["interestDue"], s["remainingAmount"]): await expect(rows.nth(i)).to_contain_text(ugx(v))
            ok(f"all 3 instalments show Upfund's figures ({', '.join(ugx(s['remainingAmount']) for s in sched['installments'])})")
            await pg.screenshot(path=str(OUT / "04_loan_paid_out.png"))

            # ---------------------------------------------------------------- Assign, collect
            await go(pg, "Assignments"); await pg.get_by_role("row", name=re.compile("Nakato")).get_by_role("button", name="Assign").click(); await pick(pg, "Officer or collector", "coll", "Collins Example"); await dialog(pg).get_by_label("Route").fill("KLA-1"); await dialog(pg).get_by_role("button", name="Assign").click()
            await expect(pg.get_by_role("table", name="Assigned", exact=True)).to_contain_text("Collins Example"); ok("a client is assigned to a collector")
            await pg.screenshot(path=str(OUT / "05_assignments.png"))
            col = await person("collector"); await expect(col.get_by_role("table", name="Your clients")).to_contain_text("Nakato Example"); ok("the collector sees only the assigned client")
            await col.get_by_role("button", name="Record payment").first.click(); d = dialog(col); await d.get_by_label("Amount received").fill("345000"); fault("payments", "after"); await d.get_by_role("button", name="Record payment").click()
            await expect(d.get_by_role("alert")).to_contain_text("interrupted"); await expect(d.get_by_label("Amount received")).to_be_disabled(); await d.get_by_role("button", name="Send again").click()
            await expect(col.get_by_text("It was not recorded twice.")).to_be_visible(); assert sql("select count(*)::int n from payments")[0]["n"] == 1; ok("a payment whose reply was lost is sent again and saved once")
            pay = [r for r in replies if r[0] == "POST" and r[1] == "payments" and r[2] == 200][-1][3]["data"]
            for t, k in [("To principal", "principalAmount"), ("To interest", "interestAmount"), ("Principal left", "outstandingPrincipal")]: await fact(col, t, ugx(pay[k]))
            ok(f"the receipt shows Upfund's own split: {ugx(pay['principalAmount'])} principal, {ugx(pay['interestAmount'])} interest"); await col.screenshot(path=str(OUT / "06_receipt.png")); await col.context.close(); page = pg

            # ---------------------------------------------------------------- Reverse
            await go(pg, "Payments"); await expect(pg.get_by_role("table", name="Payments")).to_contain_text(ugx(345000)); await pg.screenshot(path=str(OUT / "07_payments.png"))
            await pg.get_by_role("button", name="Receipt").first.click(); await expect(pg.get_by_test_id("receipt")).to_contain_text(ugx(345000)); await dialog(pg).get_by_role("button", name="Close", exact=True).click()
            await pg.get_by_role("button", name="Reverse").click(); d = dialog(pg); await d.get_by_label("Reason").fill("Wrong client"); fault("reverse", "before"); await d.get_by_role("button", name="Reverse", exact=True).click(); await expect(d.get_by_role("alert")).to_be_visible(); await d.get_by_role("button", name="Send again").click()
            await expect(pg.get_by_text("Payment reversed.")).to_be_visible(); row = pg.get_by_role("table", name="Payments").locator("tbody tr").first; await expect(row).to_contain_text("reversed"); await expect(row.get_by_role("button", name="Reverse")).to_have_count(0)
            assert int(sql("select outstanding_principal v from loans")[0]["v"]) == 900000; ok("a reversal that failed on the way is sent again; the principal is back to UGX 900,000")

            # ---------------------------------------------------------------- Partial, then full repayment
            async def repay(amount):
                await pg.goto(f"{APP}?section=loans&id={loan['id']}"); await pg.get_by_role("button", name="Record payment").click(); await dialog(pg).get_by_label("Amount received").fill(str(amount)); await dialog(pg).get_by_role("button", name="Record payment").click()
                await expect(pg.get_by_test_id("receipt")).to_be_visible(); await dialog(pg).get_by_role("button", name="Close", exact=True).click()
            await repay(200000); left = int(sql("select outstanding_principal v from loans")[0]["v"]); await expect(pg.get_by_test_id("principal-left")).to_contain_text(ugx(left)); ok(f"after a part payment the loan shows Upfund's {ugx(left)} left")
            await pg.screenshot(path=str(OUT / "08_part_paid.png"))
            # ---------------------------------------------------------------- Schedule change: another manager must review
            await pg.get_by_role("button", name="Change schedule").click(); d = dialog(pg); await expect(d.get_by_label("Due").nth(2)).to_be_visible()
            await d.get_by_label("Due").nth(2).fill("2027-06-30"); await d.get_by_label("Reason").fill("Invented harvest delay"); await d.get_by_label("Principal").nth(0).fill("1"); await d.get_by_role("button", name="Send for review").click(); await expect(d.get_by_role("alert").last).to_contain_text("must add up to exactly"); ok("a schedule that does not add up is refused by Upfund and explained")
            await d.get_by_label("Principal").nth(0).fill("100000"); await d.get_by_role("button", name="Send for review").click(); await expect(pg.get_by_role("dialog")).to_have_count(0); await expect(pg.get_by_text("Invented harvest delay")).to_be_visible(); await expect(pg.get_by_role("button", name="Review", exact=True)).to_have_count(0); ok("the person who proposed a change is not offered its review")
            two = await person("manager-two"); await two.goto(f"{APP}?section=loans&id={loan['id']}"); await two.get_by_role("button", name="Review", exact=True).click(); await dialog(two).get_by_label("Reason").fill("Agreed"); await dialog(two).get_by_role("button", name="Save decision").click(); await expect(two.get_by_role("table", name="Instalments")).to_contain_text("30 Jun 2027"); ok("a second manager approves it and the new date appears"); await two.context.close(); page = pg

            # ---------------------------------------------------------------- Batches
            async def batch(submitted):
                await go(pg, "Reconciliation"); await pg.get_by_role("button", name="New batch").click(); d = dialog(pg); await d.get_by_role("checkbox").first.check(); await d.get_by_label("Expected").fill("200000"); await d.get_by_label("Handed in").fill(str(submitted)); await d.get_by_label("Allocation policy").fill("example-policy"); return d
            d = await batch(190000); await pg.screenshot(path=str(OUT / "09_new_batch.png")); await d.get_by_role("button", name="Submit batch").click(); await expect(pg.get_by_text("Batch sent for review")).to_be_visible(); await expect(pg.get_by_text("Someone else must review this")).to_be_visible(); ok("a batch that is short waits for a different manager")
            two = await person("manager-two"); await go(two, "Reconciliation"); await expect(two.get_by_role("table", name="To review")).to_contain_text("10,000"); await two.get_by_role("button", name="Review", exact=True).click(); d = dialog(two); await d.get_by_label("Reason").fill("Counted again"); await d.get_by_label("Allocation policy").fill("example-policy"); await two.screenshot(path=str(OUT / "10_review_batch.png")); await d.get_by_role("button", name="Save decision").click(); await expect(two.get_by_text("Batch approved.")).to_be_visible(); assert sql("select status from reconciliations")[0]["status"] == "approved"; ok("a second manager approves the batch"); await two.context.close(); page = pg
            d = await batch(200000); await d.get_by_role("button", name="Submit batch").click(); await expect(d.get_by_role("alert")).to_contain_text("refused this without giving a reason"); await d.get_by_role("button", name="Cancel").click(); ok("a payment already in a batch cannot be batched again")
            await go(pg, "Payments"); await pg.get_by_role("row", name=re.compile("200,000")).get_by_role("button", name="Reverse").click(); await dialog(pg).get_by_label("Reason").fill("Test"); await dialog(pg).get_by_role("button", name="Reverse", exact=True).click(); await expect(dialog(pg).get_by_role("alert")).to_contain_text("already in a reconciled batch"); await dialog(pg).get_by_role("button", name="Cancel").click(); ok("a reconciled payment cannot be reversed, and the reason is given")

            # Each payment clears the oldest instalment's principal, then its interest, so it takes a second one to finish the principal.
            await repay(left); rest = int(sql("select outstanding_principal v from loans")[0]["v"]); assert rest > 0; await repay(rest); state = sql("select status, outstanding_principal v from loans")[0]; interest = int(sql("select coalesce(sum(interest_due-interest_paid),0)::int v from repayment_schedules where status<>'restructured'")[0]["v"])
            await expect(pg.get_by_test_id("principal-left")).to_contain_text(ugx(state["v"])); await expect(pg.get_by_text(state["status"], exact=True).first).to_be_visible(); assert int(state["v"]) == 0
            ok(f"full principal repaid: Upfund says {state['status']}, with {ugx(interest)} interest unpaid (its own rule, shown as is)"); await pg.screenshot(path=str(OUT / "11_repaid.png"))

            # ---------------------------------------------------------------- Reports and accounting agree with the replies
            await go(pg, "Overview"); r = await api(pg, "reports/manager"); await expect(pg.get_by_test_id("portfolio-principal")).to_have_text(ugx(r["summary"]["portfolioOutstanding"])); await pg.screenshot(path=str(OUT / "12_overview.png"))
            await go(pg, "Reports"); await expect(pg.get_by_test_id("report-principal")).to_contain_text(ugx(r["summary"]["portfolioOutstanding"])); await fact(pg, "Posted", ugx(r["allocations"]["postedAmount"])); await fact(pg, "Interest", ugx(r["allocations"]["realizedInterest"])); ok("the overview and report equal Upfund's report"); await pg.screenshot(path=str(OUT / "13_report.png"))
            acc = await person("accountant"); await go(acc, "Reports"); r = await api(acc, "reports/accountant"); t = acc.get_by_role("table", name="Trial balance"); await expect(t.locator("tbody tr")).to_have_count(len(r["trialBalance"]))
            for l in r["trialBalance"]: await expect(t.get_by_role("row", name=re.compile(re.escape(l["accountCode"].replace(".", " ")) + "|" + re.escape(l["accountCode"])))).to_contain_text(f"{abs(int(l['netBalance'])):,}")
            assert sum(int(l["debitTotal"]) for l in r["trialBalance"]) == sum(int(l["creditTotal"]) for l in r["trialBalance"]); ok(f"trial balance: {len(r['trialBalance'])} accounts, all as sent, debits equal credits"); await expect(acc.locator("html")).not_to_have_class(re.compile("launching")); await acc.screenshot(path=str(OUT / "14_ledger.png"))
            await go(acc, "Accounting"); await expect(acc.get_by_text("These statements are not complete")).to_be_visible(); ok("Upfund's warning about unclassified accounts is shown"); await acc.screenshot(path=str(OUT / "15_accounting.png"))
            await acc.context.close()

            # ---------------------------------------------------------------- Administrator
            adm = await person("head-office"); await go(adm, "Clients"); await adm.get_by_role("button", name="New client").click(); await dialog(adm).get_by_label("Full name").fill("East Example"); await dialog(adm).get_by_label("Client reference").fill("EX-E1"); await dialog(adm).get_by_role("button", name="Add client").click(); await expect(dialog(adm).get_by_role("alert")).to_have_text("Choose a branch in the menu first."); await dialog(adm).get_by_role("button", name="Cancel").click()
            await adm.get_by_label("Branch", exact=True).select_option(label="Example East"); await expect(adm.get_by_text("Nothing here yet.")).to_be_visible(); await adm.get_by_role("button", name="New client").click(); await dialog(adm).get_by_label("Full name").fill("East Example"); await dialog(adm).get_by_label("Client reference").fill("EX-E1"); await dialog(adm).get_by_role("button", name="Add client").click(); await expect(adm.get_by_role("table", name="Clients")).to_contain_text("East Example"); ok("head office must choose a branch, and lists follow it")
            await go(adm, "Loan products"); await adm.get_by_role("row", name=re.compile("Example fortnightly")).get_by_role("button", name="Edit terms").click(); await dialog(adm).get_by_label("Grace days").fill("5"); await dialog(adm).get_by_role("button", name="Save").click(); await expect(adm.get_by_role("row", name=re.compile("Example fortnightly"))).to_contain_text("5"); ok("product terms are saved by Upfund"); await adm.screenshot(path=str(OUT / "16_products.png"))
            await adm.goto(f"{APP}?section=accounting&tab=accounts"); await adm.get_by_role("row", name=re.compile("Loan receivable")).get_by_role("button", name="Edit").click(); await dialog(adm).get_by_label("Category").select_option("asset"); await dialog(adm).get_by_role("button", name="Save").click(); await expect(adm.get_by_role("row", name=re.compile("Loan receivable"))).to_contain_text("Asset"); ok("an account is classified")
            await adm.get_by_role("tab", name="Periods").click(); await adm.get_by_role("button", name="New period").click(); await dialog(adm).get_by_label("Period name").fill("Invented 2025"); await dialog(adm).get_by_label("From").fill("2025-01-01"); await dialog(adm).get_by_label("To", exact=True).fill("2025-12-31"); await dialog(adm).get_by_role("button", name="New period").click(); await expect(adm.get_by_text("Invented 2025")).to_be_visible(); await adm.get_by_role("button", name="Close period").click(); await dialog(adm).get_by_label("Reason").fill("Finished"); await dialog(adm).get_by_role("button", name="Close period").click(); await expect(adm.get_by_role("row", name=re.compile("Invented 2025"))).to_contain_text("closed"); ok("an accounting period is opened and closed")
            await go(adm, "Settings"); await adm.get_by_role("button", name="Edit PAR windows").click(); await dialog(adm).get_by_label("First window").fill("29"); await dialog(adm).get_by_role("button", name="Save").click(); await expect(adm.get_by_text("29, 60 and 90")).to_be_visible(); ok("PAR windows are saved")
            await adm.goto(f"{APP}?section=clients"); await adm.get_by_label("Branch", exact=True).select_option(label="Example East"); await adm.get_by_role("button", name="Import clients").click(); bad = "externalRef,displayName\nEX-E1,Again\nEX-E2,\"Two, Example\"\n"; await dialog(adm).get_by_label("Client file").set_input_files({"name": "c.csv", "mimeType": "text/csv", "buffer": bad.encode()}); await expect(dialog(adm).get_by_text("Fix these rows")).to_be_visible(); await dialog(adm).get_by_label("Client file").set_input_files({"name": "c.csv", "mimeType": "text/csv", "buffer": bad.replace("EX-E1,Again\n", "").encode()}); await expect(dialog(adm).get_by_text("1 of 1 clients are ready")).to_be_visible(); await dialog(adm).get_by_role("button", name="Import", exact=True).click(); await expect(adm.get_by_text("1 clients imported.")).to_be_visible(); await expect(adm.get_by_role("table", name="Clients")).to_contain_text("Two, Example"); ok("a client file is checked, corrected and imported")
            await go(adm, "Audit trail"); await expect(adm.get_by_role("table", name="Audit trail").locator("tbody tr").first).to_be_visible(); await adm.screenshot(path=str(OUT / "17_audit.png")); ok("the audit trail is Upfund's"); await adm.context.close()

            # ---------------------------------------------------------------- Session end, notices, role screens, phone and dark
            page = pg; await pg.goto(APP); await expect(pg.get_by_test_id("portfolio-principal")).to_be_visible()
            revoke("local-manager"); await pg.get_by_role("button", name="Sign out").wait_for(state="attached"); await pg.get_by_role("navigation", name="Primary navigation").get_by_role("link", name=re.compile("^Clients")).click()
            await expect(pg.get_by_text("Your session ended. Sign in again.")).to_be_visible(); await expect(pg.get_by_text("Nakato Example")).to_have_count(0); ok("a withdrawn session closes the workspace and clears it"); await pg.context.close()
            off = await person("officer"); await off.goto(f"{APP}?section=kyc"); await off.get_by_role("row", name=re.compile("Okello")).get_by_role("button", name="Send evidence").click(); await expect(dialog(off).get_by_label("Outcome").locator("option")).to_have_count(1); await dialog(off).get_by_label("What was seen").fill("Invented ID copy"); await dialog(off).get_by_role("button", name="Save").click(); await expect(off.get_by_role("dialog")).to_have_count(0); await off.context.close()
            mgr = await person("manager"); await expect(mgr.get_by_role("link", name="Notifications, 1 unread")).to_be_visible(); await mgr.get_by_role("link", name="Notifications, 1 unread").click(); await mgr.screenshot(path=str(OUT / "18_notifications.png")); await mgr.get_by_role("link", name="Open", exact=True).click(); await expect(mgr.get_by_role("heading", name="Identity checks").first).to_be_visible(); await expect(mgr.get_by_role("link", name="Notifications", exact=True)).to_be_visible(); ok("an officer's evidence notifies a manager, and the notice opens the right screen")
            await mgr.get_by_role("link", name="Search everything").click(); await mgr.get_by_role("searchbox", name="Search everything").fill("nakato"); await expect(mgr.get_by_role("heading", name="Loans", exact=True)).to_be_visible(); await mgr.screenshot(path=str(OUT / "19_search.png")); ok("search finds the client, loan and application"); await mgr.context.close()
            mk = await person("marketing"); await expect(mk.get_by_test_id("portfolio-principal")).to_be_visible(); await expect(mk.get_by_role("navigation", name="Primary navigation").get_by_role("link")).to_have_count(3); ok("marketing keeps its totals-only view"); await mk.context.close()
            for dark in (False, True):
                ph = await person("manager-two", 390, dark)
                for s in ["overview", "clients", "applications", "approvals", "payouts", "loans", f"loans&id={loan['id']}", "collections", "payments", "assignments", "reconciliation", "reports", "accounting", "audit", "kyc", "products", "notifications", "settings", "search&q=nakato"]:
                    await ph.goto(f"{APP}?section={s}"); await expect(ph.locator("main .panel, main .state-panel").first).to_be_visible(); await expect(ph.get_by_role("status", name="Loading")).to_have_count(0); await expect(ph.locator(".state-error")).to_have_count(0)
                    assert await ph.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{s} is wider than the phone"
                    name = s.split("&")[0] + ("_record" if "&id" in s else ""); await ph.screenshot(path=str(OUT / f"phone_{'dark' if dark else 'light'}_{name}.png"))
                ok(f"19 screens fit a phone in {'dark' if dark else 'light'} mode, none failing to load"); await ph.context.close()
            dk = await person("manager-two", 1280, True)
            for s in ["overview", f"loans&id={loan['id']}", "reports"]: await dk.goto(f"{APP}?section={s}"); await expect(dk.locator("main .panel").first).to_be_visible(); await expect(dk.get_by_role("status", name="Loading")).to_have_count(0); await dk.screenshot(path=str(OUT / f"dark_{s.split('&')[0]}.png"))
            await dk.context.close()

            # ---------------------------------------------------------------- What is left: a refusal, a default and write-off, a collector's day
            m = await person("manager"); await go(m, "Clients"); okello = sql("select id, branch_id from clients where external_ref='EX-002'")[0]; product = sql("select id from loan_products where name='Example monthly loan'")[0]["id"]; made = []
            for turn in range(2):
                a = await api(m, "loan-applications", {"clientId": okello["id"], "branchId": okello["branch_id"], "productId": product, "requestedAmount": 300000}); base = f"loan-applications/{a['id']}"; made.append(a["id"])
                await api(m, base + "/submit", {})
                if turn:
                    await m.goto(f"{APP}?section=applications&id={a['id']}"); await expect(m.get_by_text("already verified before this application")).to_be_visible(); await m.get_by_role("button", name="Send fresh evidence").click(); await dialog(m).get_by_label("What was seen").fill("Seen again, invented"); await dialog(m).get_by_role("button", name="Save").click(); await expect(m.get_by_role("button", name="Identity check")).to_be_visible(); ok("a returning client gets past Upfund's one-time identity record by sending fresh evidence")
                await api(m, base + "/kyc", {"status": "verified", "verificationMethod": "in-person", "evidenceNotes": "Invented ID"}); await api(m, base + "/risk", {"score": 70, "riskGrade": "B", "status": "approved", "policyVersion": "v1", "rationale": "Invented"})
            await m.goto(f"{APP}?section=applications&id={made[0]}"); await expect(m.get_by_text("someone else must decide it")).to_be_visible(); await expect(m.get_by_role("button", name="Decide")).to_have_count(0); ok("the person who started an application cannot decide it"); await m.context.close(); m = await person("manager-two")
            for app_id, choice, stage in [(made[0], "reject", "rejected"), (made[1], "approve", "approved")]:
                await m.goto(f"{APP}?section=applications&id={app_id}"); await m.get_by_role("button", name="Decide").click(); await dialog(m).get_by_label("Decision").select_option(choice); await dialog(m).get_by_label("Reason").fill("Invented reason"); await dialog(m).get_by_role("button", name="Save decision").click(); await fact(m, "Stage", stage)
            assert sql(f"select count(*)::int n from loans where application_id='{made[0]}'")[0]["n"] == 0; ok("a refused application makes no loan")
            second = sql(f"select id from loans where application_id='{made[1]}'")[0]["id"]; await m.goto(f"{APP}?section=loans&id={second}"); await m.get_by_role("button", name="Pay out").click(); await dialog(m).get_by_role("button", name="Pay out").click(); await expect(m.get_by_role("dialog")).to_have_count(0)
            await go(m, "Assignments"); await m.get_by_role("row", name=re.compile("Okello")).get_by_role("button", name="Assign").click(); await pick(m, "Officer or collector", "coll", "Collins Example"); await dialog(m).get_by_label("Route").fill("KLA-2"); await dialog(m).get_by_role("button", name="Assign").click()
            line = m.get_by_role("table", name="Assigned", exact=True).get_by_role("row", name=re.compile("Okello")); await line.get_by_role("button", name="Edit route").click(); await dialog(m).get_by_label("Route").fill("KLA-9"); await dialog(m).get_by_role("button", name="Save").click(); await expect(line).to_contain_text("KLA-9"); ok("a route is changed")
            co = await person("collector"); await go(co, "Reports"); r = await api(co, "reports/collector"); await expect(co.get_by_text(ugx(r["targetProgress"]["targetAmount"]), exact=True).first).to_be_visible(); await co.screenshot(path=str(OUT / "20_field_report.png")); ok("the collector's report equals Upfund's own"); await co.context.close(); page = m
            await line.get_by_role("button", name="End", exact=True).click(); await dialog(m).get_by_role("button", name="End assignment").click(); await expect(m.get_by_role("dialog")).to_have_count(0); await expect(line.get_by_role("cell").nth(4)).to_have_text(re.compile(r"\d{4}")); assert sql("select effective_to is not null v from collector_assignments a join clients c on c.id=a.client_id where c.external_ref='EX-002'")[0]["v"]; ok("an assignment is given its last day, and Upfund keeps its history")
            entries = sql("select count(*)::int n from ledger_entries")[0]["n"]; await m.goto(f"{APP}?section=loans&id={second}")
            for to in ["active", "overdue", "defaulted", "written_off"]:
                await m.get_by_role("button", name="Change status").click(); await dialog(m).get_by_label("New status").select_option(to); await dialog(m).get_by_label("Reason").fill("Invented reason"); account = dialog(m).get_by_label("Approved loss or allowance account code"); await expect(account).to_have_count(1 if to == "written_off" else 0)
                if to == "written_off": left = sql(f"select outstanding_principal::int n from loans where id='{second}'")[0]["n"]; await account.fill("credit.loss.writeoff")
                await dialog(m).get_by_role("button", name="Change status").click(); await expect(m.get_by_role("dialog")).to_have_count(0); assert sql(f"select status from loans where id='{second}'")[0]["status"] == to
            posted = sql("select * from ledger_entries order by created_at desc limit 2"); assert sql("select count(*)::int n from ledger_entries")[0]["n"] == entries + 2 and [int(r["amount"]) for r in posted] == [left, left], posted; ok("a loan is moved step by step to written off, and the principal left is posted once, debit and credit")
            await m.goto(f"{APP}?section=notifications"); await m.get_by_role("button", name="Mark all read").click(); await expect(m.get_by_role("button", name="Mark all read")).to_have_count(0); ok("all notices are marked read"); await m.context.close()
            o = await person("officer"); await go(o, "Collections"); await expect(o.get_by_text("No clients are assigned to you.")).to_be_visible(); ok("an officer's own round comes from Upfund's assigned loans"); await o.context.close()
            ad = await person("admin"); await ad.goto(f"{APP}?section=accounting&tab=accounts"); await ad.get_by_role("button", name="New account").click(); d = dialog(ad); await d.get_by_label("Account code").fill("example.rent"); await d.get_by_label("Account name").fill("Example rent"); await d.get_by_label("Category").select_option("expense"); await d.get_by_role("button", name="New account").click(); await expect(ad.get_by_role("row", name=re.compile("Example rent"))).to_be_visible(); ok("an account is added to the chart"); await ad.context.close()
            assert not foreign, foreign[:3]; ok("the browser contacted nothing but this machine (and the font service)")
            assert not errors, errors[:3]; ok("no page errors")
        except Exception:
            print("FAILED at", page.url); print(await page.locator("body").aria_snapshot()); print("LAST REPLIES", json.dumps(replies[-4:])[:1500]); await page.screenshot(path=str(OUT / "failure.png")); raise
        await browser.close(); print(f"PASS {len(checks)} checks")
async def api(pg, path, body=None):
    """The reply the original gives this same signed-in person, asked for separately from the screen."""
    return await pg.evaluate("""async ([path, body]) => { const db = await new Promise((r) => { const o = indexedDB.open('firebaseLocalStorageDb'); o.onsuccess = () => r(o.result); });
      const all = await new Promise((r) => { const q = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); q.onsuccess = () => r(q.result); });
      const t = all[0].value.stsTokenManager.accessToken; const r = await fetch('/api/v1/' + path, body ? { method: 'POST', body: JSON.stringify(body), headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' } } : { headers: { authorization: 'Bearer ' + t } }); const j = await r.json(); if (!j.ok) throw new Error(path + ' ' + JSON.stringify(j)); return j.data; }""", [path, body])
def revoke(uid):
    r = urllib.request.Request("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-upfund/accounts:update", data=json.dumps({"localId": uid, "validSince": str(int(__import__("time").time()) + 1)}).encode(), headers={"Authorization": "Bearer owner", "Content-Type": "application/json"}); urllib.request.urlopen(r)
asyncio.run(main())
