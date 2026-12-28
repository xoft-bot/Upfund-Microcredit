import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { Actor } from '../shared/contracts.js';
import { transitionLoan } from '../server/src/services/lifecycle.js';
import { postManualPayment } from '../server/src/services/payment-posting.js';

const url = process.env.DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('loan completion and write-off accounting', () => {
  const db = new pg.Pool({ connectionString: url });
  const user = randomUUID(), branch = randomUUID(), client = randomUUID(), product = randomUUID();
  const account = 'loss.' + randomUUID();
  const actor = { userId: user, dbUserId: user, firebaseUid: user, role: 'admin', branchId: branch, clientId: null, permissions: [] } as Actor;
  async function loan(status: string) {
    const application = randomUUID(), id = randomUUID();
    await db.query('INSERT INTO loan_applications (id,client_id,product_id,branch_id,requested_amount,created_by) VALUES ($1,$2,$3,$4,100,$5)', [application, client, product, branch, user]);
    await db.query('INSERT INTO loans (id,application_id,client_id,branch_id,principal_amount,outstanding_principal,status) VALUES ($1,$2,$3,$4,100,100,$5)', [id, application, client, branch, status]);
    await db.query("INSERT INTO repayment_schedules (loan_id,due_on,principal_due,charge_due,interest_due,status) VALUES ($1,CURRENT_DATE,100,10,10,'open')", [id]);
    return id;
  }
  beforeAll(async () => {
    const role = randomUUID();
    await db.query('INSERT INTO roles (id,code,name) VALUES ($1,$2,$3)', [role, role, 'Test role']);
    await db.query('INSERT INTO branches (id,code,name) VALUES ($1,$2,$3)', [branch, branch, 'Test branch']);
    await db.query('INSERT INTO users (id,firebase_uid,display_name,role_id,branch_id) VALUES ($1,$2,$3,$4,$5)', [user, user, 'Test user', role, branch]);
    await db.query('INSERT INTO clients (id,branch_id,external_ref,display_name) VALUES ($1,$2,$3,$4)', [client, branch, client, 'Test client']);
    await db.query('INSERT INTO loan_products (id,code,name) VALUES ($1,$2,$3)', [product, product, 'Test product']);
    await db.query("INSERT INTO chart_of_accounts (code,name,category,normal_side) VALUES ($1,'Test loss','expense','debit')", [account]);
  });
  afterAll(async () => { await db.end(); });
  it('keeps a loan open until scheduled interest is paid', async () => {
    const id = await loan('active');
    const pay = (amount: number) => postManualPayment({ actorUserId: user, loanId: id, branchId: branch, amount, idempotencyKey: randomUUID(), correlationId: randomUUID() });
    const first = await pay(100);
    expect(first.loanStatus).not.toBe('completed');
    const last = await pay(10);
    expect(last.loanStatus).toBe('completed');
  });
  it('requires an explicit account and posts one balanced principal write-off', async () => {
    const id = await loan('defaulted');
    await expect(transitionLoan(actor, id, 'written_off', 'Test')).rejects.toThrow();
    await transitionLoan(actor, id, 'written_off', 'Test', randomUUID(), account);
    const entries = await db.query('SELECT e.account_code,e.side,e.amount FROM ledger_entries e JOIN ledger_transactions t ON t.id=e.transaction_id WHERE t.source_type=$1 AND t.source_id=$2 ORDER BY e.side', ['loan_write_off', id]);
    expect(entries.rows).toHaveLength(2);
    expect(entries.rows.map((r) => [r.account_code, r.side, Number(r.amount)])).toEqual([[account, 'debit', 100], ['loan.receivable', 'credit', 100]]);
    await expect(transitionLoan(actor, id, 'written_off', 'Retry', randomUUID(), account)).rejects.toThrow();
  });
});
