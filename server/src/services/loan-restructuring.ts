import type { Actor } from '../../../shared/contracts.js';
import { insertAuditEvent, pool, withTransaction, type DbClient } from '../db.js';

export interface RestructureInstallment {
  dueOn: string;
  principalDue: number;
  interestDue: number;
  penaltyDue: number;
}

export interface RestructureRequestInput {
  reason: string;
  installments: RestructureInstallment[];
}

function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function validateSchedule(installments: RestructureInstallment[]): void {
  if (!Array.isArray(installments) || installments.length < 1 || installments.length > 60) fail(400, 'RESTRUCTURE_SCHEDULE_INVALID', 'A schedule must contain between 1 and 60 installments');
  const today = new Date().toISOString().slice(0, 10);
  let previous = '';
  for (const row of installments) {
    const date = new Date(`${row.dueOn}T00:00:00.000Z`);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(row.dueOn) && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === row.dueOn;
    if (!validDate || row.dueOn <= today || row.dueOn <= previous) fail(400, 'RESTRUCTURE_DATES_INVALID', 'Installment dates must be valid, future, and strictly increasing');
    if (!Number.isSafeInteger(row.principalDue) || row.principalDue < 0 || !Number.isSafeInteger(row.interestDue) || row.interestDue < 0 || !Number.isSafeInteger(row.penaltyDue) || row.penaltyDue < 0) fail(400, 'RESTRUCTURE_AMOUNTS_INVALID', 'Installment amounts must be non-negative whole numbers');
    previous = row.dueOn;
  }
  if (!installments.some((row) => row.principalDue > 0)) fail(400, 'RESTRUCTURE_PRINCIPAL_REQUIRED', 'At least one installment must repay principal');
}

async function openBalance(client: DbClient, loanId: string) {
  const result = await client.query<{ principal: string; charges: string }>(
    `SELECT COALESCE(SUM(principal_due - principal_paid), 0)::text AS principal,
            COALESCE(SUM(interest_due - interest_paid + penalty_due - penalty_paid), 0)::text AS charges
       FROM repayment_schedules WHERE loan_id = $1 AND status = 'open'`, [loanId],
  );
  return { principal: Number(result.rows[0]?.principal ?? 0), charges: Number(result.rows[0]?.charges ?? 0) };
}

function assertProposalMatches(installments: RestructureInstallment[], balance: { principal: number; charges: number }, outstandingPrincipal: number): void {
  const principal = installments.reduce((sum, row) => sum + row.principalDue, 0);
  const charges = installments.reduce((sum, row) => sum + row.interestDue + row.penaltyDue, 0);
  if (!Number.isSafeInteger(principal) || !Number.isSafeInteger(charges)) fail(400, 'RESTRUCTURE_AMOUNTS_INVALID', 'Proposed schedule exceeds safe amount limits');
  if (principal !== outstandingPrincipal || principal !== balance.principal || charges !== balance.charges) fail(409, 'RESTRUCTURE_BALANCE_CHANGED', 'Proposed principal and charges must exactly match the current open balance');
}

export async function createRestructureRequest(actor: Actor, loanId: string, input: RestructureRequestInput, correlationId: string) {
  validateSchedule(input.installments);
  if (!input.reason.trim() || input.reason.trim().length > 1000) fail(400, 'RESTRUCTURE_REASON_REQUIRED', 'A reason of up to 1,000 characters is required');
  try {
    return await withTransaction(async (client) => {
    const result = await client.query<{ id: string; branch_id: string; status: string; outstanding_principal: string }>(
      'SELECT id, branch_id, status, outstanding_principal::text FROM loans WHERE id = $1 FOR UPDATE', [loanId],
    );
    const loan = result.rows[0];
    if (!loan || (actor.role !== 'admin' && loan.branch_id !== actor.branchId)) fail(404, 'LOAN_NOT_FOUND', 'Loan not found');
    if (!['active', 'overdue', 'defaulted'].includes(loan.status)) fail(409, 'LOAN_NOT_RESTRUCTURABLE', 'Only active, overdue, or defaulted loans can be restructured');
    const balance = await openBalance(client, loanId);
    assertProposalMatches(input.installments, balance, Number(loan.outstanding_principal));
    const request = await client.query<{ id: string }>(
      `INSERT INTO loan_restructure_requests (loan_id, branch_id, reason, proposed_installments, submitted_by)
       VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id`,
      [loanId, loan.branch_id, input.reason.trim(), JSON.stringify(input.installments), actor.userId],
    );
    const id = request.rows[0].id;
    await insertAuditEvent(client, { actorUserId: actor.userId, action: 'loan.restructure.requested', entityType: 'loan', entityId: loanId, branchId: loan.branch_id, correlationId, metadata: { requestId: id, installments: input.installments.length } });
    return { id, status: 'pending' as const };
    });
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (databaseError.code === '23505' && databaseError.constraint === 'loan_restructure_one_pending_per_loan_uidx') fail(409, 'RESTRUCTURE_REQUEST_ALREADY_PENDING', 'This loan already has a pending restructure request');
    throw error;
  }
}

