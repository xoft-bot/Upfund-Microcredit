import { createFileRoute } from "@tanstack/react-router";
import { readOriginalSearch } from "@/components/workspace/original-parts";
import { OriginalWorkspace } from "@/components/workspace/original-workspace";

// The real workspace. On this site it is not connected and shows no record. The same screens are built for Upfund's own address by
// integration/original-host, where Upfund's own sign-in and API are. No record renders before the original confirms who is asking.
export const Route = createFileRoute("/upfund")({
  ssr: false,
  validateSearch: readOriginalSearch,
  head: () => ({
    meta: [
      { title: "Upfund workspace" },
      {
        name: "description",
        content:
          "Clients, loans, collections and reports for Upfund staff.",
      },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: "Upfund workspace" },
      { property: "og:description", content: "Clients, loans, collections and reports for Upfund staff." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OriginalWorkspace,
});
