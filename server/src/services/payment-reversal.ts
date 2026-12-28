import { randomUUID } from 'node:crypto';
import type { DbClient } from '../db.js';
import { insertAuditEvent, withTransaction } from '../db.js';
import { postLedgerTransactionOnClient } from './ledger.js';

export interface ReversePaymentInput {
  actorUserId: string;
  paymentId: string;
  branchId: string;
  reason: string;
  idempotencyKey: string;
  correlationId: string;
}

export interface ReversePaymentResult {
  reversalId: string;
  paymentId: string;
  loanId: string;
  ledgerTransactionId: string;
  created: boolean;
  restoredPrincipal: number;
  restoredPenalty: number;
  restoredInterest: number;
  restoredCharge: number;
  releasedOverpayment: number;
  loanStatus: string;
  outstandingPrincipal: number;
}

export function validateReversePaymentInput(input: ReversePaymentInput): void {
  if (!input.paymentId.trim()) throw new Error('PAYMENT_NOT_FOUND');
  if (!input.branchId.trim()) throw new Error('BRANCH_SCOPE_DENIED');
  if (!input.reason.trim() || input.reason.trim().length < 3) throw new Error('REVERSAL_REASON_REQUIRED');
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length < 8) throw new Error('INVALID_REVERSAL_IDEMPOTENCY_KEY');
}

export function assertPaymentReversalAllowed(state: { paymentIsReconciled: boolean; currentPeriodIsClosed: boolean }): void {
  if (state.currentPeriodIsClosed) throw new Error('PAYMENT_REVERSAL_CLOSED_PERIOD');
  if (state.paymentIsReconciled) throw new Error('PAYMENT_REVERSAL_RECONCILED');
}

export async function reversePayment(input: ReversePaymentInput): Promise<ReversePaymentResult> {
  validateReversePaymentInput(input);
  return withTransaction((client) => reversePaymentOnClient(client, input));
}

