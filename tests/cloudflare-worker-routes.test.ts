import { describe, expect, it } from 'vitest';
import { buildWorkerRoutes } from '../cloudflare/workerRoutes.js';

describe('Cloudflare Worker route registry', () => {
  it.each(['/api/v1/kyc/queue', '/api/v1/notifications'])('%s is registered and protected by authentication', async (path) => {
    const router = buildWorkerRoutes({ tokenVerifier: async () => { throw new Error('Unexpected token verification'); } });
    const response = await router.fetch(new Request(`https://upfund.test${path}`));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });
});
