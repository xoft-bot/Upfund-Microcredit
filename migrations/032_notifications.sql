BEGIN;

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES users(id),
  branch_id uuid REFERENCES branches(id),
  kind text NOT NULL CHECK (length(btrim(kind)) BETWEEN 2 AND 80),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 160),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 2 AND 1000),
  href text NOT NULL CHECK (href LIKE '/%'),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
  ON notifications (recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_idx
  ON notifications (recipient_user_id, created_at DESC) WHERE read_at IS NULL;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE backend_role text;
BEGIN
  FOREACH backend_role IN ARRAY ARRAY['service_role', 'postgres'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = backend_role) THEN
      EXECUTE format('CREATE POLICY %I ON notifications FOR ALL TO %I USING (true) WITH CHECK (true)', 'backend_full_access_' || backend_role, backend_role);
      EXECUTE format('GRANT ALL PRIVILEGES ON TABLE notifications TO %I', backend_role);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL PRIVILEGES ON TABLE notifications FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL PRIVILEGES ON TABLE notifications FROM authenticated; END IF;
END $$;

COMMIT;
