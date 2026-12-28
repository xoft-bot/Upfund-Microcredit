// Match the payment allocator's treatment of legacy charge-only schedules.
export const unpaidScheduleComponents = `(GREATEST(s.principal_due - s.principal_paid, 0)
  + GREATEST(s.penalty_due - s.penalty_paid, 0)
  + GREATEST(CASE WHEN s.penalty_due > 0 OR s.interest_due > 0
      THEN s.interest_due - s.interest_paid
      ELSE s.charge_due - s.charge_paid END, 0)) > 0`;

// Compare calendar dates in the lending operation's local time zone.
// The due date plus the grace period remains payable through that day.
export function overdueScheduleCondition(asOfParameter: '$1' | '$2'): string {
  return `s.status = 'open'
    AND s.due_on + l.grace_period_days < (${asOfParameter}::timestamptz AT TIME ZONE 'Africa/Kampala')::date
    AND ${unpaidScheduleComponents}`;
}

export const overdueLoanIdsSql = `SELECT DISTINCT l.id
  FROM loans l
  JOIN repayment_schedules s ON s.loan_id = l.id
 WHERE l.status IN ('active', 'disbursed')
   AND ${overdueScheduleCondition('$1')}
 ORDER BY l.id`;

export const refreshLoanStatusAfterPaymentSql = `UPDATE loans l SET status = CASE
  WHEN l.outstanding_principal = 0 AND NOT EXISTS (
    SELECT 1 FROM repayment_schedules s WHERE s.loan_id = l.id AND (s.status = 'open' OR ${unpaidScheduleComponents})
  ) THEN 'completed'::loan_status
  WHEN l.status = 'defaulted' THEN 'defaulted'::loan_status
  WHEN EXISTS (SELECT 1 FROM repayment_schedules s WHERE s.loan_id = l.id
    AND ${overdueScheduleCondition('$2')}) THEN 'overdue'::loan_status
  ELSE 'active'::loan_status END
  WHERE l.id = $1 RETURNING outstanding_principal, status`;
