import { useCallback, useEffect, useState } from 'react';
import { createLoanRestructure, listLoanRestructureRequests, reviewLoanRestructure, type LoanRestructureRequest, type RestructureInstallment } from '../../services/api.js';
import type { ListRow } from '../../services/api.js';

interface Props { loanId: string; status: string; outstandingPrincipal: number; schedule: ListRow[]; role: string; getToken: () => Promise<string>; refreshKey: number; }
const amount = (value: unknown): number => Number(value ?? 0);
const money = (value: number): string => `${value.toLocaleString()} UGX`;

function distribute(total: number, count: number): number[] {
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, index) => base + (index === count - 1 ? total - base * count : 0));
}

function proposedSchedule(rows: ListRow[], outstandingPrincipal: number, count: number, firstDue: string, cycleDays: number): RestructureInstallment[] {
  const open = rows.filter((row) => row.status === 'open');
  const principal = open.reduce((sum, row) => sum + Math.max(0, amount(row.principalDue) - amount(row.principalPaid)), 0);
  if (!open.length || principal !== outstandingPrincipal) throw new Error('Open schedule principal does not match the loan balance; request a reconciliation before restructuring.');
  const interest = open.reduce((sum, row) => sum + Math.max(0, amount(row.interestDue) - amount(row.interestPaid)), 0);
  const penalty = open.reduce((sum, row) => sum + Math.max(0, amount(row.penaltyDue) - amount(row.penaltyPaid)), 0);
  const due = new Date(`${firstDue}T00:00:00.000Z`);
  if (Number.isNaN(due.valueOf()) || due.toISOString().slice(0, 10) <= new Date().toISOString().slice(0, 10)) throw new Error('Choose a first due date in the future.');
  const principalParts = distribute(principal, count);
  const interestParts = distribute(interest, count);
  const penaltyParts = distribute(penalty, count);
  return Array.from({ length: count }, (_, index) => {
    const dueOn = new Date(due.getTime() + index * cycleDays * 86_400_000).toISOString().slice(0, 10);
    return { dueOn, principalDue: principalParts[index], interestDue: interestParts[index], penaltyDue: penaltyParts[index] };
  });
}

export function LoanRestructuringPanel({ loanId, status, outstandingPrincipal, schedule, role, getToken, refreshKey }: Props) {
  const canPropose = ['admin', 'manager', 'officer'].includes(role) && ['active', 'overdue', 'defaulted'].includes(status);
  const canReview = role === 'admin' || role === 'manager';
  const [requests, setRequests] = useState<LoanRestructureRequest[]>([]);
  const [count, setCount] = useState('3');
  const [firstDue, setFirstDue] = useState('');
  const [cycleDays, setCycleDays] = useState('30');
  const [reason, setReason] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { setRequests(await listLoanRestructureRequests(loanId, await getToken())); setError(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load restructure requests.'); }
    finally { setLoading(false); }
  }, [getToken, loanId]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  let preview: RestructureInstallment[] = [];
  let previewError = '';
  if (canPropose && firstDue && count) {
    try { preview = proposedSchedule(schedule, outstandingPrincipal, Number(count), firstDue, Number(cycleDays)); }
    catch (caught) { previewError = caught instanceof Error ? caught.message : 'Schedule preview failed.'; }
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const installments = proposedSchedule(schedule, outstandingPrincipal, Number(count), firstDue, Number(cycleDays));
      await createLoanRestructure(loanId, { reason, installments }, await getToken());
      setReason(''); await load(); setNotice('Proposal sent to a different manager or administrator for review.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not submit the proposal.'); }
    finally { setBusy(false); }
  };

  const decide = async (request: LoanRestructureRequest, decision: 'approve' | 'reject') => {
    if (!decisionReason.trim()) { setError('A review reason is required.'); return; }
    setBusy(true); setError(''); setNotice('');
    try { await reviewLoanRestructure(request.id, { decision, reason: decisionReason }, await getToken()); await load(); setDecisionReason(''); setNotice(`Proposal ${decision === 'approve' ? 'approved' : 'rejected'}.`); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Review failed.'); }
    finally { setBusy(false); }
  };

  return <section className="rec-card is-wide" aria-labelledby="loan-restructure-title">
    <h2 id="loan-restructure-title">Repayment restructuring</h2>
    <p className="note">A proposal only redistributes the current unpaid principal, interest, and penalties. It does not add interest or fees. Approval replaces open schedule rows while keeping their history.</p>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}
    {loading ? <p className="empty-state" role="status">Loading restructure history…</p> : requests.length === 0 ? <p className="empty-state">No restructure proposals.</p> : <div className="reporting-grid">{requests.map((request) => <article className="portal-card reporting-panel" key={request.id}>
      <div className="portal-card-heading"><h3>{request.status}</h3><span className="count-pill">{request.submittedAt ? new Date(request.submittedAt).toLocaleDateString() : ''}</span></div>
      <p>{request.reason}</p><p className="note">Submitted by {request.submittedByName}</p>
      <div className="ql-scroll"><table className="ql-table"><thead><tr><th>Due</th><th>Principal</th><th>Interest</th><th>Penalty</th></tr></thead><tbody>{request.installments.map((row) => <tr key={`${request.id}-${row.dueOn}`}><td>{row.dueOn}</td><td>{money(row.principalDue)}</td><td>{money(row.interestDue)}</td><td>{money(row.penaltyDue)}</td></tr>)}</tbody></table></div>
      {request.decisionReason && <p className="note">Review: {request.decisionReason}</p>}
      {canReview && request.status === 'pending' && <div className="act-form"><label>Review reason<input value={decisionReason} maxLength={500} onChange={(event) => setDecisionReason(event.target.value)} /></label><div className="action-row"><button className="secondary-button" type="button" disabled={busy} onClick={() => void decide(request, 'reject')}>Reject</button><button className="primary-button" type="button" disabled={busy} onClick={() => void decide(request, 'approve')}>Approve schedule</button></div></div>}
    </article>)}</div>}
    {canPropose && <form className="act-form" onSubmit={(event) => void submit(event)}>
      <h3>New proposal</h3>
      <label>Reason<textarea required minLength={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      <div className="reporting-filters"><label>Installments<input type="number" min={1} max={60} value={count} onChange={(event) => setCount(event.target.value)} /></label><label>First due date<input type="date" required value={firstDue} onChange={(event) => setFirstDue(event.target.value)} /></label><label>Cycle<select value={cycleDays} onChange={(event) => setCycleDays(event.target.value)}><option value="14">Every 14 days</option><option value="30">Every 30 days</option></select></label></div>
      {previewError && <p className="form-error">{previewError}</p>}
      {preview.length > 0 && <p className="note">Preview: {preview.length} installments · {money(preview.reduce((sum, row) => sum + row.principalDue + row.interestDue + row.penaltyDue, 0))} total due, before any future late charges.</p>}
      <button className="primary-button" type="submit" disabled={busy || Boolean(previewError) || !preview.length}>Submit for independent review</button>
    </form>}
  </section>;
}
