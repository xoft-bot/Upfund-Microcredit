import { createFileRoute } from "@tanstack/react-router";
import { FieldPage } from "@/components/workspace/people";

export const Route = createFileRoute("/_authenticated/field")({
  head: () => ({
    meta: [
      { title: "Field collections — Upfund" },
      { name: "description", content: "Payments taken without a connection." },
      { property: "og:title", content: "Field collections — Upfund" },
      { property: "og:description", content: "Payments taken without a connection." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FieldPage />,
});
