import { useEffect, useState, type FormEvent } from 'react';
import { getFirebaseIdToken } from '../../services/firebase.js';
import {
  ApiRequestError,
  getManagedLoanProducts,
  getParThresholds,
  updateManagedLoanProductTerms,
  updateParThresholds,
  type ManagedLoanProduct,
  type ParThresholdConfig,
} from '../../services/api.js';

type ProductTermsDraft = { monthlyRatePercent: number; installments: number; repaymentCycle: ManagedLoanProduct['repaymentCycle']; gracePeriodDays: number };
type ThresholdDraft = { par30Days: string; par60Days: string; par90Days: string };

export function AdminPolicySettings() {
  const [products, setProducts] = useState<ManagedLoanProduct[]>([]);
  const [productDrafts, setProductDrafts] = useState<Record<string, ProductTermsDraft>>({});
  const [thresholds, setThresholds] = useState<ParThresholdConfig | null>(null);
  const [thresholdDraft, setThresholdDraft] = useState<ThresholdDraft>({ par30Days: '', par60Days: '', par90Days: '' });
  const [loading, setLoading] = useState(true);
  const [savingProductId, setSavingProductId] = useState('');
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [savedProductId, setSavedProductId] = useState('');
  const [thresholdsSaved, setThresholdsSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getFirebaseIdToken();
        if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE');
        const [loadedProducts, loadedThresholds] = await Promise.all([
          getManagedLoanProducts(token),
          getParThresholds(token),
        ]);
        if (!active) return;
        setProducts(loadedProducts);
        setProductDrafts(Object.fromEntries(loadedProducts.map((product) => [product.id, {
          monthlyRatePercent: product.annualRatePercent / 12,
          installments: product.installments,
          repaymentCycle: product.repaymentCycle,
          gracePeriodDays: product.gracePeriodDays,
        }])));
        setThresholds(loadedThresholds);
        setThresholdDraft({
          par30Days: String(loadedThresholds.par30Days),
          par60Days: String(loadedThresholds.par60Days),
          par90Days: String(loadedThresholds.par90Days),
        });
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'POLICY_SETTINGS_LOAD_FAILED');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const saveProduct = async (event: FormEvent<HTMLFormElement>, productId: string) => {
    event.preventDefault();
    const draft = productDrafts[productId];
    if (!draft) return;
    setError('');
    setSavedProductId('');
    setSavingProductId(productId);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE');
      const updated = await updateManagedLoanProductTerms(token, productId, {
        annualRatePercent: Number((draft.monthlyRatePercent * 12).toFixed(2)),
        installments: draft.installments,
        repaymentCycle: draft.repaymentCycle,
        gracePeriodDays: draft.gracePeriodDays,
      });
      setProducts((current) => current.map((product) => product.id === productId ? updated : product));
      setProductDrafts((current) => ({ ...current, [productId]: {
        monthlyRatePercent: updated.annualRatePercent / 12,
        installments: updated.installments,
        repaymentCycle: updated.repaymentCycle,
        gracePeriodDays: updated.gracePeriodDays,
      } }));
      setSavedProductId(productId);
    } catch (saveError) {
      setError(saveError instanceof ApiRequestError && saveError.code === 'FORBIDDEN'
        ? 'Only an administrator can change loan-product terms.'
        : saveError instanceof Error ? saveError.message : 'LOAN_PRODUCT_UPDATE_FAILED');
    } finally {
      setSavingProductId('');
    }
  };

  const saveThresholds = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setThresholdsSaved(false);
    const parsed = {
      par30Days: Number(thresholdDraft.par30Days),
      par60Days: Number(thresholdDraft.par60Days),
      par90Days: Number(thresholdDraft.par90Days),
    };
    if (!Object.values(parsed).every((value) => Number.isInteger(value) && value > 0)) {
      setError('Each PAR window must be a whole number of days greater than 0.');
      return;
    }
    if (!(parsed.par30Days < parsed.par60Days && parsed.par60Days < parsed.par90Days)) {
      setError('PAR30 must be less than PAR60, which must be less than PAR90.');
      return;
    }
    setSavingThresholds(true);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('AUTH_TOKEN_UNAVAILABLE');
      const updated = await updateParThresholds(token, parsed);
      setThresholds(updated);
      setThresholdDraft({ par30Days: String(updated.par30Days), par60Days: String(updated.par60Days), par90Days: String(updated.par90Days) });
      setThresholdsSaved(true);
    } catch (saveError) {
      setError(saveError instanceof ApiRequestError && saveError.code === 'FORBIDDEN'
        ? 'Only an administrator can change PAR thresholds.'
        : saveError instanceof Error ? saveError.message : 'PAR_THRESHOLD_UPDATE_FAILED');
    } finally {
      setSavingThresholds(false);
    }
  };

  return <section className="portal-card reporting-panel" aria-labelledby="admin-policy-settings-title">
    <div className="portal-card-heading"><div><p className="eyebrow">Administrator configuration</p><h3 id="admin-policy-settings-title">Loan and portfolio rules</h3></div></div>
    <p className="note">Only administrators can change these settings. Changes are recorded in the audit log. Product changes affect schedules created after the change; existing repayment schedules are not recalculated.</p>
    {loading && <p className="empty-state" role="status">Loading policy settings…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!loading && <>
      <h4>Loan products</h4>
      {products.length === 0 ? <p className="empty-state">No loan products are configured.</p> : <div className="reporting-grid">
        {products.map((product) => {
          const draft = productDrafts[product.id];
          if (!draft) return null;
          return <form className="portal-card reporting-panel" key={product.id} onSubmit={(event) => void saveProduct(event, product.id)}>
            <div className="portal-card-heading"><div><p className="eyebrow">{product.code}</p><h4>{product.name}</h4></div><span className="status-badge">{product.active ? 'Active' : 'Inactive'}</span></div>
            <label>Monthly interest rate (%)<input type="number" min={0} max={9999.99} step="0.01" required value={draft.monthlyRatePercent} onChange={(event) => setProductDrafts((current) => ({ ...current, [product.id]: { ...draft, monthlyRatePercent: Number(event.target.value) } }))} /></label>
            <label>Number of installments<input type="number" min={1} step={1} required value={draft.installments} onChange={(event) => setProductDrafts((current) => ({ ...current, [product.id]: { ...draft, installments: Number(event.target.value) } }))} /></label>
            <label>Repayment cycle<select value={draft.repaymentCycle} onChange={(event) => setProductDrafts((current) => ({ ...current, [product.id]: { ...draft, repaymentCycle: event.target.value as ProductTermsDraft['repaymentCycle'] } }))}><option value="monthly">Monthly</option><option value="biweekly">Every two weeks</option></select></label>
            <label>Grace period (days)<input type="number" min={0} max={365} step={1} required value={draft.gracePeriodDays} onChange={(event) => setProductDrafts((current) => ({ ...current, [product.id]: { ...draft, gracePeriodDays: Number(event.target.value) } }))} /></label>
            <button className="secondary-button" type="submit" disabled={savingProductId === product.id}>{savingProductId === product.id ? 'Saving…' : 'Save product terms'}</button>
            {savedProductId === product.id && <p className="note" role="status">Saved.</p>}
          </form>;
        })}
      </div>}

      <h4>Portfolio-at-risk windows</h4>
      {thresholds && <>
        <p className="note">These day thresholds define PAR30, PAR60, and PAR90 reports. Last changed {thresholds.updatedBy ? new Date(thresholds.updatedAt).toLocaleString() : 'never — using the initial values'}.</p>
        <form className="reporting-filters" onSubmit={(event) => void saveThresholds(event)}>
          <label>PAR30 (days)<input type="number" min={1} step={1} required value={thresholdDraft.par30Days} onChange={(event) => setThresholdDraft((current) => ({ ...current, par30Days: event.target.value }))} /></label>
          <label>PAR60 (days)<input type="number" min={1} step={1} required value={thresholdDraft.par60Days} onChange={(event) => setThresholdDraft((current) => ({ ...current, par60Days: event.target.value }))} /></label>
          <label>PAR90 (days)<input type="number" min={1} step={1} required value={thresholdDraft.par90Days} onChange={(event) => setThresholdDraft((current) => ({ ...current, par90Days: event.target.value }))} /></label>
          <button className="secondary-button" type="submit" disabled={savingThresholds}>{savingThresholds ? 'Saving…' : 'Save PAR thresholds'}</button>
        </form>
        {thresholdsSaved && <p className="note" role="status">Thresholds saved.</p>}
      </>}
    </>}
  </section>;
}
