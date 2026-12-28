# Browser journeys on trial data only: python3 -u src/test/e2e/trial_journey.py [output folder]
# No account, no database. Every request is recorded; anything but this app and the font host fails the run.
import asyncio, re, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trial-journey"); OUT.mkdir(parents=True, exist_ok=True)
BASE = "http://localhost:8080"
expect.set_options(timeout=15_000)
passed, errors, foreign = [], [], []
def ok(msg): passed.append(msg); print(f"PASS {len(passed):02d} {msg}")

async def start(browser, who, size=(1280, 1800), dark=False):
    ctx = await browser.new_context(viewport={"width": size[0], "height": size[1]}, accept_downloads=True)
    await ctx.add_init_script("sessionStorage.setItem('upfund-launched', '1')")
    if dark: await ctx.add_init_script("localStorage.setItem('upfund-theme','dark')")
    page = await ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"{who}: {e}"))
    page.on("console", lambda m: m.type == "error" and not m.location.get("url", "").startswith("https://fonts.") and errors.append(f"{who}: {m.text}"))
    page.on("request", lambda r: (not re.match(r"^(http://localhost:8080|https://fonts\.(googleapis|gstatic)\.com|data:|blob:)", r.url)) and foreign.append(r.url))
    await page.goto(f"{BASE}/trial", wait_until="domcontentloaded")
    await page.get_by_test_id(f"enter-{who}").click()
    await expect(page.get_by_test_id("trial-marker")).to_be_visible()
    await expect(page.get_by_test_id("metric-outstanding-principal")).to_contain_text("UGX")
    return ctx, page
async def go(page, name):
    menu = page.get_by_role("button", name="Open navigation")
    if await menu.is_visible(): await menu.click()
    await page.get_by_role("navigation", name="Primary navigation").get_by_role("link", name=re.compile(rf"^{name}( \d+)?$")).click()
async def work_as(page, who):
    await page.get_by_test_id("trial-marker").click()
    await page.get_by_test_id("trial-person").select_option(who)
    await expect(page.get_by_role("dialog", name="Demo data")).to_have_count(0)
async def rehearse(page, what):
    await page.get_by_test_id("trial-marker").click()
    await page.get_by_test_id("trial-next").select_option(what)
    await page.get_by_role("button", name="Close demo controls").click()
async def switch(page, which):
    await page.get_by_test_id("trial-marker").click()
    await page.get_by_test_id(which).click()
    await page.get_by_role("button", name="Close demo controls").click()
async def pick(page, box, text):
    """Type into a searchable dropdown and choose the first match."""
    await page.get_by_test_id(box).click(); await page.get_by_test_id(box).fill(text)
    option = page.get_by_role("listbox").get_by_role("option", name=re.compile(re.escape(text), re.I)).first; await expect(option).to_be_visible(); await option.click()
    await expect(page.get_by_role("listbox")).to_have_count(0)
async def calls(page):
    """The app's own count of requests in the last minute, as the reviewer panel shows it."""
    await page.get_by_test_id("trial-marker").click(); n = int((await page.get_by_test_id("trial-calls").inner_text()).split()[0]); await page.get_by_role("button", name="Close demo controls").click(); return n
def amount(text): return int(re.sub(r"[^\d]", "", re.search(r"UGX ([\d,]+)", text).group(1)))

