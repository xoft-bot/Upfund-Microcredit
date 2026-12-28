import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/components/workspace/management";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Upfund" },
      { name: "description", content: "Reports in the Upfund microcredit workspace." },
      { property: "og:title", content: "Reports — Upfund" },
      { property: "og:description", content: "Reports in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReportsPage,
});
