// The Worker's own sign-in check, with keys made here and Google's two addresses answered by this file.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyFirebaseIdToken } from '../cloudflare/firebaseAuth.js';

const project = 'upfund-test';
const b64 = (value: string | ArrayBuffer) => Buffer.from(value as never).toString('base64url');
let pair: CryptoKeyPair;
let publicKey: JsonWebKey;
let account: Record<string, unknown> | null;

beforeAll(async () => {
  pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  publicKey = await crypto.subtle.exportKey('jwk', pair.publicKey);
});
afterEach(() => vi.unstubAllGlobals());

async function token(claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64(JSON.stringify({ aud: project, iss: `https://securetoken.google.com/${project}`, sub: 'staff-1', user_id: 'staff-1', iat: now - 5, auth_time: now - 5, exp: now + 3600, ...claims }))}`;
  return `${body}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body)))}`;
}
function google() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/jwk/')
    ? Response.json({ keys: [{ ...publicKey, kid: 'k1' }] })
    : Response.json({ users: account ? [account] : [] })));
}

describe('the Worker checks who is signing in', () => {
  it('accepts a current token for an active account', async () => {
    account = { localId: 'staff-1', email: 'staff@example.test' }; google();
    await expect(verifyFirebaseIdToken(await token(), project, 'key')).resolves.toEqual({ uid: 'staff-1', email: 'staff@example.test' });
  });
  it.each([
    ['another project', { aud: 'someone-else' }],
    ['an ended session', { exp: Math.floor(Date.now() / 1000) - 1 }],
    ['another issuer', { iss: 'https://example.test' }],
  ])('refuses a token from %s', async (_name, claims) => {
    account = { localId: 'staff-1' }; google();
    await expect(verifyFirebaseIdToken(await token(claims), project, 'key')).rejects.toThrow('INVALID_TOKEN');
  });
  it('refuses a changed token', async () => {
    account = { localId: 'staff-1' }; google();
    const [head, , signature] = (await token()).split('.');
    const other = (await token({ sub: 'admin', user_id: 'admin' })).split('.')[1];
    await expect(verifyFirebaseIdToken(`${head}.${other}.${signature}`, project, 'key')).rejects.toThrow('INVALID_TOKEN');
  });
  it('refuses an account that was switched off, removed or signed out everywhere', async () => {
    for (const state of [{ localId: 'staff-1', disabled: true }, null, { localId: 'staff-1', validSince: String(Math.floor(Date.now() / 1000) + 60) }]) {
      account = state; google();
      await expect(verifyFirebaseIdToken(await token(), project, 'key')).rejects.toThrow('INVALID_TOKEN');
    }
  });
});
