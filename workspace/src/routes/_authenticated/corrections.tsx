import { createFileRoute } from "@tanstack/react-router";
import { CorrectionsPage } from "@/components/workspace/finance";

export const Route = createFileRoute("/_authenticated/corrections")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Corrections — Upfund" },
      { name: "description", content: "Reversals, write-offs, client credit and refunds." },
      { property: "og:title", content: "Corrections — Upfund" },
      { property: "og:description", content: "Reversals, write-offs, client credit and refunds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <CorrectionsPage />,
});
