import type { FastifyInstance } from 'fastify';
import { SYSTEM_VERSION } from '../../../shared/version.js';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorization.js';
import { insertAuditEvent, pool, withTransaction } from '../db.js';

interface TermsBody {
  annualRatePercent: number;
  installments: number;
  repaymentCycle: 'monthly' | 'biweekly';
  gracePeriodDays: number;
}

interface LoanProductRow {
  id: string;
  code: string;
  name: string;
  currency: string;
  active: boolean;
  annual_rate_percent: string;
  installments: number;
  repayment_cycle: 'monthly' | 'biweekly';
  grace_period_days: number;
}

function toProduct(row: LoanProductRow) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    currency: row.currency.trim(),
    active: row.active,
    annualRatePercent: Number(row.annual_rate_percent),
    installments: row.installments,
    repaymentCycle: row.repayment_cycle,
    gracePeriodDays: row.grace_period_days,
  };
}

export function registerLoanProductConfigRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolveUser?: UserResolver): void {
  const auth = authMiddleware(verifier, resolveUser);
  const admins = requireRoles(['admin']);

  app.get('/api/v1/loan-products', {
    preHandler: [auth, admins],
  }, async (request) => {
    const result = await pool.query<LoanProductRow>(
      `SELECT id, code, name, currency, active, annual_rate_percent, installments, repayment_cycle, grace_period_days
         FROM loan_products ORDER BY name, code`,
    );
    return {
      ok: true,
      data: result.rows.map(toProduct),
      correlationId: request.headers['x-correlation-id'],
      version: SYSTEM_VERSION,
    };
  });

  app.patch<{ Params: { id: string }; Body: TermsBody }>('/api/v1/loan-products/:id/terms', {
    preHandler: [auth, admins],
    schema: {
      params: { type: 'object', required: ['id'], additionalProperties: false, properties: { id: { type: 'string', format: 'uuid' } } },
      body: {
        type: 'object',
        required: ['annualRatePercent', 'installments', 'repaymentCycle', 'gracePeriodDays'],
        additionalProperties: false,
        properties: {
          annualRatePercent: { type: 'number', minimum: 0, maximum: 9999.99 },
          installments: { type: 'integer', minimum: 1 },
          repaymentCycle: { type: 'string', enum: ['monthly', 'biweekly'] },
          gracePeriodDays: { type: 'integer', minimum: 0, maximum: 365 },
        },
      },
    },
  }, async (request, reply) => {
    const product = await withTransaction(async (client) => {
      const locked = await client.query<{ id: string }>(
        'SELECT id FROM loan_products WHERE id = $1 FOR UPDATE',
        [request.params.id],
      );
      if (!locked.rowCount) return null;

      const updated = await client.query<LoanProductRow>(
        `UPDATE loan_products
            SET annual_rate_percent = $2, installments = $3, repayment_cycle = $4, grace_period_days = $5
          WHERE id = $1
          RETURNING id, code, name, currency, active, annual_rate_percent, installments, repayment_cycle, grace_period_days`,
        [request.params.id, request.body.annualRatePercent, request.body.installments, request.body.repaymentCycle, request.body.gracePeriodDays],
      );
      const row = updated.rows[0];
      await insertAuditEvent(client, {
        actorUserId: request.actor!.userId,
        action: 'loan_product.terms.updated',
        entityType: 'loan_product',
        entityId: row.id,
        correlationId: String(request.headers['x-correlation-id']),
        metadata: {
          code: row.code,
          annualRatePercent: Number(row.annual_rate_percent),
          installments: row.installments,
          repaymentCycle: row.repayment_cycle,
          gracePeriodDays: row.grace_period_days,
        },
      });
      return row;
    });

    if (!product) {
      return reply.code(404).send({
        ok: false,
        error: { code: 'LOAN_PRODUCT_NOT_FOUND', message: 'Loan product not found' },
        correlationId: request.headers['x-correlation-id'],
        version: SYSTEM_VERSION,
      });
    }
    return {
      ok: true,
      data: toProduct(product),
      correlationId: request.headers['x-correlation-id'],
      version: SYSTEM_VERSION,
    };
  });
}
