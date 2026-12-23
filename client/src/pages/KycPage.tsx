import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { ShellOutletContext } from '../components/shell/AppShell.js';
import { getKycQueue, updateClientKyc, type KycQueueItem } from '../services/api.js';

type Status = 'pending' | 'verified' | 'rejected';
const label: Record<Status, string> = { pending: 'Needs review', verified: 'Verified', rejected: 'Needs correction' };

export default function KycPage() {
  const { role, getToken, branchId, branches } = useOutletContext<ShellOutletContext>();
  const [status, setStatus] = useState<Status>('pending');
  const [items, setItems] = useState<KycQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [workingId, setWorkingId] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const [method, setMethod] = useState('In-person document review');
  const [notes, setNotes] = useState('');
  const canDecide = role === 'admin' || role === 'manager';
  const activeBranch = branches.find((branch) => branch.id === branchId);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getKycQueue(await getToken(), { branchId: branchId ?? undefined, status });
      setItems(result.items); setError('');
    } catch (caught) {
      setItems([]); setError(caught instanceof Error ? caught.message : 'Could not load KYC records.');
    } finally { setLoading(false); }
  }, [branchId, getToken, status]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (item: KycQueueItem, nextStatus: Status) => {
    if (notes.trim().length < 5) return;
    setWorkingId(item.clientId);
    try {
      await updateClientKyc(item.clientId, { branchId: item.branchId, status: nextStatus, verificationMethod: method, evidenceNotes: notes.trim() }, await getToken());
      setNotes(''); setExpandedId(''); await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'KYC update failed.');
    } finally { setWorkingId(''); }
  };

  return <section className="queue-page kyc-page">
    <div className="queue-hero">
      <div><p className="eyebrow">CLIENT DUE DILIGENCE{activeBranch ? ` · ${activeBranch.name}` : ''}</p><h1>KYC review</h1><p className="queue-hero-copy">Track identity checks, evidence and review decisions by client. Verification decisions are audited and require a manager or admin.</p></div>
      <button className="secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh queue</button>
    </div>
    <div className="ql-tabs" role="tablist" aria-label="KYC status">
      {(['pending', 'rejected', 'verified'] as Status[]).map((itemStatus) => <button key={itemStatus} role="tab" aria-selected={status === itemStatus} className={`ql-tab${status === itemStatus ? ' is-active' : ''}`} type="button" onClick={() => setStatus(itemStatus)}>{label[itemStatus]}</button>)}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="empty-state" role="status">Loading KYC queue…</p> : items.length === 0 ? <p className="empty-state">No clients in this KYC queue.</p> : <div className="kyc-list">
      {items.map((item) => <article className="kyc-card" key={item.clientId}>
        <div className="kyc-card-head"><div><p className="eyebrow">{item.clientRef} · {item.branchName}</p><h2><Link to={`/clients/${encodeURIComponent(item.clientId)}`}>{item.clientName}</Link></h2></div><span className={`status-pill status-${item.status}`}>{label[item.status]}</span></div>
        {item.verificationMethod && <p><strong>Method:</strong> {item.verificationMethod}</p>}
        {item.evidenceNotes && <p><strong>Evidence:</strong> {item.evidenceNotes}</p>}
        {item.reviewedAt && <p className="note">Reviewed {new Date(item.reviewedAt).toLocaleString()}</p>}
        {item.status !== 'verified' && <>
          <button className="secondary-button" type="button" onClick={() => { setExpandedId(expandedId === item.clientId ? '' : item.clientId); setNotes(item.evidenceNotes ?? ''); setMethod(item.verificationMethod ?? 'In-person document review'); }}>
            {expandedId === item.clientId ? 'Close evidence form' : canDecide ? 'Review evidence' : 'Add KYC evidence'}
          </button>
          {expandedId === item.clientId && <form className="kyc-form" onSubmit={(event) => { event.preventDefault(); void submit(item, canDecide ? status === 'rejected' ? 'rejected' : 'verified' : 'pending'); }}>
            <label>Verification method<input required minLength={2} maxLength={120} value={method} onChange={(event) => setMethod(event.target.value)} /></label>
            <label>Evidence notes<textarea required minLength={5} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Record the checks performed and evidence reference. Do not enter full ID numbers or unnecessary sensitive details." /></label>
            <div className="act-row">
              {canDecide ? <>
                <button className="primary-button" type="submit" disabled={workingId === item.clientId}>Verify client</button>
                <button className="danger-button" type="button" disabled={workingId === item.clientId || notes.trim().length < 5} onClick={() => void submit(item, 'rejected')}>Request correction</button>
              </> : <button className="primary-button" type="submit" disabled={workingId === item.clientId || notes.trim().length < 5}>Submit evidence for review</button>}
            </div>
          </form>}
        </>}
      </article>)}
    </div>}
  </section>;
}
