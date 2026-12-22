import { useCallback, useEffect, useState } from 'react';
import { addApplicationCollateral, addApplicationGuarantor, getApplicationSecurity, reviewApplicationCollateral, type ApplicationSecuritySnapshot } from '../../services/api.js';

interface Props { applicationId: string; applicationStatus: string; role: string; getToken: () => Promise<string>; refreshKey: number; }
const EMPTY: ApplicationSecuritySnapshot = { guarantors: [], collateral: [] };

export function ApplicationSecurityPanel({ applicationId, applicationStatus, role, getToken, refreshKey }: Props) {
  const canWrite = ['admin', 'manager', 'officer'].includes(role) && applicationStatus === 'draft';
  const canReview = ['admin', 'manager'].includes(role);
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [guarantor, setGuarantor] = useState({ fullName: '', phone: '', relationship: '', consentMethod: 'in_person', consentConfirmed: false });
  const [asset, setAsset] = useState({ assetType: '', description: '', estimatedValue: '', valuationDate: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      setSnapshot(await getApplicationSecurity(applicationId, token));
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load application security records.');
    } finally {
      setLoading(false);
    }
  }, [applicationId, getToken]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const save = async (work: (token: string) => Promise<unknown>, success: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await work(await getToken()); await load(); setNotice(success); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Save failed.'); }
    finally { setBusy(false); }
  };

  return <section className="rec-card is-wide" aria-labelledby="application-security-title">
    <h2 id="application-security-title">Guarantors and collateral</h2>
    <p className="note">Capture only information needed for this application. Do not enter national ID numbers or upload identity documents here.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="note" role="status">{notice}</p>}
    {loading ? <p className="empty-state" role="status">Loading security records…</p> : <>
      <div className="reporting-grid">
        <section className="portal-card reporting-panel"><h3>Guarantors</h3>
          {snapshot.guarantors.length === 0 ? <p className="empty-state">No guarantors recorded.</p> : <ul className="rec-timeline">{snapshot.guarantors.map((item) => <li key={item.id}><strong>{item.fullName}</strong><span>{item.relationship} · {item.phone}</span><small>Consent recorded by {item.consentMethod}</small></li>)}</ul>}
          {canWrite && <form className="act-form" onSubmit={(event) => { event.preventDefault(); void save((token) => addApplicationGuarantor(applicationId, { ...guarantor, consentConfirmed: true }, token), 'Guarantor recorded.'); setGuarantor({ fullName: '', phone: '', relationship: '', consentMethod: 'in_person', consentConfirmed: false }); }}>
            <label>Full name<input required minLength={2} maxLength={160} value={guarantor.fullName} onChange={(event) => setGuarantor({ ...guarantor, fullName: event.target.value })} /></label>
            <label>Phone<input required minLength={7} maxLength={32} inputMode="tel" value={guarantor.phone} onChange={(event) => setGuarantor({ ...guarantor, phone: event.target.value })} /></label>
            <label>Relationship<input required minLength={2} maxLength={80} value={guarantor.relationship} onChange={(event) => setGuarantor({ ...guarantor, relationship: event.target.value })} /></label>
            <label>Consent method<select value={guarantor.consentMethod} onChange={(event) => setGuarantor({ ...guarantor, consentMethod: event.target.value })}><option value="in_person">In person</option><option value="written">Written</option><option value="phone">Phone</option></select></label>
            <label><input type="checkbox" required checked={guarantor.consentConfirmed} onChange={(event) => setGuarantor({ ...guarantor, consentConfirmed: event.target.checked })} /> Guarantor consent was confirmed</label>
            <button className="primary-button" type="submit" disabled={busy}>Add guarantor</button>
          </form>}
        </section>
        <section className="portal-card reporting-panel"><h3>Collateral</h3>
          {snapshot.collateral.length === 0 ? <p className="empty-state">No collateral recorded.</p> : <ul className="rec-timeline">{snapshot.collateral.map((item) => <li key={item.id}><strong>{item.assetType} · {item.estimatedValue.toLocaleString()} {item.currency}</strong><span>{item.description}</span><small>{item.status}{item.reviewReason ? ` · ${item.reviewReason}` : ''}</small>{canReview && item.status === 'submitted' && <div className="action-row"><button className="secondary-button" type="button" disabled={busy} onClick={() => void save((token) => reviewApplicationCollateral(item.id, { status: 'verified', reason: 'Verified by authorised reviewer.' }, token), 'Collateral verified.')}>Verify</button><button className="text-button" type="button" disabled={busy} onClick={() => { const reason = window.prompt('Reason for rejection'); if (reason?.trim()) void save((token) => reviewApplicationCollateral(item.id, { status: 'rejected', reason: reason.trim() }, token), 'Collateral rejected.'); }}>Reject</button></div>}</li>)}</ul>}
          {canWrite && <form className="act-form" onSubmit={(event) => { event.preventDefault(); void save((token) => addApplicationCollateral(applicationId, { assetType: asset.assetType, description: asset.description, estimatedValue: Number(asset.estimatedValue), currency: 'UGX', valuationDate: asset.valuationDate || undefined }, token), 'Collateral recorded for review.'); setAsset({ assetType: '', description: '', estimatedValue: '', valuationDate: '' }); }}>
            <label>Asset type<input required minLength={2} maxLength={80} value={asset.assetType} onChange={(event) => setAsset({ ...asset, assetType: event.target.value })} /></label>
            <label>Description<textarea required minLength={3} maxLength={1000} value={asset.description} onChange={(event) => setAsset({ ...asset, description: event.target.value })} /></label>
            <label>Estimated value (UGX)<input type="number" required min={1} step={1} value={asset.estimatedValue} onChange={(event) => setAsset({ ...asset, estimatedValue: event.target.value })} /></label>
            <label>Valuation date<input type="date" value={asset.valuationDate} onChange={(event) => setAsset({ ...asset, valuationDate: event.target.value })} /></label>
            <button className="primary-button" type="submit" disabled={busy}>Add collateral</button>
          </form>}
        </section>
      </div>
      {!canWrite && applicationStatus !== 'draft' && <p className="note">Application security records are locked after submission. Reviewer decisions remain available for submitted collateral.</p>}
    </>}
  </section>;
}
