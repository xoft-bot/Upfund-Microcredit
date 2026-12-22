import type { FastifyInstance } from 'fastify';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requirePermissions, requireRoles } from '../middleware/authorization.js';
import { addApplicationCollateral, addApplicationGuarantor, getApplicationSecurity, reviewApplicationCollateral } from '../services/application-security.js';
import { SYSTEM_VERSION } from '../../../shared/version.js';

const staff = ['admin', 'manager', 'officer'] as const;
const idParams = { type: 'object', required: ['id'], additionalProperties: false, properties: { id: { type: 'string', minLength: 1, maxLength: 64 } } };

export function registerApplicationSecurityRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolver?: UserResolver): void {
  const auth = authMiddleware(verifier, resolver);
  const writeAccess = [auth, requireRoles([...staff]), requirePermissions('applications.security.write')];

  app.get<{ Params: { id: string } }>('/api/v1/loan-applications/:id/security', {
    preHandler: [auth, requireRoles([...staff]), requirePermissions('applications.read')],
    schema: { params: idParams },
  }, async (request) => ({ ok: true, data: await getApplicationSecurity(request.actor!, request.params.id), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Params: { id: string }; Body: { fullName: string; phone: string; relationship: string; consentMethod: string; consentConfirmed: boolean } }>('/api/v1/loan-applications/:id/guarantors', {
    preHandler: writeAccess,
    schema: { params: idParams, body: { type: 'object', required: ['fullName', 'phone', 'relationship', 'consentMethod', 'consentConfirmed'], additionalProperties: false, properties: { fullName: { type: 'string', minLength: 2, maxLength: 160 }, phone: { type: 'string', minLength: 7, maxLength: 32 }, relationship: { type: 'string', minLength: 2, maxLength: 80 }, consentMethod: { type: 'string', minLength: 2, maxLength: 80 }, consentConfirmed: { type: 'boolean', const: true } } } },
  }, async (request) => ({ ok: true, data: await addApplicationGuarantor(request.actor!, request.params.id, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Params: { id: string }; Body: { assetType: string; description: string; estimatedValue: number; currency: string; valuationDate?: string } }>('/api/v1/loan-applications/:id/collateral', {
    preHandler: writeAccess,
    schema: { params: idParams, body: { type: 'object', required: ['assetType', 'description', 'estimatedValue', 'currency'], additionalProperties: false, properties: { assetType: { type: 'string', minLength: 2, maxLength: 80 }, description: { type: 'string', minLength: 3, maxLength: 1000 }, estimatedValue: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }, currency: { type: 'string', pattern: '^[A-Z]{3}$' }, valuationDate: { type: 'string', format: 'date' } } } },
  }, async (request) => ({ ok: true, data: await addApplicationCollateral(request.actor!, request.params.id, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Params: { id: string }; Body: { status: 'verified' | 'rejected'; reason: string } }>('/api/v1/application-collateral/:id/review', {
    preHandler: [auth, requireRoles(['admin', 'manager']), requirePermissions('applications.review')],
    schema: { params: idParams, body: { type: 'object', required: ['status', 'reason'], additionalProperties: false, properties: { status: { type: 'string', enum: ['verified', 'rejected'] }, reason: { type: 'string', minLength: 3, maxLength: 500 } } } },
  }, async (request) => ({ ok: true, data: await reviewApplicationCollateral(request.actor!, request.params.id, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));
}
