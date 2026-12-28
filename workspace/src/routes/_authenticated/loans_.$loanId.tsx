import { createFileRoute } from "@tanstack/react-router";
import { LoanRecordPage } from "@/components/workspace/records";

export const Route = createFileRoute("/_authenticated/loans_/$loanId")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => (typeof search["tab"] === "string" ? { tab: search["tab"] } : {}),
  head: () => ({
    meta: [
      { title: "Loan — Upfund" },
      { name: "description", content: "One loan: schedule, statement and payments." },
      { property: "og:title", content: "Loan — Upfund" },
      { property: "og:description", content: "One loan: schedule, statement and payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RecordPage,
});

function RecordPage() {
  const { loanId } = Route.useParams();
  return <LoanRecordPage key={loanId} loanId={loanId} />;
}
