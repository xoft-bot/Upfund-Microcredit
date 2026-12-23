import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { registerNotificationRoutes } from '../server/src/routes/notifications.js';

const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 2 }) : null;
let recipientId = '';
let otherUserId = '';
let notificationId = '';
let app: ReturnType<typeof Fastify>;

suite('notification inbox integration', () => {
  beforeAll(async () => {
    const role = await pool!.query<{ id: string }>('INSERT INTO roles (code, name) VALUES ($1, $2) RETURNING id', [`inbox-${randomUUID()}`, 'Notification Integration Role']);
    const branch = await pool!.query<{ id: string }>('INSERT INTO branches (code, name) VALUES ($1, $2) RETURNING id', [`INBOX-${randomUUID().slice(0, 8)}`, 'Inbox Test Branch']);
    recipientId = randomUUID(); otherUserId = randomUUID();
    await pool!.query('INSERT INTO users (id, firebase_uid, display_name, role_id, branch_id) VALUES ($1, $2, $3, $4, $5), ($6, $7, $8, $4, $5)', [recipientId, `inbox-${recipientId}`, 'Inbox Test User', role.rows[0].id, branch.rows[0].id, otherUserId, `inbox-${otherUserId}`, 'Other Inbox User']);
    notificationId = (await pool!.query<{ id: string }>("INSERT INTO notifications (recipient_user_id, branch_id, kind, title, body, href) VALUES ($1, $2, 'test', 'Synthetic test notice', 'A local-only notification fixture.', '/notifications') RETURNING id", [recipientId, branch.rows[0].id])).rows[0].id;
    const identities = new Map([
      ['recipient-token', { dbUserId: recipientId, firebaseUid: 'recipient-token', role: 'manager' as const, branchId: branch.rows[0].id }],
      ['other-token', { dbUserId: otherUserId, firebaseUid: 'other-token', role: 'manager' as const, branchId: branch.rows[0].id }],
    ]);
    app = Fastify({ logger: false });
    registerNotificationRoutes(app, async (token) => ({ uid: token }) as never, async (uid) => identities.get(uid) ?? null);
  });

  afterAll(async () => { await app?.close(); await pool!.end(); });

  it('lists only the signed-in user notifications and updates unread state', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: { authorization: 'Bearer recipient-token' } });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ unreadCount: 1 });
    expect(response.json().data.items).toContainEqual(expect.objectContaining({ id: notificationId, title: 'Synthetic test notice', readAt: null }));

    const denied = await app.inject({ method: 'POST', url: `/api/v1/notifications/${notificationId}/read`, headers: { authorization: 'Bearer other-token' } });
    expect(denied.statusCode).toBe(404);
    const marked = await app.inject({ method: 'POST', url: `/api/v1/notifications/${notificationId}/read`, headers: { authorization: 'Bearer recipient-token' } });
    expect(marked.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: '/api/v1/notifications?unreadOnly=true', headers: { authorization: 'Bearer recipient-token' } });
    expect(after.json().data).toMatchObject({ items: [], unreadCount: 0 });
  });
});