export async function reversePaymentOnClient(client: DbClient, input: ReversePaymentInput): Promise<ReversePaymentResult> {
  validateReversePaymentInput(input);

  const existing = await client.query<{
    id: string; payment_id: string; loan_id: string; reversal_ledger_transaction_id: string | null;
    restored_principal: string; restored_penalty: string; restored_interest: string; restored_charge: string;
    released_overpayment: string; loan_status: string; outstanding_principal: string;
  }>(
    `SELECT pr.id, pr.payment_id, p.loan_id, pr.reversal_ledger_transaction_id,
            p.principal_amount AS restored_principal, p.penalty_amount AS restored_penalty,
            p.interest_amount AS restored_interest, p.charge_amount AS restored_charge,
            p.overpayment_amount AS released_overpayment, l.status AS loan_status,
            l.outstanding_principal
       FROM payment_reversals pr
       JOIN payments p ON p.id = pr.payment_id
       JOIN loans l ON l.id = p.loan_id
      WHERE pr.idempotency_key = $1
      FOR UPDATE`,
    [input.idempotencyKey],
  );
  if (existing.rowCount) {
    const row = existing.rows[0];
    if (row.payment_id !== input.paymentId) throw new Error('REVERSAL_IDEMPOTENCY_KEY_REUSE_MISMATCH');
    return {
      reversalId: row.id,
      paymentId: row.payment_id,
      loanId: row.loan_id,
      ledgerTransactionId: row.reversal_ledger_transaction_id ?? '',
      created: false,
      restoredPrincipal: Number(row.restored_principal),
      restoredPenalty: Number(row.restored_penalty),
      restoredInterest: Number(row.restored_interest),
      restoredCharge: Number(row.restored_charge),
      releasedOverpayment: Number(row.released_overpayment),
      loanStatus: row.loan_status,
      outstandingPrincipal: Number(row.outstanding_principal),
    };
  }

  const payment = await client.query<{
    id: string; loan_id: string; branch_id: string; amount: number; status: string;
    principal_amount: number; penalty_amount: number; interest_amount: number; charge_amount: number; overpayment_amount: number; schedule_id: string | null;
  }>(
    `SELECT id, loan_id, branch_id, amount, status, principal_amount, penalty_amount,
            interest_amount, charge_amount, overpayment_amount, schedule_id
       FROM payments WHERE id = $1 FOR UPDATE`,
    [input.paymentId],
  );
  if (!payment.rowCount || payment.rows[0].branch_id !== input.branchId) throw new Error('PAYMENT_NOT_FOUND_OR_BRANCH_DENIED');
  const source = payment.rows[0];
  if (source.status === 'reversed') throw new Error('PAYMENT_ALREADY_REVERSED');
  if (source.status !== 'posted') throw new Error('PAYMENT_NOT_POSTED');

  // Reversals create new ledger activity. Keep the closed-books control intact and
  // refuse to change the loan until Finance has an approved reopen/adjustment flow.
  const closedPeriod = await client.query(
    `SELECT 1 FROM accounting_periods
      WHERE status = 'closed' AND CURRENT_DATE BETWEEN date_from AND date_to
      LIMIT 1`,
  );
  if (closedPeriod.rowCount) assertPaymentReversalAllowed({ paymentIsReconciled: false, currentPeriodIsClosed: true });

  // Reconciliation already transfers the receipt from manual cash to reconciled cash.
  // This endpoint has no approved adjustment workflow for that transfer, so fail closed.
  const reconciled = await client.query(
    `SELECT 1 FROM reconciliation_payments WHERE payment_id = $1 LIMIT 1`, [input.paymentId],
  );
  assertPaymentReversalAllowed({ paymentIsReconciled: Boolean(reconciled.rowCount), currentPeriodIsClosed: false });

  const loan = await client.query<{ id: string; branch_id: string; outstanding_principal: number; status: string }>(
    `SELECT id, branch_id, outstanding_principal, status FROM loans WHERE id = $1 FOR UPDATE`, [source.loan_id],
  );
  if (!loan.rowCount || loan.rows[0].branch_id !== input.branchId) throw new Error('LOAN_NOT_FOUND_OR_BRANCH_DENIED');
  if (loan.rows[0].status === 'written_off') throw new Error('WRITTEN_OFF_LOAN_REQUIRES_ACCOUNTING_ADJUSTMENT');

  const allocations = await client.query<{
    schedule_id: string; principal_amount: number; penalty_amount: number; interest_amount: number;
  }>(
    `SELECT schedule_id, principal_amount, penalty_amount, interest_amount
       FROM payment_installments WHERE payment_id = $1 ORDER BY schedule_id FOR UPDATE`, [input.paymentId],
  );
  const allocationRows = allocations.rows.length > 0 ? allocations.rows : (source.schedule_id ? [{
    schedule_id: source.schedule_id,
    principal_amount: source.principal_amount,
    penalty_amount: source.penalty_amount,
    interest_amount: source.interest_amount,
  }] : []);
  if (allocationRows.length === 0 && (Number(source.principal_amount) > 0 || Number(source.charge_amount) > 0)) throw new Error('SCHEDULE_RESTORE_FAILED');
  for (const allocation of allocationRows) {
    const schedule = await client.query<{ id: string }>(
      `UPDATE repayment_schedules
          SET principal_paid = principal_paid - $1,
              penalty_paid = penalty_paid - $2,
              interest_paid = interest_paid - $3,
              charge_paid = charge_paid - $4,
              status = CASE WHEN principal_paid - $1 >= principal_due
                                  AND penalty_paid - $2 >= penalty_due
                                  AND interest_paid - $3 >= interest_due
                             THEN 'paid' ELSE 'open' END
        WHERE id = $5
          AND principal_paid >= $1
          AND penalty_paid >= $2
          AND interest_paid >= $3
          AND charge_paid >= $4
        RETURNING id`,
      [allocation.principal_amount, allocation.penalty_amount, allocation.interest_amount,
        Number(allocation.penalty_amount) + Number(allocation.interest_amount), allocation.schedule_id],
    );
    if (!schedule.rowCount) throw new Error('SCHEDULE_RESTORE_FAILED');
  }

  const reversal = await client.query<{ id: string }>(
    `INSERT INTO payment_reversals (payment_id, branch_id, reason, idempotency_key, reversed_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.paymentId, input.branchId, input.reason.trim(), input.idempotencyKey, input.actorUserId],
  );
  const reversalId = reversal.rows[0].id;

  if (source.overpayment_amount > 0) {
    const released = await client.query(
      `UPDATE overpayment_holdings SET status = 'refunded', resolved_at = now()
        WHERE payment_id = $1 AND status = 'held'`, [input.paymentId],
    );
    if (!released.rowCount) throw new Error('OVERPAYMENT_HOLDING_RESTORE_FAILED');
  }

  const updatedLoan = await client.query<{ outstanding_principal: number; status: string }>(
    `UPDATE loans
        SET outstanding_principal = outstanding_principal + $1,
            status = CASE WHEN status = 'completed' THEN 'active'::loan_status ELSE status END,
            version = version + 1
      WHERE id = $2
      RETURNING outstanding_principal, status`,
    [source.principal_amount, source.loan_id],
  );
  if (!updatedLoan.rowCount) throw new Error('LOAN_RESTORE_FAILED');

  const debitLines = [
    { accountCode: 'loan.receivable', side: 'debit' as const, amount: Number(source.principal_amount) },
    { accountCode: 'realized.penalty', side: 'debit' as const, amount: Number(source.penalty_amount) },
    { accountCode: 'realized.interest', side: 'debit' as const, amount: Number(source.interest_amount) },
    { accountCode: 'overpayment.holding', side: 'debit' as const, amount: Number(source.overpayment_amount) },
  ].filter((line) => line.amount > 0);
  const ledger = await postLedgerTransactionOnClient(client, {
    actorUserId: input.actorUserId,
    sourceType: 'payment_reversal',
    sourceId: reversalId,
    idempotencyKey: `payment-reversal-ledger:${input.idempotencyKey}`,
    correlationId: input.correlationId || randomUUID(),
    branchId: input.branchId,
    description: `Reversal of payment ${input.paymentId}`,
    lines: [...debitLines, { accountCode: 'cash.manual', side: 'credit', amount: Number(source.amount) }],
  });
  await client.query(
    `UPDATE payment_reversals SET reversal_ledger_transaction_id = $1 WHERE id = $2`, [ledger.transactionId, reversalId],
  );
  await client.query(`UPDATE payments SET status = 'reversed' WHERE id = $1`, [input.paymentId]);
  await insertAuditEvent(client, {
    actorUserId: input.actorUserId,
    action: 'payment.reversed',
    entityType: 'payment',
    entityId: input.paymentId,
    branchId: input.branchId,
    correlationId: input.correlationId,
    metadata: { reversalId, loanId: source.loan_id, reason: input.reason.trim(), ledgerTransactionId: ledger.transactionId },
  });
  return {
    reversalId,
    paymentId: input.paymentId,
    loanId: source.loan_id,
    ledgerTransactionId: ledger.transactionId,
    created: true,
    restoredPrincipal: Number(source.principal_amount),
    restoredPenalty: Number(source.penalty_amount),
    restoredInterest: Number(source.interest_amount),
    restoredCharge: Number(source.charge_amount),
    releasedOverpayment: Number(source.overpayment_amount),
    loanStatus: updatedLoan.rows[0].status,
    outstandingPrincipal: Number(updatedLoan.rows[0].outstanding_principal),
  };
}
