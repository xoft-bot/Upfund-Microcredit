import { useState, type FormEvent } from 'react';
import { postPayment, type PaymentResult } from '../../services/api.js';
import { Card } from './RecordFrame.js';
import { useAction } from './useAction.js';

interface Props {
  loanId: string;
  branchId: string;
  clientId?: string;
  role: string;
  getToken: () => Promise<string>;
  onDone: () => void;
}

export function PaymentEntry({ loanId, branchId, clientId, role, getToken, onDone }: Props) {
  const [amount, setAmount] = useState('');
  const [receiptReference, setReceiptReference] = useState('');
  const [result, setResult] = useState<PaymentResult | null>(null);
  const { busy, error, notice, run } = useAction(getToken, onDone);
  const allowed = role === 'admin' || role === 'manager' || role === 'officer' || role === 'collector';

  if (!allowed) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) return;
    const idempotencyKey = `loan-payment-${loanId}-${crypto.randomUUID()}`;
    void run(async (token) => {
      const posted = await postPayment({
        loanId,
        branchId,
        clientId,
        amount: numericAmount,
        idempotencyKey,
        receiptReference: receiptReference.trim() || undefined,
        paymentMethod: 'cash',
        capturedAt: new Date().toISOString(),
      }, token);
      setResult(posted);
    }, 'Payment recorded and allocated to the loan.').then((ok) => {
      if (ok) { setAmount(''); setReceiptReference(''); }
    });
  };

  return (
    <Card title="Record cash payment">
      <form className="act-form" onSubmit={submit}>
        <p className="note">Cash payments are allocated by the server in the approved order. Mobile money is not enabled in this workspace.</p>
        <label>Amount (UGX)<input required type="number" min="1" step="1" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label>Receipt reference (optional)<input maxLength={128} value={receiptReference} onChange={(event) => setReceiptReference(event.target.value)} placeholder="Official receipt number" /></label>
        {(error || notice) && <p className={error ? 'form-error' : 'act-notice'} role={error ? 'alert' : 'status'}>{error || notice}</p>}
        <button className="primary-button" type="submit" disabled={busy || !amount}>Record payment</button>
        {result && <div className="payment-allocation" role="status">
          <strong>Allocation recorded</strong>
          <span>Principal {result.principalAmount.toLocaleString()} · Interest {result.interestAmount.toLocaleString()} · Penalty {result.penaltyAmount.toLocaleString()}</span>
          <span>Outstanding principal: {result.outstandingPrincipal.toLocaleString()} · Receipt: {result.receiptReference}</span>
        </div>}
      </form>
    </Card>
  );
}
