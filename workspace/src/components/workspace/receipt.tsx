import { BrandSymbol } from "@/components/brand/logo";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { isTrial, receiptQuery } from "@/lib/workspace";
import { ErrorState, methodLabel, Modal, money, Skeleton, StatusPill, timeLabel } from "./ui";

/** One payment's receipt, ready to print or save as a PDF. */
export function ReceiptModal({ paymentId, onClose }: { paymentId: string; onClose: () => void }) {
  const receipt = useQuery(receiptQuery(paymentId));
  const r = receipt.data;
  const rows: [string, string][] = r ? [
    ["Client", `${r.clientName} · ${r.clientRef}`], ["Loan", r.loanRef], ["Received", timeLabel(r.recordedAt)], ["Method", methodLabel(r.method)], ["Principal", money(r.principal)], ["Interest", money(r.interest)],
    ...(r.penalty ? [["Penalties", money(r.penalty)] as [string, string]] : []), ...(r.credit ? [["Held as client credit", money(r.credit)] as [string, string]] : []), ["Owed after this payment", money(r.balanceAfter)], ["Recorded by", r.recordedBy], ["Branch", r.branchName],
  ] : [];
  return (
    <Modal title={r?.ref ?? "Receipt"} eyebrow="Receipt" onClose={onClose}>
      {receipt.isError ? <ErrorState onRetry={() => receipt.refetch()} /> : !r ? <div className="table-skeleton"><Skeleton className="h-60" /></div> : (
        <div className="print-area" data-testid="receipt">
          <div className="receipt-head"><strong><BrandSymbol /> upfund</strong><span>Receipt {r.ref}</span></div>
          <div className="receipt-amount"><b>{money(r.amount)}</b>{r.status === "reversed" && <StatusPill value="reversed" />}</div>
          <dl className="detail-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {isTrial() && <p className="receipt-trial">Demo data. Not proof of payment.</p>}
          <div className="modal-actions no-print"><button type="button" className="button button-ghost" onClick={onClose}>Close</button><button type="button" className="button button-primary" onClick={() => window.print()} data-testid="button-print-receipt"><Printer size={15} /> Print or save</button></div>
        </div>
      )}
    </Modal>
  );
}
