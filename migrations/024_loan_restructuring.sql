BEGIN;

ALTER TABLE repayment_schedules
  DROP CONSTRAINT IF EXISTS repayment_schedules_status_check,
  DROP CONSTRAINT IF EXISTS repayment_schedules_loan_id_due_on_key,
  ADD COLUMN IF NOT EXISTS schedule_version integer NOT NULL DEFAULT 1 CHECK (schedule_version > 0),
  ADD CONSTRAINT repayment_schedules_status_check CHECK (status IN ('open', 'paid', 'restructured'));

CREATE UNIQUE INDEX IF NOT EXISTS repayment_schedules_version_due_uidx
  ON repayment_schedules (loan_id, schedule_version, due_on);

CREATE TABLE loan_restructure_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  proposed_installments jsonb NOT NULL CHECK (jsonb_typeof(proposed_installments) = 'array' AND jsonb_array_length(proposed_installments) BETWEEN 1 AND 60),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_by uuid NOT NULL REFERENCES users(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  decision_reason text,
  CHECK ((status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
         (status <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE UNIQUE INDEX loan_restructure_one_pending_per_loan_uidx
  ON loan_restructure_requests (loan_id) WHERE status = 'pending';
CREATE INDEX loan_restructure_branch_queue_idx
  ON loan_restructure_requests (branch_id, status, submitted_at DESC);

ALTER TABLE loan_restructure_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_restructure_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE loan_restructure_requests FROM PUBLIC;

DO $$
DECLARE backend_role text;
BEGIN
  FOREACH backend_role IN ARRAY ARRAY['service_role', 'postgres'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = backend_role) THEN
      EXECUTE format('CREATE POLICY %I ON loan_restructure_requests FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE loan_restructure_requests TO %I', backend_role);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE loan_restructure_requests FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE loan_restructure_requests FROM authenticated';
  END IF;
END $$;

INSERT INTO permissions (code, name) VALUES
  ('loans.restructure', 'Propose loan repayment restructuring'),
  ('loans.restructure.review', 'Review loan restructuring proposals')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('admin', 'manager', 'officer') AND p.code = 'loans.restructure'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('admin', 'manager') AND p.code = 'loans.restructure.review'
ON CONFLICT DO NOTHING;

COMMIT;
