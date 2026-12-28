import { createFileRoute } from "@tanstack/react-router";
import { ProductsPage } from "@/components/workspace/finance";

export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({
    meta: [
      { title: "Loan products — Upfund" },
      { name: "description", content: "Loan products and a repayment calculator." },
      { property: "og:title", content: "Loan products — Upfund" },
      { property: "og:description", content: "Loan products and a repayment calculator." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <ProductsPage />,
});
