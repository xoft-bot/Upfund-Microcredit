import { createFileRoute } from "@tanstack/react-router";
import { AccountingPage } from "@/components/workspace/finance";

export const Route = createFileRoute("/_authenticated/accounting")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Accounting — Upfund" },
      { name: "description", content: "Trial balance, journal and financial statements." },
      { property: "og:title", content: "Accounting — Upfund" },
      { property: "og:description", content: "Trial balance, journal and financial statements." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <AccountingPage />,
});
