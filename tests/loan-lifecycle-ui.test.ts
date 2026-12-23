import { describe, expect, it } from 'vitest';
import { loanTransitionOptions } from '../client/src/lib/lifecycle.js';

describe('loan lifecycle action visibility', () => {
  it('shows only server-supported transitions to managers and admins', () => {
    expect(loanTransitionOptions('manager', 'active')).toEqual(['overdue', 'completed']);
    expect(loanTransitionOptions('admin', 'overdue')).toEqual(['active', 'defaulted', 'completed']);
    expect(loanTransitionOptions('manager', 'defaulted')).toEqual(['written_off', 'active']);
    expect(loanTransitionOptions('manager', 'written_off')).toEqual(['completed']);
  });

  it('does not expose lifecycle decisions to operational roles or terminal loans', () => {
    expect(loanTransitionOptions('officer', 'overdue')).toEqual([]);
    expect(loanTransitionOptions('collector', 'active')).toEqual([]);
    expect(loanTransitionOptions('manager', 'completed')).toEqual([]);
    expect(loanTransitionOptions('manager', 'approved')).toEqual([]);
  });
});
