import type { FastifyInstance } from 'fastify';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requirePermissions, requireRoles } from '../middleware/authorization.js';
import { createRestructureRequest, listLoanRestructureRequests, reviewRestructureRequest, type RestructureInstallment } from '../services/loan-restructuring.js';
import { SYSTEM_VERSION } from '../../../shared/version.js';

const idParams = { type: 'object', required: ['id'], additionalProperties: false, properties: { id: { type: 'string', minLength: 1, maxLength: 64 } } };
const installmentSchema = { type: 'object', required: ['dueOn', 'principalDue', 'interestDue', 'penaltyDue'], additionalProperties: false, properties: { dueOn: { type: 'string', format: 'date' }, principalDue: { type: 'integer', minimum: 0 }, interestDue: { type: 'integer', minimum: 0 }, penaltyDue: { type: 'integer', minimum: 0 } } };

export function registerLoanRestructuringRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolver?: UserResolver): void {
  const auth = authMiddleware(verifier, resolver);
  const proposers = ['admin', 'manager', 'officer'] as const;

  app.get<{ Params: { id: string } }>('/api/v1/loans/:id/restructures', {
    preHandler: [auth, requireRoles([...proposers]), requirePermissions('loans.read')],
    schema: { params: idParams },
  }, async (request) => ({ ok: true, data: await listLoanRestructureRequests(request.actor!, request.params.id), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Params: { id: string }; Body: { reason: string; installments: RestructureInstallment[] } }>('/api/v1/loans/:id/restructures', {
    preHandler: [auth, requireRoles([...proposers]), requirePermissions('loans.restructure')],
    schema: { params: idParams, body: { type: 'object', required: ['reason', 'installments'], additionalProperties: false, properties: { reason: { type: 'string', minLength: 3, maxLength: 1000 }, installments: { type: 'array', minItems: 1, maxItems: 60, items: installmentSchema } } } },
  }, async (request) => ({ ok: true, data: await createRestructureRequest(request.actor!, request.params.id, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Params: { id: string }; Body: { decision: 'approve' | 'reject'; reason: string } }>('/api/v1/loan-restructures/:id/decision', {
    preHandler: [auth, requireRoles(['admin', 'manager']), requirePermissions('loans.restructure.review')],
    schema: { params: idParams, body: { type: 'object', required: ['decision', 'reason'], additionalProperties: false, properties: { decision: { type: 'string', enum: ['approve', 'reject'] }, reason: { type: 'string', minLength: 3, maxLength: 500 } } } },
  }, async (request) => ({ ok: true, data: await reviewRestructureRequest(request.actor!, request.params.id, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));
}
