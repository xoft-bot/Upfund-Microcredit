import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { registerKycRoutes } from '../server/src/routes/kyc.js';

const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 3 }) : null;
let branchId = '';
let otherBranchId = '';
let managerId = '';
let officerId = '';
let clientId = '';
let app: ReturnType<typeof Fastify>;

suite('KYC review API integration', () => {
  beforeAll(async () => {
    const role = await pool!.query<{ id: string }>('INSERT INTO roles (code, name) VALUES ($1, $2) RETURNING id', [`kyc-${randomUUID()}`, 'KYC Integration Role']);
    branchId = (await pool!.query<{ id: string }>('INSERT INTO branches (code, name) VALUES ($1, $2) RETURNING id', [`KYC-${randomUUID().slice(0, 8)}`, 'KYC Test Branch'])).rows[0].id;
    otherBranchId = (await pool!.query<{ id: string }>('INSERT INTO branches (code, name) VALUES ($1, $2) RETURNING id', [`KYC-${randomUUID().slice(0, 8)}`, 'KYC Other Branch'])).rows[0].id;
    managerId = randomUUID(); officerId = randomUUID();
    await pool!.query('INSERT INTO users (id, firebase_uid, display_name, role_id, branch_id) VALUES ($1, $2, $3, $4, $5), ($6, $7, $8, $4, $5)', [managerId, `kyc-${managerId}`, 'KYC Test Manager', role.rows[0].id, branchId, officerId, `kyc-${officerId}`, 'KYC Test Officer']);
    clientId = (await pool!.query<{ id: string }>('INSERT INTO clients (branch_id, external_ref, display_name) VALUES ($1, $2, $3) RETURNING id', [branchId, `kyc-${randomUUID()}`, 'Synthetic KYC Client'])).rows[0].id;
    const identities = new Map([
      ['manager-token', { dbUserId: managerId, firebaseUid: 'manager-token', role: 'manager' as const, branchId }],
      ['officer-token', { dbUserId: officerId, firebaseUid: 'officer-token', role: 'officer' as const, branchId }],
    ]);
    app = Fastify({ logger: false });
    registerKycRoutes(app,
      async (token) => ({ uid: token }) as never,
      async (uid) => identities.get(uid) ?? null,
    );
  });

  afterAll(async () => { await app?.close(); await pool!.end(); });

  it('shows unreviewed clients as pending, and records a manager decision plus audit event', async () => {
    const queue = await app.inject({ method: 'GET', url: `/api/v1/kyc/queue?branchId=${branchId}&status=pending`, headers: { authorization: 'Bearer manager-token' } });
    expect(queue.statusCode).toBe(200);
    expect(queue.json().data.items).toContainEqual(expect.objectContaining({ clientId, status: 'pending', clientName: 'Synthetic KYC Client' }));

    const decision = await app.inject({ method: 'POST', url: `/api/v1/clients/${clientId}/kyc`, headers: { authorization: 'Bearer manager-token', 'x-correlation-id': randomUUID() }, payload: { branchId, status: 'verified', verificationMethod: 'In-person document review', evidenceNotes: 'Identity document matched the client in person.' } });
    expect(decision.statusCode).toBe(200);
    expect(decision.json().data).toMatchObject({ clientId, status: 'verified', reviewedBy: managerId });
    const audit = await pool!.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM audit_events WHERE action = 'kyc.verified' AND entity_id = $1", [clientId]);
    expect(Number(audit.rows[0].count)).toBeGreaterThan(0);
  });

  it('lets an officer submit pending evidence but denies a verification decision', async () => {
    const evidence = await app.inject({ method: 'POST', url: `/api/v1/clients/${clientId}/kyc`, headers: { authorization: 'Bearer officer-token', 'x-correlation-id': randomUUID() }, payload: { branchId, status: 'pending', verificationMethod: 'Field check', evidenceNotes: 'Officer checked the submitted identity evidence.' } });
    expect(evidence.statusCode).toBe(200);
    expect(evidence.json().data.status).toBe('pending');
    const response = await app.inject({ method: 'POST', url: `/api/v1/clients/${clientId}/kyc`, headers: { authorization: 'Bearer officer-token', 'x-correlation-id': randomUUID() }, payload: { branchId, status: 'verified', verificationMethod: 'Field check', evidenceNotes: 'Evidence submitted by officer for supervisor review.' } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('KYC_DECISION_REQUIRES_MANAGER');
  });

  it('enforces the authenticated branch scope and hides cross-branch clients', async () => {
    const wrongBranch = await app.inject({ method: 'POST', url: `/api/v1/clients/${clientId}/kyc`, headers: { authorization: 'Bearer manager-token', 'x-correlation-id': randomUUID() }, payload: { branchId: otherBranchId, status: 'pending', verificationMethod: 'Field check', evidenceNotes: 'Submitted from another branch for review.' } });
    expect(wrongBranch.statusCode).toBe(403);
    const mismatch = await app.inject({ method: 'POST', url: `/api/v1/clients/${clientId}/kyc`, headers: { authorization: 'Bearer manager-token', 'x-correlation-id': randomUUID() }, payload: { branchId, status: 'verified', verificationMethod: 'In-person review', evidenceNotes: 'Client belongs to a different branch.' } });
    expect(mismatch.statusCode).toBe(200);
    const crossRead = await app.inject({ method: 'GET', url: `/api/v1/kyc/queue?branchId=${otherBranchId}&status=verified`, headers: { authorization: 'Bearer manager-token' } });
    expect(crossRead.statusCode).toBe(403);
  });
});
