import type { Actor } from '../../../shared/contracts.js';
import { insertAuditEvent, pool, withTransaction } from '../db.js';

export type AccountCategory = 'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'unclassified';
export type NormalSide = 'debit' | 'credit';
export interface ChartAccountInput { code: string; name: string; category: AccountCategory; normalSide: NormalSide; }

function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function validate(input: ChartAccountInput): void {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,63}$/.test(input.code)) fail(400, 'ACCOUNT_CODE_INVALID', 'Use 2 to 64 letters, numbers, dots, dashes, or underscores');
  if (input.name.trim().length < 2 || input.name.trim().length > 120) fail(400, 'ACCOUNT_NAME_INVALID', 'Account name must contain 2 to 120 characters');
}

export async function listChartAccounts() {
  const result = await pool.query(
    `SELECT code, name, category, normal_side AS "normalSide", active, system_defined AS "systemDefined", updated_at AS "updatedAt"
       FROM chart_of_accounts ORDER BY code`,
  );
  return result.rows;
}

export async function createChartAccount(actor: Actor, input: ChartAccountInput, correlationId: string) {
  validate(input);
  try {
    return await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO chart_of_accounts (code, name, category, normal_side, system_defined, updated_by)
         VALUES ($1, $2, $3, $4, false, $5)
         RETURNING code, name, category, normal_side AS "normalSide", active, system_defined AS "systemDefined"`,
        [input.code, input.name.trim(), input.category, input.normalSide, actor.userId],
      );
      await insertAuditEvent(client, { actorUserId: actor.userId, action: 'accounting.account.created', entityType: 'chart_account', correlationId, metadata: { code: input.code, category: input.category } });
      return result.rows[0];
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') fail(409, 'ACCOUNT_CODE_EXISTS', 'This account code already exists');
    throw error;
  }
}

export async function updateChartAccount(actor: Actor, code: string, input: Omit<ChartAccountInput, 'code'> & { active: boolean }, correlationId: string) {
  if (input.name.trim().length < 2 || input.name.trim().length > 120) fail(400, 'ACCOUNT_NAME_INVALID', 'Account name must contain 2 to 120 characters');
  const result = await withTransaction(async (client) => {
    const current = await client.query<{ category: AccountCategory; normal_side: NormalSide }>(
      'SELECT category, normal_side FROM chart_of_accounts WHERE code = $1 FOR UPDATE', [code],
    );
    if (!current.rowCount) fail(404, 'ACCOUNT_NOT_FOUND', 'Account not found');
    if (current.rows[0].category !== input.category || current.rows[0].normal_side !== input.normalSide) {
      const closedUse = await client.query(
        `SELECT 1 FROM ledger_entries le JOIN ledger_transactions lt ON lt.id = le.transaction_id
          JOIN accounting_periods p ON p.status = 'closed' AND lt.posted_at::date BETWEEN p.date_from AND p.date_to
         WHERE le.account_code = $1 LIMIT 1`, [code],
      );
      if (closedUse.rowCount) fail(409, 'ACCOUNT_CLOSED_PERIOD_LOCKED', 'Category and normal side cannot change after this account appears in a closed period');
    }
    const updated = await client.query(
      `UPDATE chart_of_accounts SET name = $2, category = $3, normal_side = $4, active = $5, updated_by = $6, updated_at = now()
       WHERE code = $1 RETURNING code, name, category, normal_side AS "normalSide", active, system_defined AS "systemDefined"`,
      [code, input.name.trim(), input.category, input.normalSide, input.active, actor.userId],
    );
    if (!updated.rowCount) fail(404, 'ACCOUNT_NOT_FOUND', 'Account not found');
    if (!input.active) {
      const balance = await client.query<{ debit: string; credit: string }>(
        `SELECT COALESCE(SUM(le.amount) FILTER (WHERE le.side = 'debit'), 0)::text AS debit,
                COALESCE(SUM(le.amount) FILTER (WHERE le.side = 'credit'), 0)::text AS credit
           FROM ledger_entries le WHERE le.account_code = $1`, [code],
      );
      if (Number(balance.rows[0]?.debit) !== Number(balance.rows[0]?.credit)) fail(409, 'ACCOUNT_HAS_OPEN_BALANCE', 'An account with an unbalanced lifetime balance cannot be disabled');
    }
    await insertAuditEvent(client, { actorUserId: actor.userId, action: 'accounting.account.updated', entityType: 'chart_account', correlationId, metadata: { code, category: input.category, normalSide: input.normalSide, active: input.active } });
    return updated.rows[0];
  });
  return result;
}
