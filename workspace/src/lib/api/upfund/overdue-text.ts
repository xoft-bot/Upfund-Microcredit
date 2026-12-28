// The only request of the real workspace that leaves Upfund. It carries totals (no names or references) and the person's own token,
// which the receiver shows to Upfund to learn whether they are staff. A failure only means there is no note.
import { z } from "zod";
import type { OverdueFigures } from "@/lib/overdue-summary";
import type { UpfundConnection } from "./config";

export async function writeUpfundOverdueText(url: string | null, config: UpfundConnection, figures: OverdueFigures, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (!url) return null;
  const session = config.signal?.(), token = await config.getToken();
  if (!token) return null;
  const response = await fetcher(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(figures), credentials: "omit", redirect: "error", cache: "no-store", ...(session ? { signal: session } : {}) }).catch(() => null);
  if (!response?.ok) return null;
  const reply = z.object({ text: z.string().max(600).nullable() }).safeParse(await response.json().catch(() => null));
  return reply.success ? reply.data.text : null;
}
