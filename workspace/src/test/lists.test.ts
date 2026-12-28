import { describe, expect, it } from "vitest";
import { matches, pageOf } from "@/lib/api/list";
import type { WorkspaceApi } from "@/lib/api/contract";
import { createTrial } from "@/lib/api/trial/adapter";
import { buildTrial } from "@/lib/api/trial/fixtures";
import { phoneComplete, phoneText } from "@/components/workspace/inputs";

const page = (t: ReturnType<typeof createTrial>): NonNullable<WorkspaceApi["page"]> => t.api.page!;

describe("searching and paging lists", () => {
  it("finds a person by part of a name in any order, a reference, or a phone number written either way", () => {
    expect(matches("nam amina", "Amina Namatovu UPF-1")).toBe(true);
    expect(matches("upf-1", "Amina Namatovu UPF-1")).toBe(true);
    for (const typed of ["0772 123", "+256772123", "772123456"]) expect(matches(typed, "Amina UPF-1", "0772 123 456")).toBe(true);
    expect(matches("0772 999", "Amina UPF-1", "0772 123 456")).toBe(false);
  });
  it("pages cover every loan once, and the totals agree with the whole book whatever the page", async () => {
    const t = createTrial(buildTrial(Date.now()), { delay: 0 }); t.actAs("st-admin");
    const all = (await t.api.loans()).filter((l) => l.status === "active" || l.status === "overdue"), seen: string[] = [];
    for (let offset = 0; ; offset += 5) { const p = await page(t)("loans", { status: "open", sort: "due", limit: 5, offset }); expect([p.total, p.amount]).toEqual([all.length, all.reduce((s, l) => s + l.totalOutstanding, 0)]); if (!p.rows.length) break; seen.push(...p.rows.map((l) => l.id)); }
    expect([...seen].sort()).toEqual(all.map((l) => l.id).sort());
  });
  it("keeps a page inside the person's own branch", async () => {
    const t = createTrial(buildTrial(Date.now()), { delay: 0 }); t.actAs("st-manager");
    const p = await page(t)("loans", { limit: 500 });
    expect(p.rows.length).toBeGreaterThan(0); expect(new Set(p.rows.map((l) => l.branchName))).toEqual(new Set(["Kampala Central"]));
  });
  it("a cancelled search ends without an answer", async () => {
    const t = createTrial(buildTrial(Date.now()), { delay: 20 }), stop = new AbortController(), asked = page(t)("clients", { limit: 5, q: "a" }, stop.signal);
    stop.abort(); await expect(asked).rejects.toMatchObject({ name: "AbortError" });
  });
  it("an adapter that only gives whole lists gets the same page", async () => {
    const t = createTrial(buildTrial(Date.now()), { delay: 0 }); t.actAs("st-admin");
    const query = { status: "overdue", sort: "due" as const, limit: 3 };
    expect(pageOf("loans", { loans: await t.api.loans() }, query)).toEqual(await page(t)("loans", query));
  });
});
describe("phone numbers", () => {
  it("are spaced as typed and only complete with ten digits, or +256 and nine", () => {
    expect([phoneText("0772123456"), phoneText("+256772123456"), phoneText("256772123456")]).toEqual(["0772 123 456", "+256 772 123 456", "+256 772 123 456"]);
    expect([phoneComplete("0772 123 456"), phoneComplete("+256 772 123 456"), phoneComplete("077212345")]).toEqual([true, true, false]);
  });
});
