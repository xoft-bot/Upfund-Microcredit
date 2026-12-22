import { afterEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../server/src/db.js';
import { addApplicationGuarantor } from '../server/src/services/application-security.js';
import type { Actor } from '../shared/contracts.js';

const officer: Actor = { userId: 'officer-1', dbUserId: 'officer-1', role: 'officer', branchId: 'branch-1', clientId: null, firebaseUid: 'firebase-1' };

afterEach(() => vi.restoreAllMocks());

describe('application security records', () => {
  it('records a guarantor only for a draft application in the actor branch and audits it', async () => {
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 'app-1', branch_id: 'branch-1', status: 'draft' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ id: 'guarantor-1' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // audit
        .mockResolvedValueOnce({ rows: [], rowCount: 0 }), // COMMIT
      release: vi.fn(),
    };
    vi.spyOn(pool, 'connect').mockResolvedValue(client as never);

    const result = await addApplicationGuarantor(officer, 'app-1', {
      fullName: 'Jane Example', phone: '+256700000001', relationship: 'Sibling', consentMethod: 'in_person', consentConfirmed: true,
    }, 'corr-1');

    expect(result.id).toBe('guarantor-1');
    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO audit_events'))).toBe(true);
    expect(client.release).toHaveBeenCalledOnce();
  });

  it('hides applications outside the officer branch without writing', async () => {
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [{ id: 'app-1', branch_id: 'branch-2', status: 'draft' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 }),
      release: vi.fn(),
    };
    vi.spyOn(pool, 'connect').mockResolvedValue(client as never);

    await expect(addApplicationGuarantor(officer, 'app-1', {
      fullName: 'Jane Example', phone: '+256700000001', relationship: 'Sibling', consentMethod: 'in_person', consentConfirmed: true,
    }, 'corr-1')).rejects.toMatchObject({ statusCode: 404, code: 'APPLICATION_NOT_FOUND' });
    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO application_guarantors'))).toBe(false);
  });

  it('requires recorded consent', async () => {
    await expect(addApplicationGuarantor(officer, 'app-1', {
      fullName: 'Jane Example', phone: '+256700000001', relationship: 'Sibling', consentMethod: 'in_person', consentConfirmed: false,
    }, 'corr-1')).rejects.toMatchObject({ statusCode: 400, code: 'GUARANTOR_CONSENT_REQUIRED' });
  });
});
