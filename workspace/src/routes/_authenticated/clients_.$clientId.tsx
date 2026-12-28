import { createFileRoute } from "@tanstack/react-router";
import { ClientRecordPage } from "@/components/workspace/records";

export const Route = createFileRoute("/_authenticated/clients_/$clientId")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Client — Upfund" },
      { name: "description", content: "One client: loans, documents and history." },
      { property: "og:title", content: "Client — Upfund" },
      { property: "og:description", content: "One client: loans, documents and history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RecordPage,
});

function RecordPage() {
  const { clientId } = Route.useParams();
  return <ClientRecordPage key={clientId} clientId={clientId} />;
}
