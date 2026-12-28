import { createFileRoute } from "@tanstack/react-router";
import { ReconciliationPage } from "@/components/workspace/operations";

export const Route = createFileRoute("/_authenticated/reconciliation")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Reconciliation — Upfund" },
      { name: "description", content: "Reconciliation in the Upfund microcredit workspace." },
      { property: "og:title", content: "Reconciliation — Upfund" },
      { property: "og:description", content: "Reconciliation in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReconciliationPage,
});
