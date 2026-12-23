import type { FastifyInstance } from 'fastify';
import { pool, insertAuditEvent, withTransaction } from '../db.js';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requireBranchScope, requireRoles } from '../middleware/authorization.js';
import { SYSTEM_VERSION } from '../../../shared/version.js';

interface KycQuery { branchId?: string; status?: 'pending' | 'verified' | 'rejected' }
interface KycDecision { branchId: string; status: 'pending' | 'verified' | 'rejected'; verificationMethod: string; evidenceNotes: string; }

export function registerKycRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolver?: UserResolver): void {
  const auth = authMiddleware(verifier, resolver);
  app.get<{ Querystring: KycQuery }>('/api/v1/kyc/queue', {
    preHandler: [auth, requireRoles(['admin', 'manager', 'officer']), requireBranchScope((request) => (request.query as KycQuery | undefined)?.branchId ?? request.actor?.branchId ?? undefined)],
    schema: { querystring: { type: 'object', additionalProperties: false, properties: { branchId: { type: 'string', minLength: 1 }, status: { type: 'string', enum: ['pending', 'verified', 'rejected'] } } } },
  }, async (request) => {
    const actor = request.actor!;
    const branchId = actor.role === 'admin' ? request.query.branchId : actor.branchId;
    const result = await pool.query(
      `SELECT c.id AS "clientId", c.external_ref AS "clientRef", c.display_name AS "clientName",
              c.branch_id AS "branchId", b.name AS "branchName", k.id AS "kycId",
              k.verification_method AS "verificationMethod", k.evidence_notes AS "evidenceNotes",
              k.reason, k.reviewed_by AS "reviewedBy", k.reviewed_at AS "reviewedAt", COALESCE(k.created_at, c.created_at) AS "createdAt",
              COALESCE(k.status, 'pending'::kyc_status) AS status
         FROM clients c JOIN branches b ON b.id = c.branch_id
         LEFT JOIN LATERAL (SELECT * FROM kyc_records WHERE client_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) k ON true
        WHERE ($1::uuid IS NULL OR c.branch_id = $1)
          AND ($2::kyc_status IS NULL OR COALESCE(k.status, 'pending'::kyc_status) = $2::kyc_status)
        ORDER BY CASE COALESCE(k.status, 'pending'::kyc_status) WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END,
                 COALESCE(k.created_at, c.created_at) DESC, c.display_name
        LIMIT 250`,
      [branchId ?? null, request.query.status ?? null],
    );
    return { ok: true, data: { items: result.rows }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION };
  });

  app.post<{ Params: { clientId: string }; Body: KycDecision }>('/api/v1/clients/:clientId/kyc', {
    preHandler: [auth, requireRoles(['admin', 'manager', 'officer']), requireBranchScope((request) => (request.body as KycDecision | undefined)?.branchId)],
    schema: {
      params: { type: 'object', required: ['clientId'], properties: { clientId: { type: 'string', minLength: 1 } } },
      body: { type: 'object', required: ['branchId', 'status', 'verificationMethod', 'evidenceNotes'], additionalProperties: false,
        properties: { branchId: { type: 'string', minLength: 1 }, status: { type: 'string', enum: ['pending', 'verified', 'rejected'] }, verificationMethod: { type: 'string', minLength: 2, maxLength: 120 }, evidenceNotes: { type: 'string', minLength: 5, maxLength: 4000 } } },
    },
  }, async (request, reply) => {
    const actor = request.actor!;
    if (actor.role === 'officer' && request.body.status !== 'pending') {
      return reply.code(403).send({ ok: false, error: { code: 'KYC_DECISION_REQUIRES_MANAGER', message: 'Officers can submit evidence for review; only a manager or admin can verify or reject KYC' }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION });
    }
    const record = await withTransaction(async (client) => {
      const person = await client.query<{ id: string; display_name: string }>('SELECT id, display_name FROM clients WHERE id = $1 AND branch_id = $2 FOR UPDATE', [request.params.clientId, request.body.branchId]);
      if (!person.rowCount) return null;
      const current = await client.query<{ id: string }>('SELECT id FROM kyc_records WHERE client_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE', [request.params.clientId]);
      const reason = request.body.status === 'rejected' ? request.body.evidenceNotes.trim() : null;
      let id: string;
      if (current.rowCount) {
        id = current.rows[0].id;
        await client.query(
          `UPDATE kyc_records SET status = $1::kyc_status, verification_method = $2, evidence_notes = $3,
                  reason = $4, reviewed_by = CASE WHEN $1::text = 'pending' THEN NULL ELSE $5::uuid END,
                  reviewed_at = CASE WHEN $1::text = 'pending' THEN NULL ELSE now() END
            WHERE id = $6`,
          [request.body.status, request.body.verificationMethod.trim(), request.body.evidenceNotes.trim(), reason, actor.userId, id],
        );
      } else {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO kyc_records (client_id, status, verification_method, evidence_notes, reason,
                                    reviewed_by, reviewed_at)
           VALUES ($1, $2::kyc_status, $3, $4, $5, CASE WHEN $2::text = 'pending' THEN NULL ELSE $6::uuid END,
                   CASE WHEN $2::text = 'pending' THEN NULL ELSE now() END) RETURNING id`,
          [request.params.clientId, request.body.status, request.body.verificationMethod.trim(), request.body.evidenceNotes.trim(), reason, actor.userId],
        );
        id = inserted.rows[0].id;
      }
      await insertAuditEvent(client, {
        actorUserId: actor.userId, action: `kyc.${request.body.status}`, entityType: 'client',
        entityId: request.params.clientId, branchId: request.body.branchId,
        correlationId: String(request.headers['x-correlation-id']),
        metadata: { kycId: id, verificationMethod: request.body.verificationMethod.trim(), evidenceNotes: request.body.evidenceNotes.trim() },
      });
      if (request.body.status === 'pending' && actor.role === 'officer') {
        await client.query(
          `INSERT INTO notifications (recipient_user_id, branch_id, kind, title, body, href)
           SELECT u.id, $1, 'kyc_review', 'KYC evidence ready for review', $2, '/kyc'
             FROM users u JOIN roles r ON r.id = u.role_id
            WHERE u.branch_id = $1 AND u.status = 'active' AND r.code IN ('admin', 'manager') AND u.id <> $3`,
          [request.body.branchId, `${person.rows[0].display_name} has submitted KYC evidence for review.`, actor.userId],
        );
      }
      return { id, clientId: request.params.clientId, status: request.body.status, reviewedBy: request.body.status === 'pending' ? null : actor.userId };
    });
    if (!record) return reply.code(404).send({ ok: false, error: { code: 'CLIENT_NOT_FOUND', message: 'Client not found in this branch' }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION });
    return { ok: true, data: record, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION };
  });
}
