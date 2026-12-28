// Builds the demo as plain files for the original Upfund Worker to serve at /demo/. It is a folder of its own, apart from the real workspace.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { leaveOut, outDirFor, project } from "../host-build";

const here = fileURLToPath(new URL(".", import.meta.url)), outDir = outDirFor("demo");
export default defineConfig({
  root: here, base: "/demo/", publicDir: false, envDir: here,
  // Nothing set outside may point the demo at a real service.
  define: {
    "import.meta.env.VITE_ALLOW_TRIAL": JSON.stringify("true"), "import.meta.env.VITE_UPFUND_SIGN_IN_PATH": JSON.stringify("/upfund/"),
    "import.meta.env.VITE_UPFUND_HOST": JSON.stringify("false"),
  },
  envPrefix: "DEMO_ONLY_",
  plugins: [leaveOut(["src/lib/api/cloud", "src/integrations", "src/lib/overdue-summary.server", "src/lib/overdue-summary.functions"], outDir, "the demo"), tailwindcss(), react()],
  resolve: { alias: { "@": resolve(project, "src") }, dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-query"] },
  build: { outDir, emptyOutDir: true, sourcemap: false },
});
