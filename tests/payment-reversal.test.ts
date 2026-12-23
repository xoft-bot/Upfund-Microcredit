import { describe, expect, it } from 'vitest';
import { assertPaymentReversalAllowed, validateReversePaymentInput } from '../server/src/services/payment-reversal.js';

const valid = {
  actorUserId: 'actor-1',
  paymentId: 'payment-1',
  branchId: 'branch-1',
  reason: 'Duplicate receipt',
  idempotencyKey: 'reverse-payment-1',
  correlationId: 'corr-1',
};

describe('payment reversal validation', () => {
  it('accepts a complete reversal command', () => {
    expect(() => validateReversePaymentInput(valid)).not.toThrow();
  });

  it.each([
    ['missing payment', { ...valid, paymentId: '' }, 'PAYMENT_NOT_FOUND'],
    ['missing branch', { ...valid, branchId: '' }, 'BRANCH_SCOPE_DENIED'],
    ['short reason', { ...valid, reason: 'no' }, 'REVERSAL_REASON_REQUIRED'],
    ['short idempotency key', { ...valid, idempotencyKey: 'short' }, 'INVALID_REVERSAL_IDEMPOTENCY_KEY'],
  ])('%s is rejected', (_label, input, error) => {
    expect(() => validateReversePaymentInput(input)).toThrow(error);
  });
});

describe('payment reversal accounting guard', () => {
  it('allows reversal only while the payment is unreconciled and the accounting period is open', () => {
    expect(() => assertPaymentReversalAllowed({ paymentIsReconciled: false, currentPeriodIsClosed: false })).not.toThrow();
  });

  it('fails closed for reconciled payments and closed periods', () => {
    expect(() => assertPaymentReversalAllowed({ paymentIsReconciled: true, currentPeriodIsClosed: false })).toThrow('PAYMENT_REVERSAL_RECONCILED');
    expect(() => assertPaymentReversalAllowed({ paymentIsReconciled: false, currentPeriodIsClosed: true })).toThrow('PAYMENT_REVERSAL_CLOSED_PERIOD');
  });
});
