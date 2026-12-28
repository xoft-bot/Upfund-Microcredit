// Plain words for the actions recorded in the audit trail.
const actionWords: Record<string, string> = {
  "client.created": "Client added", "kyc.submitted": "Identity documents sent", "kyc.verified": "Identity verified", "kyc.rejected": "Identity rejected",
  "application.created": "Application created", "application.submitted": "Application submitted", "application.under_review": "Review started",
  "application.approved": "Application approved", "application.declined": "Application declined", "loan.disbursed": "Loan paid out",
  "payment.posted": "Payment recorded", "payment.reversed": "Payment reversed", "loan.late_fee": "Late fee charged", "loan.written_off": "Loan written off",
  "payment.reversal_requested": "Reversal asked for", "product.confirmed": "Product terms confirmation changed",
  "reconciliation.submitted": "Count submitted", "reconciliation.approved": "Count approved", "reconciliation.rejected": "Count rejected",
  "product.created": "Product added", "product.updated": "Product changed", "setting.changed": "Rule changed", "staff.roles_changed": "Roles changed", "staff.approved": "Access approved",
  "document.added": "Document added", "document.verified": "Document accepted", "document.rejected": "Document rejected", "guarantor.added": "Guarantor added", "guarantor.confirmed": "Guarantor confirmed",
  "guarantor.removed": "Guarantor removed", "collateral.added": "Collateral recorded", "collateral.released": "Collateral released", "application.risk_checked": "Risk check saved", "loan.recovered": "Written-off money recovered",
  "refund.requested": "Refund asked for", "refund.paid": "Refund paid", "refund.rejected": "Refund rejected", "credit.applied": "Client credit used", "bank.transfer": "Money moved between accounts", "bank.imported": "Statement added",
  "bank.matched": "Statement line matched", "bank.explained": "Statement line explained", "bank.unmatched": "Match undone", "message.sent": "Message sent", "job.ran": "Scheduled task run", "client.assigned": "Client assigned",
  "staff.added": "Team member added", "staff.updated": "Team member changed", "branch.created": "Branch added", "branch.updated": "Branch changed",
};
export const actionWord = (action: string) => actionWords[action] ?? action.replace(/[._]/g, " ");
