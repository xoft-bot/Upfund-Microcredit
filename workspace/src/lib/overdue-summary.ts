// What the short overdue summary may be written from: totals only, never a name, phone number or loan reference.
import { z } from "zod";

/** A loan counts as newly overdue for this many days. */
export const NEW_OVERDUE_DAYS = 7;
const amount = z.number().finite().min(0).max(1e13), whole = z.number().int().min(0).max(1_000_000);
export const overdueFigures = z.strictObject({
  newCount: whole.min(1), newAmount: amount, allCount: whole, allAmount: amount,
  /** The newest-overdue loans with the most owing, largest first. */
  largest: z.array(z.strictObject({ days: z.number().int().min(1).max(NEW_OVERDUE_DAYS), amount })).max(3),
});
export type OverdueFigures = z.infer<typeof overdueFigures>;
export interface OverdueRow { id: string; name: string; days: number; amount: number }

const ugx = (n: number) => `UGX ${Math.round(n).toLocaleString("en-US")}`;
const loans = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "loan" : "loans"}`;

/** Splits a whole overdue list into the new ones and the totals. Amounts are the ones the records supplied. */
export function newlyOverdue(all: OverdueRow[]): { rows: OverdueRow[]; figures: OverdueFigures | null } {
  const sum = (list: OverdueRow[]) => list.reduce((s, r) => s + r.amount, 0);
  const fresh = all.filter((r) => r.days >= 1 && r.days <= NEW_OVERDUE_DAYS).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  const rows = fresh.slice(0, 3);
  return { rows, figures: fresh.length ? { newCount: fresh.length, newAmount: sum(fresh), allCount: all.length, allAmount: sum(all), largest: rows.map(({ days, amount: a }) => ({ days, amount: a })) } : null };
}

export const instructions = "You write one short note for loan staff at a microcredit company in Uganda. Write one or two plain sentences, at most 40 words, about the loans that became overdue in the last 7 days: how many, how much, and which to follow up first by size. Use only the figures given, copied exactly as written. Do not calculate, round, compare with other periods, guess at reasons, or mention names. No heading, list or markdown.";
export function factsFor(f: OverdueFigures): string {
  return [`Became overdue in the last ${NEW_OVERDUE_DAYS} days: ${loans(f.newCount)}, ${ugx(f.newAmount)}.`, `All overdue loans: ${loans(f.allCount)}, ${ugx(f.allAmount)}.`,
    `Largest of the new ones, biggest first: ${f.largest.map((l) => `a loan of ${ugx(l.amount)}, ${l.days} ${l.days === 1 ? "day" : "days"} overdue`).join("; ")}.`].join("\n");
}
/** Staff act on these figures, so a sentence holding any number that was not in the facts is thrown away. */
export function onlyKnownNumbers(text: string, f: OverdueFigures): boolean {
  const numbers = (t: string) => t.match(/\d[\d,]*(?:\.\d+)?/g)?.map((n) => n.replaceAll(",", "")) ?? [];
  const known = new Set(numbers(factsFor(f)));
  return text.trim().length > 0 && text.length <= 600 && numbers(text).every((n) => known.has(n));
}
/** The demo's stand-in: fixed wording, no AI and no request. */
export const exampleSummary = (f: OverdueFigures) => `${loans(f.newCount)} became overdue in the last ${NEW_OVERDUE_DAYS} days, ${ugx(f.newAmount)} in total. Start with the largest, ${ugx(f.largest[0]?.amount ?? f.newAmount)}.`;
