import { createFileRoute } from "@tanstack/react-router";
import { MessagesPage } from "@/components/workspace/people";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({
    meta: [
      { title: "Messages — Upfund" },
      { name: "description", content: "Reminders sent to clients." },
      { property: "og:title", content: "Messages — Upfund" },
      { property: "og:description", content: "Reminders sent to clients." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <MessagesPage />,
});