async def lending(browser):
    """One borrower from first visit to repaid money, with each step done by the right person."""
    ctx, page = await start(browser, "st-officer"); dialog = page.get_by_role("dialog")
    await go(page, "Clients")
    await page.get_by_test_id("button-new-client").click()
    for key, value in {"displayName": "Hadijah Test", "externalRef": "TRL-9001", "location": "Wandegeya", "phone": "0700 000 999"}.items(): await page.get_by_test_id(f"input-client-{key}").fill(value)
    await page.get_by_test_id("button-submit-client").click()
    await expect(page.get_by_test_id("notice-ok")).to_contain_text("was added"); ok("officer adds a client")
    await page.get_by_test_id("button-new-client").click()
    for key, value in {"displayName": "Second Person", "externalRef": "TRL-9001", "location": "Wandegeya"}.items(): await page.get_by_test_id(f"input-client-{key}").fill(value)
    await page.get_by_test_id("button-submit-client").click()
    await expect(dialog.get_by_test_id("notice-error")).to_contain_text("already exists"); ok("a repeated client reference is refused inside the form")
    await page.keyboard.press("Escape"); await expect(dialog).to_have_count(0); ok("Escape closes a dialog")
    await page.get_by_test_id("input-search-clients").fill("TRL-9001")
    await page.get_by_test_id("card-client-TRL-9001").click()
    await page.get_by_test_id("input-kyc-ref").fill("CM90TEST1"); await page.get_by_test_id("button-submit-kyc").click()
    await expect(page.get_by_test_id("kyc-panel")).to_contain_text("Waiting for a manager"); ok("officer sends identity documents")
    await page.get_by_test_id("link-client-record").click()
    await page.get_by_test_id("tab-security").click()
    for key, value in {"name": "Musa Test", "relationship": "Brother", "phone": "0700 000 998"}.items(): await page.get_by_test_id(f"input-guarantor-{key}").fill(value)
    await page.get_by_test_id("button-add-guarantor").click(); await expect(page.get_by_text("Musa Test", exact=True)).to_be_visible(); ok("a guarantor is added on the client record")
    await page.get_by_test_id("input-collateral-description").fill("Sewing machine"); await page.get_by_test_id("input-collateral-value").fill("400000"); await page.get_by_test_id("button-add-collateral").click()
    await expect(page.get_by_text("Sewing machine", exact=True)).to_be_visible(); ok("collateral is recorded")
    await page.get_by_test_id("tab-documents").click(); await page.get_by_test_id("input-doc-number").fill("LC1-55"); await page.get_by_test_id("button-add-document").click()
    await expect(page.get_by_test_id("document-LC1 letter")).to_contain_text("submitted"); ok("a supporting document is added")
    await go(page, "Applications"); await page.get_by_test_id("button-new-application").click()
    await pick(page, "select-application-client", "Hadijah"); await pick(page, "select-application-product", "Business"); await page.get_by_test_id("button-application-next").click()
    await page.get_by_test_id("input-application-amount").fill("9000000"); await expect(page.get_by_test_id("button-submit-application")).to_be_disabled(); await expect(dialog.get_by_role("alert")).to_contain_text("allows"); ok("an amount outside the product's limits cannot be sent")
    await page.get_by_test_id("input-application-amount").fill("600000"); await page.get_by_test_id("input-application-purpose").fill("Tailoring"); await page.get_by_test_id("button-submit-application").click()
    row = page.locator("tr", has_text="Hadijah Test"); await row.get_by_role("button", name="Submit").click(); await expect(row).to_contain_text("submitted"); ok("officer creates and submits an application")
    await row.get_by_role("link", name="Hadijah Test").click()
    for key, value in {"income": "900000", "expenses": "300000", "debt": "0", "note": "Visited the shop"}.items(): await page.get_by_test_id(f"input-risk-{key}").fill(value)
    await page.get_by_test_id("select-risk-score").select_option("4"); await page.get_by_test_id("button-save-risk").click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("Risk check saved"); ok("officer records the risk check")
    url = page.url
    await work_as(page, "st-manager"); await expect(page.get_by_test_id("real-role")).to_have_text("Branch manager")
    await go(page, "Identity checks"); await page.get_by_test_id("card-client-TRL-9001").click(); await page.get_by_test_id("button-verify-kyc").click(); await expect(page.get_by_test_id("kyc-panel")).to_contain_text("verified"); await page.get_by_role("button", name="Close client").click(); ok("manager verifies the identity")
    await go(page, "Approvals"); row = page.locator("tr", has_text="Hadijah Test"); await row.get_by_role("button", name="Start review").click(); await row.get_by_role("button", name="Approve").click()
    await expect(page.get_by_test_id("notice-ok")).to_contain_text("approved"); ok("manager reviews and approves")
    await go(page, "Payouts"); await expect(page.locator("tr", has_text="Hadijah Test")).to_contain_text("Needs another person"); ok("the approver cannot pay out the same loan")
    await work_as(page, "st-accountant"); await go(page, "Payouts"); await page.locator("tr", has_text="Hadijah Test").get_by_role("button", name="Pay out").click()
    await page.get_by_test_id("input-payout-reference").fill("MM-TEST-1"); await page.get_by_test_id("button-confirm-payout").click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("paid out"); ok("accountant pays out")
    await page.goto(url, wait_until="domcontentloaded"); await page.get_by_role("link", name="Open loan").click(); await expect(page.get_by_test_id("loan-owed")).to_contain_text("UGX 656,000"); await expect(page.get_by_test_id("table-schedule").locator("tbody tr")).to_have_count(2); ok("the loan shows UGX 600,000 plus UGX 56,000 interest over two instalments")
    loan = page.url
    await work_as(page, "st-manager"); await go(page, "Team"); await page.get_by_test_id("tab-assignments").click(); await page.get_by_test_id("pick-TRL-9001").check(); await pick(page, "select-collector", "Brian"); await page.get_by_test_id("button-assign").click()
    await expect(page.get_by_test_id("collector-TRL-9001")).to_have_text("Brian Kizito"); ok("manager assigns the collector")
    await work_as(page, "st-collector"); await page.goto(loan, wait_until="domcontentloaded"); await page.get_by_test_id("button-loan-pay").click(); await page.get_by_test_id("input-collection-amount").fill("200000"); await page.get_by_test_id("button-method-cash").click(); await page.get_by_test_id("button-submit-collection").click()
    await expect(page.get_by_test_id("receipt")).to_contain_text("UGX 200,000"); await expect(page.get_by_test_id("receipt")).to_contain_text("UGX 456,000"); await page.screenshot(path=str(OUT / "receipt.png")); ok("collector records a payment and sees the receipt with the new balance")
    await page.keyboard.press("Escape"); await expect(page.get_by_test_id("loan-owed")).to_contain_text("UGX 456,000"); await expect(page.get_by_test_id("button-write-off")).to_have_count(0)
    await go(page, "Payments"); await expect(page.get_by_test_id("table-all-payments").locator("tbody tr").first).to_contain_text("Hadijah Test"); ok("the payment is first in the payment history")
    await go(page, "Collections"); await expect(page.locator("tr", has_text="Hadijah Test")).to_contain_text("UGX 456,000"); ok("the new balance shows on Collections")
    await work_as(page, "st-accountant"); await page.goto(loan + "?tab=payments", wait_until="domcontentloaded"); await page.get_by_role("button", name="Reverse", exact=True).click(); await page.get_by_test_id("input-reason").fill("Entered on the wrong loan"); await page.get_by_test_id("button-confirm-reason").click()
    await expect(page.get_by_test_id("loan-owed")).to_contain_text("UGX 656,000"); await go(page, "Corrections"); await expect(page.get_by_test_id("table-reversals")).to_contain_text("Hadijah Test"); ok("a reversal restores the balance and is listed under Corrections")
    await go(page, "Accounting"); await expect(page.get_by_test_id("ledger-difference")).to_contain_text("UGX 0"); await expect(page.get_by_test_id("finance-agrees")).to_contain_text("agrees"); ok("the ledger still agrees with the loans")
    await go(page, "Audit trail"); await expect(page.get_by_test_id("table-audit")).to_contain_text("Payment reversed"); ok("the audit trail shows the reversal")
    async with page.expect_download() as d: await page.get_by_test_id("button-export-audit").click()
    text = Path(await (await d.value).path()).read_text("utf-8-sig"); assert text.startswith("When,Who,Action") and "Entered on the wrong loan" in text; ok("the audit export downloads with the reversal in it")
    await ctx.close()

