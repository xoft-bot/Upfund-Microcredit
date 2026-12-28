import { createFileRoute } from "@tanstack/react-router";
import { AuditPage } from "@/components/workspace/management";

export const Route = createFileRoute("/_authenticated/audit")({
  head: () => ({
    meta: [
      { title: "Audit trail — Upfund" },
      { name: "description", content: "Audit trail in the Upfund microcredit workspace." },
      { property: "og:title", content: "Audit trail — Upfund" },
      { property: "og:description", content: "Audit trail in the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuditPage,
});
