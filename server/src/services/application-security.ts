import { insertAuditEvent, pool, withTransaction, type DbClient } from '../db.js';
import type { Actor } from '../../../shared/contracts.js';

export interface GuarantorInput {
  fullName: string;
  phone: string;
  relationship: string;
  consentMethod: string;
  consentConfirmed: boolean;
}

export interface CollateralInput {
  assetType: string;
  description: string;
  estimatedValue: number;
  currency: string;
  valuationDate?: string;
}

function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

async function lockDraftApplication(client: DbClient, actor: Actor, applicationId: string) {
  const result = await client.query<{ id: string; branch_id: string; status: string }>(
    'SELECT id, branch_id, status FROM loan_applications WHERE id = $1 FOR UPDATE', [applicationId],
  );
  const application = result.rows[0];
  if (!application || (actor.role !== 'admin' && application.branch_id !== actor.branchId)) fail(404, 'APPLICATION_NOT_FOUND', 'Application not found');
  if (application.status !== 'draft') fail(409, 'APPLICATION_SECURITY_LOCKED', 'Guarantors and collateral can only be edited while the application is a draft');
  return application;
}

export async function getApplicationSecurity(actor: Actor, applicationId: string) {
  const application = await pool.query<{ id: string; branch_id: string }>('SELECT id, branch_id FROM loan_applications WHERE id = $1', [applicationId]);
  const row = application.rows[0];
  if (!row || (actor.role !== 'admin' && row.branch_id !== actor.branchId)) fail(404, 'APPLICATION_NOT_FOUND', 'Application not found');
  const [guarantors, collateral] = await Promise.all([
    pool.query('SELECT id, full_name AS "fullName", phone, relationship, consent_method AS "consentMethod", consent_recorded_at AS "consentRecordedAt", recorded_by AS "recordedBy", created_at AS "createdAt" FROM application_guarantors WHERE application_id = $1 ORDER BY created_at, id', [applicationId]),
    pool.query('SELECT id, asset_type AS "assetType", description, estimated_value AS "estimatedValue", currency, valuation_date AS "valuationDate", status, review_reason AS "reviewReason", reviewed_by AS "reviewedBy", reviewed_at AS "reviewedAt", recorded_by AS "recordedBy", created_at AS "createdAt" FROM application_collateral_assets WHERE application_id = $1 ORDER BY created_at, id', [applicationId]),
  ]);
  return { guarantors: guarantors.rows, collateral: collateral.rows };
}

export async function addApplicationGuarantor(actor: Actor, applicationId: string, input: GuarantorInput, correlationId: string) {
  if (!input.consentConfirmed) fail(400, 'GUARANTOR_CONSENT_REQUIRED', 'Record the guarantor consent confirmation before saving');
  if (input.fullName.trim().length < 2 || input.phone.trim().length < 7 || input.relationship.trim().length < 2 || input.consentMethod.trim().length < 2) fail(400, 'GUARANTOR_FIELDS_INVALID', 'Enter valid guarantor details and consent method');
  try { return await withTransaction(async (client) => {
    const application = await lockDraftApplication(client, actor, applicationId);
    const result = await client.query<{ id: string }>(
      `INSERT INTO application_guarantors (application_id, full_name, phone, relationship, consent_method, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [applicationId, input.fullName.trim(), input.phone.trim(), input.relationship.trim(), input.consentMethod.trim(), actor.userId],
    );
    await insertAuditEvent(client, { actorUserId: actor.userId, action: 'application.guarantor.recorded', entityType: 'loan_application', entityId: applicationId, branchId: application.branch_id, correlationId, metadata: { guarantorId: result.rows[0].id } });
    return { id: result.rows[0].id };
  }); } catch (error) {
    if ((error as { code?: string; constraint?: string }).constraint === 'application_guarantors_application_id_phone_key') fail(409, 'GUARANTOR_ALREADY_RECORDED', 'This phone number is already recorded for the application');
    throw error;
  }
}

export async function addApplicationCollateral(actor: Actor, applicationId: string, input: CollateralInput, correlationId: string) {
  if (input.estimatedValue > Number.MAX_SAFE_INTEGER) fail(400, 'COLLATERAL_VALUE_INVALID', 'Estimated value is outside the supported range');
  return withTransaction(async (client) => {
    const application = await lockDraftApplication(client, actor, applicationId);
    const result = await client.query<{ id: string }>(
      `INSERT INTO application_collateral_assets (application_id, asset_type, description, estimated_value, currency, valuation_date, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [applicationId, input.assetType.trim(), input.description.trim(), input.estimatedValue, input.currency.toUpperCase(), input.valuationDate ?? null, actor.userId],
    );
    await insertAuditEvent(client, { actorUserId: actor.userId, action: 'application.collateral.recorded', entityType: 'loan_application', entityId: applicationId, branchId: application.branch_id, correlationId, metadata: { collateralId: result.rows[0].id, estimatedValue: input.estimatedValue, currency: input.currency.toUpperCase() } });
    return { id: result.rows[0].id, status: 'submitted' as const };
  });
}

export async function reviewApplicationCollateral(actor: Actor, collateralId: string, input: { status: 'verified' | 'rejected'; reason: string }, correlationId: string) {
  return withTransaction(async (client) => {
    const result = await client.query<{ id: string; application_id: string; branch_id: string; status: string; recorded_by: string }>(
      `SELECT ca.id, ca.application_id, la.branch_id, ca.status, ca.recorded_by
       FROM application_collateral_assets ca JOIN loan_applications la ON la.id = ca.application_id
       WHERE ca.id = $1 FOR UPDATE OF ca`, [collateralId],
    );
    const asset = result.rows[0];
    if (!asset || (actor.role !== 'admin' && asset.branch_id !== actor.branchId)) fail(404, 'COLLATERAL_NOT_FOUND', 'Collateral record not found');
    if (asset.recorded_by === actor.userId) fail(403, 'COLLATERAL_SELF_REVIEW_DENIED', 'A different authorised manager must review this collateral');
    if (asset.status !== 'submitted') fail(409, 'COLLATERAL_ALREADY_REVIEWED', 'Only submitted collateral can be reviewed');
    const updated = await client.query(
      `UPDATE application_collateral_assets SET status = $2, review_reason = $3, reviewed_by = $4, reviewed_at = now()
       WHERE id = $1 RETURNING id, status, review_reason AS "reviewReason", reviewed_at AS "reviewedAt"`,
      [collateralId, input.status, input.reason.trim(), actor.userId],
    );
    await insertAuditEvent(client, { actorUserId: actor.userId, action: `application.collateral.${input.status}`, entityType: 'loan_application', entityId: asset.application_id, branchId: asset.branch_id, correlationId, metadata: { collateralId, reason: input.reason.trim() } });
    return updated.rows[0];
  });
}
