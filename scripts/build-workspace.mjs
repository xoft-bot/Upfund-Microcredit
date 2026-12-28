// The redesigned workspace (/upfund/) and its demo (/demo/), after the original app: that build empties client/dist.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { releaseEnv } from './release-env.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspace = resolve(root, 'workspace');
const vite = resolve(workspace, 'node_modules/vite/bin/vite.js');
if (!existsSync(vite)) {
  console.error('Workspace dependencies are missing. Install them in workspace/ before building.');
  process.exit(1);
}
for (const host of ['original-host', 'demo-host']) {
  const result = spawnSync(process.execPath, [
    vite, 'build', '--config', `integration/${host}/vite.config.ts`, '--mode', 'release',
  ], { cwd: workspace, stdio: 'inherit', env: { ...releaseEnv(), UPFUND_SOURCE: root } });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
