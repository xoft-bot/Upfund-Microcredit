// Writes the overdue summary for the workspace on Upfund's own address. The page sends totals only (no names) and the signed-in
// person's own Upfund token; Upfund itself says whether that person is staff. Nothing is stored.
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { overdueFigures } from "@/lib/overdue-summary";
import { writeOverdueSummary } from "@/lib/overdue-summary.server";

const upfund = "https://upfund.microcredit.workers.dev";
const headers = { "Access-Control-Allow-Origin": upfund, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Cache-Control": "no-store", Vary: "Origin" };
const reply = (status: number, body: unknown) => Response.json(body, { status, headers });
const session = z.object({ ok: z.literal(true), data: z.object({ role: z.enum(["admin", "manager", "officer", "collector"]) }) });

export const Route = createFileRoute("/api/public/overdue-summary")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers }),
      POST: async ({ request }) => {
        const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        if (!token) return reply(401, { error: "Sign in to Upfund first." });
        const person = await fetch(`${upfund}/api/v1/session`, { headers: { Authorization: `Bearer ${token}` }, redirect: "manual" }).catch(() => null);
        if (!person || person.status >= 500) return reply(503, { error: "Upfund could not confirm who you are." });
        if (!person.ok || !session.safeParse(await person.json().catch(() => null)).success) return reply(403, { error: "Only Upfund staff can read this summary." });
        const figures = overdueFigures.safeParse(await request.json().catch(() => null));
        if (!figures.success) return reply(400, { error: "The figures were not in the expected form." });
        return reply(200, { text: await writeOverdueSummary(figures.data) });
      },
    },
  },
});
