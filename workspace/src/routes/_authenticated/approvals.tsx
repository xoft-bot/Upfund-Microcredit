import { createFileRoute } from "@tanstack/react-router";
import { ApplicationsPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/approvals")({
  head: () => ({
    meta: [
      { title: "Approvals — Upfund" },
      { name: "description", content: "Approvals in the Upfund microcredit workspace." },
      { property: "og:title", content: "Approvals — Upfund" },
      { property: "og:description", content: "Approvals in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <ApplicationsPage queue="approvals" />,
});
