// Reports, accounting and the audit trail, exactly as original Upfund works them out.
import { useState } from "react";
import { Action, counted, DateField, Facts, NativeTable, Pager, RecordLink, roleIs, SaveRows, Section, State, Tabs, text, useOriginal, useOriginalSearch, type Columns, type Row, type ScreenProps } from "./original-parts";
import { dateLabel, money, PageIntro, StatRow, timeLabel } from "./ui";

const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`;
function useRange() {
  const { search, set } = useOriginalSearch(), range = { ...(search.from ? { from: search.from } : {}), ...(search.to ? { to: search.to } : {}), ...(search.asOf ? { asOf: search.asOf } : {}) };
  return { range, picker: <div className="toolbar toolbar-wrap range-bar"><DateField label="From" value={search.from} onChange={(from) => set({ from })} /><DateField label="To" value={search.to} onChange={(to) => set({ to })} /><DateField label="As of" value={search.asOf} onChange={(asOf) => set({ asOf })} /></div> };
}
const covers = (f: Row) => <p className="panel-note">{dateLabel(text(f["from"]))} to {dateLabel(text(f["to"]))}, balances as of {dateLabel(text(f["asOf"]))}.</p>;
function Table({ title, name, rows, columns, empty }: { title: string; name: string; rows: Row[]; columns: Columns; empty?: string }) {
  return <Section title={title} action={<SaveRows name={name} rows={rows} columns={columns} />}><NativeTable label={title} rows={rows} columns={columns} {...(empty ? { empty } : {})} /></Section>;
}

export function OriginalReports({ me }: ScreenProps) {
  const { search, set } = useOriginalSearch(), { range, picker } = useRange();
  const kinds = [...(roleIs(me, "admin", "manager") ? [{ id: "portfolio", label: "Portfolio" }] : []), ...(roleIs(me, "admin", "accountant") ? [{ id: "ledger", label: "Ledger" }] : []), ...(roleIs(me, "admin", "manager", "officer", "collector") ? [{ id: "field", label: "Field" }] : [])];
  const kind = kinds.find((k) => k.id === search.tab)?.id ?? kinds[0]?.id ?? "";
  return (
    <div className="content-stack"><PageIntro title="Reports" />
      {kinds.length > 1 && <Tabs label="Report" tabs={kinds} value={kind} onChange={(tab) => set({ tab })} />}
      {picker}
      {kind === "portfolio" && <Portfolio range={range} />}{kind === "ledger" && <Ledger range={range} />}{kind === "field" && <Field range={range} />}
    </div>
  );
}
type Range = Record<string, string>;
function Portfolio({ range }: { range: Range }) {
  const q = useOriginal(["report", "manager", range], (a) => a.managerReport(range));
  return <State query={q}>{(d) => { const s = d.summary, open = d.openReconciliations; return <>
    <StatRow items={[
      { label: "Principal owed", value: money(s.portfolioOutstanding), sub: counted(s.activeLoans, "active loan"), tone: "info", testId: "report-principal" },
      { label: "Collected of what fell due", value: percent(s.collectionEfficiency), sub: `${money(s.realizedDueAmount)} of ${money(s.scheduledAmount)}` },
      { label: "PAR 30", value: percent(s.par30.ratio), sub: `${money(s.par30.amount)} · ${counted(s.par30.loanCount, "loan")}`, tone: s.par30.amount ? "danger" : "success" },
      { label: "PAR 60", value: percent(s.par60.ratio), sub: `${money(s.par60.amount)} · ${counted(s.par60.loanCount, "loan")}`, tone: s.par60.amount ? "danger" : "success" },
      { label: "PAR 90", value: percent(s.par90.ratio), sub: `${money(s.par90.amount)} · ${counted(s.par90.loanCount, "loan")}`, tone: s.par90.amount ? "danger" : "success" },
      { label: "Paid out", value: money(s.disbursementAmount), sub: counted(s.disbursementCount, "loan") },
    ]} />
    {covers(d.filters)}
    <Table title="Collections by day" name="collections-by-day" rows={d.dailyCollections} columns={[["date", "Day"], ["reconciledAmount", "Reconciled"], ["pendingAmount", "Waiting"]]} empty="Nothing was collected in the field in these dates." />
    <Table title="Collections by person" name="collections-by-person" rows={d.collectionBreakdown} columns={[["date", "Day"], ["collectorName", "Collector"], ["branchName", "Branch"], ["paymentMethod", "Method"], ["reconciledAmount", "Reconciled"], ["pendingAmount", "Waiting"]]} empty="Nothing was collected in the field in these dates." />
    <Table title="Branches" name="branches" rows={d.branchPerformance} columns={[["branchName", "Branch"], ["outstandingPrincipal", "Principal owed"], ["disbursementAmount", "Paid out"], ["reconciledCollections", "Reconciled"], ["pendingCollections", "Waiting"], ["collectionEfficiency", "Collected of due"]]} />
    <Section title="Where payments went" pad><Facts row={d.allocations} items={[["postedAmount", "Posted"], ["principalRecovery", "Principal"], ["realizedInterest", "Interest"], ["realizedPenalty", "Penalties"], ["realizedRevenue", "Income"], ["heldOverpaymentBalance", "Overpayments held"]]} /></Section>
    <Table title="Batches to review" name="open-batches" rows={Array.isArray(open["batches"]) ? (open["batches"] as Row[]) : []} columns={[["batchReference", "Batch"], ["branchName", "Branch"], ["submittedByName", "Submitted by"], ["recordedAmount", "Recorded"], ["submittedAmount", "Handed in"], ["variance", "Difference"]]} empty="No batches are waiting for review." />
  </>; }}</State>;
}
function Ledger({ range }: { range: Range }) {
  const q = useOriginal(["report", "accountant", range], (a) => a.accountantReport(range)), [shown, setShown] = useState(25);
  const audit: Columns = [["batchReference", "Batch"], ["recordedAmount", "Recorded"], ["submittedAmount", "Handed in"], ["variance", "Difference"], ["status", "Status"], ["reviewedByName", "Reviewed by"], ["decisionReason", "Reason"]];
  return <State query={q}>{(d) => <>
    {covers(d.filters)}
    <Table title="Trial balance" name="trial-balance" rows={d.trialBalance} columns={[["accountCode", "Account"], ["debitTotal", "Debits"], ["creditTotal", "Credits"], ["netBalance", "Net"]]} />
    <Section title="Journal" action={<SaveRows name="journal" rows={d.journalEntries.flatMap((e) => (Array.isArray(e["lines"]) ? (e["lines"] as Row[]) : []).map((l) => ({ ...l, postedAt: e["postedAt"], description: e["description"], debitAmount: l["side"] === "debit" ? l["amount"] : "", creditAmount: l["side"] === "credit" ? l["amount"] : "" })))} columns={[["postedAt", "Posted"], ["description", "Entry"], ["accountCode", "Account"], ["debitAmount", "Debit"], ["creditAmount", "Credit"]]} />}>
      {d.journalEntries.length ? <ul className="simple-list journal-list">{d.journalEntries.slice(0, shown).map((e) => <li key={text(e["transactionId"])}><details><summary><span><strong>{text(e["description"])}</strong><small>{timeLabel(text(e["postedAt"]))} · {text(e["postedByName"]) || "Upfund"}{e["balanced"] === false ? " · does not balance" : ""}</small></span><b>{money(Number(e["totalDebits"]))}</b></summary><NativeTable rows={Array.isArray(e["lines"]) ? (e["lines"] as Row[]) : []} columns={[["accountCode", "Account"], ["side", "Side"], ["amount", "Amount"]]} /></details></li>)}</ul> : <p className="list-empty">Nothing was posted in these dates.</p>}
      {d.journalEntries.length > shown && <div className="more-row"><span>{shown} of {d.journalEntries.length} shown</span><button type="button" className="button button-small button-outline" onClick={() => setShown((n) => n + 25)}>Show more</button></div>}
    </Section>
    <Table title="How payments were split" name="payment-split" rows={d.waterfallAllocations} columns={[["postedAt", "Posted"], ["amount", "Received"], ["principalRecovery", "Principal"], ["realizedInterest", "Interest"], ["realizedPenalty", "Penalties"], ["overpaymentLiability", "Overpaid"], ["allocationDelta", "Not explained"]]} />
    <Section title="Split in total" pad><Facts row={d.waterfallTotals} items={[["postedAmount", "Received"], ["principalRecovery", "Principal"], ["realizedInterest", "Interest"], ["realizedPenalty", "Penalties"], ["overpaymentLiability", "Overpaid"], ["allocationDelta", "Not explained"]]} /></Section>
    <Table title="Batches approved with a difference" name="batch-decisions" rows={d.reconciliationOverrides} columns={audit} empty="None in these dates." />
    <Table title="Differences found" name="batch-differences" rows={d.varianceLogs} columns={audit} empty="None in these dates." />
  </>}</State>;
}
function Field({ range }: { range: Range }) {
  const q = useOriginal(["report", "collector", range], (a) => a.collectorReport(range));
  return <State query={q}>{(d) => { const t = d.targetProgress; return <>
    <StatRow items={[{ label: "Due", value: money(Number(t["targetAmount"])), sub: `${text(t["scheduledClientCount"])} clients` }, { label: "Collected", value: money(Number(t["actualAmount"])), sub: `${text(t["progressPercent"])}%`, tone: "success" }, { label: "Waiting for a batch", value: money(Number(t["pendingAmount"])), tone: "warning" }, { label: "Overdue clients", value: text(t["overdueClientCount"]), tone: Number(t["overdueClientCount"]) ? "danger" : "success" }]} />
    {covers(d.filters)}
    <Table title="Overdue" name="overdue" rows={d.overdueWatchlist} columns={[["clientName", "Client"], ["routeCode", "Route"], ["oldestDueOn", "Oldest due"], ["daysOverdue", "Days late"], ["overdueAmount", "Overdue"]]} empty="No assigned client is overdue." />
    <Table title="Instalments due" name="instalments-due" rows={d.assignedClientSchedules} columns={[["clientName", "Client"], ["dueOn", "Due"], ["amountDue", "Due amount"], ["amountPaid", "Paid"], ["remainingAmount", "Left"], ["status", "Status"]]} empty="Nothing falls due for assigned clients in these dates." />
    <Table title="Routes" name="routes" rows={d.routes} columns={[["routeCode", "Route"], ["assignedClientCount", "Clients"], ["targetAmount", "Due"], ["actualAmount", "Collected"], ["pendingAmount", "Waiting"], ["progressPercent", "Progress"]]} empty="No routes yet." />
    <Table title="Cash and mobile money" name="methods" rows={d.paymentMethods} columns={[["paymentMethod", "Method"], ["postedAmount", "Posted"], ["pendingAmount", "Waiting"]]} empty="Nothing collected in these dates." />
    <Table title="Sent from phones" name="sent-from-phones" rows={d.offlineQueue} columns={[["clientName", "Client"], ["amount", "Received"], ["capturedAt", "Taken"], ["syncStatus", "Status"], ["receiptReference", "Receipt"]]} empty="No field collections in these dates." />
  </>; }}</State>;
}

// ---------------------------------------------------------------- Accounting
const groups = [["assets", "Assets"], ["liabilities", "Liabilities"], ["equity", "Equity"], ["income", "Income"], ["expenses", "Expenses"], ["unclassified", "Not classified"]] as const;
export function OriginalAccounting({ me, open }: ScreenProps) {
  const { search, set } = useOriginalSearch(), tab = search.tab ?? "statements";
  return (
    <div className="content-stack"><PageIntro title="Accounting" action={tab === "accounts" ? <Action action="createAccount" me={me} open={open} primary /> : tab === "periods" ? <Action action="createPeriod" me={me} open={open} primary /> : undefined} />
      <Tabs label="Accounting" value={tab} onChange={(id) => set({ tab: id })} tabs={[{ id: "statements", label: "Statements" }, { id: "accounts", label: "Accounts" }, { id: "periods", label: "Periods" }]} />
      {tab === "statements" && <Statements />}{tab === "accounts" && <Accounts me={me} open={open} />}{tab === "periods" && <Periods me={me} open={open} />}
    </div>
  );
}
function Statements() {
  const { range, picker } = useRange(), q = useOriginal(["statements", range], (a) => a.accountingStatements(range));
  return <>{picker}<State query={q}>{(d) => <>
    {!d.complete && <p role="status" className="notice-warning">These statements are not complete: some accounts with money in them have not been classified. An administrator can classify them under Accounts.</p>}
    {covers(d.filters)}
    {!d.byCurrency.length && <p className="list-empty">Nothing has been posted.</p>}
    {d.byCurrency.map((c) => <div className="content-stack" key={c.currency}>
      <Section title={`Totals · ${c.currency}`} pad><Facts row={{ ...Object.fromEntries(Object.entries(c.totals).map(([k, v]) => [typeof v === "boolean" ? k : `${k}Total`, v])) }} items={[["assetsTotal", "Assets"], ["liabilitiesTotal", "Liabilities"], ["equityTotal", "Equity"], ["currentEarningsTotal", "Earnings to date"], ["periodNetIncomeTotal", "Net income in these dates"], ["balanceSheetDifferenceTotal", "Difference"], ["balanced", "Balances"]]} /></Section>
      {groups.filter(([key]) => c[key].length).map(([key, title]) => <Table key={key} title={title} name={key} rows={c[key]} columns={[["name", "Account"], ["code", "Code"], ["asOfBalance", "Balance"], ["periodActivity", "In these dates"]]} />)}
    </div>)}
  </>}</State></>;
}
function Accounts({ me, open }: ScreenProps) {
  const q = useOriginal(["accounting-accounts"], (a) => a.accountingAccounts());
  return <section className="panel list-card"><State query={q}>{(d) => <NativeTable label="Accounts" rows={d} columns={[["name", "Account"], ["code", "Code"], ["category", "Category"], ["normalSide", "Normal side"], ["active", "In use"]]} open={(r) => <Action small action="updateAccount" me={me} open={open} label="Edit" initial={{ ...Object.fromEntries(["code", "name", "category", "normalSide", "active"].map((k) => [k, String(r[k])])), about: text(r["code"]) }} />} />}</State></section>;
}
function Periods({ me, open }: ScreenProps) {
  const q = useOriginal(["accounting-periods"], (a) => a.accountingPeriods());
  return <section className="panel list-card"><State query={q}>{(d) => <NativeTable label="Periods" rows={d} columns={[["label", "Period"], ["dateFrom", "From"], ["dateTo", "To"], ["status", "Status"], ["closedAt", "Closed"], ["closeReason", "Note"]]} empty="No accounting periods yet." open={(r) => (r["status"] === "open" ? <Action small action="closePeriod" me={me} open={open} initial={{ periodId: text(r["id"]), about: text(r["label"]) }} /> : null)} />}</State></section>;
}

// ---------------------------------------------------------------- Audit trail
// The original filters this list by one exact kind of record. These are the kinds its own code writes.
const entities = [["", "Everything"], ["loan", "Loans"], ["loan_application", "Applications"], ["client", "Clients"], ["payment", "Payments"], ["reconciliation", "Batches"], ["collector_assignment", "Assignments"], ["ledger_transaction", "Ledger"], ["loan_product", "Products"], ["accounting_period", "Periods"], ["chart_account", "Accounts"]] as const;
export function OriginalAudit() {
  const { search, set, page } = useOriginalSearch(), type = search.entityType, q = useOriginal(["audit", "all", page, type], (a) => a.audit({ page, ...(type ? { entityType: type } : {}) }));
  const columns: Columns = [["createdAt", "When"], ["actorName", "Who"], ["action", "What happened"], ["entityType", "Record"]];
  const place: Record<string, string> = { loan: "loans", loan_application: "applications", client: "clients" };
  return (
    <div className="content-stack"><PageIntro title="Audit trail" action={<SaveRows name="audit" rows={q.data?.items ?? []} columns={columns} />} />
      <section className="panel list-card">
        <Tabs label="Kind of record" tabs={entities.map(([id, label]) => ({ id, label }))} value={type ?? ""} onChange={(id) => set({ entityType: id || undefined })} />
        <State query={q} rows={8}>{(d) => <><NativeTable label="Audit trail" rows={d.items} columns={columns} empty="Nothing recorded." open={(r) => { const section = place[text(r["entityType"])]; return section && r["entityId"] ? <RecordLink section={section} id={text(r["entityId"])} /> : null; }} /><Pager total={d.total} page={page} size={d.pageSize} set={(p) => set({ page: p })} /></>}</State>
      </section>
    </div>
  );
}
