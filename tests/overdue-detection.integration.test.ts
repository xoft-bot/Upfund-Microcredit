import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { runOverdueDetectionCycle } from '../server/src/jobs/overdueDetectionCron.js';

const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;

suite('overdue detection against PostgreSQL', () => {
  const db = new pg.Pool({ connectionString: databaseUrl });
  const actor = randomUUID();
  const branch = randomUUID();
  const client = randomUUID();
  const product = randomUUID();
  const ids = { first: randomUUID(), partial: randomUUID(), approved: randomUUID(), future: randomUUID() };
  const asOf = new Date('1990-12-08T21:00:00Z');

  beforeAll(async () => {
    const role = randomUUID();
    await db.query('INSERT INTO roles (id, code, name) VALUES ($1, $2, $3)', [role, role, 'Overdue test']);
    await db.query('INSERT INTO branches (id, code, name) VALUES ($1, $2, $3)', [branch, branch, 'Overdue test']);
    await db.query('INSERT INTO users (id, firebase_uid, display_name, role_id, branch_id) VALUES ($1,$2,$3,$4,$5)', [actor, actor, 'Overdue test', role, branch]);
    await db.query('INSERT INTO clients (id, branch_id, external_ref, display_name) VALUES ($1,$2,$3,$4)', [client, branch, client, 'Test borrower']);
    await db.query('INSERT INTO loan_products (id, code, name) VALUES ($1,$2,$3)', [product, product, 'Test product']);
    for (const [kind, id] of Object.entries(ids)) {
      const application = randomUUID();
      await db.query('INSERT INTO loan_applications (id, client_id, product_id, branch_id, requested_amount, created_by) VALUES ($1,$2,$3,$4,100,$5)', [application, client, product, branch, actor]);
      await db.query('INSERT INTO loans (id, application_id, client_id, branch_id, principal_amount, outstanding_principal, status, grace_period_days) VALUES ($1,$2,$3,$4,100,100,$5,7)', [id, application, client, branch, kind === 'first' ? 'disbursed' : kind === 'approved' ? 'approved' : 'active']);
      await db.query("INSERT INTO repayment_schedules (loan_id, due_on, principal_due, principal_paid, charge_due, status) VALUES ($1,$2,100,$3,0,'open')", [id, kind === 'future' ? '1990-12-02' : '1990-12-01', kind === 'partial' ? 40 : 0]);
    }
  });

  afterAll(async () => { await db.end(); });

  it('marks first-payment and partially paid loans once, excluding approved and future loans', async () => {
    const first = await runOverdueDetectionCycle({ asOf });
    expect(first.transitioned).toBe(2);
    const rows = await db.query('SELECT id, status FROM loans WHERE id = ANY($1::uuid[])', [Object.values(ids)]);
    expect(Object.fromEntries(rows.rows.map((r) => [r.id, r.status]))).toEqual({
      [ids.first]: 'overdue', [ids.partial]: 'overdue', [ids.approved]: 'approved', [ids.future]: 'active',
    });
    expect((await runOverdueDetectionCycle({ actorUserId: actor, asOf })).transitioned).toBe(0);
    const audit = await db.query("SELECT count(*)::int AS n FROM audit_events WHERE action='loan.status.overdue' AND actor_user_id IS NULL AND metadata->>'source'='overdue_scheduler' AND entity_id = ANY($1::uuid[])", [[ids.first, ids.partial]]);
    expect(audit.rows[0].n).toBe(2);
  });
});
