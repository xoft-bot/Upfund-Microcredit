// The public sign-in settings for the pages, taken from wrangler.jsonc so the pages and the Worker always use the same Firebase project.
// A value already set in the environment wins. Nothing here is a secret: these are Firebase's public web identifiers.
import { readFileSync } from 'node:fs';

export const DEFAULT_APP_ORIGIN = 'https://upfund.microcredit.workers.dev';

export function releaseEnv(env = process.env, config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')) {
  const { FIREBASE_PROJECT_ID: project, FIREBASE_API_KEY: key } = JSON.parse(config).vars ?? {};
  if (!project || !key) throw new Error('FIREBASE_PROJECT_ID and FIREBASE_API_KEY must be set in wrangler.jsonc.');
  for (const [name, expected] of [['VITE_FIREBASE_PROJECT_ID', project], ['VITE_FIREBASE_API_KEY', key]]) {
    if (env[name] && env[name] !== expected) throw new Error(`${name} does not match wrangler.jsonc: the Worker would refuse every sign-in.`);
  }
  return {
    ...env,
    VITE_FIREBASE_MODE: 'live',
    VITE_FIREBASE_PROJECT_ID: project,
    VITE_FIREBASE_API_KEY: key,
    VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN || `${project}.firebaseapp.com`,
    VITE_UPFUND_HOST: 'true',
    VITE_UPFUND_APP_ORIGINS: env.VITE_UPFUND_APP_ORIGINS || DEFAULT_APP_ORIGIN,
    VITE_UPFUND_CLASSIC_PATH: env.VITE_UPFUND_CLASSIC_PATH || '/',
    VITE_UPFUND_DEMO_PATH: env.VITE_UPFUND_DEMO_PATH ?? '/demo/',
    // Writes the short overdue note on the Overview from totals only. "" shows the figures without a note.
    VITE_UPFUND_SUMMARY_URL: env.VITE_UPFUND_SUMMARY_URL ?? 'https://project--0356e4a3-aa73-4884-a181-0853fa13171e.lovable.app/api/public/overdue-summary',
    // Where the original app sends someone who is not signed in. "" keeps its own sign-in card.
    VITE_UPFUND_WORKSPACE_PATH: env.VITE_UPFUND_WORKSPACE_PATH ?? '/upfund/',
  };
}