export async function reviewRestructureRequest(actor: Actor, requestId: string, input: { decision: 'approve' | 'reject'; reason: string }, correlationId: string) {
  if (!input.reason.trim() || input.reason.trim().length > 500) fail(400, 'RESTRUCTURE_DECISION_REASON_REQUIRED', 'A review reason of up to 500 characters is required');
  return withTransaction(async (client) => {
    const result = await client.query<{ id: string; loan_id: string; branch_id: string; request_status: string; submitted_by: string; proposed_installments: RestructureInstallment[]; outstanding_principal: string; loan_status: string }>(
      `SELECT rr.id, rr.loan_id, rr.branch_id, rr.status AS request_status, rr.submitted_by,
              rr.proposed_installments, l.outstanding_principal::text, l.status AS loan_status
         FROM loan_restructure_requests rr JOIN loans l ON l.id = rr.loan_id
        WHERE rr.id = $1 FOR UPDATE OF rr, l`, [requestId],
    );
    const request = result.rows[0];
    if (!request || (actor.role !== 'admin' && request.branch_id !== actor.branchId)) fail(404, 'RESTRUCTURE_REQUEST_NOT_FOUND', 'Restructure request not found');
    const requestedStatus = input.decision === 'approve' ? 'approved' : 'rejected';
    if (request.request_status === requestedStatus) return { id: request.id, loanId: request.loan_id, status: requestedStatus, created: false };
    if (request.request_status !== 'pending') fail(409, 'RESTRUCTURE_ALREADY_DECIDED', 'This restructure request has already been decided');
    if (request.submitted_by === actor.userId) fail(403, 'RESTRUCTURE_SELF_REVIEW_DENIED', 'A different manager or administrator must review this proposal');
    if (input.decision === 'approve') {
      validateSchedule(request.proposed_installments);
      if (!['active', 'overdue', 'defaulted'].includes(request.loan_status)) fail(409, 'LOAN_NOT_RESTRUCTURABLE', 'Loan status changed before review');
      const balance = await openBalance(client, request.loan_id);
      assertProposalMatches(request.proposed_installments, balance, Number(request.outstanding_principal));
      const version = await client.query<{ next_version: number }>('SELECT COALESCE(MAX(schedule_version), 0) + 1 AS next_version FROM repayment_schedules WHERE loan_id = $1', [request.loan_id]);
      await client.query("UPDATE repayment_schedules SET status = 'restructured' WHERE loan_id = $1 AND status = 'open'", [request.loan_id]);
      for (const installment of request.proposed_installments) {
        await client.query(
          `INSERT INTO repayment_schedules (loan_id, due_on, principal_due, charge_due, interest_due, penalty_due, status, schedule_version)
           VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)`,
          [request.loan_id, installment.dueOn, installment.principalDue, installment.interestDue + installment.penaltyDue, installment.interestDue, installment.penaltyDue, version.rows[0].next_version],
        );
      }
    }
    const updated = await client.query(
      `UPDATE loan_restructure_requests SET status = $2, reviewed_by = $3, reviewed_at = now(), decision_reason = $4
       WHERE id = $1 RETURNING id, loan_id AS "loanId", status`,
      [requestId, requestedStatus, actor.userId, input.reason.trim()],
    );
    await insertAuditEvent(client, { actorUserId: actor.userId, action: `loan.restructure.${input.decision}d`, entityType: 'loan', entityId: request.loan_id, branchId: request.branch_id, correlationId, metadata: { requestId, reason: input.reason.trim() } });
    return { ...updated.rows[0], created: true };
  });
}

export async function listLoanRestructureRequests(actor: Actor, loanId: string) {
  const loan = await pool.query<{ branch_id: string }>('SELECT branch_id FROM loans WHERE id = $1', [loanId]);
  if (!loan.rows[0] || (actor.role !== 'admin' && loan.rows[0].branch_id !== actor.branchId)) fail(404, 'LOAN_NOT_FOUND', 'Loan not found');
  const result = await pool.query(
    `SELECT rr.id, rr.loan_id AS "loanId", rr.reason, rr.proposed_installments AS installments, rr.status,
            rr.submitted_by AS "submittedBy", su.display_name AS "submittedByName", rr.submitted_at AS "submittedAt",
            rr.reviewed_by AS "reviewedBy", ru.display_name AS "reviewedByName", rr.reviewed_at AS "reviewedAt", rr.decision_reason AS "decisionReason"
       FROM loan_restructure_requests rr JOIN users su ON su.id = rr.submitted_by
       LEFT JOIN users ru ON ru.id = rr.reviewed_by WHERE rr.loan_id = $1
       ORDER BY rr.submitted_at DESC, rr.id DESC`, [loanId],
  );
  return result.rows;
}
