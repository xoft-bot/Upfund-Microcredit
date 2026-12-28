import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/components/workspace/operations";

export const Route = createFileRoute("/_authenticated/calendar")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Calendar — Upfund" },
      { name: "description", content: "Calendar in the Upfund microcredit workspace." },
      { property: "og:title", content: "Calendar — Upfund" },
      { property: "og:description", content: "Calendar in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CalendarPage,
});
