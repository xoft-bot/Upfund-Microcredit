import { Link, useOutletContext } from 'react-router-dom';
import type { ShellOutletContext } from '../components/shell/AppShell.js';
import { HOME_TITLE, cardsFor, countFor } from '../config/navConfig.js';

export default function ActionCenter() {
  const { role, counts, error, loading, refresh, countsEnabled } = useOutletContext<ShellOutletContext>();
  const cards = cardsFor(role);
  const kpis = role === 'marketing' ? [] : [
    { label: 'Applications in review', value: countFor(counts, { module: 'applications', queue: 'in_review' }), tone: 'teal', path: '/applications/in_review' },
    { label: 'Due today', value: countFor(counts, { module: 'loans', queue: 'due_today' }), tone: 'amber', path: '/loans/due_today' },
    { label: 'Overdue loans', value: countFor(counts, { module: 'loans', queue: 'overdue' }), tone: 'coral', path: '/loans/overdue' },
    { label: 'Pending reconciliation', value: countFor(counts, { module: 'payments', queue: 'pending_reconciliation' }), tone: 'navy', path: '/reconciliation' },
  ];

  return (
    <section className="action-center">
      <div className="ac-hero">
        <div>
          <p className="eyebrow">UPFUND OPERATIONS</p>
          <h1>{HOME_TITLE[role]}</h1>
          <p className="ac-hero-copy">A clear view of the work that needs attention across your lending operation.</p>
        </div>
        <div className="ac-hero-actions">
          <span className="ac-scope">Live workspace</span>
          {countsEnabled && <button className="secondary-button" type="button" onClick={() => void refresh()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh figures'}</button>}
        </div>
      </div>

      {!countsEnabled && (
        <p className="empty-state">Your role sees product reach only. Open <Link to="/reports">Reports</Link> for the figures.</p>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}

      {kpis.length > 0 && (
        <div className="ac-kpi-grid" aria-label="Operational key figures">
          {kpis.map((kpi) => (
            <Link key={kpi.label} className={`ac-kpi ac-kpi-${kpi.tone}`} to={kpi.path}>
              <span className="ac-kpi-label">{kpi.label}</span>
              <strong>{kpi.value ?? (loading ? '…' : '–')}</strong>
              <span className="ac-kpi-link">Open queue <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </div>
      )}

      {cards.length > 0 && (
        <div className="ac-work-section">
          <div className="section-heading">
            <div><p className="eyebrow">WORK QUEUE</p><h2>Next actions</h2></div>
            <span className="section-heading-note">Counts update from the server</span>
          </div>
          <ul className="ac-grid">
          {cards.map((card) => {
            const value = countFor(counts, card.ref);
            return (
              <li key={card.id}>
                <Link className={`ac-card${value ? ' has-work' : ''}`} to={card.path}>
                  <span className="ac-count" aria-label={value === undefined ? 'Count unavailable' : `${value}`}>{value ?? (loading ? '…' : '–')}</span>
                  <span className="ac-label">{card.label}</span>
                  <span className="ac-hint">{card.hint}</span>
                </Link>
              </li>
            );
          })}
          </ul>
        </div>
      )}
      {cards.length > 0 && !loading && !error && counts && cards.every((card) => countFor(counts, card.ref) === 0) && (
        <p className="empty-state">Nothing is waiting on you right now.</p>
      )}
    </section>
  );
}
