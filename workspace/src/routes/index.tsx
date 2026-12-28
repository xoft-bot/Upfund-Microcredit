import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
  },
  head: () => ({
    meta: [
      { title: "Upfund — Microcredit operations" },
      { name: "description", content: "Branch-aware microcredit workspace for clients, loans, collections and reporting." },
      { property: "og:title", content: "Upfund — Microcredit operations" },
      { property: "og:description", content: "Branch-aware microcredit workspace for clients, loans, collections and reporting." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
