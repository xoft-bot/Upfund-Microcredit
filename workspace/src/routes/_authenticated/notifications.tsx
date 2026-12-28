import { createFileRoute } from "@tanstack/react-router";
import { NotificationsPage } from "@/components/workspace/operations";

export const Route = createFileRoute("/_authenticated/notifications")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Notifications — Upfund" },
      { name: "description", content: "Notifications in the Upfund microcredit workspace." },
      { property: "og:title", content: "Notifications — Upfund" },
      { property: "og:description", content: "Notifications in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NotificationsPage,
});
