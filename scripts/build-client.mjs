// The original app for the Cloudflare release, with the same sign-in settings as the Worker.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { releaseEnv } from './release-env.mjs';

const result = spawnSync(process.execPath, [
  'node_modules/vite/bin/vite.js', 'build', '--config', 'client/vite.config.ts', '--configLoader', 'runner', '--mode', 'production',
], { cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: 'inherit', env: releaseEnv() });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
