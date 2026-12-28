import { createFileRoute } from "@tanstack/react-router";
import { ClientsPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/clients")({
  head: () => ({
    meta: [
      { title: "Clients — Upfund" },
      { name: "description", content: "Clients in the Upfund microcredit workspace." },
      { property: "og:title", content: "Clients — Upfund" },
      { property: "og:description", content: "Clients in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <ClientsPage />,
});
