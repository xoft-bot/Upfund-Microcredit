import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../server/src/db.js';
import { createRestructureRequest, reviewRestructureRequest } from '../server/src/services/loan-restructuring.js';
import type { Actor } from '../shared/contracts.js';

const officer: Actor = { userId: 'officer-1', dbUserId: 'officer-1', firebaseUid: 'firebase-officer', role: 'officer', branchId: 'branch-1' };
const manager: Actor = { userId: 'manager-1', dbUserId: 'manager-1', firebaseUid: 'firebase-manager', role: 'manager', branchId: 'branch-1' };
const dueOn = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const installments = [{ dueOn, principalDue: 1000, interestDue: 100, penaltyDue: 20 }];

function attachClient(query: ReturnType<typeof vi.fn>) {
  const client = { query, release: vi.fn() };
  vi.spyOn(pool, 'connect').mockResolvedValue(client as never);
  return client;
}

afterEach(() => vi.restoreAllMocks());

describe('loan restructuring', () => {
  it('creates a proposal only when principal and current charges are preserved exactly', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ id: 'loan-1', branch_id: 'branch-1', status: 'overdue', outstanding_principal: '1000' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ principal: '1000', charges: '120' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 'request-1' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    attachClient(query);

    const result = await createRestructureRequest(officer, 'loan-1', { reason: 'Temporary cash-flow issue', installments }, 'corr-1');

    expect(result).toEqual({ id: 'request-1', status: 'pending' });
    const insert = query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO loan_restructure_requests'));
    expect(JSON.parse(String(insert?.[1]?.[3]))).toEqual(installments);
  });

  it('rejects a proposal that changes the current principal or charge balance', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ id: 'loan-1', branch_id: 'branch-1', status: 'active', outstanding_principal: '1000' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ principal: '1000', charges: '120' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    attachClient(query);

    await expect(createRestructureRequest(officer, 'loan-1', { reason: 'Temporary cash-flow issue', installments: [{ ...installments[0], principalDue: 999 }] }, 'corr-1'))
      .rejects.toMatchObject({ statusCode: 409, code: 'RESTRUCTURE_BALANCE_CHANGED' });
    expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO loan_restructure_requests'))).toBe(false);
  });

  it('enforces independent review and snapshots the next schedule version', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ id: 'request-1', loan_id: 'loan-1', branch_id: 'branch-1', request_status: 'pending', submitted_by: 'officer-1', proposed_installments: installments, outstanding_principal: '1000', loan_status: 'active' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ principal: '1000', charges: '120' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ next_version: 2 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 'request-1', loanId: 'loan-1', status: 'approved' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    attachClient(query);

    const result = await reviewRestructureRequest(manager, 'request-1', { decision: 'approve', reason: 'Approved after review' }, 'corr-2');

    expect(result).toMatchObject({ id: 'request-1', status: 'approved', created: true });
    const insert = query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO repayment_schedules'));
    expect(insert?.[1]).toEqual(['loan-1', dueOn, 1000, 120, 100, 20, 2]);
  });

  it('prevents the proposer from approving their own request', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ id: 'request-1', loan_id: 'loan-1', branch_id: 'branch-1', request_status: 'pending', submitted_by: 'manager-1', proposed_installments: installments, outstanding_principal: '1000', loan_status: 'active' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    attachClient(query);

    await expect(reviewRestructureRequest(manager, 'request-1', { decision: 'approve', reason: 'Approved after review' }, 'corr-3'))
      .rejects.toMatchObject({ statusCode: 403, code: 'RESTRUCTURE_SELF_REVIEW_DENIED' });
    expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO repayment_schedules'))).toBe(false);
  });
});
