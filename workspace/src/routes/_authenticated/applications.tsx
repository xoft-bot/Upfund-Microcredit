import { createFileRoute } from "@tanstack/react-router";
import { ApplicationsPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/applications")({
  head: () => ({
    meta: [
      { title: "Applications — Upfund" },
      { name: "description", content: "Applications in the Upfund microcredit workspace." },
      { property: "og:title", content: "Applications — Upfund" },
      { property: "og:description", content: "Applications in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <ApplicationsPage />,
});
