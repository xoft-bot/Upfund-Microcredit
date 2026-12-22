import { describe, expect, it } from 'vitest';
import { parseClientCsv } from '../client/src/lib/clientCsv.js';

describe('client CSV import parser', () => {
  it('parses quoted commas, embedded newlines, escaped quotes, and Windows line endings', () => {
    expect(parseClientCsv('externalRef,displayName\r\nC-1,"Jane, Example"\r\nC-2,"Sam ""S"" Example\nSecond line"')).toEqual([
      { rowNumber: 2, externalRef: 'C-1', displayName: 'Jane, Example' },
      { rowNumber: 3, externalRef: 'C-2', displayName: 'Sam "S" Example\nSecond line' },
    ]);
  });

  it('rejects malformed quoting and unexpected data after a closing quote', () => {
    expect(() => parseClientCsv('externalRef,displayName\nC-1,"Jane')).toThrow('unclosed quoted');
    expect(() => parseClientCsv('externalRef,displayName\nC-1,"Jane"x')).toThrow('after a quoted');
  });

  it('requires the exact two-column template and caps import size', () => {
    expect(() => parseClientCsv('name,reference\nJane,C-1')).toThrow('headers must be');
    const body = ['externalRef,displayName', ...Array.from({ length: 501 }, (_, index) => `C-${index},Client ${index}`)].join('\n');
    expect(() => parseClientCsv(body)).toThrow('up to 500');
  });
});
