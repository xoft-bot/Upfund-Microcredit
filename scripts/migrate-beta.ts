import process from 'node:process';

const connectionString = process.env.DATABASE_URL?.trim();
const expectedProjectRef = process.env.BETA_SUPABASE_PROJECT_REF?.trim();

if (!connectionString || !expectedProjectRef) {
  throw new Error('Set DATABASE_URL and BETA_SUPABASE_PROJECT_REF in the ignored .env.beta file.');
}

const databaseUrl = new URL(connectionString);
if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) throw new Error('The beta database URL must use PostgreSQL.');
const directConnection = databaseUrl.hostname === `db.${expectedProjectRef}.supabase.co`
  && decodeURIComponent(databaseUrl.username) === 'postgres'
  && ['5432', '6543'].includes(databaseUrl.port || '5432');
const sessionPooler = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/i.test(databaseUrl.hostname)
  && decodeURIComponent(databaseUrl.username) === `postgres.${expectedProjectRef}`
  && databaseUrl.port === '5432';
if (!directConnection && !sessionPooler) {
  throw new Error('Database host does not match BETA_SUPABASE_PROJECT_REF; refusing to run migrations.');
}

const { Client } = await import('pg');
const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
try {
  await client.connect();
  const existingSchema = await client.query<{ branches: string | null; migrations: string | null }>(
    `SELECT to_regclass('public.branches') AS branches,
            to_regclass('public.schema_migrations') AS migrations`,
  );
  if (existingSchema.rows[0]?.branches || existingSchema.rows[0]?.migrations) {
    throw new Error('The target already contains Upfund schema markers; use a fresh beta database or inspect it manually.');
  }
} catch (error) {
  if (error instanceof Error && error.message.includes('schema markers')) throw error;
  throw new Error('Could not verify the empty beta database. No migrations were run.');
} finally {
  await client.end().catch(() => undefined);
}

await import('../server/src/db/migrate.js');
