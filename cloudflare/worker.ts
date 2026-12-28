import process from 'node:process';
import { verifyFirebaseIdToken } from './firebaseAuth.js';
import type { WorkerRouter } from './workerRouter.js';

interface HyperdriveBinding {
  connectionString: string;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  HYPERDRIVE?: HyperdriveBinding;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_API_KEY?: string;
  CORS_ORIGINS?: string;
  OVERDUE_SCHEDULER_ENABLED?: string;
  OVERDUE_SCHEDULER_ACTOR_USER_ID?: string;
}

let apiHandler: Promise<WorkerRouter> | undefined;
let apiInitializationError: unknown;

function safeErrorDescription(error: unknown): string {
  if (!(error instanceof Error)) return 'UnknownError';
  const message = error.message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'postgresql://[redacted]')
    .replace(/(password|passwd|pwd)=([^&\s]+)/gi, '$1=[redacted]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted-api-key]')
    .slice(0, 500);
  const frames = error.stack?.split('\n').slice(1, 5).join(' | ')
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'postgresql://[redacted]')
    .replace(/(password|passwd|pwd)=([^&\s]+)/gi, '$1=[redacted]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted-api-key]');
  return `${error.name}: ${message}${frames ? ` | ${frames}` : ''}`;
}

function configureDatabase(env: Env): void {
  if (!env.HYPERDRIVE?.connectionString) throw new Error('HYPERDRIVE_NOT_CONFIGURED');

  // Set runtime configuration before loading server modules: server/db.ts
  // creates its pg Pool during module initialization.
  process.env.APP_ENV = 'production';
  process.env.CLOUDFLARE_WORKER = 'true';
  process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
}

function configureRuntime(env: Env): void {
  configureDatabase(env);
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_API_KEY) throw new Error('FIREBASE_NOT_CONFIGURED');
  process.env.FIREBASE_PROJECT_ID = env.FIREBASE_PROJECT_ID;
  process.env.FIREBASE_API_KEY = env.FIREBASE_API_KEY;
  process.env.FIREBASE_AUTH_MODE = 'live';
  process.env.CORS_ORIGINS = env.CORS_ORIGINS ?? '';
}

async function createApiHandler(env: Env): Promise<WorkerRouter> {
  configureRuntime(env);
  const { buildWorkerRoutes } = await import('./workerRoutes.js');
  return buildWorkerRoutes({
    tokenVerifier: async (token) => {
      const identity = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID!, env.FIREBASE_API_KEY!);
      return identity as never;
    },
  });
}

function isApiRequest(url: URL): boolean {
  return url.pathname === '/health' || url.pathname === '/api' || url.pathname.startsWith('/api/');
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const url = new URL(request.url);
    // The demo is a separate client application. Serve its own entry document on
    // direct visits and reloads of its client-side routes.
    if (request.method === 'GET' && (url.pathname === '/demo' || url.pathname.startsWith('/demo/')) && !url.pathname.split('/').at(-1)?.includes('.')) {
      const entry = new URL('/demo/index.html', url);
      return env.ASSETS.fetch(new Request(entry, request));
    }
    if (!isApiRequest(url)) return env.ASSETS.fetch(request);

    if (url.pathname === '/health') {
      try {
        configureDatabase(env);
        const { createRequestDatabasePool, runWithDatabasePool } = await import('../server/src/db.js');
        const requestPool = createRequestDatabasePool(env.HYPERDRIVE!.connectionString);
        try {
          const result = await runWithDatabasePool(requestPool, () => requestPool.query<{ ok: number }>('SELECT 1 AS ok'));
          if (result.rows[0]?.ok !== 1) throw new Error('DATABASE_HEALTH_CHECK_FAILED');
          return Response.json({ ok: true, data: { service: 'upfund-microcredit-api', database: 'up' } }, { headers: { 'cache-control': 'no-store' } });
        } finally {
          await requestPool.end();
        }
      } catch (error) {
        console.error('database_health_failed', safeErrorDescription(error));
        return Response.json({ ok: false, data: { service: 'upfund-microcredit-api', database: 'down' }, error: { code: 'DATABASE_UNAVAILABLE', message: 'Database connectivity check failed' } }, { status: 503, headers: { 'cache-control': 'no-store' } });
      }
    }

    try {
      apiHandler ??= createApiHandler(env);
      const handler = await apiHandler;
      const { createRequestDatabasePool, runWithDatabasePool } = await import('../server/src/db.js');
      const requestPool = createRequestDatabasePool(env.HYPERDRIVE!.connectionString);
      try {
        return await runWithDatabasePool(requestPool, () => handler.fetch(request));
      } finally {
        await requestPool.end();
      }
    } catch (error) {
      if (error instanceof Error && (error.message === 'HYPERDRIVE_NOT_CONFIGURED' || error.message === 'FIREBASE_NOT_CONFIGURED')) {
        return Response.json(
          { ok: false, error: { code: 'BACKEND_NOT_CONFIGURED', message: 'The database or sign-in project is not connected yet.' } },
          { status: 503, headers: { 'cache-control': 'no-store' } },
        );
      }
      console.error('Cloudflare API initialization failed', safeErrorDescription(error));
      return Response.json(
        { ok: false, error: { code: 'BACKEND_UNAVAILABLE', message: 'The API is temporarily unavailable.' } },
        { status: 503, headers: { 'cache-control': 'no-store' } },
      );
    }
  },

  async scheduled(event: { cron: string; scheduledTime: number }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil((async () => {
      try {
        configureDatabase(env);
        const { createRequestDatabasePool, runWithDatabasePool } = await import('../server/src/db.js');
        const requestPool = createRequestDatabasePool(env.HYPERDRIVE!.connectionString);
        try {
          const result = await runWithDatabasePool(requestPool, () => requestPool.query<{ ok: number }>('SELECT 1 AS ok'));
          if (result.rows[0]?.ok !== 1) throw new Error('DATABASE_HEALTH_CHECK_FAILED');
          console.info('database_keepalive_succeeded');
          if (event.cron === '0 * * * *' && env.OVERDUE_SCHEDULER_ENABLED === 'true') {
            const { runOverdueDetectionCycle } = await import('../server/src/jobs/overdueDetectionCron.js');
            const result = await runWithDatabasePool(requestPool, () => runOverdueDetectionCycle({
              actorUserId: env.OVERDUE_SCHEDULER_ACTOR_USER_ID ?? null,
              asOf: new Date(event.scheduledTime),
            }));
            console.info('overdue_detection_completed', result);
          }
        } finally {
          await requestPool.end();
        }
      } catch (error) {
        console.error('scheduled_cycle_failed', safeErrorDescription(error));
      }
    })());
  },
};
