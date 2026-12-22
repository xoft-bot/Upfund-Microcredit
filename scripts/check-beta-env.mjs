import { readFileSync } from 'node:fs';

const required = [
  'DATABASE_URL',
  'BETA_SUPABASE_PROJECT_REF',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
];

const missing = required.filter((key) => {
  const value = process.env[key]?.trim();
  return !value || value.startsWith('REPLACE_WITH_');
});

if (process.env.VITE_FIREBASE_MODE !== 'live') missing.push('VITE_FIREBASE_MODE=live');

const cloudflareConfig = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const configuredHyperdriveId = cloudflareConfig.hyperdrive?.find((binding) => binding.binding === 'HYPERDRIVE')?.id;
if (!/^[a-f0-9]{32}$/i.test(configuredHyperdriveId ?? '')) missing.push('Hyperdrive binding ID in wrangler.jsonc');
if (cloudflareConfig.vars?.FIREBASE_PROJECT_ID !== process.env.VITE_FIREBASE_PROJECT_ID) missing.push('matching Firebase project ID in wrangler.jsonc');
if (cloudflareConfig.vars?.FIREBASE_API_KEY !== process.env.VITE_FIREBASE_API_KEY) missing.push('matching Firebase Web API key in wrangler.jsonc');

if (missing.length) {
  console.error(`Beta build configuration is incomplete: ${[...new Set(missing)].join(', ')}. Fill the ignored .env.beta file first.`);
  process.exitCode = 1;
}
