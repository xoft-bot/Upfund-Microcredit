// The demo as plain files, for Upfund's own address at /demo/: invented people and money only, no server, sign-in or real record.
// Built by integration/demo-host. Places are kept after the # so a reload works without any change to Upfund's Worker.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createHashHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { Launch } from "@/components/brand/logo";
import { routeTree } from "@/routeTree.gen";
import "@/styles.css";
import { PwaInstallPrompt } from '../../../client/src/components/PwaInstallPrompt';

// This page already has its own <html>; the server's one is not needed.
delete (routeTree.options as { shellComponent?: unknown }).shellComponent;
export function start(box: HTMLElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000 } } });
  const router = createRouter({ routeTree, context: { queryClient }, history: createHashHistory(), scrollRestoration: true });
  createRoot(box).render(<StrictMode><Launch /><QueryClientProvider client={queryClient}><RouterProvider router={router as never} /></QueryClientProvider><PwaInstallPrompt /></StrictMode>);
}
