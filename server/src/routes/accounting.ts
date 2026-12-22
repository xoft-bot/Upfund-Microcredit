import type { FastifyInstance } from 'fastify';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requirePermissions, requireRoles } from '../middleware/authorization.js';
import { createChartAccount, listChartAccounts, updateChartAccount, type AccountCategory, type NormalSide } from '../services/chart-of-accounts.js';
import { closeAccountingPeriod, createAccountingPeriod, listAccountingPeriods } from '../services/accounting-periods.js';
import { getFinancialStatements } from '../services/financial-statements.js';
import { SYSTEM_VERSION } from '../../../shared/version.js';

const accountBody = { type: 'object', required: ['name', 'category', 'normalSide'], additionalProperties: false, properties: { name: { type: 'string', minLength: 2, maxLength: 120 }, category: { type: 'string', enum: ['asset', 'liability', 'equity', 'income', 'expense', 'unclassified'] }, normalSide: { type: 'string', enum: ['debit', 'credit'] } } };

export function registerAccountingRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolver?: UserResolver): void {
  const auth = authMiddleware(verifier, resolver);
  const readers = [auth, requireRoles(['admin', 'manager', 'accountant']), requirePermissions('accounting.read')];

  app.get('/api/v1/accounting/accounts', { preHandler: readers }, async (request) => ({ ok: true, data: await listChartAccounts(), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Body: { code: string; name: string; category: AccountCategory; normalSide: NormalSide } }>('/api/v1/accounting/accounts', {
    preHandler: [auth, requireRoles(['admin']), requirePermissions('accounting.chart.manage')],
    schema: { body: { ...accountBody, required: ['code', 'name', 'category', 'normalSide'], properties: { code: { type: 'string', minLength: 2, maxLength: 64 }, ...accountBody.properties } } },
  }, async (request) => ({ ok: true, data: await createChartAccount(request.actor!, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.patch<{ Params: { code: string }; Body: { name: string; category: AccountCategory; normalSide: NormalSide; active: boolean } }>('/api/v1/accounting/accounts/:code', {
    preHandler: [auth, requireRoles(['admin']), requirePermissions('accounting.chart.manage')],
    schema: { params: { type: 'object', required: ['code'], additionalProperties: false, properties: { code: { type: 'string', minLength: 2, maxLength: 64 } } }, body: { ...accountBody, required: ['name', 'category', 'normalSide', 'active'], properties: { ...accountBody.properties, active: { type: 'boolean' } } } },
  }, async (request) => ({ ok: true, data: await updateChartAccount(request.actor!, request.params.code, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.get<{ Querystring: { from?: string; to?: string; asOf?: string; branchId?: string } }>('/api/v1/accounting/statements', {
    preHandler: readers,
    schema: { querystring: { type: 'object', additionalProperties: false, properties: { from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' }, asOf: { type: 'string', format: 'date' }, branchId: { type: 'string', minLength: 1 } } } },
  }, async (request) => ({ ok: true, data: await getFinancialStatements(request.actor!, request.query), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.get('/api/v1/accounting/periods', { preHandler: readers }, async (request) => ({ ok: true, data: await listAccountingPeriods(), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));
  app.post<{ Body: { label: string; dateFrom: string; dateTo: string } }>('/api/v1/accounting/periods', {
    preHandler: [auth, requireRoles(['admin']), requirePermissions('accounting.period.close')],
    schema: { body: { type: 'object', required: ['label', 'dateFrom', 'dateTo'], additionalProperties: false, properties: { label: { type: 'string', minLength: 2, maxLength: 80 }, dateFrom: { type: 'string', format: 'date' }, dateTo: { type: 'string', format: 'date' } } } },
  }, async (request) => ({ ok: true, data: await createAccountingPeriod(request.actor!, request.body, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));

  app.post<{ Params: { id: string }; Body: { reason: string } }>('/api/v1/accounting/periods/:id/close', {
    preHandler: [auth, requireRoles(['admin']), requirePermissions('accounting.period.close')],
    schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1, maxLength: 64 } } }, body: { type: 'object', required: ['reason'], additionalProperties: false, properties: { reason: { type: 'string', minLength: 3, maxLength: 500 } } } },
  }, async (request) => ({ ok: true, data: await closeAccountingPeriod(request.actor!, request.params.id, request.body.reason, String(request.headers['x-correlation-id'])), correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION }));
}