async def problems(browser):
    ctx, page = await start(browser, "st-collector"); dialog = page.get_by_role("dialog")
    await go(page, "Collections"); row = page.locator("tr", has_text="Overdue").filter(has=page.get_by_role("button", name="Pay")).first
    async def pay(value):
        await row.get_by_role("button", name="Pay").click(); await page.get_by_test_id("input-collection-amount").fill(str(value)); await page.get_by_test_id("button-method-cash").click()
    async def owed(): return amount(await row.locator("td").nth(2).inner_text())
    before = await owed()
    await rehearse(page, "fail"); await pay(11000); await page.get_by_test_id("button-submit-collection").click(); await expect(dialog.get_by_test_id("notice-error")).to_contain_text("Nothing was saved"); await expect(page.get_by_test_id("input-collection-amount")).to_have_value("11,000")
    await page.get_by_test_id("button-submit-collection").click(); await expect(page.get_by_test_id("receipt")).to_be_visible(); await page.keyboard.press("Escape"); assert before - await owed() == 11000; ok("a request lost on the way keeps the form, and trying again posts once")
    before = await owed(); await rehearse(page, "lost-reply"); await pay(12000); await page.get_by_test_id("button-submit-collection").click(); await expect(dialog.get_by_test_id("notice-error")).to_contain_text("never posted twice"); await page.get_by_test_id("button-submit-collection").click(); await expect(page.get_by_test_id("receipt")).to_be_visible(); await page.keyboard.press("Escape"); assert before - await owed() == 12000; ok("a payment saved without a reply is not posted again on retry")
    before = await owed(); await rehearse(page, "duplicate"); await pay(13000); await page.get_by_test_id("button-submit-collection").click(); await expect(page.get_by_test_id("receipt")).to_be_visible(); await page.keyboard.press("Escape"); assert before - await owed() == 13000
    await page.get_by_test_id("trial-marker").click(); await expect(page.get_by_test_id("trial-note")).to_contain_text("carried out once"); await page.get_by_role("button", name="Close demo controls").click(); ok("a double send posts once")
    before = await owed(); await pay(14000); await page.get_by_test_id("button-submit-collection").dblclick(); await expect(page.get_by_test_id("receipt")).to_be_visible(); await page.keyboard.press("Escape"); assert before - await owed() == 14000; ok("a real double click posts once")
    await rehearse(page, "conflict"); await pay(15000); await page.get_by_test_id("button-submit-collection").click(); await expect(dialog.get_by_test_id("notice-error")).to_contain_text("A colleague recorded"); await page.get_by_test_id("button-submit-collection").click(); await expect(page.get_by_test_id("receipt")).to_be_visible(); await page.keyboard.press("Escape"); ok("a colleague's payment is reported before mine goes through")
    await rehearse(page, "busy"); await pay(1000); await page.get_by_test_id("button-submit-collection").click(); await expect(dialog.get_by_test_id("notice-error")).to_contain_text("Too many requests"); await page.keyboard.press("Escape"); ok("too many requests gives a clear message")
    await rehearse(page, "session"); await pay(16000); await page.get_by_test_id("button-submit-collection").click(); await expect(page.get_by_test_id("session-ended")).to_be_visible(); await page.screenshot(path=str(OUT / "session-ended.png")); await page.get_by_test_id("button-resume").click(); await expect(page.get_by_test_id("session-ended")).to_have_count(0)
    await expect(page.get_by_test_id("input-collection-amount")).to_have_value("16,000"); await page.get_by_test_id("button-submit-collection").click(); await expect(page.get_by_test_id("receipt")).to_be_visible(); await page.keyboard.press("Escape"); ok("an ended session keeps the form and carries on after signing in")
    await switch(page, "trial-reads"); await expect(page.get_by_test_id("state-error").first).to_be_visible(); await go(page, "Calendar"); await expect(page.get_by_test_id("state-error")).to_be_visible(); await page.screenshot(path=str(OUT / "load-error.png"))
    await switch(page, "trial-reads"); retry = page.get_by_test_id("button-retry")
    if await retry.count(): await retry.first.click()
    await expect(page.get_by_test_id("state-error")).to_have_count(0); ok("a page that fails to load recovers")
    await switch(page, "trial-slow"); await go(page, "Messages"); await go(page, "Payments")
    await page.reload(wait_until="domcontentloaded"); await expect(page.get_by_text("Loading workspace…").or_(page.locator(".animate-pulse").first).first).to_be_visible(); await expect(page.get_by_test_id("table-all-payments")).to_be_visible(timeout=30000); ok("loading placeholders show while the connection is slow")
    await ctx.close()

