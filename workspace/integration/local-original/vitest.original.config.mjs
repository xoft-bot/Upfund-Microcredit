// Runs the original's own test files, unmodified, with only the database driver replaced by the embedded database.
const source = process.env.UPFUND_SOURCE;
if (!source) throw new Error("Set UPFUND_SOURCE to the original checkout.");
export default {
  root: source,
  resolve: { alias: [{ find: /^pg$/, replacement: new URL("./pg-embedded.mjs", import.meta.url).pathname }] },
  test: {
    setupFiles: ["./tests/setup-db-guard.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "workspace/**"],
    env: { DATABASE_URL: "postgresql://embedded@127.0.0.1:1/embedded", UPFUND_SOURCE: source, UPFUND_EMBEDDED_IMAGE: process.env.UPFUND_EMBEDDED_IMAGE },
    maxWorkers: 2, minWorkers: 1, testTimeout: 30_000, hookTimeout: 60_000,
    server: { deps: { inline: [/pg-embedded/] } },
  },
};
