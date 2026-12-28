import { createFileRoute } from "@tanstack/react-router";
import { CollectionsPage } from "@/components/workspace/workspace";

export const Route = createFileRoute("/_authenticated/collections")({
  head: () => ({
    meta: [
      { title: "Collections — Upfund" },
      { name: "description", content: "Collections in the Upfund microcredit workspace." },
      { property: "og:title", content: "Collections — Upfund" },
      { property: "og:description", content: "Collections in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CollectionsPage,
});