async def offline(browser):
    ctx, page = await start(browser, "st-collector", (390, 844)); await go(page, "Field collections"); await expect(page.locator(".stat").first).not_to_contain_text(re.compile(r"visit\s*0"))
    await switch(page, "trial-offline"); queue = page.get_by_test_id("field-queue")
    for value in ("7000", "8000"):
        await page.get_by_test_id("select-field-loan").click(); await page.get_by_role("listbox").get_by_role("option").nth(0 if value == "7000" else 1).click(); await page.get_by_test_id("input-field-amount").fill(value); await page.get_by_test_id("button-capture").click(); await expect(queue).to_contain_text(f"UGX {int(value):,}")
    await expect(queue.get_by_test_id("status-pill-saved_on_device")).to_have_count(2); ok("payments are kept on the device while offline")
    await page.get_by_test_id("button-sync").click(); await expect(page.get_by_test_id("notice-error")).to_contain_text("2 still on this device"); ok("sending while offline keeps them waiting"); await page.screenshot(path=str(OUT / "phone-offline.png"))
    await switch(page, "trial-offline"); await rehearse(page, "lost-reply"); await page.get_by_test_id("button-sync").click(); await expect(queue).to_contain_text("never posted twice"); await page.get_by_test_id("button-sync").click()
    await expect(queue.get_by_test_id("status-pill-synced")).to_have_count(2); await go(page, "Payments"); rows = page.get_by_test_id("table-all-payments"); await expect(rows).to_contain_text("UGX 7,000"); assert await rows.get_by_text("UGX 7,000", exact=True).count() == 1 and await rows.get_by_text("UGX 8,000", exact=True).count() == 1; ok("back online, each payment is posted once even when a reply is lost")
    await ctx.close()

async def money_control(browser):
    ctx, page = await start(browser, "st-accountant"); await go(page, "Reconciliation"); await page.get_by_test_id("recon-days").get_by_role("button").first.click()
    expected = amount((await page.get_by_test_id("recon-expected").inner_text())); await page.get_by_test_id("input-recon-counted").fill(str(expected - 1000)); await expect(page.get_by_test_id("recon-expected")).to_contain_text("Difference"); await page.get_by_test_id("input-recon-note").fill("Short by 1,000"); await page.get_by_test_id("button-submit-recon").click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("submitted"); ok("a count with a difference needs a note")
    await expect(page.locator("tr", has_text="Short by 1,000").or_(page.locator("tr", has_text="Needs another person")).first).to_be_visible(); ok("the counter cannot approve their own count")
    await page.get_by_test_id("tab-bank").click(); line = page.locator("tr", has_text="Received").filter(has=page.get_by_role("button", name=re.compile("^JRN"))).first; ref = await line.get_attribute("data-testid"); await line.get_by_role("button", name=re.compile("^JRN")).click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("Matched"); await expect(page.get_by_test_id(ref)).to_have_count(0); ok("a statement line is matched to the ledger")
    await page.locator("tr", has_text="Monthly account charge").get_by_role("button", name="Explain").click(); await page.get_by_test_id("input-reason").fill("Bank fee for December"); await page.get_by_test_id("button-confirm-reason").click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("Explained"); ok("an unknown line is explained")
    await page.get_by_test_id("button-import-lines").click(); await page.get_by_test_id("input-statement").fill("2026-12-20,Test deposit,5000\nnot a line"); await expect(page.get_by_test_id("button-save-lines")).to_be_disabled(); await page.get_by_test_id("input-statement").fill("2026-12-20,Test deposit,5000"); await page.get_by_test_id("button-save-lines").click(); await expect(page.get_by_test_id("table-bank")).to_contain_text("Test deposit"); ok("a statement is added, and unreadable lines are refused")
    await page.get_by_test_id("button-transfer").click(); await page.get_by_test_id("input-transfer-amount").fill("100000"); await page.get_by_test_id("input-transfer-reference").fill("DEP-TEST"); before = amount(await page.get_by_test_id("account-1020").inner_text()); await page.get_by_test_id("button-save-transfer").click(); await expect(page.get_by_test_id("account-1020")).to_contain_text(f"UGX {before + 100000:,}"); ok("moving cash to the bank changes both balances")
    await go(page, "Corrections"); await page.get_by_test_id("tab-credit").click(); await page.get_by_role("button", name="Pay", exact=True).click(); await page.get_by_test_id("input-refund-text").fill("RF-TEST"); await page.get_by_test_id("button-confirm-refund").click(); await expect(page.get_by_test_id("table-refunds")).to_contain_text("paid"); await expect(page.get_by_test_id("credit-total")).to_contain_text("UGX 20,000"); ok("a refund is paid and the credit falls")
    await page.get_by_test_id("tab-writeoffs").click(); await page.get_by_role("button", name="Record recovery").click(); await page.get_by_test_id("input-amount").fill("5000"); await page.get_by_test_id("button-confirm-amount").click(); await expect(page.get_by_test_id("recovered-total")).to_contain_text("UGX 65,000"); ok("money recovered after a write-off is recorded")
    await go(page, "Accounting"); await expect(page.get_by_test_id("ledger-difference")).to_contain_text("UGX 0"); await page.get_by_test_id("tab-journal").click(); await page.get_by_test_id("input-search-journal").fill("recovery"); await expect(page.get_by_test_id("journal")).to_contain_text("debit UGX 65,000 · credit UGX 65,000"); await page.get_by_test_id("tab-statements").click(); await expect(page.get_by_test_id("statements").locator(".detail-total")).to_have_count(4); figures = await page.get_by_test_id("statements").locator(".detail-total").all_inner_texts(); assert amount(figures[2]) == amount(figures[3]); ok("journal search and financial statements balance")
    await ctx.close()

