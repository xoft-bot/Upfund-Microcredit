import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../server/src/app.js';
import { pool } from '../server/src/db.js';

const product = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'PERSONAL',
  name: 'Personal Loan',
  currency: 'UGX',
  active: true,
  annual_rate_percent: '120.00',
  installments: 6,
  repayment_cycle: 'monthly',
  grace_period_days: 7,
};

afterEach(() => vi.restoreAllMocks());

function appFor(role: 'admin' | 'manager') {
  return buildApp({
    tokenVerifier: vi.fn(async () => ({ uid: `firebase-${role}` }) as never),
    userResolver: vi.fn(async () => ({ dbUserId: `db-${role}`, firebaseUid: `firebase-${role}`, role, branchId: null })),
  });
}

describe('admin loan-product policy', () => {
  it('returns the configured grace period to administrators', async () => {
    vi.spyOn(pool, 'query').mockResolvedValue({ rows: [product], rowCount: 1 } as never);
    const app = appFor('admin');
    const response = await app.inject({ method: 'GET', url: '/api/v1/loan-products', headers: { authorization: 'Bearer test-token' } });
    expect(response.statusCode).toBe(200);
    expect(response.json().data[0]).toMatchObject({ annualRatePercent: 120, gracePeriodDays: 7 });
    await app.close();
  });

  it('denies managers from reading or changing product policy', async () => {
    const app = appFor('manager');
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/loan-products/${product.id}/terms`,
      headers: { authorization: 'Bearer test-token' },
      payload: { annualRatePercent: 120, installments: 6, repaymentCycle: 'monthly', gracePeriodDays: 7 },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it('rejects a grace period outside the supported range', async () => {
    const app = appFor('admin');
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/loan-products/${product.id}/terms`,
      headers: { authorization: 'Bearer test-token' },
      payload: { annualRatePercent: 120, installments: 6, repaymentCycle: 'monthly', gracePeriodDays: 366 },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});
