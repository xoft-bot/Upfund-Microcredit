import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { financialExceptionSummary } from '../../../scripts/report-financial-exceptions.mjs';

test('financial exception report runs against the migrated isolated database', async () => {
  assert.ok(process.env.UPFUND_EMBEDDED_IMAGE, 'Set UPFUND_EMBEDDED_IMAGE to the local test image');
  const db = await PGlite.create({ loadDataDir: new Blob([readFileSync(process.env.UPFUND_EMBEDDED_IMAGE)]) });
  try {
    await db.query('BEGIN READ ONLY');
    const result = await financialExceptionSummary(db);
    assert.ok(result.latestMigrations.length);
    assert.equal(result.completedWithUnpaidSchedule[0].count, 0);
    assert.equal(result.writtenOffWithoutJournal[0].count, 0);
    assert.equal(result.overdueBacklog[0].count, 0);
    await db.query('ROLLBACK');
    const [role, user, branch, client, product] = Array.from({ length: 5 }, randomUUID);
    await db.query('INSERT INTO roles (id,code,name) VALUES ($1,$2,$3)', [role, role, 'Test role']);
    await db.query('INSERT INTO branches (id,code,name) VALUES ($1,$2,$3)', [branch, branch, 'Test branch']);
    await db.query('INSERT INTO users (id,firebase_uid,display_name,role_id,branch_id) VALUES ($1,$2,$3,$4,$5)', [user, user, 'Test user', role, branch]);
    await db.query('INSERT INTO clients (id,branch_id,external_ref,display_name) VALUES ($1,$2,$3,$4)', [client, branch, client, 'Test client']);
    await db.query('INSERT INTO loan_products (id,code,name) VALUES ($1,$2,$3)', [product, product, 'Test product']);
    for (const status of ['completed', 'written_off', 'active']) {
      const application = randomUUID(), loan = randomUUID();
      await db.query('INSERT INTO loan_applications (id,client_id,product_id,branch_id,requested_amount,created_by) VALUES ($1,$2,$3,$4,100,$5)', [application, client, product, branch, user]);
      await db.query('INSERT INTO loans (id,application_id,client_id,branch_id,principal_amount,outstanding_principal,status,grace_period_days) VALUES ($1,$2,$3,$4,100,100,$5,7)', [loan, application, client, branch, status]);
      await db.query("INSERT INTO repayment_schedules (loan_id,due_on,principal_due,charge_due,interest_due,status) VALUES ($1,'1990-01-01',100,10,10,'open')", [loan]);
    }
    await db.query('BEGIN READ ONLY');
    const seeded = await financialExceptionSummary(db);
    assert.equal(seeded.completedWithUnpaidSchedule[0].count, 1);
    assert.equal(seeded.writtenOffWithoutJournal[0].count, 1);
    assert.equal(seeded.writtenOffWithoutJournal[0].principal, '100');
    assert.equal(seeded.overdueBacklog[0].count, 1);
    await db.query('ROLLBACK');
  } finally { await db.close(); }
});
