import { describe, expect, it } from 'vitest';
import { releaseEnv } from '../scripts/release-env.mjs';

const config = JSON.stringify({ vars: { FIREBASE_PROJECT_ID: 'p1', FIREBASE_API_KEY: 'k1' } });
describe('release sign-in settings', () => {
  it('uses the same Firebase project as the Worker', () => {
    expect(releaseEnv({}, config)).toMatchObject({ VITE_FIREBASE_PROJECT_ID: 'p1', VITE_FIREBASE_API_KEY: 'k1', VITE_FIREBASE_AUTH_DOMAIN: 'p1.firebaseapp.com', VITE_UPFUND_HOST: 'true' });
  });
  it('stops a release whose pages and Worker disagree', () => {
    expect(() => releaseEnv({ VITE_FIREBASE_PROJECT_ID: 'p2' }, config)).toThrow('does not match');
    expect(() => releaseEnv({}, '{"vars":{}}')).toThrow('must be set');
  });
});
