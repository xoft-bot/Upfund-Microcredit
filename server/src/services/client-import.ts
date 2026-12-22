import type { Actor } from '../../../shared/contracts.js';
import { insertAuditEvent, pool, withTransaction } from '../db.js';

export interface ClientImportRow { rowNumber: number; externalRef: string; displayName: string; }
interface RowIssue { rowNumber: number; code: string; }

function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function assertBranch(actor: Actor, branchId: string): void {
  if (actor.role !== 'admin' && actor.branchId !== branchId) fail(403, 'BRANCH_SCOPE_DENIED', 'Branch scope denied');
}

function normalizeRows(rows: ClientImportRow[]): { rows: ClientImportRow[]; issues: RowIssue[] } {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) fail(400, 'IMPORT_ROW_COUNT_INVALID', 'Import between 1 and 500 client rows');
  const refs = new Set<string>();
  const normalized: ClientImportRow[] = [];
  const issues: RowIssue[] = [];
  for (const row of rows) {
    const externalRef = String(row.externalRef ?? '').trim();
    const displayName = String(row.displayName ?? '').trim();
    let code = '';
    if (!Number.isInteger(row.rowNumber) || row.rowNumber < 2) code = 'ROW_NUMBER_INVALID';
    else if (!externalRef || externalRef.length > 128) code = 'EXTERNAL_REF_INVALID';
    else if (!displayName || displayName.length > 160) code = 'DISPLAY_NAME_INVALID';
    else if (refs.has(externalRef.toLocaleLowerCase())) code = 'DUPLICATE_IN_FILE';
    if (code) issues.push({ rowNumber: row.rowNumber, code });
    else {
      refs.add(externalRef.toLocaleLowerCase());
      normalized.push({ rowNumber: row.rowNumber, externalRef, displayName });
    }
  }
  return { rows: normalized, issues };
}

async function existingReferences(rows: ClientImportRow[]): Promise<Set<string>> {
  if (!rows.length) return new Set();
  const result = await pool.query<{ external_ref: string }>('SELECT external_ref FROM clients WHERE external_ref = ANY($1::text[])', [rows.map((row) => row.externalRef)]);
  return new Set(result.rows.map((row) => row.external_ref.toLocaleLowerCase()));
}

export async function previewClientImport(actor: Actor, branchId: string, inputRows: ClientImportRow[]) {
  assertBranch(actor, branchId);
  const normalized = normalizeRows(inputRows);
  const existing = await existingReferences(normalized.rows);
  const issues = [...normalized.issues, ...normalized.rows.filter((row) => existing.has(row.externalRef.toLocaleLowerCase())).map((row) => ({ rowNumber: row.rowNumber, code: 'EXTERNAL_REF_EXISTS' }))];
  const invalid = new Set(issues.map((issue) => issue.rowNumber));
  return { totalRows: inputRows.length, validRows: normalized.rows.filter((row) => !invalid.has(row.rowNumber)).length, issues };
}

export async function commitClientImport(actor: Actor, branchId: string, idempotencyKey: string, inputRows: ClientImportRow[], correlationId: string) {
  assertBranch(actor, branchId);
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) fail(400, 'IMPORT_IDEMPOTENCY_KEY_INVALID', 'A valid import idempotency key is required');
  const normalized = normalizeRows(inputRows);
  if (normalized.issues.length) fail(400, 'IMPORT_ROWS_INVALID', 'Fix invalid rows and preview the file again');
  const payload = JSON.stringify(normalized.rows.map(({ externalRef, displayName }) => ({ externalRef, displayName })));
  try {
    return await withTransaction(async (client) => {
      const existing = await client.query<{ id: string; branch_id: string; payload: unknown; row_count: number }>(
        'SELECT id, branch_id, payload, row_count FROM client_import_batches WHERE idempotency_key = $1 FOR UPDATE', [idempotencyKey],
      );
      if (existing.rowCount) {
        const storedRows = existing.rows[0].payload as Array<{ externalRef?: string; displayName?: string }>;
        const samePayload = existing.rows[0].branch_id === branchId && Array.isArray(storedRows) && storedRows.length === normalized.rows.length
          && storedRows.every((row, index) => row.externalRef === normalized.rows[index].externalRef && row.displayName === normalized.rows[index].displayName);
        if (!samePayload) fail(409, 'IMPORT_KEY_REUSED', 'This import key was used for a different file or branch');
        return { batchId: existing.rows[0].id, importedCount: existing.rows[0].row_count, created: false };
      }
      const duplicates = await client.query<{ external_ref: string }>('SELECT external_ref FROM clients WHERE external_ref = ANY($1::text[]) FOR KEY SHARE', [normalized.rows.map((row) => row.externalRef)]);
      if (duplicates.rowCount) fail(409, 'IMPORT_EXTERNAL_REF_EXISTS', 'One or more client references already exist. Preview the file again.');
      const refs = normalized.rows.map((row) => row.externalRef);
      const names = normalized.rows.map((row) => row.displayName);
      await client.query(
        `INSERT INTO clients (branch_id, external_ref, display_name)
         SELECT $1, imported.external_ref, imported.display_name
         FROM unnest($2::text[], $3::text[]) AS imported(external_ref, display_name)`, [branchId, refs, names],
      );
      const batch = await client.query<{ id: string }>(
        'INSERT INTO client_import_batches (idempotency_key, branch_id, payload, row_count, created_by) VALUES ($1, $2, $3::jsonb, $4, $5) RETURNING id',
        [idempotencyKey, branchId, payload, normalized.rows.length, actor.userId],
      );
      await insertAuditEvent(client, { actorUserId: actor.userId, action: 'client.import.completed', entityType: 'client_import_batch', entityId: batch.rows[0].id, branchId, correlationId, metadata: { importedCount: normalized.rows.length } });
      return { batchId: batch.rows[0].id, importedCount: normalized.rows.length, created: true };
    });
  } catch (error) {
    const databaseError = error as { code?: string; constraint?: string };
    if (databaseError.code === '23505' && databaseError.constraint === 'clients_external_ref_key') fail(409, 'IMPORT_EXTERNAL_REF_EXISTS', 'One or more client references were added by another import. Preview the file again.');
    if (databaseError.code === '23505' && databaseError.constraint === 'client_import_batches_idempotency_key_key') fail(409, 'IMPORT_KEY_REUSED', 'This import key was already used. Retry with a new preview.');
    throw error;
  }
}
