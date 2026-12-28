import { createFileRoute } from "@tanstack/react-router";
import { OverviewPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/overview")({
  head: () => ({
    meta: [
      { title: "Portfolio overview — Upfund" },
      { name: "description", content: "Portfolio overview in the Upfund microcredit workspace." },
      { property: "og:title", content: "Portfolio overview — Upfund" },
      { property: "og:description", content: "Portfolio overview in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OverviewPage,
});
