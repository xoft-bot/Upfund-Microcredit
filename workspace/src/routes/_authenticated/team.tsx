import { createFileRoute } from "@tanstack/react-router";
import { TeamPage } from "@/components/workspace/people";

export const Route = createFileRoute("/_authenticated/team")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Team — Upfund" },
      { name: "description", content: "Staff performance and client assignments." },
      { property: "og:title", content: "Team — Upfund" },
      { property: "og:description", content: "Staff performance and client assignments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <TeamPage />,
});