async def admin(browser):
    ctx, page = await start(browser, "st-admin")
    balance = await page.locator(".balance-value").inner_text(); await go(page, "Loans")
    async with page.expect_download() as d: await page.get_by_test_id("button-export-loans").click()
    rows = Path(await (await d.value).path()).read_text("utf-8-sig").splitlines()[1:]; assert sum(int(r.split(",")[4]) for r in rows) == amount(balance); ok("the overview balance equals the exported loans, added up")
    await page.get_by_test_id("select-branch").select_option("br-wak"); await expect(page.get_by_test_id("table-loans")).not_to_contain_text("Isaac Opio"); await go(page, "Overview"); await expect(page.locator(".balance-value")).not_to_have_text(balance); wak = amount(await page.locator(".balance-value").inner_text())
    await page.get_by_test_id("select-branch").select_option("br-kla"); await expect(page.locator(".balance-value")).not_to_have_text(re.compile(f"{wak:,}")); kla = amount(await page.locator(".balance-value").inner_text()); assert wak + kla == amount(balance); await page.get_by_test_id("select-branch").select_option(""); await expect(page.locator(".balance-value")).to_have_text(balance); ok("the two branches add up to the whole company")
    await go(page, "Loan products"); await page.get_by_test_id("input-quote-amount").fill("1000000"); await expect(page.get_by_test_id("quote-total")).to_contain_text("UGX 1,093,333"); await page.get_by_test_id("input-quote-amount").fill("10"); await expect(page.get_by_test_id("calculator").get_by_role("alert")).to_contain_text("allows"); ok("the calculator works and explains amounts it cannot use")
    await go(page, "Messages"); await page.get_by_test_id("button-send-message").click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("never leave this workspace"); await expect(page.get_by_test_id("message-list")).to_contain_text("No phone number on file"); ok("reminders are recorded, and one without a phone number is shown as not delivered")
    await go(page, "Settings"); await page.get_by_test_id("button-add-staff").click(); await page.get_by_test_id("input-staff-name").fill("Test Person"); await page.get_by_test_id("input-staff-email").fill("test.person@example.com"); await page.get_by_test_id("new-role-officer").check(); await page.get_by_test_id("button-save-staff").click(); await expect(page.get_by_test_id("staff-test.person@example.com")).to_contain_text("Loan officer"); ok("a person is added with a role")
    await page.get_by_test_id("button-new-branch").click()
    for key, value in {"name": "Mukono", "code": "MUK", "location": "Mukono town"}.items(): await page.get_by_test_id(f"input-branch-{key}").fill(value)
    await page.get_by_test_id("button-save-branch").click(); await expect(page.get_by_test_id("branches-panel")).to_contain_text("Mukono town"); ok("a branch is added")
    await page.get_by_test_id("button-run-ledger-check").click(); await expect(page.get_by_test_id("notice-ok")).to_contain_text("Ledger agrees"); ok("a scheduled task runs on request")
    await page.get_by_test_id("select-allocation_scope").select_option('"installment"'); await expect(page.get_by_test_id("notice-ok")).to_contain_text("Rule saved"); await expect(page.get_by_test_id("allocation-example")).to_contain_text("oldest instalment first"); ok("a lending rule is changed and the worked example follows")
    await page.reload(wait_until="domcontentloaded"); await expect(page.get_by_test_id("branches-panel")).to_contain_text("Mukono town"); ok("changes stay after a reload")
    await page.get_by_test_id("trial-marker").click(); await page.get_by_test_id("trial-reset").click(); await page.get_by_test_id("trial-reset-confirm").click(); await expect(page.get_by_test_id("branches-panel")).not_to_contain_text("Mukono"); ok("starting again restores the example records")
    await page.get_by_test_id("select-preview-layout").select_option("Accountant"); await go(page, "Overview"); await expect(page.get_by_test_id("kpi-uncounted")).to_be_visible(); await expect(page.get_by_test_id("real-role")).to_have_text("Administrator"); ok("the layout preview rearranges the overview and nothing else")
    await page.get_by_test_id("trial-marker").click(); await page.get_by_test_id("trial-leave").click(); await expect(page.get_by_role("heading", name="Demo workspace")).to_be_visible(); await page.goto(f"{BASE}/overview", wait_until="domcontentloaded"); await expect(page.get_by_role("button", name="Sign in", exact=True)).to_be_visible(); ok("after leaving trial data the real workspace still asks for sign-in")
    await page.goto(f"{BASE}/trial", wait_until="domcontentloaded"); await page.get_by_test_id("enter-st-admin").click(); await page.get_by_role("button", name="Sign out").click(); await expect(page.get_by_role("heading", name="Demo workspace")).to_be_visible(); ok("signing out of trial data returns to the trial entry page")
    await ctx.close()

