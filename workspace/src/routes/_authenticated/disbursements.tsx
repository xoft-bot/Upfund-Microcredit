import { createFileRoute } from "@tanstack/react-router";
import { ApplicationsPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/disbursements")({
  head: () => ({
    meta: [
      { title: "Payouts — Upfund" },
      { name: "description", content: "Payouts in the Upfund microcredit workspace." },
      { property: "og:title", content: "Payouts — Upfund" },
      { property: "og:description", content: "Payouts in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <ApplicationsPage queue="disbursements" />,
});
