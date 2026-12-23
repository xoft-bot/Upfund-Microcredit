BEGIN;

CREATE TABLE IF NOT EXISTS payment_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 3),
  idempotency_key text NOT NULL UNIQUE,
  reversed_by uuid NOT NULL REFERENCES users(id),
  reversal_ledger_transaction_id uuid REFERENCES ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_reversals_branch_created_idx
  ON payment_reversals (branch_id, created_at DESC);

ALTER TABLE payment_reversals ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE backend_role text;
BEGIN
  FOREACH backend_role IN ARRAY ARRAY['service_role', 'postgres'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = backend_role) THEN
      EXECUTE format(
        'CREATE POLICY %I ON payment_reversals FOR ALL TO %I USING (true) WITH CHECK (true)',
        'backend_full_access_' || backend_role, backend_role
      );
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE payment_reversals TO %I', backend_role);
    END IF;
  END LOOP;
END $$;

COMMIT;
