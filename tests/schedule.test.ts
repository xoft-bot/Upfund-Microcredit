import { describe, expect, it } from 'vitest';
import { buildRepaymentSchedule } from '../server/src/services/schedule.js';

describe('repayment schedule product terms', () => {
  it('applies a 10 percent monthly rate over six monthly installments', () => {
    const schedule = buildRepaymentSchedule(100_000, {
      annualRatePercent: 120,
      installments: 6,
      repaymentCycle: 'monthly',
      gracePeriodDays: 7,
    }, new Date('2026-01-01T00:00:00.000Z'));

    expect(schedule).toHaveLength(6);
    expect(schedule.reduce((total, row) => total + row.interestDue, 0)).toBe(60_000);
    expect(schedule.map((row) => row.principalDue + row.interestDue)).toEqual([26_666, 26_666, 26_666, 26_666, 26_666, 26_670]);
  });
});
