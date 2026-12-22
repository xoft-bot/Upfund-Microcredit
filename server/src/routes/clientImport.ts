import type { FastifyInstance } from 'fastify';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requirePermissions, requireRoles } from '../middleware/authorization.js';
import { commitClientImport, previewClientImport, type ClientImportRow } from '../services/client-import.js';
import { SYSTEM_VERSION } from '../../../shared/version.js';

const rowsSchema = { type: 'array', minItems: 1, maxItems: 500, items: { type: 'object', required: ['rowNumber', 'externalRef', 'displayName'], additionalProperties: false, properties: { rowNumber: { type: 'integer', minimum: 2 }, externalRef: { type: 'string', maxLength: 256 }, displayName: { type: 'string', maxLength: 256 } } } };

export function registerClientImportRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolver?: UserResolver): void {
  const auth = authMiddleware(verifier, resolver);
  const access = [auth, requireRoles(['admin', 'manager', 'officer']), requirePermissions('clients.import')];

  app.post<{ Body: { branchId: string; rows: ClientImportRow[] } }>('/api/v1/clients/import/preview', {
    preHandler: access,
    schema: { body: { type: 'object', required: ['branchId', 'rows'], additionalProperties: false, properties: { branchId: { type: 'string', minLength: 1, maxLength: 64 }, rows: rowsSchema } } },
  }, async (request) => ({ ok: true, data: await previewClientImport(request.actor!, request.body.branchId, request.body.rows), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Body: { branchId: string; idempotencyKey: string; rows: ClientImportRow[] } }>('/api/v1/clients/import', {
    preHandler: access,
    schema: { body: { type: 'object', required: ['branchId', 'idempotencyKey', 'rows'], additionalProperties: false, properties: { branchId: { type: 'string', minLength: 1, maxLength: 64 }, idempotencyKey: { type: 'string', minLength: 8, maxLength: 128 }, rows: rowsSchema } } },
  }, async (request) => ({ ok: true, data: await commitClientImport(request.actor!, request.body.branchId, request.body.idempotencyKey, request.body.rows, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));
}
