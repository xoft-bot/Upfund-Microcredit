import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getDatabaseConnectionString, isProductionRuntime } from './config.js';

const { Pool } = pg;

export interface DatabasePoolSettings {
  connectionString: string;
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  ssl?: { rejectUnauthorized: false };
}

export function getDatabasePoolSettings(env: NodeJS.ProcessEnv = process.env): DatabasePoolSettings {
  const configuredMax = Number(env.DATABASE_POOL_MAX ?? 5);
  const max = Number.isInteger(configuredMax) && configuredMax >= 5 && configuredMax <= 10 ? configuredMax : 5;
  return {
    connectionString: getDatabaseConnectionString(env),
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: isProductionRuntime(env) ? { rejectUnauthorized: false } : undefined,
  };
}

export interface DatabaseErrorDiagnostic {
  name: string;
  code?: string;
  message: string;
  errno?: string | number;
  syscall?: string;
  address?: string;
  port?: number;
}

function redactDatabaseMessage(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'postgresql://<redacted>')
    .replace(/(?:password|passwd|pwd)=[^\s&]+/gi, 'password=<redacted>')
    .slice(0, 300);
}

export function summarizeDatabaseError(error: unknown): DatabaseErrorDiagnostic {
  const value = error instanceof Error ? error as Error & Record<string, unknown> : { message: String(error) } as Record<string, unknown>;
  return {
    name: typeof value.name === 'string' ? value.name : 'DatabaseError',
    ...(typeof value.code === 'string' ? { code: value.code } : {}),
    message: redactDatabaseMessage(typeof value.message === 'string' ? value.message : 'Database operation failed'),
    ...(typeof value.errno === 'string' || typeof value.errno === 'number' ? { errno: value.errno } : {}),
    ...(typeof value.syscall === 'string' ? { syscall: value.syscall } : {}),
    ...(typeof value.address === 'string' ? { address: value.address } : {}),
    ...(typeof value.port === 'number' ? { port: value.port } : {}),
  };
}

const workerRuntime = process.env.CLOUDFLARE_WORKER === 'true';
const requestPoolContext = new AsyncLocalStorage<pg.Pool>();
const longRunningServerPool = workerRuntime ? undefined : new Pool(getDatabasePoolSettings());

function logPoolError(error: Error): void {
  console.error(JSON.stringify({ event: 'database_pool_error', ...summarizeDatabaseError(error) }));
}

if (longRunningServerPool) longRunningServerPool.on('error', logPoolError);

/** A single invocation-scoped pool lets existing route code use pg.Pool APIs
 * while Hyperdrive owns the durable cross-request connection pooling. */
export function createRequestDatabasePool(connectionString: string): pg.Pool {
  const requestPool = new Pool({ ...getDatabasePoolSettings(), connectionString, max: 1 });
  requestPool.on('error', logPoolError);
  return requestPool;
}

export function runWithDatabasePool<T>(requestPool: pg.Pool, callback: () => Promise<T>): Promise<T> {
  return requestPoolContext.run(requestPool, callback);
}

// Keep commonly-spied methods as real proxy-target properties so unit tests
// can replace them, while normal calls still forward to the active pool.
const poolForwardingTarget = { query: undefined, connect: undefined } as unknown as pg.Pool;
export const pool = new Proxy(poolForwardingTarget, {
  get(target, property, receiver) {
    const override = Reflect.get(target, property, receiver) as unknown;
    if (override !== undefined) return override;
    const activePool = requestPoolContext.getStore() ?? longRunningServerPool;
    if (!activePool) throw new Error('REQUEST_DATABASE_CONTEXT_REQUIRED');
    const value = Reflect.get(activePool, property, activePool) as unknown;
    return typeof value === 'function' ? value.bind(activePool) : value;
  },
});

export type DbClient = pg.PoolClient;

export async function withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function withAdvisoryLock<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
  const client = await pool.connect();
  let locked = false;
  try {
    const result = await client.query<{ locked: boolean }>(
      `SELECT pg_try_advisory_lock(hashtext($1)) AS locked`,
      [key],
    );
    locked = result.rows[0]?.locked === true;
    if (!locked) return null;
    return await fn();
  } finally {
    if (locked) await client.query(`SELECT pg_advisory_unlock(hashtext($1))`, [key]);
    client.release();
  }
}

export async function insertAuditEvent(
  client: DbClient,
  input: {
    actorUserId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    branchId?: string | null;
    correlationId: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO audit_events
      (actor_user_id, action, entity_type, entity_id, branch_id, correlation_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [input.actorUserId, input.action, input.entityType, input.entityId ?? null, input.branchId ?? null, input.correlationId, JSON.stringify(input.metadata ?? {})],
  );
}
