// The page Upfund's own address serves: the real workspace alone, without Lovable's server, Lovable Cloud, the demo or any invented record.
// It is built by integration/original-host/vite.config.ts into the original repository's client/dist/upfund folder.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Navigate, Outlet, RouterProvider } from "@tanstack/react-router";
import { Launch } from "@/components/brand/logo";
import { readOriginalSearch } from "@/components/workspace/original-parts";
import { OriginalWorkspace } from "@/components/workspace/original-workspace";
import "@/styles.css";
import { PwaInstallPrompt } from '../../../client/src/components/PwaInstallPrompt';

const Home = () => <Navigate to={"/upfund" as never} replace />;
const root = createRootRoute({ component: Outlet, notFoundComponent: Home });
const workspace = createRoute({ getParentRoute: () => root, path: "/upfund", validateSearch: readOriginalSearch, component: OriginalWorkspace });
// The address keeps its closing slash, so a reload finds the folder Upfund's Worker serves.
const router = createRouter({ routeTree: root.addChildren([workspace]), trailingSlash: "always", scrollRestoration: true });
export function start(box: HTMLElement) {
  createRoot(box).render(<StrictMode><Launch /><QueryClientProvider client={new QueryClient()}><RouterProvider router={router as never} /></QueryClientProvider><PwaInstallPrompt /></StrictMode>);
}
