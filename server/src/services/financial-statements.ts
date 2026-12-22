import type { Actor } from '../../../shared/contracts.js';
import { pool } from '../db.js';

interface StatementInput { from?: string; to?: string; asOf?: string; branchId?: string; }
interface StatementRow { code: string; name: string; category: string; normal_side: 'debit' | 'credit'; currency: string; debit_to_date: string; credit_to_date: string; period_debits: string; period_credits: string; }

function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function normalBalance(debits: number, credits: number, side: 'debit' | 'credit'): number {
  return side === 'debit' ? debits - credits : credits - debits;
}

export async function getFinancialStatements(actor: Actor, input: StatementInput = {}) {
  const asOf = input.asOf ?? input.to ?? new Date().toISOString().slice(0, 10);
  const to = input.to ?? asOf;
  const from = input.from ?? `${to.slice(0, 4)}-01-01`;
  if (![from, to, asOf].every(validDate) || from > to || to > asOf) fail(400, 'STATEMENT_DATE_RANGE_INVALID', 'Use a valid reporting range where from ≤ to ≤ as of');
  const branchId = actor.role === 'admin' ? input.branchId ?? null : actor.branchId;
  if (actor.role !== 'admin' && !branchId) fail(403, 'BRANCH_SCOPE_DENIED', 'Your account needs a branch assignment to read statements');
  const result = await pool.query<StatementRow>(
    `WITH ledger AS (
       SELECT le.account_code, le.currency,
              SUM(le.amount) FILTER (WHERE le.side = 'debit')::text AS debit_to_date,
              SUM(le.amount) FILTER (WHERE le.side = 'credit')::text AS credit_to_date,
              SUM(le.amount) FILTER (WHERE le.side = 'debit' AND lt.posted_at::date BETWEEN $1::date AND $2::date)::text AS period_debits,
              SUM(le.amount) FILTER (WHERE le.side = 'credit' AND lt.posted_at::date BETWEEN $1::date AND $2::date)::text AS period_credits
         FROM ledger_entries le JOIN ledger_transactions lt ON lt.id = le.transaction_id
        WHERE lt.posted_at::date <= $3::date AND ($4::uuid IS NULL OR lt.branch_id = $4)
        GROUP BY le.account_code, le.currency
     )
     SELECT coa.code, coa.name, coa.category, coa.normal_side, COALESCE(ledger.currency, 'UGX') AS currency,
            COALESCE(ledger.debit_to_date, '0') AS debit_to_date,
            COALESCE(ledger.credit_to_date, '0') AS credit_to_date,
            COALESCE(ledger.period_debits, '0') AS period_debits,
            COALESCE(ledger.period_credits, '0') AS period_credits
       FROM chart_of_accounts coa LEFT JOIN ledger ON ledger.account_code = coa.code
      ORDER BY currency, coa.code`, [from, to, asOf, branchId],
  );
  const accounts = result.rows.map((row) => {
    const debitToDate = Number(row.debit_to_date);
    const creditToDate = Number(row.credit_to_date);
    const periodDebits = Number(row.period_debits);
    const periodCredits = Number(row.period_credits);
    return {
      code: row.code, name: row.name, category: row.category, normalSide: row.normal_side, currency: row.currency,
      asOfBalance: normalBalance(debitToDate, creditToDate, row.normal_side),
      periodActivity: normalBalance(periodDebits, periodCredits, row.normal_side),
      debitToDate, creditToDate, periodDebits, periodCredits,
    };
  });
  const currencies = [...new Set(accounts.map((account) => account.currency))];
  const byCurrency = currencies.map((currency) => {
    const scoped = accounts.filter((account) => account.currency === currency);
    const total = (category: string, key: 'asOfBalance' | 'periodActivity') => scoped.filter((row) => row.category === category).reduce((sum, row) => sum + row[key], 0);
    const assets = total('asset', 'asOfBalance');
    const liabilities = total('liability', 'asOfBalance');
    const equity = total('equity', 'asOfBalance');
    const incomeToDate = total('income', 'asOfBalance');
    const expensesToDate = total('expense', 'asOfBalance');
    const income = total('income', 'periodActivity');
    const expenses = total('expense', 'periodActivity');
    const balanceSheetDifference = assets - liabilities - equity - (incomeToDate - expensesToDate);
    return {
      currency,
      assets: scoped.filter((row) => row.category === 'asset'),
      liabilities: scoped.filter((row) => row.category === 'liability'),
      equity: scoped.filter((row) => row.category === 'equity'),
      income: scoped.filter((row) => row.category === 'income'),
      expenses: scoped.filter((row) => row.category === 'expense'),
      unclassified: scoped.filter((row) => row.category === 'unclassified'),
      totals: {
        assets,
        liabilities,
        equity,
        income,
        expenses,
        currentEarnings: incomeToDate - expensesToDate,
        periodNetIncome: income - expenses,
        balanceSheetDifference,
        balanced: Math.abs(balanceSheetDifference) < 0.5,
        unclassifiedAsOf: total('unclassified', 'asOfBalance'),
        unclassifiedPeriod: total('unclassified', 'periodActivity'),
      },
    };
  });
  const hasUnclassifiedActivity = accounts.some((account) => account.category === 'unclassified' && (account.debitToDate !== 0 || account.creditToDate !== 0));
  return { filters: { from, to, asOf, branchId }, complete: !hasUnclassifiedActivity, byCurrency };
}
