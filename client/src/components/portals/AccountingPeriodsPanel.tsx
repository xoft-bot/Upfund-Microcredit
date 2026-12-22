import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AuthIdentity } from '../../services/firebase.js';
import { getFirebaseIdToken } from '../../services/firebase.js';
import { closeAccountingPeriod, createAccountingPeriod, listAccountingPeriods, type AccountingPeriod } from '../../services/api.js';

interface Props { identity: AuthIdentity; }
const today = () => new Date().toISOString().slice(0, 10);

export function AccountingPeriodsPanel({ identity }: Props) {
  const canClose = identity.role === 'admin';
  const year = today().slice(0, 4);
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [draft, setDraft] = useState({ label: `FY ${year}`, dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` });
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE');
      setPeriods(await listAccountingPeriods(token)); setError('');
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Accounting periods could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const token = await getFirebaseIdToken(); if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE'); await createAccountingPeriod(draft, token); await load(); setNotice('Accounting period created.'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Period creation failed.'); }
    finally { setBusy(false); }
  };
  const close = async (period: AccountingPeriod) => {
    if (!reason.trim()) { setError('Enter a close reason before closing.'); return; }
    setBusy(true); setError(''); setNotice('');
    try { const token = await getFirebaseIdToken(); if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE'); await closeAccountingPeriod(period.id, reason, token); await load(); setReason(''); setNotice(`${period.label} closed and snapshotted.`); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Period close failed.'); }
    finally { setBusy(false); }
  };

  return <section className="reporting-shell" aria-labelledby="accounting-periods-title">
    <div className="reporting-heading"><div><p className="eyebrow">Financial controls</p><h3 id="accounting-periods-title">Accounting periods</h3><p className="note">Closed periods cannot be reopened or posted into. Resolve pending reconciliations and classify accounts before closing.</p></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}
    {loading ? <p className="empty-state" role="status">Loading periods…</p> : periods.length === 0 ? <p className="empty-state">No accounting periods configured.</p> : <div className="reporting-table-wrap"><table className="reporting-table"><thead><tr><th>Period</th><th>Dates</th><th>Status</th><th>Close snapshot</th><th>Action</th></tr></thead><tbody>{periods.map((period) => <tr key={period.id}><th scope="row">{period.label}</th><td>{period.dateFrom} to {period.dateTo}</td><td>{period.status}</td><td>{period.status === 'closed' ? `${Number(period.debitTotal ?? 0).toLocaleString()} UGX balanced` : 'Pending close'}</td><td>{canClose && period.status === 'open' && <button className="secondary-button" type="button" disabled={busy} onClick={() => setSelected(period.id)}>Close period</button>}</td></tr>)}</tbody></table></div>}
    {canClose && <form className="act-form" onSubmit={(event) => void create(event)}><h4>Create period</h4><div className="reporting-filters"><label>Label<input required minLength={2} maxLength={80} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} /></label><label>From<input required type="date" value={draft.dateFrom} onChange={(event) => setDraft({ ...draft, dateFrom: event.target.value })} /></label><label>To<input required type="date" value={draft.dateTo} onChange={(event) => setDraft({ ...draft, dateTo: event.target.value })} /></label></div><button className="primary-button" type="submit" disabled={busy}>Create period</button></form>}
    {canClose && selected && <section className="act-form"><h4>Close period</h4><label>Close reason<input required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label><div className="action-row"><button className="text-button" type="button" onClick={() => setSelected('')}>Cancel</button><button className="primary-button" type="button" disabled={busy} onClick={() => { const period = periods.find((item) => item.id === selected); if (period) void close(period); }}>Confirm close</button></div></section>}
  </section>;
}
