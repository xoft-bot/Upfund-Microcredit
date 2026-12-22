import type { Actor } from '../../../shared/contracts.js';
import { insertAuditEvent, pool, withTransaction } from '../db.js';

interface PeriodInput { label: string; dateFrom: string; dateTo: string; }

function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export async function listAccountingPeriods() {
  const result = await pool.query(
    `SELECT p.id, p.label, p.date_from AS "dateFrom", p.date_to AS "dateTo", p.status,
            p.created_at AS "createdAt", p.closed_at AS "closedAt", p.close_reason AS "closeReason",
            s.debit_total AS "debitTotal", s.credit_total AS "creditTotal", s.unclassified_activity AS "unclassifiedActivity",
            s.pending_reconciliation_count AS "pendingReconciliationCount"
       FROM accounting_periods p LEFT JOIN financial_close_snapshots s ON s.period_id = p.id
      ORDER BY p.date_from DESC, p.id DESC`,
  );
  return result.rows;
}

export async function createAccountingPeriod(actor: Actor, input: PeriodInput, correlationId: string) {
  if (input.label.trim().length < 2 || input.label.trim().length > 80 || !validDate(input.dateFrom) || !validDate(input.dateTo) || input.dateFrom > input.dateTo) fail(400, 'ACCOUNTING_PERIOD_INVALID', 'Enter a label and valid date range where start is on or before end');
  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('upfund:accounting-periods'))");
    const overlap = await client.query('SELECT id FROM accounting_periods WHERE date_from <= $2::date AND date_to >= $1::date LIMIT 1', [input.dateFrom, input.dateTo]);
    if (overlap.rowCount) fail(409, 'ACCOUNTING_PERIOD_OVERLAP', 'Accounting periods cannot overlap');
    const created = await client.query(
      `INSERT INTO accounting_periods (label, date_from, date_to, created_by)
       VALUES ($1, $2, $3, $4) RETURNING id, label, date_from AS "dateFrom", date_to AS "dateTo", status`,
      [input.label.trim(), input.dateFrom, input.dateTo, actor.userId],
    );
    await insertAuditEvent(client, { actorUserId: actor.userId, action: 'accounting.period.created', entityType: 'accounting_period', entityId: created.rows[0].id, correlationId, metadata: { label: input.label.trim(), dateFrom: input.dateFrom, dateTo: input.dateTo } });
    return created.rows[0];
  });
}

export async function closeAccountingPeriod(actor: Actor, periodId: string, reason: string, correlationId: string) {
  if (reason.trim().length < 3 || reason.trim().length > 500) fail(400, 'ACCOUNTING_CLOSE_REASON_REQUIRED', 'Enter a close reason of 3 to 500 characters');
  return withTransaction(async (client) => {
    const result = await client.query<{ id: string; label: string; date_from: string; date_to: string; status: string }>(
      'SELECT id, label, date_from::text, date_to::text, status FROM accounting_periods WHERE id = $1 FOR UPDATE', [periodId],
    );
    const period = result.rows[0];
    if (!period) fail(404, 'ACCOUNTING_PERIOD_NOT_FOUND', 'Accounting period not found');
    if (period.status === 'closed') {
      const snapshot = await client.query('SELECT * FROM financial_close_snapshots WHERE period_id = $1', [periodId]);
      return { periodId, status: 'closed', created: false, snapshot: snapshot.rows[0] ?? null };
    }
    const closedBefore = await client.query<{ is_past: boolean }>('SELECT $1::date < CURRENT_DATE AS is_past', [period.date_to]);
    if (!closedBefore.rows[0]?.is_past) fail(409, 'ACCOUNTING_PERIOD_NOT_ENDED', 'A period can only close after its end date');
    const totals = await client.query<{ debit_total: string; credit_total: string; unclassified_activity: string; account_count: number }>(
      `SELECT COALESCE(SUM(le.amount) FILTER (WHERE le.side = 'debit' AND lt.posted_at::date BETWEEN $1::date AND $2::date), 0)::text AS debit_total,
              COALESCE(SUM(le.amount) FILTER (WHERE le.side = 'credit' AND lt.posted_at::date BETWEEN $1::date AND $2::date), 0)::text AS credit_total,
              COALESCE(SUM(le.amount) FILTER (WHERE coa.category = 'unclassified' AND lt.posted_at::date <= $2::date), 0)::text AS unclassified_activity,
              COUNT(DISTINCT le.account_code)::int AS account_count
         FROM ledger_transactions lt JOIN ledger_entries le ON le.transaction_id = lt.id
         JOIN chart_of_accounts coa ON coa.code = le.account_code
        WHERE lt.posted_at::date <= $2::date`, [period.date_from, period.date_to],
    );
    const balance = totals.rows[0];
    const debitTotal = Number(balance?.debit_total ?? 0);
    const creditTotal = Number(balance?.credit_total ?? 0);
    const unclassifiedActivity = Number(balance?.unclassified_activity ?? 0);
    const pending = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM reconciliations WHERE status IN ('pending', 'variance') AND created_at::date <= $1::date`, [period.date_to],
    );
    const pendingCount = Number(pending.rows[0]?.count ?? 0);
    if (debitTotal !== creditTotal) fail(409, 'ACCOUNTING_LEDGER_UNBALANCED', 'The period contains unbalanced ledger activity');
    if (unclassifiedActivity > 0) fail(409, 'ACCOUNTING_ACCOUNTS_UNCLASSIFIED', 'Classify every account with activity before closing the period');
    if (pendingCount > 0) fail(409, 'ACCOUNTING_RECONCILIATION_PENDING', 'Resolve reconciliation queues and variances before closing the period');
    await client.query(
      `UPDATE accounting_periods SET status = 'closed', closed_by = $2, closed_at = now(), close_reason = $3 WHERE id = $1`,
      [periodId, actor.userId, reason.trim()],
    );
    const snapshot = await client.query(
      `INSERT INTO financial_close_snapshots (period_id, debit_total, credit_total, unclassified_activity, pending_reconciliation_count, account_count)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [periodId, debitTotal, creditTotal, unclassifiedActivity, pendingCount, Number(balance?.account_count ?? 0)],
    );
    await insertAuditEvent(client, { actorUserId: actor.userId, action: 'accounting.period.closed', entityType: 'accounting_period', entityId: periodId, correlationId, metadata: { reason: reason.trim(), debitTotal, creditTotal, accountCount: Number(balance?.account_count ?? 0) } });
    return { periodId, status: 'closed', created: true, snapshot: snapshot.rows[0] };
  });
}
