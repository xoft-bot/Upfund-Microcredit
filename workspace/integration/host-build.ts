// Shared by the two builds for Upfund's own address: the real workspace (/upfund/) and the demo (/demo/).
import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePath, type Plugin } from "vite";

export const project = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const inside = existsSync(resolve(project, "../cloudflare/worker.ts"));
const source = process.env["UPFUND_SOURCE"] ?? (inside ? resolve(project, "..") : undefined);
export const outDirFor = (name: string) => (source ? resolve(source, "client/dist", name) : resolve(project, `dist-${name}`));

/** Replaces the named parts of this project with a module that refuses, and fails the build if one gets in. */
export function leaveOut(parts: string[], outDir: string, where: string): Plugin {
  const barred = parts.map((p) => normalizePath(resolve(project, p))), refuses = "\0not-in-this-build";
  return {
    name: "leave-out", enforce: "pre",
    async resolveId(id, from) {
      if (id === refuses) return id;
      const found = await this.resolve(id, from, { skipSelf: true });
      return found && barred.some((b) => found.id.startsWith(b)) ? refuses : null;
    },
    load(id) { return id === refuses ? `const refuse = () => { throw new Error('Not part of ${where}'); };\nexport const cloudApi = new Proxy({}, { get: refuse }), trialApi = cloudApi, trial = refuse, supabase = cloudApi, lovable = cloudApi, summariseOverdue = refuse, writeOverdueSummary = refuse;` : null; },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) if (file.type === "chunk") for (const id of Object.keys(file.modules)) if (barred.some((b) => id.startsWith(b)) || id.includes("@supabase")) this.error(`${id} must not be in ${where}`);
    },
    closeBundle() { for (const icon of ["favicon.svg", "apple-touch-icon.png"]) cpSync(resolve(project, "public", icon), resolve(outDir, icon)); },
  };
}
