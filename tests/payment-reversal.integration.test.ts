import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { postManualPayment } from '../server/src/services/payment-posting.js';
import { reversePayment } from '../server/src/services/payment-reversal.js';

const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const { Pool } = pg;
const pool = databaseUrl ? new Pool({ connectionString: databaseUrl, max: 4 }) : null;
let userId: string;
let branchId: string;
let firstPaymentId: string;

async function createPostedPayment(amount = 5000) {
  const clientId = randomUUID();
  const productId = randomUUID();
  const applicationId = randomUUID();
  const loanId = randomUUID();
  const scheduleId = randomUUID();
  await pool!.query(`INSERT INTO clients (id, branch_id, external_ref, display_name) VALUES ($1, $2, $3, 'Reversal Client')`, [clientId, branchId, `reversal-client-${clientId}`]);
  await pool!.query(`INSERT INTO loan_products (id, code, name) VALUES ($1, $2, 'Reversal Product')`, [productId, `reversal-product-${productId}`]);
  await pool!.query(`INSERT INTO loan_applications (id, client_id, product_id, branch_id, requested_amount, created_by) VALUES ($1, $2, $3, $4, 100000, $5)`, [applicationId, clientId, productId, branchId, userId]);
  await pool!.query(`INSERT INTO loans (id, application_id, client_id, branch_id, principal_amount, outstanding_principal, status) VALUES ($1, $2, $3, $4, 100000, 100000, 'active')`, [loanId, applicationId, clientId, branchId]);
  await pool!.query(`INSERT INTO repayment_schedules (id, loan_id, due_on, principal_due, charge_due) VALUES ($1, $2, CURRENT_DATE, 100000, 0)`, [scheduleId, loanId]);
  const payment = await postManualPayment({ actorUserId: userId, loanId, branchId, amount, idempotencyKey: `reversal-payment-${loanId}`, correlationId: randomUUID() });
  return { payment, loanId, scheduleId };
}

