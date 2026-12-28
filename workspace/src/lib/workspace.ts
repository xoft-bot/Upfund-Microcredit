// The one gateway between the screens and the data. Every read and every action goes through here to the chosen adapter
// (src/lib/api/cloud.ts or src/lib/api/trial), so a new backend is one more adapter and no screen changes.
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { cloudApi } from "./api/cloud";
import { toApiError, type ListName, type ListQuery, type ListRows, type Page, type ParRange, type WorkspaceApi } from "./api/contract";
import { pageOf, sourcesFor, type ListSource } from "./api/list";
import { isTrial, session } from "./api/mode";
import { isUpfund } from "./api/upfund/config";
import type { OverdueFigures } from "./overdue-summary";

export * from "./api/contract";
export { has, isTrial } from "./api/mode";

async function api(): Promise<WorkspaceApi> {
  if (isUpfund()) return (await import("./api/upfund/adapter")).upfund().api;
  // Loaded only when trial data is chosen, so the published app never downloads it.
  return isTrial() ? (await import("./api/trial/adapter")).trialApi : cloudApi;
}
async function call<T>(work: (a: WorkspaceApi) => Promise<T>): Promise<T> {
  try {
    return await work(await api());
  } catch (error) {
    const problem = toApiError(error);
    if (problem.code === "UNAUTHENTICATED") session.set(true);
    throw problem;
  }
}
/** Only a lost connection is worth repeating by itself; a refusal is an answer. Trial failures are shown at once so they can be reviewed. */
const retry = (count: number, error: Error) => !isTrial() && count < 2 && ["NETWORK", "TIMEOUT", "UNKNOWN"].includes(toApiError(error).code);

export const meQuery = queryOptions({ queryKey: ["me"], retry, queryFn: () => call((a) => a.me()) });
export const teamQuery = queryOptions({ queryKey: ["team"], retry, queryFn: () => call((a) => a.team()) });

/** Names, products and rules change rarely, so they are kept longer. Any change made here refreshes them at once. */
const steady = { staleTime: 5 * 60_000 };
function read<T>(name: string, work: (a: WorkspaceApi) => Promise<T>, ...args: (string | number)[]) {
  return queryOptions({ queryKey: ["portfolio", name, ...args], retry, queryFn: () => call(work) });
}
export const summaryQuery = read("summary", (a) => a.summary());
export const productsQuery = { ...read("products", (a) => a.products()), ...steady };
export const clientsQuery = read("clients", (a) => a.clients());
export const applicationsQuery = read("applications", (a) => a.applications());
export const loansQuery = read("loans", (a) => a.loans());
export const paymentsQuery = read("payments", (a) => a.payments());
export const calendarQuery = read("calendar", (a) => a.calendar());
export const reconciliationsQuery = read("reconciliations", (a) => a.reconciliations());
export const notificationsQuery = read("notifications", (a) => a.notifications());
export const auditQuery = read("audit", (a) => a.audit());
export const journalQuery = read("journal", (a) => a.journal());
export const financeQuery = read("finance", (a) => a.finance());
export const settingsQuery = { ...read("settings", (a) => a.settings()), ...steady };
export const reversalRequestsQuery = read("reversal-requests", (a) => a.reversalRequests());
export const scorecardQuery = read("scorecard", (a) => a.scorecard());
export const directoryQuery = { ...read("directory", (a) => a.directory()), ...steady };
export const activityQuery = read("activity", (a) => a.activity());
export const branchesQuery = { ...read("branches", (a) => a.branches()), ...steady };
export const correctionsQuery = read("corrections", (a) => a.corrections());
/** Asked once for the same totals in a visit: each request costs AI credits. */
export const overdueTextQuery = (figures: OverdueFigures | null) => queryOptions({ queryKey: ["overdue-text", figures], enabled: figures !== null, retry: false, staleTime: Infinity, refetchOnWindowFocus: false, queryFn: () => call((a) => a.overdueText(figures!)) });
export const bankQuery = read("bank", (a) => a.bank());
export const messagesQuery = read("messages", (a) => a.messages());
export const jobsQuery = read("jobs", (a) => a.jobs());
export const parTrendQuery = (range: ParRange) => read("par-trend", (a) => a.parTrend(range), range);
export const statementQuery = (loanId: string) => read("statement", (a) => a.statement(loanId), loanId);
export const clientRecordQuery = (id: string) => read("client-record", (a) => a.clientRecord(id), id);
export const applicationRecordQuery = (id: string) => read("application-record", (a) => a.applicationRecord(id), id);
export const loanRecordQuery = (id: string) => read("loan-record", (a) => a.loanRecord(id), id);
export const receiptQuery = (id: string) => read("receipt", (a) => a.receipt(id), id);
export const financialsQuery = (from: string, to: string) => read("financials", (a) => a.financials({ from, to }), from, to);
export const quoteQuery = (productId: string, amount: number, startOn: string) => read("quote", (a) => a.quote({ productId, amount, startOn }), productId, amount, startOn);
/** How one payment would be split under each payment order, worked out behind the gateway on an example loan. No record is read or changed. */
export const allocationExampleQuery = (scope: string, amount: number, penalty: number) => read("allocation-example", (a) => a.allocationExample(scope, amount, penalty), scope, amount, penalty);

