import { createFileRoute } from "@tanstack/react-router";
import { ApplicationRecordPage } from "@/components/workspace/records";

export const Route = createFileRoute("/_authenticated/applications_/$applicationId")({
  head: () => ({
    meta: [
      { title: "Application — Upfund" },
      { name: "description", content: "One loan application and its checks." },
      { property: "og:title", content: "Application — Upfund" },
      { property: "og:description", content: "One loan application and its checks." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RecordPage,
});

function RecordPage() {
  const { applicationId } = Route.useParams();
  return <ApplicationRecordPage key={applicationId} applicationId={applicationId} />;
}
