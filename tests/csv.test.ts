import { describe, expect, it } from 'vitest';
import { toCsv } from '../client/src/lib/csv.js';

describe('report CSV export', () => {
  it('quotes cells and escapes embedded quotes and newlines', () => {
    expect(toCsv(['Name', 'Note'], [['A, B', 'line "one"\nline two']])).toBe(
      '"Name","Note"\r\n"A, B","line ""one""\nline two"',
    );
  });

  it('neutralizes spreadsheet formulas, including values with leading whitespace', () => {
    expect(toCsv(['Value'], [['=1+1'], ['  @SUM(A1:A2)'], ['-12']])).toBe(
      '"Value"\r\n"\'=1+1"\r\n"\'  @SUM(A1:A2)"\r\n"\'-12"',
    );
  });

  it('keeps numeric negative values numeric for variance reports', () => {
    expect(toCsv(['Variance'], [[-1250]])).toBe('"Variance"\r\n-1250');
  });
});
