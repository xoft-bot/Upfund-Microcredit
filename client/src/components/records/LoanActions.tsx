import { useState } from 'react';
import { canDisburse, disbursePayload, loanTransitionOptions, type LoanTransitionStatus } from '../../lib/lifecycle.js';
import { disburseLoan, transitionLoanStatus } from '../../services/api.js';
import { Card } from './RecordFrame.js';
import { useAction } from './useAction.js';

interface Props { id: string; role: string; status: string; getToken: () => Promise<string>; onDone: () => void }

export function LoanActions({ id, role, status, getToken, onDone }: Props) {
  const { busy, error, notice, run } = useAction(getToken, onDone);
  const [confirm, setConfirm] = useState(false);
  const allowed = canDisburse(role, status);
  const payload = disbursePayload(id);
  const transitions = loanTransitionOptions(role, status);
  const [nextStatus, setNextStatus] = useState<LoanTransitionStatus | ''>(transitions[0] ?? '');
  const [transitionReason, setTransitionReason] = useState('');
  const [writeOffAccountCode, setWriteOffAccountCode] = useState('');

  if (!allowed && transitions.length === 0 && !notice && !error) return null;
  return (
    <Card title="Actions" wide>
    <div className="act">
      {notice && <p className="act-notice" role="status">{notice}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {allowed && (
        <div className="act-block">
          <p className="note">Disbursement moves money out. The repayment schedule was created at approval. Reference {payload.disbursementReference}. Retrying is safe: the same request cannot disburse twice.</p>
          {!confirm ? (
            <button className="primary-button" type="button" disabled={busy} onClick={() => setConfirm(true)}>Disburse loan</button>
          ) : (
            <div className="act-row">
              <button className="primary-button" type="button" disabled={busy} onClick={() => void run((token) => disburseLoan(id, payload, token), 'Loan disbursed.').then(() => setConfirm(false))}>Confirm disbursement</button>
              <button className="secondary-button" type="button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          )}
        </div>
      )}
      {transitions.length > 0 && (
        <form className="act-form" onSubmit={(event) => {
          event.preventDefault();
          if (!nextStatus || !transitionReason.trim() || (nextStatus === 'written_off' && !writeOffAccountCode.trim())) return;
          void run((token) => transitionLoanStatus(id, { status: nextStatus, reason: transitionReason.trim(), ...(nextStatus === 'written_off' ? { writeOffAccountCode: writeOffAccountCode.trim() } : {}) }, token), `Loan marked ${nextStatus.replace('_', ' ')}.`).then((ok) => { if (ok) setTransitionReason(''); });
        }}>
          <h3>Loan status decision</h3>
          <p className="note">Status changes are recorded in the audit trail and remain subject to the server state machine.</p>
          <label>Next status<select value={nextStatus} onChange={(event) => setNextStatus(event.target.value as LoanTransitionStatus)}>{transitions.map((option) => <option key={option} value={option}>{option.replace('_', ' ')}</option>)}</select></label>
          {nextStatus === 'written_off' && <label>Approved loss or allowance account code<input required value={writeOffAccountCode} onChange={(event) => setWriteOffAccountCode(event.target.value)} /></label>}
          <label>Reason<textarea required minLength={3} maxLength={500} value={transitionReason} onChange={(event) => setTransitionReason(event.target.value)} placeholder="Explain the operational decision." /></label>
          <button className="primary-button" type="submit" disabled={busy || !nextStatus || transitionReason.trim().length < 3}>Record status decision</button>
        </form>
      )}
    </div>
    </Card>
  );
}
