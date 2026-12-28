// Executes the production SQL against an in-memory PostgreSQL instance only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { overdueLoanIdsSql, refreshLoanStatusAfterPaymentSql } from '../../../server/src/services/overdue-schedule.ts';

test('overdue scan includes unpaid first instalments and respects Kampala grace dates', async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TABLE loans (id text PRIMARY KEY, status text NOT NULL, grace_period_days integer NOT NULL);
      CREATE TABLE repayment_schedules (
        loan_id text NOT NULL, due_on date NOT NULL, status text NOT NULL,
        principal_due bigint NOT NULL, principal_paid bigint NOT NULL,
        interest_due bigint NOT NULL, interest_paid bigint NOT NULL,
        penalty_due bigint NOT NULL, penalty_paid bigint NOT NULL,
        charge_due bigint NOT NULL, charge_paid bigint NOT NULL
      );
      INSERT INTO loans VALUES
        ('first-unpaid','disbursed',7), ('partial','active',7),
        ('not-yet','active',7), ('approved','approved',7),
        ('completed','completed',7), ('paid','active',7), ('zero','active',7);
      INSERT INTO repayment_schedules VALUES
        ('first-unpaid','2026-12-01','open',100,0,10,0,0,0,0,0),
        ('partial','2026-12-01','open',100,40,10,0,0,0,0,0),
        ('not-yet','2026-12-02','open',100,0,0,0,0,0,0,0),
        ('approved','2026-12-01','open',100,0,0,0,0,0,0,0),
        ('completed','2026-12-01','open',100,0,0,0,0,0,0,0),
        ('paid','2026-12-01','paid',100,100,0,0,0,0,0,0),
        ('zero','2026-12-01','open',100,100,0,0,0,0,0,0);
    `);
    const ids = async (date) => (await db.query(overdueLoanIdsSql, [date])).rows.map((r) => r.id);
    assert.deepEqual(await ids('2026-12-08T20:59:59Z'), []);
    assert.deepEqual(await ids('2026-12-08T21:00:00Z'), ['first-unpaid', 'partial']);
    assert.deepEqual(await ids('2026-12-09T21:00:00Z'), ['first-unpaid', 'not-yet', 'partial']);
    await db.exec("UPDATE repayment_schedules SET principal_paid=100, interest_paid=10, status='paid' WHERE loan_id='first-unpaid'");
    assert.deepEqual(await ids('2026-12-09T21:00:00Z'), ['not-yet', 'partial']);
  } finally {
    await db.close();
  }
});

test('partial payments retain overdue status while past-grace instalments remain', async () => {
  const db = await PGlite.create();
  try {
    await db.exec(`
      CREATE TYPE loan_status AS ENUM ('active','disbursed','overdue','defaulted','completed');
      CREATE TABLE loans (id text PRIMARY KEY, status loan_status, grace_period_days integer, outstanding_principal bigint);
      CREATE TABLE repayment_schedules (
        loan_id text, due_on date, status text, principal_due bigint, principal_paid bigint,
        interest_due bigint, interest_paid bigint, penalty_due bigint, penalty_paid bigint,
        charge_due bigint, charge_paid bigint
      );
      INSERT INTO loans VALUES ('late','active',7,60), ('caught-up','overdue',7,60),
        ('defaulted','defaulted',7,60), ('finished','overdue',7,0), ('interest-due','active',7,0);
      INSERT INTO repayment_schedules VALUES
        ('late','2026-12-01','open',100,40,0,0,0,0,0,0),
        ('caught-up','2026-12-01','paid',100,100,0,0,0,0,0,0),
        ('interest-due','2026-12-01','open',100,100,10,0,0,0,0,0);
    `);
    const status = async (id) => (await db.query(refreshLoanStatusAfterPaymentSql, [id, '2026-12-09T12:00:00Z'])).rows[0].status;
    assert.equal(await status('late'), 'overdue');
    assert.equal(await status('caught-up'), 'active');
    assert.equal(await status('defaulted'), 'defaulted');
    assert.equal(await status('finished'), 'completed');
    assert.equal(await status('interest-due'), 'overdue');
  } finally {
    await db.close();
  }
});
