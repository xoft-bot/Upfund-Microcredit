import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AuthIdentity } from '../../services/firebase.js';
import { getFirebaseIdToken } from '../../services/firebase.js';
import { createChartAccount, listChartAccounts, updateChartAccount, type ChartAccount } from '../../services/api.js';

interface Props { identity: AuthIdentity; }
const categories = ['asset', 'liability', 'equity', 'income', 'expense', 'unclassified'] as const;

export function ChartOfAccountsPanel({ identity }: Props) {
  const canEdit = identity.role === 'admin';
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Pick<ChartAccount, 'name' | 'category' | 'normalSide' | 'active'>>>({});
  const [newAccount, setNewAccount] = useState({ code: '', name: '', category: 'expense' as ChartAccount['category'], normalSide: 'debit' as ChartAccount['normalSide'] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE');
      const rows = await listChartAccounts(token);
      setAccounts(rows);
      setDrafts(Object.fromEntries(rows.map((row) => [row.code, { name: row.name, category: row.category, normalSide: row.normalSide, active: row.active }])));
      setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Chart of accounts could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (code: string) => {
    const draft = drafts[code];
    if (!draft) return;
    setBusy(code); setError(''); setNotice('');
    try { const token = await getFirebaseIdToken(); if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE'); await updateChartAccount(code, draft, token); await load(); setNotice(`Saved ${code}.`); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Account update failed.'); }
    finally { setBusy(''); }
  };
  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy('new'); setError(''); setNotice('');
    try { const token = await getFirebaseIdToken(); if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE'); await createChartAccount(newAccount, token); setNewAccount({ code: '', name: '', category: 'expense', normalSide: 'debit' }); await load(); setNotice('Account added.'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Account could not be added.'); }
    finally { setBusy(''); }
  };

  return <section className="reporting-shell" aria-labelledby="chart-title">
    <div className="reporting-heading"><div><p className="eyebrow">Accounting setup</p><h3 id="chart-title">Chart of accounts</h3><p className="note">Imported historical account codes start unclassified. Verify each code before period close.</p></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}
    {loading ? <p className="empty-state" role="status">Loading account codes…</p> : <div className="reporting-table-wrap"><table className="reporting-table"><thead><tr><th>Code</th><th>Name</th><th>Category</th><th>Normal side</th><th>Active</th>{canEdit && <th>Action</th>}</tr></thead><tbody>{accounts.map((account) => {
      const draft = drafts[account.code] ?? account;
      return <tr key={account.code}><th scope="row">{account.code}{account.systemDefined && <small>System account</small>}</th>
        <td>{canEdit ? <input aria-label={`${account.code} account name`} value={draft.name} onChange={(event) => setDrafts({ ...drafts, [account.code]: { ...draft, name: event.target.value } })} /> : account.name}</td>
        <td>{canEdit ? <select aria-label={`${account.code} category`} value={draft.category} onChange={(event) => setDrafts({ ...drafts, [account.code]: { ...draft, category: event.target.value as ChartAccount['category'] } })}>{categories.map((value) => <option key={value}>{value}</option>)}</select> : account.category}</td>
        <td>{canEdit ? <select aria-label={`${account.code} normal side`} value={draft.normalSide} onChange={(event) => setDrafts({ ...drafts, [account.code]: { ...draft, normalSide: event.target.value as ChartAccount['normalSide'] } })}><option value="debit">Debit</option><option value="credit">Credit</option></select> : draft.normalSide}</td>
        <td>{canEdit ? <input aria-label={`${account.code} active`} type="checkbox" checked={draft.active} onChange={(event) => setDrafts({ ...drafts, [account.code]: { ...draft, active: event.target.checked } })} /> : account.active ? 'Yes' : 'No'}</td>
        {canEdit && <td><button className="secondary-button" type="button" disabled={busy === account.code} onClick={() => void save(account.code)}>{busy === account.code ? 'Saving…' : 'Save'}</button></td>}
      </tr>;
    })}</tbody></table></div>}
    {canEdit && <form className="act-form" onSubmit={(event) => void add(event)}><h4>Add account code</h4><div className="reporting-filters"><label>Code<input required minLength={2} maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{1,63}" value={newAccount.code} onChange={(event) => setNewAccount({ ...newAccount, code: event.target.value })} /></label><label>Name<input required minLength={2} maxLength={120} value={newAccount.name} onChange={(event) => setNewAccount({ ...newAccount, name: event.target.value })} /></label><label>Category<select value={newAccount.category} onChange={(event) => setNewAccount({ ...newAccount, category: event.target.value as ChartAccount['category'] })}>{categories.map((value) => <option key={value}>{value}</option>)}</select></label><label>Normal side<select value={newAccount.normalSide} onChange={(event) => setNewAccount({ ...newAccount, normalSide: event.target.value as ChartAccount['normalSide'] })}><option value="debit">Debit</option><option value="credit">Credit</option></select></label></div><button className="primary-button" type="submit" disabled={busy === 'new'}>Add account</button></form>}
  </section>;
}
