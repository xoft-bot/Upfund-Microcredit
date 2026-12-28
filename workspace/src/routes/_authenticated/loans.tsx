import { createFileRoute } from "@tanstack/react-router";
import { LoansPage } from "@/components/workspace/records";

export const Route = createFileRoute("/_authenticated/loans")({
  head: () => ({
    meta: [
      { title: "Loans — Upfund" },
      { name: "description", content: "Every loan with its balance and status." },
      { property: "og:title", content: "Loans — Upfund" },
      { property: "og:description", content: "Every loan with its balance and status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <LoansPage />,
});
