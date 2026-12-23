import { useState, type FormEvent } from 'react';
import { reversePayment } from '../../services/api.js';
import { useAction } from './useAction.js';

interface Props {
  paymentId: string;
  branchId: string;
  role: string;
  getToken: () => Promise<string>;
  onDone: () => void;
}

export function PaymentReversal({ paymentId, branchId, role, getToken, onDone }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction(getToken, onDone);
  const allowed = role === 'admin' || role === 'manager' || role === 'accountant';
  if (!allowed) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length < 3) return;
    void run((token) => reversePayment(paymentId, {
      branchId,
      reason: reason.trim(),
      idempotencyKey: `payment-reversal-${paymentId}`,
    }, token), 'Payment reversed and accounting entries restored.').then((ok) => {
      if (ok) { setOpen(false); setReason(''); }
    });
  };

  if (!open) return <button className="text-button danger-button" type="button" onClick={() => setOpen(true)}>Reverse payment</button>;
  return (
    <form className="payment-reversal-form" onSubmit={submit}>
      <strong>Reverse this payment?</strong>
      <span className="note">The loan allocation will be restored and an inverse ledger transaction will be posted.</span>
      <label>Reason<textarea required minLength={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why the payment is being reversed." /></label>
      {error && <span className="form-error" role="alert">{error}</span>}
      <span className="act-row">
        <button className="danger-button" type="submit" disabled={busy || reason.trim().length < 3}>Confirm reversal</button>
        <button className="secondary-button" type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </span>
    </form>
  );
}