suite('payment reversal integration', () => {
  beforeAll(async () => {
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      const role = await client.query<{ id: string }>(`INSERT INTO roles (code, name) VALUES ($1, 'Reversal Test Role') RETURNING id`, [`reversal-${randomUUID()}`]);
      branchId = (await client.query<{ id: string }>(`INSERT INTO branches (code, name) VALUES ($1, 'Reversal Test Branch') RETURNING id`, [`REV-${randomUUID().slice(0, 8)}`])).rows[0].id;
      userId = randomUUID();
      await client.query(`INSERT INTO users (id, firebase_uid, display_name, role_id, branch_id) VALUES ($1, $2, 'Reversal Test User', $3, $4)`, [userId, `reversal-${userId}`, role.rows[0].id, branchId]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  });

  afterAll(async () => { await pool!.end(); });

  it('reverses a posted payment and balances the inverse ledger', async () => {
    const client = await pool!.connect();
    const clientId = randomUUID();
    const productId = randomUUID();
    const applicationId = randomUUID();
    const loanId = randomUUID();
    const scheduleId = randomUUID();
    try {
      await client.query('BEGIN');
      await client.query(`INSERT INTO clients (id, branch_id, external_ref, display_name) VALUES ($1, $2, $3, 'Reversal Client')`, [clientId, branchId, `reversal-client-${clientId}`]);
      await client.query(`INSERT INTO loan_products (id, code, name) VALUES ($1, $2, 'Reversal Product')`, [productId, `reversal-product-${productId}`]);
      await client.query(`INSERT INTO loan_applications (id, client_id, product_id, branch_id, requested_amount, created_by) VALUES ($1, $2, $3, $4, 100000, $5)`, [applicationId, clientId, productId, branchId, userId]);
      await client.query(`INSERT INTO loans (id, application_id, client_id, branch_id, principal_amount, outstanding_principal, status) VALUES ($1, $2, $3, $4, 100000, 100000, 'active')`, [loanId, applicationId, clientId, branchId]);
      await client.query(`INSERT INTO repayment_schedules (id, loan_id, due_on, principal_due, penalty_due, interest_due, charge_due) VALUES ($1, $2, CURRENT_DATE, 1000, 100, 100, 200)`, [scheduleId, loanId]);
      await client.query('COMMIT');

      const payment = await postManualPayment({ actorUserId: userId, loanId, branchId, amount: 1200, idempotencyKey: `reversal-payment-${loanId}`, correlationId: randomUUID() });
      firstPaymentId = payment.paymentId;
      const reversal = await reversePayment({ actorUserId: userId, paymentId: payment.paymentId, branchId, reason: 'Duplicate receipt entered in error', idempotencyKey: `reversal-${payment.paymentId}`, correlationId: randomUUID() });
      expect(reversal).toMatchObject({ created: true, restoredPrincipal: 1000, restoredPenalty: 100, restoredInterest: 100, restoredCharge: 200, outstandingPrincipal: 100000, loanStatus: 'active' });

      const storedPayment = await pool!.query<{ status: string }>('SELECT status FROM payments WHERE id = $1', [payment.paymentId]);
      expect(storedPayment.rows[0].status).toBe('reversed');
      const schedule = await pool!.query<{ principal_paid: string; penalty_paid: string; interest_paid: string; charge_paid: string; status: string }>('SELECT principal_paid, penalty_paid, interest_paid, charge_paid, status FROM repayment_schedules WHERE id = $1', [scheduleId]);
      expect(schedule.rows[0]).toEqual({ principal_paid: '0', penalty_paid: '0', interest_paid: '0', charge_paid: '0', status: 'open' });
      const ledger = await pool!.query<{ account_code: string; side: string; amount: string }>('SELECT account_code, side, amount FROM ledger_entries WHERE transaction_id = $1 ORDER BY account_code, side', [reversal.ledgerTransactionId]);
      expect(ledger.rows).toEqual([
        { account_code: 'cash.manual', side: 'credit', amount: '1200' },
        { account_code: 'loan.receivable', side: 'debit', amount: '1000' },
        { account_code: 'realized.interest', side: 'debit', amount: '100' },
        { account_code: 'realized.penalty', side: 'debit', amount: '100' },
      ]);

      const retry = await reversePayment({ actorUserId: userId, paymentId: payment.paymentId, branchId, reason: 'Duplicate receipt entered in error', idempotencyKey: `reversal-${payment.paymentId}`, correlationId: randomUUID() });
      expect(retry).toMatchObject({ created: false, reversalId: reversal.reversalId, ledgerTransactionId: reversal.ledgerTransactionId });
      const reversalRows = await pool!.query('SELECT id FROM payment_reversals WHERE payment_id = $1', [payment.paymentId]);
      expect(reversalRows.rowCount).toBe(1);
    } finally { client.release(); }
  });

  it('rejects a second reversal with a different idempotency key and preserves the original result', async () => {
    await expect(reversePayment({ actorUserId: userId, paymentId: firstPaymentId, branchId, reason: 'Second attempt', idempotencyKey: `different-${randomUUID()}`, correlationId: randomUUID() })).rejects.toThrow('PAYMENT_ALREADY_REVERSED');
    const reversalRows = await pool!.query('SELECT id FROM payment_reversals WHERE payment_id = $1', [firstPaymentId]);
    expect(reversalRows.rowCount).toBe(1);
  });

  it('does not expose or mutate a payment through a different branch', async () => {
    const otherBranchId = (await pool!.query<{ id: string }>(`INSERT INTO branches (code, name) VALUES ($1, 'Other Reversal Branch') RETURNING id`, [`REV-${randomUUID().slice(0, 8)}`])).rows[0].id;
    await expect(reversePayment({ actorUserId: userId, paymentId: firstPaymentId, branchId: otherBranchId, reason: 'Cross branch attempt', idempotencyKey: `branch-${randomUUID()}`, correlationId: randomUUID() })).rejects.toThrow('PAYMENT_NOT_FOUND_OR_BRANCH_DENIED');
    const storedPayment = await pool!.query<{ status: string }>('SELECT status FROM payments WHERE id = $1', [firstPaymentId]);
    expect(storedPayment.rows[0].status).toBe('reversed');
  });

  it('blocks reversal after reconciliation because no adjustment workflow exists', async () => {
    const { payment } = await createPostedPayment();
    const reconciliationId = randomUUID();
    await pool!.query(
      `INSERT INTO reconciliations (id, branch_id, batch_reference, expected_amount, recorded_amount, submitted_amount, variance, status, submitted_by)
       VALUES ($1, $2, $3, 5000, 5000, 5000, 0, 'matched', $4)`,
      [reconciliationId, branchId, `reversal-reconciliation-${reconciliationId}`, userId],
    );
    await pool!.query('INSERT INTO reconciliation_payments (reconciliation_id, payment_id) VALUES ($1, $2)', [reconciliationId, payment.paymentId]);
    await expect(reversePayment({ actorUserId: userId, paymentId: payment.paymentId, branchId, reason: 'Reconciled correction', idempotencyKey: `reconciled-${randomUUID()}`, correlationId: randomUUID() })).rejects.toThrow('PAYMENT_REVERSAL_RECONCILED');
    const storedPayment = await pool!.query<{ status: string }>('SELECT status FROM payments WHERE id = $1', [payment.paymentId]);
    expect(storedPayment.rows[0].status).toBe('posted');
  });

});
