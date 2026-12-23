import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const reversePaymentMock = vi.hoisted(() => vi.fn());
vi.mock('../server/src/services/payment-reversal.js', () => ({ reversePayment: reversePaymentMock }));

import { registerPaymentRoutes } from '../server/src/routes/payments.js';

const reversalResult = {
  reversalId: 'reversal-1', paymentId: 'payment-1', loanId: 'loan-1', ledgerTransactionId: 'ledger-1',
  created: true, restoredPrincipal: 100, restoredPenalty: 0, restoredInterest: 0,
  restoredCharge: 0, releasedOverpayment: 0, loanStatus: 'active', outstandingPrincipal: 900,
};

async function requestAs(role: 'admin' | 'manager' | 'accountant' | 'officer' | 'collector', branchId: string | null = 'branch-1', bodyBranchId = 'branch-1') {
  const app = Fastify();
  registerPaymentRoutes(
    app,
    async (token) => ({ uid: token }) as never,
    async (firebaseUid) => ({
      dbUserId: `${firebaseUid}-db`, firebaseUid, role, branchId,
    }),
  );
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/payments/payment-1/reverse',
    headers: { authorization: 'Bearer test-user' },
    payload: { branchId: bodyBranchId, reason: 'Duplicate receipt', idempotencyKey: 'reverse-key-1' },
  });
  await app.close();
  return response;
}

describe('payment reversal route authorization', () => {
  beforeEach(() => reversePaymentMock.mockReset().mockResolvedValue(reversalResult));

  it.each(['admin', 'manager', 'accountant'] as const)('allows %s within authorized branch scope', async (role) => {
    const response = await requestAs(role);
    expect(response.statusCode).toBe(200);
    expect(reversePaymentMock).toHaveBeenCalledOnce();
  });

  it.each(['officer', 'collector'] as const)('denies %s from reversing payments', async (role) => {
    const response = await requestAs(role);
    expect(response.statusCode).toBe(403);
    expect(reversePaymentMock).not.toHaveBeenCalled();
  });

  it('denies a manager whose branch does not match the payment branch', async () => {
    const response = await requestAs('manager', 'branch-1', 'branch-2');
    expect(response.statusCode).toBe(403);
    expect(reversePaymentMock).not.toHaveBeenCalled();
  });

  it('allows an admin to review a different branch while retaining service-level branch checks', async () => {
    const response = await requestAs('admin', null, 'branch-2');
    expect(response.statusCode).toBe(200);
    expect(reversePaymentMock).toHaveBeenCalledOnce();
    expect(reversePaymentMock.mock.calls[0][0]).toMatchObject({ branchId: 'branch-2', actorUserId: 'test-user-db' });
  });
});
