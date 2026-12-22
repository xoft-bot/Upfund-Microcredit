BEGIN;

CREATE TABLE application_guarantors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_applications(id),
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 160),
  phone text NOT NULL CHECK (length(trim(phone)) BETWEEN 7 AND 32),
  relationship text NOT NULL CHECK (length(trim(relationship)) BETWEEN 2 AND 80),
  consent_method text NOT NULL CHECK (length(trim(consent_method)) BETWEEN 2 AND 80),
  consent_recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, phone)
);

CREATE TABLE application_collateral_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_applications(id),
  asset_type text NOT NULL CHECK (length(trim(asset_type)) BETWEEN 2 AND 80),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 3 AND 1000),
  estimated_value bigint NOT NULL CHECK (estimated_value > 0),
  currency char(3) NOT NULL DEFAULT 'UGX' CHECK (currency ~ '^[A-Z]{3}$'),
  valuation_date date,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'verified', 'rejected')),
  review_reason text,
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  recorded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'submitted' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
         (status <> 'submitted' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE INDEX application_guarantors_application_idx ON application_guarantors (application_id, created_at);
CREATE INDEX application_collateral_application_idx ON application_collateral_assets (application_id, created_at);

ALTER TABLE application_guarantors ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_guarantors FORCE ROW LEVEL SECURITY;
ALTER TABLE application_collateral_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_collateral_assets FORCE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE application_guarantors, application_collateral_assets FROM PUBLIC;

DO $$
DECLARE backend_role text;
BEGIN
  FOREACH backend_role IN ARRAY ARRAY['service_role', 'postgres'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = backend_role) THEN
      EXECUTE format('CREATE POLICY %I ON application_guarantors FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE application_guarantors TO %I', backend_role);
      EXECUTE format('CREATE POLICY %I ON application_collateral_assets FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE application_collateral_assets TO %I', backend_role);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON application_guarantors, application_collateral_assets FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON application_guarantors, application_collateral_assets FROM authenticated;
  END IF;
END $$;

INSERT INTO permissions (code, name) VALUES ('applications.security.write', 'Record guarantors and collateral')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('admin', 'manager', 'officer') AND p.code = 'applications.security.write'
ON CONFLICT DO NOTHING;

COMMIT;
