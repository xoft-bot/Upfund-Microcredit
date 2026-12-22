BEGIN;

ALTER TABLE ledger_transactions ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES branches(id);
UPDATE ledger_transactions lt SET branch_id = p.branch_id FROM payments p
WHERE lt.branch_id IS NULL AND lt.source_type = 'manual_payment' AND p.id = lt.source_id;
UPDATE ledger_transactions lt SET branch_id = r.branch_id FROM reconciliations r
WHERE lt.branch_id IS NULL AND lt.source_type = 'reconciliation_batch' AND r.id = lt.source_id;
UPDATE ledger_transactions lt SET branch_id = l.branch_id FROM loans l
WHERE lt.branch_id IS NULL AND lt.source_type = 'loan_disbursement' AND (l.id = lt.source_id OR l.id = (SELECT d.loan_id FROM loan_disbursements d WHERE d.id = lt.source_id LIMIT 1));
UPDATE ledger_transactions lt SET branch_id = ae.branch_id FROM audit_events ae
WHERE lt.branch_id IS NULL AND ae.entity_type = 'ledger_transaction' AND ae.entity_id = lt.id AND ae.branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ledger_transactions_branch_posted_idx ON ledger_transactions (branch_id, posted_at DESC);

CREATE TABLE chart_of_accounts (
  code text PRIMARY KEY CHECK (code ~ '^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,63}$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  category text NOT NULL DEFAULT 'unclassified' CHECK (category IN ('asset', 'liability', 'equity', 'income', 'expense', 'unclassified')),
  normal_side ledger_side NOT NULL,
  active boolean NOT NULL DEFAULT true,
  system_defined boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Preserve existing account codes and historical entries without guessing their accounting class.
INSERT INTO chart_of_accounts (code, name, category, normal_side, system_defined)
SELECT DISTINCT le.account_code, replace(initcap(replace(le.account_code, '.', ' ')), '_', ' '), 'unclassified', 'debit'::ledger_side, true
FROM ledger_entries le
ON CONFLICT (code) DO NOTHING;

INSERT INTO chart_of_accounts (code, name, category, normal_side, system_defined) VALUES
  ('loan.receivable', 'Loan receivable', 'unclassified', 'debit', true),
  ('cash.disbursement', 'Cash disbursed', 'unclassified', 'debit', true),
  ('cash.manual', 'Cash and manual collections', 'unclassified', 'debit', true),
  ('cash.reconciled', 'Reconciled collections', 'unclassified', 'debit', true),
  ('realized.interest', 'Realized interest', 'unclassified', 'credit', true),
  ('realized.penalty', 'Realized penalties', 'unclassified', 'credit', true),
  ('overpayment.holding', 'Overpayment holdings', 'unclassified', 'credit', true),
  ('pool.credit_loss_reserve', 'Credit loss reserve allocation', 'unclassified', 'credit', true),
  ('pool.operating_reserve', 'Operating reserve allocation', 'unclassified', 'credit', true),
  ('pool.collection', 'Collection allocation', 'unclassified', 'credit', true),
  ('pool.growth_capital', 'Growth capital allocation', 'unclassified', 'credit', true),
  ('retained.profit', 'Retained profit allocation', 'unclassified', 'credit', true),
  ('stage1.debit', 'Development test debit', 'unclassified', 'debit', true),
  ('stage1.credit', 'Development test credit', 'unclassified', 'credit', true)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE ledger_entries
  ADD CONSTRAINT ledger_entries_account_code_fkey FOREIGN KEY (account_code) REFERENCES chart_of_accounts(code);

CREATE FUNCTION validate_active_ledger_account() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE account_active boolean;
BEGIN
  SELECT active INTO account_active FROM chart_of_accounts WHERE code = NEW.account_code FOR UPDATE;
  IF account_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ledger account is missing or inactive: %', NEW.account_code USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_entries_active_account
BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION validate_active_ledger_account();

CREATE TABLE accounting_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 2 AND 80),
  date_from date NOT NULL,
  date_to date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_by uuid REFERENCES users(id),
  closed_at timestamptz,
  close_reason text,
  CHECK (date_from <= date_to),
  CHECK ((status = 'open' AND closed_by IS NULL AND closed_at IS NULL AND close_reason IS NULL) OR
         (status = 'closed' AND closed_by IS NOT NULL AND closed_at IS NOT NULL AND close_reason IS NOT NULL AND length(trim(close_reason)) >= 3))
);

CREATE INDEX accounting_periods_dates_idx ON accounting_periods (date_from, date_to, status);
CREATE TABLE financial_close_snapshots (
  period_id uuid PRIMARY KEY REFERENCES accounting_periods(id),
  debit_total bigint NOT NULL,
  credit_total bigint NOT NULL,
  unclassified_activity bigint NOT NULL,
  pending_reconciliation_count integer NOT NULL,
  account_count integer NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (debit_total = credit_total),
  CHECK (unclassified_activity = 0),
  CHECK (pending_reconciliation_count = 0)
);

CREATE FUNCTION reject_closed_period_ledger_posting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE period_row record;
BEGIN
  -- Serialize posting with close: a close already holding this row lock
  -- commits first, so the posting observes the closed state and is rejected.
  FOR period_row IN
    SELECT id, status FROM accounting_periods p
     WHERE NEW.posted_at::date BETWEEN p.date_from AND p.date_to FOR UPDATE
  LOOP
    IF period_row.status = 'closed' THEN
      RAISE EXCEPTION 'accounting period is closed' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_transactions_open_period
BEFORE INSERT OR UPDATE OF posted_at ON ledger_transactions
FOR EACH ROW EXECUTE FUNCTION reject_closed_period_ledger_posting();

ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods FORCE ROW LEVEL SECURITY;
ALTER TABLE financial_close_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_close_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE chart_of_accounts, accounting_periods, financial_close_snapshots FROM PUBLIC;

DO $$
DECLARE backend_role text;
BEGIN
  FOREACH backend_role IN ARRAY ARRAY['service_role', 'postgres'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = backend_role) THEN
      EXECUTE format('CREATE POLICY %I ON chart_of_accounts FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('CREATE POLICY %I ON accounting_periods FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('CREATE POLICY %I ON financial_close_snapshots FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE chart_of_accounts, accounting_periods, financial_close_snapshots TO %I', backend_role);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE chart_of_accounts, accounting_periods, financial_close_snapshots FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE chart_of_accounts, accounting_periods, financial_close_snapshots FROM authenticated'; END IF;
END $$;

INSERT INTO permissions (code, name) VALUES
  ('accounting.read', 'Read chart of accounts and financial statements'),
  ('accounting.chart.manage', 'Manage chart of accounts'),
  ('accounting.period.close', 'Close an accounting period')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('admin', 'manager', 'accountant') AND p.code = 'accounting.read'
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code = 'admin' AND p.code IN ('accounting.chart.manage', 'accounting.period.close')
ON CONFLICT DO NOTHING;

COMMIT;
