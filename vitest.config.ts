import { configDefaults, defineConfig } from 'vitest/config';
// workspace/ has its own packages, tests and runner (see workspace/README.md).
export default defineConfig({ test: { setupFiles: ['./tests/setup-db-guard.ts'], exclude: [...configDefaults.exclude, 'workspace/**'] } });
