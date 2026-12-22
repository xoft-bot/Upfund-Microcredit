import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Client } from 'pg';

const TEST_USERS = [
  { email: 'admin@upfund.test', displayName: 'Beta Test Administrator', role: 'admin' },
  { email: 'manager@upfund.test', displayName: 'Beta Test Manager', role: 'manager' },
  { email: 'officer@upfund.test', displayName: 'Beta Test Officer', role: 'officer' },
  { email: 'collector@upfund.test', displayName: 'Beta Test Collector', role: 'collector' },
  { email: 'accountant@upfund.test', displayName: 'Beta Test Accountant', role: 'accountant' },
  { email: 'marketing@upfund.test', displayName: 'Beta Test Marketing', role: 'marketing' },
  { email: 'client@upfund.test', displayName: 'Beta Test Client', role: 'client' },
];
const BRANCH_CODE = 'MAIN';
const TEST_CLIENT_REF = 'TEST-CLIENT-001';
const CREDENTIALS_FILE = new URL('../BETA_TEST_LOGINS.local.json', import.meta.url);

function requiredEnv(key) {
  const value = process.env[key]?.trim();
  if (!value || value.startsWith('REPLACE_WITH_')) throw new Error(`BETA_CONFIG_MISSING:${key}`);
  return value;
}

async function readCredentials() {
  try {
    const value = JSON.parse(await readFile(CREDENTIALS_FILE, 'utf8'));
    if (value.projectId !== process.env.VITE_FIREBASE_PROJECT_ID || !Array.isArray(value.accounts)) {
      throw new Error('BETA_TEST_CREDENTIAL_FILE_MISMATCH');
    }
    return value;
  } catch (error) {
    if (error?.code === 'ENOENT') return { projectId: process.env.VITE_FIREBASE_PROJECT_ID, accounts: [] };
    throw error;
  }
}

async function saveCredentials(value) {
  await writeFile(CREDENTIALS_FILE, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
}

async function firebaseRequest(endpoint, body, apiKey) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  let payload;
  try { payload = await response.json(); } catch { throw new Error('FIREBASE_AUTH_INVALID_RESPONSE'); }
  if (!response.ok) {
    const code = payload?.error?.message;
    throw new Error(typeof code === 'string' ? `FIREBASE_AUTH_${code}` : 'FIREBASE_AUTH_REQUEST_FAILED');
  }
  if (typeof payload.localId !== 'string') throw new Error('FIREBASE_AUTH_UID_MISSING');
  return payload.localId;
}

async function ensureFirebaseAccounts(apiKey, credentials) {
  for (const spec of TEST_USERS) {
    let saved = credentials.accounts.find((account) => account.email === spec.email);
    if (saved) {
      const uid = await firebaseRequest('signInWithPassword', { email: saved.email, password: saved.password, returnSecureToken: true }, apiKey);
      if (uid !== saved.firebaseUid || saved.role !== spec.role) throw new Error('BETA_TEST_CREDENTIAL_FILE_ACCOUNT_MISMATCH');
      continue;
    }

    const password = randomBytes(24).toString('base64url');
    const firebaseUid = await firebaseRequest('signUp', { email: spec.email, password, returnSecureToken: true }, apiKey);
    saved = { email: spec.email, password, firebaseUid, displayName: spec.displayName, role: spec.role };
    credentials.accounts.push(saved);
    await saveCredentials(credentials);
  }
}

