import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/workspace/management";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Upfund" },
      { name: "description", content: "Settings in the Upfund microcredit workspace." },
      { property: "og:title", content: "Settings — Upfund" },
      { property: "og:description", content: "Settings in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});
