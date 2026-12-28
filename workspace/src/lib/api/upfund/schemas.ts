import { z } from "zod";
export const numeric = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]).transform(Number).refine(Number.isFinite);
export const id = z.string().min(1).max(160);
export const sessionRow = z.object({ userId: id, role: z.string(), branchId: z.string().nullable(), clientId: z.string().nullable().optional(), permissions: z.array(z.string()).optional() });
export const clientRow = z.object({ id, displayName: z.string(), externalRef: z.string(), branchId: id, createdAt: z.string() });
export const applicationRow = z.object({ id, clientId: id, clientName: z.string(), productId: id, productName: z.string(), branchId: id, requestedAmount: numeric,
  status: z.enum(["draft", "submitted", "kyc_verified", "risk_assessed", "approved", "rejected", "disbursed"]), createdAt: z.string(), clientExternalRef: z.string().optional(), createdBy: z.string().nullable().optional(), approvedBy: z.string().nullable().optional() });
export const paymentRow = z.object({ id, loanId: id, clientName: z.string(), branchId: id, amount: numeric, status: z.enum(["recorded", "pending_reconciliation", "verified", "posted", "reversed"]), paymentMethod: z.enum(["cash", "mobile_money"]), receiptReference: z.string().nullable(), recordedBy: z.string().nullable(), createdAt: z.string(), principalAmount: numeric, interestAmount: numeric, penaltyAmount: numeric, clientId: z.string().optional(), chargeAmount: numeric.optional(), overpaymentAmount: numeric.optional() });
export const paged = <T extends z.ZodType>(row: T) => z.object({ items: z.array(row), total: z.number().int().nonnegative(), page: z.number().int().positive(), pageSize: z.number().int().positive() });
export const loose = z.record(z.string(), z.unknown());
export const text = z.string().trim().min(1);
export const moneyInput = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const requestKey = z.string().min(8).max(128);
