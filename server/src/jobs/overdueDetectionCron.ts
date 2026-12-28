import { pool, withTransaction, insertAuditEvent } from '../db.js';
import { randomUUID } from 'node:crypto';
import { overdueLoanIdsSql, overdueScheduleCondition } from '../services/overdue-schedule.js';
import type { Actor } from '../../../shared/contracts.js';

export interface OverdueDetectionCronOptions {
  actorUserId?: string | null;
  asOf?: Date;
}
export interface OverdueDetectionCronDependencies {
  loadOverdueLoanIds?: (asOf: Date) => Promise<string[] | null>;
  transition?: (actor: Actor, loanId: string, reason: string) => Promise<unknown>;
  acquireLock?: <T>(work: () => Promise<T>) => Promise<T | null>;
}
export interface OverdueDetectionCronResult { processed: number; transitioned: number; skipped: boolean; }

async function loadOverdueLoanIds(asOf: Date): Promise<string[] | null> {
  const result = await pool.query<{ id: string }>(overdueLoanIdsSql, [asOf]);
  return result.rows.map((row) => row.id);
}

// Recheck after locking the loan. A payment may have arrived since the scan.
async function markOverdueIfStillDue(actorUserId: string | null, loanId: string, reason: string, asOf: Date): Promise<boolean> {
  return withTransaction(async (client) => {
    const loan = await client.query<{ status: string; branch_id: string }>(
      'SELECT status, branch_id FROM loans WHERE id = $1 FOR UPDATE', [loanId],
    );
    const row = loan.rows[0];
    if (!row || !['active', 'disbursed'].includes(row.status)) return false;
    const due = await client.query<{ overdue: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM repayment_schedules s
        JOIN loans l ON l.id = s.loan_id WHERE l.id = $1 AND ${overdueScheduleCondition('$2')}) AS overdue`,
      [loanId, asOf],
    );
    if (!due.rows[0]?.overdue) return false;
    await client.query("UPDATE loans SET status = 'overdue', version = version + 1 WHERE id = $1", [loanId]);
    await insertAuditEvent(client, {
      actorUserId, action: 'loan.status.overdue', entityType: 'loan',
      entityId: loanId, branchId: row.branch_id, correlationId: randomUUID(), metadata: { reason, source: 'overdue_scheduler' },
    });
    return true;
  });
}

function systemActor(actorUserId: string): Actor {
  return { userId: actorUserId, dbUserId: actorUserId, firebaseUid: 'system-cron', role: 'admin', branchId: null, clientId: null, permissions: [] };
}

export async function runOverdueDetectionCycle(options: OverdueDetectionCronOptions, dependencies: OverdueDetectionCronDependencies = {}): Promise<OverdueDetectionCronResult> {
  const run = async (): Promise<OverdueDetectionCronResult> => {
    const asOf = options.asOf ?? new Date();
    const loanIds = await (dependencies.loadOverdueLoanIds ?? loadOverdueLoanIds)(asOf);
    if (!loanIds) return { processed: 0, transitioned: 0, skipped: true };
    const actor = systemActor(options.actorUserId ?? 'system-cron');
    const transition = dependencies.transition ?? ((a: Actor, loanId: string, reason: string) => markOverdueIfStillDue(options.actorUserId ?? null, loanId, reason, asOf));
    let transitioned = 0;
    for (const loanId of loanIds) {
      const result = await transition(actor, loanId, 'Installment past due — detected by automated job');
      if (result !== false) transitioned += 1;
    }
    return { processed: loanIds.length, transitioned, skipped: false };
  };

  // Each transition locks and rechecks its own loan, so overlapping cycles
  // cannot repeat a transition and do not depend on session-level locks.
  const acquireLock = dependencies.acquireLock ?? ((work: () => Promise<OverdueDetectionCronResult>) => work());
  const result = await acquireLock(run);
  return result ?? { processed: 0, transitioned: 0, skipped: true };
}
