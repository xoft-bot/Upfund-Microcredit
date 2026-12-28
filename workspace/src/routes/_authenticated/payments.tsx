import { createFileRoute } from "@tanstack/react-router";
import { PaymentsPage } from "@/components/workspace/records";

export const Route = createFileRoute("/_authenticated/payments")({
  head: () => ({
    meta: [
      { title: "Payments — Upfund" },
      { name: "description", content: "Every payment received, with receipts." },
      { property: "og:title", content: "Payments — Upfund" },
      { property: "og:description", content: "Every payment received, with receipts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <PaymentsPage />,
});
