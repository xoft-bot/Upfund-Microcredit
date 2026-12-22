BEGIN;

CREATE TABLE client_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  branch_id uuid NOT NULL REFERENCES branches(id),
  payload jsonb NOT NULL,
  row_count integer NOT NULL CHECK (row_count BETWEEN 1 AND 500),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX client_import_batches_branch_idx ON client_import_batches (branch_id, created_at DESC);
ALTER TABLE client_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_import_batches FORCE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE client_import_batches FROM PUBLIC;

DO $$
DECLARE backend_role text;
BEGIN
  FOREACH backend_role IN ARRAY ARRAY['service_role', 'postgres'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = backend_role) THEN
      EXECUTE format('CREATE POLICY %I ON client_import_batches FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE client_import_batches TO %I', backend_role);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE client_import_batches FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE client_import_batches FROM authenticated'; END IF;
END $$;

INSERT INTO permissions (code, name) VALUES ('clients.import', 'Import client profiles')
ON CONFLICT (code) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('admin', 'manager', 'officer') AND p.code = 'clients.import'
ON CONFLICT DO NOTHING;

COMMIT;