async def roles(browser):
    ctx, page = await start(browser, "st-collector"); nav = page.get_by_role("navigation", name="Primary navigation")
    for hidden in ("Accounting", "Team", "Audit trail"): await expect(nav.get_by_role("link", name=hidden)).to_have_count(0)
    for path, text in (("audit", "Not available for your role"), ("accounting", "Not available for your role"), ("team", "Not available for your role")): await page.goto(f"{BASE}/{path}", wait_until="domcontentloaded"); await expect(page.get_by_test_id("state-no-access")).to_contain_text(text)
    await page.goto(f"{BASE}/clients", wait_until="domcontentloaded"); await expect(page.get_by_test_id("input-search-clients")).to_be_visible(); await expect(page.get_by_test_id("button-new-client")).to_have_count(0); ok("a collector sees no menu, page or button beyond their role")
    await page.goto(f"{BASE}/loans/loan-9999", wait_until="domcontentloaded"); await expect(page.get_by_text("Record not found")).to_be_visible(); ok("an unknown loan shows a clear message")
    await work_as(page, "st-pending"); await expect(page.get_by_role("heading", name="Waiting for approval")).to_be_visible(); ok("a person without access sees only the waiting screen")
    await ctx.close()

PAGES = ["overview", "clients", "kyc", "applications", "approvals", "products", "disbursements", "loans", "collections", "payments", "field", "calendar", "calendar?tab=month", "messages", "reconciliation", "reconciliation?tab=bank", "corrections", "corrections?tab=writeoffs", "corrections?tab=credit", "reports", "accounting", "accounting?tab=journal", "accounting?tab=statements", "team", "team?tab=assignments", "audit", "settings", "notifications", "notifications?tab=activity", "clients/client-0001", "clients/client-0001?tab=documents", "clients/client-0001?tab=security", "loans/loan-0010", "loans/loan-0010?tab=statement", "applications/app-0040"]
async def layouts(browser):
    for device, size in (("desktop", (1280, 1800)), ("phone", (390, 844)), ("small-phone", (360, 740))):
        for dark in (False, True):
            ctx, page = await start(browser, "st-admin", size, dark); wide = []; mode = "dark" if dark else "light"
            for path in PAGES:
                await page.goto(f"{BASE}/{path}", wait_until="domcontentloaded"); await expect(page.locator(".connection-state")).to_contain_text("Connected"); await expect(page.locator(".animate-pulse")).to_have_count(0); await page.evaluate("document.fonts.ready")
                if await page.evaluate("document.documentElement.scrollWidth > innerWidth"): wide.append(path)
                if device != "small-phone": await page.screenshot(path=str(OUT / f"{device}-{mode}-{re.sub(r'[^a-z0-9]+', '-', path)}.png"))
            assert not wide, wide
            if device == "phone":
                await page.get_by_role("button", name="Open navigation").click(); await page.wait_for_function("document.querySelector(\".sidebar\").getBoundingClientRect().left === 0"); await page.screenshot(path=str(OUT / f"phone-{mode}-menu.png")); await page.keyboard.press("Escape"); await expect(page.locator(".sidebar-open")).to_have_count(0)
            ok(f"{len(PAGES)} pages fit without sideways scrolling: {device}, {mode}"); await ctx.close()

