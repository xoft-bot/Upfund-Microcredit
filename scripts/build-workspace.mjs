import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspace = resolve(root, 'workspace');
const vite = resolve(workspace, 'node_modules/vite/bin/vite.js');
if (!existsSync(vite)) {
  console.error('Workspace dependencies are missing. Install them in workspace/ before building.');
  process.exit(1);
}
const result = spawnSync(process.execPath, [
  vite, 'build', '--config', 'integration/original-host/vite.config.ts', '--mode', 'release',
], {
  cwd: workspace,
  stdio: 'inherit',
  env: { ...process.env, UPFUND_SOURCE: root },
});
if (result.error) console.error(result.error.message);
if (result.status !== 0) process.exit(result.status ?? 1);
const demo = spawnSync(process.execPath, [vite, 'build', '--config', 'integration/demo-host/vite.config.ts'], {
  cwd: workspace, stdio: 'inherit', env: { ...process.env, UPFUND_SOURCE: root },
});
if (demo.error) console.error(demo.error.message);
process.exit(demo.status ?? 1);