async function ensureDatabaseAccounts(connectionString, expectedRef, credentials) {
  const databaseUrl = new URL(connectionString);
  const directConnection = databaseUrl.hostname === `db.${expectedRef}.supabase.co`
    && decodeURIComponent(databaseUrl.username) === 'postgres'
    && ['5432', '6543'].includes(databaseUrl.port || '5432');
  const sessionPooler = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/i.test(databaseUrl.hostname)
    && decodeURIComponent(databaseUrl.username) === `postgres.${expectedRef}`
    && databaseUrl.port === '5432';
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) || (!directConnection && !sessionPooler)) {
    throw new Error('BETA_DATABASE_PROJECT_MISMATCH');
  }

  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query('BEGIN');
    const schema = await client.query(
      `SELECT to_regclass('public.users') AS users, to_regclass('public.roles') AS roles,
              to_regclass('public.branches') AS branches, to_regclass('public.clients') AS clients`,
    );
    if (Object.values(schema.rows[0] ?? {}).some((value) => value === null)) throw new Error('BETA_SCHEMA_NOT_READY');

    const occupied = await client.query(
      `SELECT u.email, u.firebase_uid, u.status, r.code AS role
         FROM public.users u JOIN public.roles r ON r.id = u.role_id
        WHERE u.email = ANY($1::text[])`,
      [TEST_USERS.map((user) => user.email)],
    );
    if (occupied.rows.length > 0) {
      const matches = TEST_USERS.every((spec) => occupied.rows.some((row) => {
        const account = credentials.accounts.find((candidate) => candidate.email === spec.email);
        return account && row.email === spec.email && row.firebase_uid === account.firebaseUid && row.status === 'active' && row.role === spec.role;
      }));
      if (!matches || occupied.rows.length !== TEST_USERS.length) throw new Error('BETA_TEST_EMAIL_ALREADY_MAPPED');
      await client.query('ROLLBACK');
      return;
    }

    const expectedRoles = TEST_USERS.map((user) => user.role);
    const roleRows = await client.query('SELECT code FROM public.roles WHERE code = ANY($1::text[])', [expectedRoles]);
    if (new Set(roleRows.rows.map((row) => row.code)).size !== new Set(expectedRoles).size) throw new Error('BETA_ROLE_SEEDS_MISSING');

    const branch = await client.query(
      `INSERT INTO public.branches (code, name) VALUES ($1, $2)
       ON CONFLICT (code) DO UPDATE SET name = public.branches.name RETURNING id`,
      [BRANCH_CODE, 'Beta Test Branch'],
    );
    const branchId = branch.rows[0].id;
    await client.query(
      `INSERT INTO public.clients (branch_id, external_ref, display_name) VALUES ($1, $2, $3)
       ON CONFLICT (external_ref) DO NOTHING`,
      [branchId, TEST_CLIENT_REF, 'Beta Test Client'],
    );
    const testClient = await client.query('SELECT id FROM public.clients WHERE external_ref = $1', [TEST_CLIENT_REF]);
    if (!testClient.rowCount) throw new Error('BETA_TEST_CLIENT_CREATE_FAILED');
    const clientId = testClient.rows[0].id;

    for (const account of credentials.accounts) {
      const userId = randomUUID();
      const userBranchId = account.role === 'admin' ? null : branchId;
      const userClientId = account.role === 'client' ? clientId : null;
      await client.query(
        `INSERT INTO public.users (id, firebase_uid, email, display_name, status, role_id, branch_id, client_id)
         SELECT $1, $2, $3, $4, 'active', r.id, $5, $6
           FROM public.roles r WHERE r.code = $7`,
        [userId, account.firebaseUid, account.email, account.displayName, userBranchId, userClientId, account.role],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function main() {
  const connectionString = requiredEnv('DATABASE_URL');
  const projectRef = requiredEnv('BETA_SUPABASE_PROJECT_REF');
  const apiKey = requiredEnv('VITE_FIREBASE_API_KEY');
  const projectId = requiredEnv('VITE_FIREBASE_PROJECT_ID');
  if (projectId !== 'upfundmicrocredit') throw new Error('BETA_FIREBASE_PROJECT_MISMATCH');

  const credentials = await readCredentials();
  await ensureFirebaseAccounts(apiKey, credentials);
  if (process.argv.includes('--firebase-only')) {
    console.log(`Prepared ${credentials.accounts.length} Firebase test identities; database role mapping remains pending.`);
    console.log('Credentials are saved in the ignored local file BETA_TEST_LOGINS.local.json.');
    return;
  }
  await ensureDatabaseAccounts(connectionString, projectRef, credentials);
  console.log(`Provisioned ${credentials.accounts.length} Firebase test logins and matching beta roles.`);
  console.log('Credentials are saved in the ignored local file BETA_TEST_LOGINS.local.json.');
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'BETA_TEST_ACCOUNT_SETUP_FAILED';
  console.error(message.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]').replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgresql://[redacted]'));
  process.exitCode = 1;
});