const whole = { clients: clientsQuery, loans: loansQuery, applications: applicationsQuery, payments: paymentsQuery };
async function readPage<K extends ListName>(name: K, query: ListQuery, client: QueryClient, signal?: AbortSignal): Promise<Page<ListRows[K]>> {
  const a = await api();
  if (a.page) return call((x) => x.page!(name, query, signal));
  // This adapter only hands over whole lists: share one copy between every page and search made from it.
  const src: ListSource = {};
  await Promise.all(sourcesFor(name, query).map(async (list) => { Object.assign(src, { [list]: await client.fetchQuery({ ...(whole[list] as typeof clientsQuery), staleTime: 15_000 }) }); }));
  return pageOf(name, src, query);
}
/** One screenful of a list, searched and filtered. A newer search cancels the one before it. */
export const pageQuery = <K extends ListName>(name: K, query: ListQuery) =>
  queryOptions({ queryKey: ["portfolio", "page", name, query] as const, retry, queryFn: ({ signal, client }) => readPage(name, query, client, signal) });
/** Every row that matches, fetched in batches: for exports. */
export async function readAll<K extends ListName>(client: QueryClient, name: K, query: Omit<ListQuery, "limit" | "offset">, progress?: (done: number, total: number) => void): Promise<ListRows[K][]> {
  const rows: ListRows[K][] = [];
  for (;;) {
    const page = await readPage(name, { ...query, limit: 500, offset: rows.length }, client);
    rows.push(...page.rows); progress?.(rows.length, page.total);
    if (!page.rows.length || rows.length >= page.total) return rows;
  }
}

/** A fresh request key. Create it when a form opens and reuse it for every retry of that form, so a repeat never posts twice. */
export const newRequestKey = () => crypto.randomUUID();

type ActionName = { [K in Exclude<keyof WorkspaceApi, "page">]: WorkspaceApi[K] extends (...args: never[]) => Promise<unknown> ? K : never }[Exclude<keyof WorkspaceApi, "page">];
function act<K extends ActionName>(name: K): WorkspaceApi[K] {
  return ((input: never) => call((a) => (a[name] as (d: never) => Promise<unknown>)(input))) as unknown as WorkspaceApi[K];
}
export const actions = {
  registerClient: act("registerClient"), submitKyc: act("submitKyc"), decideKyc: act("decideKyc"), createApplication: act("createApplication"),
  moveApplication: act("moveApplication"), payOut: act("payOut"), recordPayment: act("recordPayment"), reversePayment: act("reversePayment"),
  writeOff: act("writeOff"), applyLateFees: act("applyLateFees") as (input: void) => Promise<unknown>, submitReconciliation: act("submitReconciliation"), decideReconciliation: act("decideReconciliation"),
  markNotificationsRead: act("markNotificationsRead") as (input: void) => Promise<unknown>, saveProduct: act("saveProduct"), confirmProduct: act("confirmProduct"), saveSetting: act("saveSetting"),
  setStaffRoles: act("setStaffRoles"), grantStaff: act("grantStaff"), setBranch: act("setBranch"), saveBranch: act("saveBranch"), addStaff: act("addStaff"),
  updateStaff: act("updateStaff"), assignClients: act("assignClients"), addDocument: act("addDocument"), reviewDocument: act("reviewDocument"),
  addGuarantor: act("addGuarantor"), setGuarantor: act("setGuarantor"), addCollateral: act("addCollateral"), releaseCollateral: act("releaseCollateral"),
  saveRisk: act("saveRisk"), recordRecovery: act("recordRecovery"), requestRefund: act("requestRefund"), decideRefund: act("decideRefund"),
  applyCredit: act("applyCredit"), recordTransfer: act("recordTransfer"), importBankLines: act("importBankLines"), matchBankLine: act("matchBankLine"),
  explainBankLine: act("explainBankLine"), unmatchBankLine: act("unmatchBankLine"), sendMessage: act("sendMessage"), runJob: act("runJob"),
};

/** Native original workflows use the same gateway and never fall back to another adapter. */
export async function originalApi() {
  return call(async (a) => { if (a.kind !== "upfund" || !a.original) throw new (await import("./api/contract")).ApiError("NOT_AVAILABLE", "Connect the local original Upfund API to use these workflows."); return a.original; });
}

export const readOriginalNotifications = () => call((a) => a.notifications());
