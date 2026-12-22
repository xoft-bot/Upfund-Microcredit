import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../server/src/db.js';
import { closeAccountingPeriod, createAccountingPeriod } from '../server/src/services/accounting-periods.js';
import type { Actor } from '../shared/contracts.js';

const admin: Actor = { userId: 'admin-1', dbUserId: 'admin-1', firebaseUid: 'firebase-admin', role: 'admin', branchId: null };
const period = { id: 'period-1', label: 'FY 2024', date_from: '2024-01-01', date_to: '2024-12-31', status: 'open' };
const snapshot = { period_id: 'period-1', debit_total: '1000', credit_total: '1000', unclassified_activity: '0', pending_reconciliation_count: 0, account_count: 2 };

function attachClient(overrides: { status?: string; balanced?: boolean; unclassified?: number; pending?: number } = {}) {
  const query = vi.fn(async (sql: unknown) => {
    const text = String(sql);
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(text)) return { rows: [], rowCount: 0 };
    if (text.includes('SELECT id, label, date_from::text')) return { rows: [{ ...period, status: overrides.status ?? 'open' }], rowCount: 1 };
    if (text.includes('SELECT * FROM financial_close_snapshots')) return { rows: [snapshot], rowCount: 1 };
    if (text.includes('SELECT id FROM accounting_periods WHERE date_from')) return { rows: [], rowCount: 0 };
    if (text.includes('SELECT $1::date < CURRENT_DATE')) return { rows: [{ is_past: true }], rowCount: 1 };
    if (text.includes('AS debit_total')) return { rows: [{ debit_total: '1000', credit_total: overrides.balanced === false ? '999' : '1000', unclassified_activity: String(overrides.unclassified ?? 0), account_count: 2 }], rowCount: 1 };
    if (text.includes('FROM reconciliations WHERE status')) return { rows: [{ count: overrides.pending ?? 0 }], rowCount: 1 };
    if (text.includes('INSERT INTO financial_close_snapshots')) return { rows: [snapshot], rowCount: 1 };
    if (text.includes('INSERT INTO audit_events')) return { rows: [], rowCount: 1 };
    if (text.includes('INSERT INTO accounting_periods')) return { rows: [{ id: 'period-2', label: 'FY 2025', dateFrom: '2025-01-01', dateTo: '2025-12-31', status: 'open' }], rowCount: 1 };
    return { rows: [], rowCount: 1 };
  });
  const client = { query, release: vi.fn() };
  vi.spyOn(pool, 'connect').mockResolvedValue(client as never);
  return client;
}

afterEach(() => vi.restoreAllMocks());

describe('accounting periods', () => {
  it('creates a non-overlapping period inside a transaction', async () => {
    const client = attachClient();
    const result = await createAccountingPeriod(admin, { label: 'FY 2025', dateFrom: '2025-01-01', dateTo: '2025-12-31' }, 'corr-1');
    expect(result).toMatchObject({ id: 'period-2', status: 'open' });
    expect(client.query.mock.calls[0][0]).toBe('BEGIN');
    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('pg_advisory_xact_lock'))).toBe(true);
    expect(client.release).toHaveBeenCalledOnce();
  });

  it('refuses an unbalanced close without creating a snapshot', async () => {
    const client = attachClient({ balanced: false });
    await expect(closeAccountingPeriod(admin, 'period-1', 'Year-end close', 'corr-1'))
      .rejects.toMatchObject({ statusCode: 409, code: 'ACCOUNTING_LEDGER_UNBALANCED' });
    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO financial_close_snapshots'))).toBe(false);
  });

  it('requires classification and completed reconciliations before close', async () => {
    attachClient({ unclassified: 100 });
    await expect(closeAccountingPeriod(admin, 'period-1', 'Year-end close', 'corr-2'))
      .rejects.toMatchObject({ code: 'ACCOUNTING_ACCOUNTS_UNCLASSIFIED' });
    vi.restoreAllMocks();

    const pending = attachClient({ pending: 1 });
    await expect(closeAccountingPeriod(admin, 'period-1', 'Year-end close', 'corr-3'))
      .rejects.toMatchObject({ code: 'ACCOUNTING_RECONCILIATION_PENDING' });
    expect(pending.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO financial_close_snapshots'))).toBe(false);
  });

  it('makes repeated closes idempotent and returns the existing snapshot', async () => {
    const client = attachClient({ status: 'closed' });
    const result = await closeAccountingPeriod(admin, 'period-1', 'Year-end close', 'corr-4');
    expect(result).toMatchObject({ periodId: 'period-1', status: 'closed', created: false, snapshot });
    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE accounting_periods'))).toBe(false);
  });
});
