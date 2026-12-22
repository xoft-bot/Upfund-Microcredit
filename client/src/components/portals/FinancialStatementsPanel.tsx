import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AuthIdentity } from '../../services/firebase.js';
import { getFirebaseIdToken } from '../../services/firebase.js';
import { getFinancialStatements, type FinancialStatementCurrency, type FinancialStatements } from '../../services/api.js';

interface Props { identity: AuthIdentity; branchId?: string; }
const today = () => new Date().toISOString().slice(0, 10);
const money = (value: number, currency: string) => `${value.toLocaleString()} ${currency}`;

function Lines({ title, rows, currency, amountKey }: { title: string; rows: Array<{ code: string; name: string; asOfBalance: number; periodActivity: number }>; currency: string; amountKey: 'asOfBalance' | 'periodActivity' }) {
  return <section className="portal-card reporting-panel"><h4>{title}</h4>{rows.length === 0 ? <p className="empty-state">No mapped balances.</p> : <div className="reporting-table-wrap"><table className="reporting-table"><thead><tr><th>Account</th><th>Balance</th></tr></thead><tbody>{rows.map((row) => <tr key={row.code}><th scope="row">{row.name}<small>{row.code}</small></th><td>{money(row[amountKey], currency)}</td></tr>)}</tbody></table></div>}</section>;
}

function CurrencyStatements({ statement }: { statement: FinancialStatementCurrency }) {
  const total = statement.totals;
  return <div className="reporting-grid">
    <Lines title="Assets" rows={statement.assets} currency={statement.currency} amountKey="asOfBalance" />
    <Lines title="Liabilities" rows={statement.liabilities} currency={statement.currency} amountKey="asOfBalance" />
    <Lines title="Equity" rows={statement.equity} currency={statement.currency} amountKey="asOfBalance" />
    <Lines title="Income" rows={statement.income} currency={statement.currency} amountKey="periodActivity" />
    <Lines title="Expenses" rows={statement.expenses} currency={statement.currency} amountKey="periodActivity" />
    <section className={`portal-card reporting-panel ${total.balanced ? '' : 'is-warning'}`}><h4>Statement checks</h4>
      <p>Net income this period: <strong>{money(total.periodNetIncome, statement.currency)}</strong></p>
      <p>Balance sheet difference: <strong>{money(total.balanceSheetDifference, statement.currency)}</strong></p>
      <p className="note">Current earnings to date: {money(total.currentEarnings, statement.currency)}</p>
      {statement.unclassified.length > 0 && <p className="form-error">{statement.unclassified.length} account(s) still need classification.</p>}
    </section>
  </div>;
}

export function FinancialStatementsPanel({ identity, branchId }: Props) {
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [snapshot, setSnapshot] = useState<FinancialStatements | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (range: { from?: string; to?: string } = {}) => {
    setLoading(true); setError('');
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE');
      setSnapshot(await getFinancialStatements(token, { ...range, asOf: range.to ?? to, branchId: identity.role === 'admin' ? branchId || undefined : identity.branchId ?? undefined }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Statements could not be loaded.'); }
    finally { setLoading(false); }
  }, [branchId, identity.branchId, identity.role, to]);
  useEffect(() => { void load(); }, [load]);
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void load({ from, to }); };

  return <section className="reporting-shell" aria-labelledby="financial-statements-title">
    <div className="reporting-heading"><div><p className="eyebrow">Financial statements</p><h3 id="financial-statements-title">Statement view</h3><p className="note">Figures come from posted double-entry records. Classification gaps and balance differences stay visible.</p></div></div>
    <form className="reporting-filters portal-card" onSubmit={submit}><label>From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>To / as of<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label><button className="secondary-button" type="submit" disabled={loading}>Refresh</button></form>
    {loading && !snapshot && <p className="empty-state" role="status">Loading financial statements…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {snapshot && <>{!snapshot.complete && <p className="form-error" role="status">Statement classification is incomplete. An administrator must classify historical account codes before these figures can be treated as complete.</p>}{snapshot.byCurrency.length === 0 ? <p className="empty-state">No ledger activity is available.</p> : snapshot.byCurrency.map((statement) => <CurrencyStatements key={statement.currency} statement={statement} />)}</>}
  </section>;
}
