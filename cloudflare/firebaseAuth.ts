const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_JWKS_TTL_MS = 60 * 60 * 1000;

interface FirebaseJwkSet {
  keys: Array<JsonWebKey & { kid?: string }>;
}

interface FirebaseTokenClaims {
  aud?: unknown;
  exp?: unknown;
  iat?: unknown;
  iss?: unknown;
  sub?: unknown;
  auth_time?: unknown;
  user_id?: unknown;
}

let cachedKeys: FirebaseJwkSet | undefined;
let cachedKeysUntil = 0;
let keysFetch: Promise<FirebaseJwkSet> | undefined;

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function decodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
}

async function loadKeys(force = false): Promise<FirebaseJwkSet> {
  if (!force && cachedKeys && Date.now() < cachedKeysUntil) return cachedKeys;
  if (keysFetch) return keysFetch;

  keysFetch = (async () => {
    const response = await fetch(FIREBASE_JWKS_URL, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error('FIREBASE_KEYS_UNAVAILABLE');
    const body = await response.json() as FirebaseJwkSet;
    if (!Array.isArray(body.keys)) throw new Error('FIREBASE_KEYS_INVALID');
    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1] ?? 0);
    cachedKeys = body;
    cachedKeysUntil = Date.now() + (maxAge > 0 ? maxAge * 1000 : DEFAULT_JWKS_TTL_MS);
    return body;
  })();

  try {
    return await keysFetch;
  } finally {
    keysFetch = undefined;
  }
}

export async function verifyFirebaseIdToken(token: string, projectId: string, apiKey: string): Promise<{ uid: string; email?: string }> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('INVALID_TOKEN');

  const header = decodeJson<{ alg?: string; kid?: string }>(parts[0]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('INVALID_TOKEN');

  let jwk = (await loadKeys()).keys.find((key) => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) jwk = (await loadKeys(true)).keys.find((key) => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) throw new Error('INVALID_TOKEN');

  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const validSignature = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!validSignature) throw new Error('INVALID_TOKEN');

  const claims = decodeJson<FirebaseTokenClaims>(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  const uid = typeof claims.sub === 'string' ? claims.sub : '';
  if (
    claims.aud !== projectId
    || claims.iss !== `https://securetoken.google.com/${projectId}`
    || typeof claims.exp !== 'number'
    || claims.exp <= now
    || typeof claims.iat !== 'number'
    || claims.iat > now + 60
    || typeof claims.auth_time !== 'number'
    || claims.auth_time > now + 60
    || !uid
    || uid.length > 128
    || (typeof claims.user_id === 'string' && claims.user_id !== uid)
  ) throw new Error('INVALID_TOKEN');

  let accountResponse: Response;
  try {
    accountResponse = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
  } catch {
    throw new Error('FIREBASE_AUTH_SERVICE_UNAVAILABLE');
  }
  if (!accountResponse.ok) {
    if (accountResponse.status >= 500) throw new Error('FIREBASE_AUTH_SERVICE_UNAVAILABLE');
    throw new Error('INVALID_TOKEN');
  }
  const accountBody = await accountResponse.json() as { users?: Array<{ localId?: string; disabled?: boolean; validSince?: string; email?: string }> };
  const account = accountBody.users?.find((user) => user.localId === uid);
  if (!account || account.disabled === true || (account.validSince && claims.auth_time < Number(account.validSince))) throw new Error('INVALID_TOKEN');

  return { uid, ...(account.email ? { email: account.email } : {}) };
}
