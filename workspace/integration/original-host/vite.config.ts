// Builds the real workspace as plain files for the original Upfund Worker to serve at /upfund/, next to the original app.
// The Worker, its API, its wrangler.jsonc and the original client are not changed.
import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url)), project = resolve(here, "../.."), inside = existsSync(resolve(project, "../cloudflare/worker.ts")), source = process.env["UPFUND_SOURCE"] ?? (inside ? resolve(project, "..") : undefined);
const outDir = source ? resolve(source, "client/dist/upfund") : resolve(project, "dist-upfund");

/** Real records only: Lovable Cloud, the demo and its invented people are replaced by a module that refuses, and the build fails if one gets in. */
function realRecordsOnly(): Plugin {
  const barred = [resolve(project, "src/lib/api/cloud"), resolve(project, "src/lib/api/trial"), resolve(project, "src/integrations")].map(normalizePath);
  const refuses = "\0not-in-this-build";
  return {
    name: "real-records-only", enforce: "pre",
    async resolveId(id, from) {
      if (id === refuses) return id;
      const found = await this.resolve(id, from, { skipSelf: true });
      return found && barred.some((b) => found.id.startsWith(b)) ? refuses : null;
    },
    load(id) { return id === refuses ? "const refuse = () => { throw new Error('Not part of the real workspace'); };\nexport const cloudApi = new Proxy({}, { get: refuse }), trialApi = cloudApi, trial = refuse;" : null; },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) if (file.type === "chunk") for (const id of Object.keys(file.modules)) if (barred.some((b) => id.startsWith(b)) || id.includes("@supabase")) this.error(`${id} must not be in the real workspace`);
    },
    closeBundle() { for (const icon of ["favicon.svg", "apple-touch-icon.png"]) cpSync(resolve(project, "public", icon), resolve(outDir, icon)); },
  };
}
export default defineConfig({
  root: here, base: "/upfund/", publicDir: false,
  // Reads only integration/original-host/.env*, never this project's own environment file.
  envDir: here,
  plugins: [realRecordsOnly(), tailwindcss(), react()],
  resolve: { alias: { "@": resolve(project, "src") }, dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-query"] },
  build: { outDir, emptyOutDir: true, sourcemap: false },
});