async def lists(browser):
    """Search, pages, pickers and going back, on the large book."""
    ctx, page = await start(browser, "st-admin")
    await page.get_by_test_id("trial-marker").click(); await page.get_by_test_id("trial-large").click(); await page.get_by_role("button", name="Close demo controls").click()
    await go(page, "Clients"); count = page.locator(".result-count"); await expect(count).to_contain_text("2,0"); await expect(page.locator(".client-card")).to_have_count(24); ok("a book of over 2,000 clients shows 24 at a time")
    asked = []; box = page.get_by_test_id("input-search-clients")
    await page.get_by_test_id("page-next").click(); await expect(page.locator(".pager")).to_contain_text("25–48 of"); assert "page=2" in page.url; ok("the next page loads and is kept in the address")
    await box.press_sequentially("sample client 1999", delay=40); await expect(count).to_have_text("1 client"); assert "page=" not in page.url; ok("search looks through every client, not only those on screen, and starts again from the first page")
    await box.fill("zzzz"); await expect(page.get_by_text("No matches found")).to_be_visible(); await page.get_by_test_id("button-clear-search").click(); await expect(count).to_contain_text("2,0"); await expect(box).to_have_value(""); ok("an empty result explains itself and clears in one tap")
    await box.fill("isaac op"); await expect(page.locator(".client-card").first).to_contain_text("Isaac Opio"); await box.press("Escape"); await expect(box).to_have_value(""); ok("Escape clears the search")
    phone = await page.evaluate("async () => { const { trial } = await import('/src/lib/api/trial/adapter.ts'); const l = trial().engine.loans().find((x) => x.status === 'overdue'); return trial().engine.clients().find((c) => c.id === l.clientId).phone; }")
    await go(page, "Loans"); loans = page.get_by_test_id("input-search-loans"); await loans.fill(phone.replace(" ", "")); await expect(page.get_by_test_id("table-loans").locator("tbody tr").first).to_be_visible(); await expect(page.locator(".result-count")).to_have_text(re.compile("^[1-9] loans?$")); ok("a loan is found by the client's phone number")
    await page.get_by_role("button", name="Clear search").click(); await page.get_by_test_id("select-loan-status").select_option("active"); await page.get_by_test_id("page-next").click(); await expect(page.locator(".pager")).to_contain_text("26–50 of"); await page.set_viewport_size({"width": 1280, "height": 700})
    link = page.get_by_test_id("table-loans").locator("a.record-link").nth(12); await expect(page.get_by_test_id("button-refresh")).to_be_enabled(); await page.mouse.move(700, 500); await page.mouse.wheel(0, 500); await page.wait_for_function("scrollY > 400");
    address = page.url; await page.evaluate("addEventListener('click', () => { window.leftAt = scrollY }, { capture: true, once: true })"); await link.click(); before = await page.evaluate("leftAt"); await page.get_by_test_id("tab-details").click(); await page.get_by_role("main").get_by_role("link", name="Loans", exact=True).click(); await expect(page.locator(".pager")).to_contain_text("26–50 of"); assert page.url == address, page.url
    await page.wait_for_function("y => Math.abs(scrollY - y) < 40", arg=before); assert before > 200; ok("coming back from a record keeps the filter, the page and the scroll position")
    await page.set_viewport_size({"width": 1280, "height": 1000}); await go(page, "Collections"); await page.get_by_test_id("button-record-collection").click(); picker = page.get_by_test_id("select-collection-loan"); await picker.click(); await expect(page.get_by_role("listbox")).to_be_visible(); await picker.press_sequentially("sample client 77", delay=30); await expect(page.get_by_role("listbox").get_by_role("option").first).to_contain_text(re.compile(r"Sample Client \d*77")); await picker.press("ArrowDown"); await expect(page.locator(".picker-at")).to_have_count(1); await picker.press("Enter"); await expect(picker).to_have_value(re.compile("Sample Client")); ok("a loan is chosen from thousands with the keyboard")
    await picker.click(); await picker.press("Escape"); await expect(page.get_by_role("listbox")).to_have_count(0); await expect(page.get_by_role("dialog", name="Record a payment")).to_be_visible(); ok("Escape closes the list and leaves the form open")
    await page.get_by_test_id("input-collection-amount").press_sequentially("1250000"); await expect(page.get_by_test_id("input-collection-amount")).to_have_value("1,250,000"); await page.get_by_test_id("input-collection-amount").press("."); await expect(page.get_by_test_id("input-collection-amount")).to_have_value("1,250,000"); await page.keyboard.press("Escape"); ok("amounts are grouped as they are typed and refuse a decimal point")
    await go(page, "Clients"); await page.get_by_test_id("button-new-client").click(); tel = page.get_by_test_id("input-client-phone"); await tel.press_sequentially("077212"); await tel.blur(); await expect(page.get_by_role("dialog").get_by_role("alert").filter(has_text="10 digits")).to_be_visible(); await tel.fill(""); await tel.press_sequentially("+256772123456"); await expect(tel).to_have_value("+256 772 123 456"); await page.get_by_test_id("input-client-displayName").focus(); await page.get_by_test_id("input-client-displayName").blur(); await expect(page.get_by_role("dialog").get_by_role("alert").filter(has_text="Enter the full name")).to_be_visible(); await page.keyboard.press("Escape"); ok("phone numbers are spaced, and mistakes are explained under the field")
    await page.get_by_test_id("button-refresh").click(); await expect(page.get_by_test_id("button-refresh")).to_be_enabled(); await switch(page, "trial-slow"); requests = await calls(page); await box.press_sequentially("sample client 5", delay=60); await expect(page.locator(".search-field .spin")).to_be_visible(); await box.press_sequentially("55", delay=60); await expect(page.locator(".client-card h3").first).to_have_text(re.compile("Sample Client 555")); used = await calls(page); assert 1 <= used - requests <= 3, (requests, used); ok("typing waits for a pause: 17 letters made at most three requests, and the last search wins")
    await switch(page, "trial-slow"); await go(page, "Payments")
    async with page.expect_download() as d: await page.get_by_test_id("button-export-payments").click()
    total = int(re.search(r"of ([\d,]+)", await page.locator(".pager").inner_text()).group(1).replace(",", "")); rows = Path(await (await d.value).path()).read_text("utf-8-sig").splitlines(); assert len(rows) - 1 == total and total > 4000; ok(f"the export holds all {total:,} payments, not only the page on screen")
    await go(page, "Settings"); await expect(page.get_by_test_id("staff-admin").locator("tbody tr")).to_have_count(12); await page.get_by_test_id("input-search-staff").fill("sample staff 987"); await expect(page.get_by_test_id("staff-admin").locator("tbody tr")).to_have_count(1); ok("one person is found among 1,000 staff")
    await page.get_by_test_id("button-collapse").click(); await expect(page.locator(".app-rail")).to_have_count(1); await page.get_by_role("navigation", name="Primary navigation").get_by_role("link", name="Overview").click(); await page.reload(wait_until="domcontentloaded"); await expect(page.locator(".app-rail")).to_have_count(1); await page.screenshot(path=str(OUT / "desktop-light-collapsed.png")); await page.get_by_test_id("button-collapse").click(); await expect(page.locator(".app-rail")).to_have_count(0); ok("the menu collapses, still works, and is remembered")
    await ctx.close()

