// Builds the real workspace as plain files for the original Upfund Worker to serve at /upfund/, next to the original app.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { leaveOut, outDirFor, project } from "../host-build";

const here = fileURLToPath(new URL(".", import.meta.url)), outDir = outDirFor("upfund");
export default defineConfig({
  root: here, base: "/upfund/", publicDir: false,
  // Reads only integration/original-host/.env*, never this project's own environment file.
  envDir: here,
  // Real records only: Lovable Cloud, the demo and its invented people are left out.
  plugins: [leaveOut(["src/lib/api/cloud", "src/lib/api/trial", "src/integrations", "src/lib/overdue-summary.server", "src/lib/overdue-summary.functions"], outDir, "the real workspace"), tailwindcss(), react()],
  resolve: { alias: { "@": resolve(project, "src") }, dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-query"] },
  build: { outDir, emptyOutDir: true, sourcemap: false },
});
