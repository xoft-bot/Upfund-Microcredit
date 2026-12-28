import { pathToFileURL } from 'node:url';

// Read-only review. Counts are candidates for reconciliation, not instructions to post entries.
export async function financialExceptionSummary(db) {
  const queries = {
    latestMigrations: 'SELECT filename FROM schema_migrations ORDER BY filename DESC LIMIT 3',
    completedWithUnpaidSchedule: `SELECT count(DISTINCT l.id)::int AS count
      FROM loans l JOIN repayment_schedules s ON s.loan_id=l.id
      WHERE l.status='completed' AND (s.principal_due>s.principal_paid
        OR s.penalty_due>s.penalty_paid OR s.interest_due>s.interest_paid
        OR (s.penalty_due=0 AND s.interest_due=0 AND s.charge_due>s.charge_paid))`,
    writtenOffWithoutJournal: `SELECT count(*)::int AS count, coalesce(sum(l.outstanding_principal),0)::text AS principal
      FROM loans l WHERE l.status='written_off' AND NOT EXISTS (
        SELECT 1 FROM ledger_transactions t WHERE t.source_type='loan_write_off' AND t.source_id=l.id)`,
    writeOffJournalMismatch: `SELECT count(*)::int AS count FROM loans l
      WHERE l.status='written_off' AND EXISTS (SELECT 1 FROM ledger_transactions t
        WHERE t.source_type='loan_write_off' AND t.source_id=l.id AND (
          (SELECT coalesce(sum(e.amount),0) FROM ledger_entries e
            WHERE e.transaction_id=t.id AND e.account_code='loan.receivable' AND e.side='credit')
            <> l.outstanding_principal
          OR (SELECT coalesce(sum(CASE WHEN e.side='debit' THEN e.amount ELSE -e.amount END),0)
            FROM ledger_entries e WHERE e.transaction_id=t.id) <> 0))`,
    overdueBacklog: `SELECT count(DISTINCT l.id)::int AS count FROM loans l
      JOIN repayment_schedules s ON s.loan_id=l.id
      WHERE l.status IN ('active','disbursed') AND s.status='open'
        AND s.due_on+l.grace_period_days < (now() AT TIME ZONE 'Africa/Kampala')::date
        AND (greatest(s.principal_due-s.principal_paid,0)+greatest(s.penalty_due-s.penalty_paid,0)
          +greatest(CASE WHEN s.penalty_due>0 OR s.interest_due>0 THEN s.interest_due-s.interest_paid
            ELSE s.charge_due-s.charge_paid END,0))>0`,
    classifiedWriteOffAccounts: `SELECT category,normal_side,count(*)::int AS count FROM chart_of_accounts
      WHERE active AND ((category='expense' AND normal_side='debit')
        OR (category='asset' AND normal_side='credit')) GROUP BY category,normal_side`,
  };
  const result = {};
  for (const [name, sql] of Object.entries(queries)) result[name] = (await db.query(sql)).rows;
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required. No database was contacted.');
    process.exitCode = 1;
  } else {
    const { default: pg } = await import('pg');
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 12000 });
    try {
      await db.connect();
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await db.query("SET LOCAL statement_timeout = '30s'");
      console.log(JSON.stringify(await financialExceptionSummary(db), null, 2));
    } catch (error) {
      console.error('Read-only exception report failed:', error.code ?? error.name);
      process.exitCode = 1;
    } finally {
      await db.query('ROLLBACK').catch(() => {});
      await db.end().catch(() => {});
    }
  }
}