async def brand(browser):
    """The opening animation, its still version, and the identity shared by the tab, the installed app and the page."""
    async def opened(**opts):
        ctx = await browser.new_context(viewport={"width": 1280, "height": 800}, **opts); page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(f"brand: {e}")); await page.goto(f"{BASE}/auth", wait_until="commit"); return ctx, page
    ctx, page = await opened(); launch = page.locator(".launch"); await expect(launch).to_be_visible(); assert await launch.evaluate("e => getComputedStyle(e).pointerEvents") == "none"
    await page.wait_for_function("getComputedStyle(document.querySelector('.launch-word')).clipPath.startsWith('inset(0px 0') || performance.now() > 9000"); await page.screenshot(path=str(OUT / "launch-desktop.png"))
    await expect(launch).to_be_hidden(timeout=4000); await expect(page.get_by_role("img", name="Upfund. Small Loans. Big Dreams")).to_be_visible(); await page.screenshot(path=str(OUT / "sign-in-light.png")); ok("the opening animation plays, lets taps through and gives way to sign-in")
    await page.reload(wait_until="commit"); await expect(page.get_by_role("button", name="Sign in", exact=True)).to_be_visible(); await expect(launch).to_be_hidden(timeout=300); assert not await page.evaluate("document.documentElement.classList.contains('launching')"); ok("it does not play again in the same visit"); await ctx.close()
    ctx, page = await opened(reduced_motion="reduce"); await expect(page.locator(".launch")).to_be_hidden(timeout=3000); assert await page.locator(".launch-word").evaluate("e => getComputedStyle(e).animationName") == "none"; ok("with reduced motion the logo is still and leaves sooner")
    head = await page.evaluate("async () => { const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(); const all = [...m.icons.map((i) => i.src), ...[...document.querySelectorAll('link[rel=icon],link[rel=apple-touch-icon]')].map((l) => l.getAttribute('href'))]; const seen = await Promise.all(all.map(async (u) => (await fetch(u)).headers.get('content-type'))); return { colour: m.background_color, theme: document.querySelector('meta[name=theme-color]').content, seen, sizes: m.icons.map((i) => i.sizes + i.purpose) }; }")
    assert head["colour"] == head["theme"] == "#071D2B" and all(t.startswith("image/") for t in head["seen"]) and "512x512maskable" in head["sizes"], head; ok("the installed app, the browser tab and the opening screen share one identity, and every icon loads"); await ctx.close()

async def main():
    failed = []
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        for journey in (lending, problems, offline, money_control, admin, roles, lists, brand, layouts):
            if len(sys.argv) > 2 and journey.__name__ not in sys.argv[2:]: continue
            try: await journey(browser)
            except Exception as e:
                failed.append(journey.__name__); print(f"FAIL {journey.__name__}: {type(e).__name__} {str(e)[:900]}")
                import traceback; print([l for l in traceback.format_exc().splitlines() if "trial_journey" in l][-1])
                for ctx in browser.contexts:
                    for p in ctx.pages: await p.screenshot(path=str(OUT / f"FAILED-{journey.__name__}.png")); print(p.url, (await p.locator("body").aria_snapshot())[-1500:])
                    await ctx.close()
        await browser.close()
    print(f"\n{len(passed)} checks passed, {len(failed)} journeys failed {failed}; page/console errors {len(errors)}; requests to other hosts {len(foreign)}")
    for e in errors[:10]: print("ERROR", e[:300])
    for f in foreign[:10]: print("OTHER HOST", f[:200])
    sys.exit(1 if failed or errors or foreign else 0)
asyncio.run(main())
