import { afterEach, describe, expect, it, vi } from "vitest";
import { factsFor, newlyOverdue, onlyKnownNumbers, overdueFigures } from "@/lib/overdue-summary";

const all = [{ id: "a", name: "Grace Nansubuga", days: 3, amount: 400000 }, { id: "b", name: "Peter Okello", days: 7, amount: 900000 }, { id: "c", name: "Old Loan", days: 8, amount: 5000000 }];
describe("the summary of new overdue loans", () => {
  it("counts loans up to 7 days overdue as new and the rest only in the total", () => expect(newlyOverdue(all).figures).toEqual({ newCount: 2, newAmount: 1300000, allCount: 3, allAmount: 6300000, largest: [{ days: 7, amount: 900000 }, { days: 3, amount: 400000 }] }));
  it("asks for nothing when no loan is newly overdue", () => expect(newlyOverdue([all[2]!]).figures).toBeNull());
  it("never gives the AI a name", () => { const f = newlyOverdue(all).figures!; for (const r of all) expect(factsFor(f)).not.toContain(r.name.split(" ")[0]); expect(overdueFigures.safeParse({ ...f, name: "Grace" }).success).toBe(false); });
  it("throws away a sentence with a figure that is not in the records", () => {
    const f = newlyOverdue(all).figures!;
    expect(onlyKnownNumbers("2 loans became overdue, UGX 1,300,000. Start with UGX 900,000.", f)).toBe(true);
    expect(onlyKnownNumbers("2 loans became overdue, UGX 1,350,000.", f)).toBe(false);
  });
});

// Upfund's answer and the writer are stand-ins: no request leaves this test.
const write = vi.fn(async () => "2 loans became overdue.");
vi.mock("@/lib/overdue-summary.server", () => ({ writeOverdueSummary: write }));
const { Route } = await import("@/routes/api/public/overdue-summary");
const post = (Route.options.server as unknown as { handlers: { POST: (x: { request: Request }) => Promise<Response> } }).handlers.POST;
const ask = (token: string | null, body: unknown = newlyOverdue(all).figures) => post({ request: new Request("https://app.example/api/public/overdue-summary", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }) });
const upfundSays = (status: number, role?: string) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(role ? { ok: true, data: { role } } : { ok: false }, { status })));
describe("who may ask for the summary from Upfund's own address", () => {
  afterEach(() => { vi.unstubAllGlobals(); write.mockClear(); });
  it("writes it for staff Upfund recognises", async () => { upfundSays(200, "officer"); const r = await ask("a.b.c"); expect([r.status, await r.json()]).toEqual([200, { text: "2 loans became overdue." }]); });
  it("refuses everyone else before anything is written", async () => {
    upfundSays(401); expect((await ask(null)).status).toBe(401); expect((await ask("a.b.c")).status).toBe(403);
    upfundSays(200, "client"); expect((await ask("a.b.c")).status).toBe(403);
    upfundSays(200, "manager"); expect((await ask("a.b.c", { ...newlyOverdue(all).figures, name: "Grace" })).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
  });
});
