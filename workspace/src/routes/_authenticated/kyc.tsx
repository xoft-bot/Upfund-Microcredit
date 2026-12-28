import { createFileRoute } from "@tanstack/react-router";
import { ClientsPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/kyc")({
  head: () => ({
    meta: [
      { title: "Identity checks — Upfund" },
      { name: "description", content: "Identity checks in the Upfund microcredit workspace." },
      { property: "og:title", content: "Identity checks — Upfund" },
      { property: "og:description", content: "Identity checks in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <ClientsPage kycQueue />,
});
