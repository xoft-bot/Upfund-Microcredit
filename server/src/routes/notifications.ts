import type { FastifyInstance } from 'fastify';
import { pool, withTransaction } from '../db.js';
import { authMiddleware, type TokenVerifier, type UserResolver } from '../middleware/auth.js';
import { requireRoles } from '../middleware/authorization.js';
import { SYSTEM_VERSION } from '../../../shared/version.js';

interface NotificationQuery { unreadOnly?: 'true' | 'false'; limit?: string }

export function registerNotificationRoutes(app: FastifyInstance, verifier?: TokenVerifier, resolver?: UserResolver): void {
  const auth = authMiddleware(verifier, resolver);
  app.get<{ Querystring: NotificationQuery }>('/api/v1/notifications', {
    preHandler: [auth, requireRoles(['admin', 'manager', 'officer', 'collector', 'accountant', 'marketing', 'client'])],
    schema: { querystring: { type: 'object', additionalProperties: false, properties: { unreadOnly: { type: 'string', enum: ['true', 'false'] }, limit: { type: 'string', pattern: '^[1-9][0-9]{0,2}$' } } } },
  }, async (request) => {
    const limit = Math.min(Number(request.query.limit ?? 50), 100);
    const result = await pool.query(
      `SELECT id, kind, title, body, href, branch_id AS "branchId", created_at AS "createdAt", read_at AS "readAt"
         FROM notifications
        WHERE recipient_user_id = $1 AND ($2::boolean IS NOT TRUE OR read_at IS NULL)
        ORDER BY created_at DESC, id DESC LIMIT $3`,
      [request.actor!.userId, request.query.unreadOnly === 'true', limit],
    );
    const count = await pool.query<{ unread_count: number }>('SELECT COUNT(*)::int AS unread_count FROM notifications WHERE recipient_user_id = $1 AND read_at IS NULL', [request.actor!.userId]);
    return { ok: true, data: { items: result.rows, unreadCount: count.rows[0]?.unread_count ?? 0 }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION };
  });

  app.post<{ Params: { id: string } }>('/api/v1/notifications/:id/read', {
    preHandler: [auth, requireRoles(['admin', 'manager', 'officer', 'collector', 'accountant', 'marketing', 'client'])],
    schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1 } } } },
  }, async (request, reply) => {
    const updated = await pool.query<{ id: string; read_at: Date }>(
      'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_user_id = $2 RETURNING id, read_at',
      [request.params.id, request.actor!.userId],
    );
    if (!updated.rowCount) return reply.code(404).send({ ok: false, error: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found' }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION });
    return { ok: true, data: { id: updated.rows[0].id, readAt: updated.rows[0].read_at }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION };
  });

  app.post('/api/v1/notifications/read-all', {
    preHandler: [auth, requireRoles(['admin', 'manager', 'officer', 'collector', 'accountant', 'marketing', 'client'])],
  }, async (request) => {
    const result = await withTransaction(async (client) => client.query(
      'UPDATE notifications SET read_at = now() WHERE recipient_user_id = $1 AND read_at IS NULL',
      [request.actor!.userId],
    ));
    return { ok: true, data: { updatedCount: result.rowCount }, correlationId: request.headers['x-correlation-id'], version: SYSTEM_VERSION };
  });
}
