BEGIN;

-- This makes a direct-expense account available for future approved write-offs.
-- It does not post a loss or change historical balances. Where an allowance
-- has already been recognized, select the approved allowance account instead.
INSERT INTO chart_of_accounts (code, name, category, normal_side, active, system_defined)
VALUES ('credit.loss.writeoff', 'Credit loss write-off expense', 'expense', 'debit', true, true)
ON CONFLICT (code) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM chart_of_accounts WHERE code = 'credit.loss.writeoff'
    AND category = 'expense' AND normal_side = 'debit' AND active) THEN
    RAISE EXCEPTION 'Existing credit.loss.writeoff account requires review';
  END IF;
END $$;

COMMIT;
