BEGIN;

ALTER TABLE loan_products
  ADD COLUMN IF NOT EXISTS grace_period_days smallint NOT NULL DEFAULT 7;

ALTER TABLE loan_products
  DROP CONSTRAINT IF EXISTS loan_products_grace_period_days_check,
  ADD CONSTRAINT loan_products_grace_period_days_check
    CHECK (grace_period_days BETWEEN 0 AND 365);

ALTER TABLE loans
  ADD COLUMN IF NOT EXISTS grace_period_days smallint NOT NULL DEFAULT 7;

ALTER TABLE loans
  DROP CONSTRAINT IF EXISTS loans_grace_period_days_check,
  ADD CONSTRAINT loans_grace_period_days_check
    CHECK (grace_period_days BETWEEN 0 AND 365);

-- The approved starter policy is 10% monthly, represented as 120% annual
-- in the existing product schema. Existing loan schedules are not recalculated.
UPDATE loan_products
   SET annual_rate_percent = 120.00,
       grace_period_days = 7;

UPDATE loans l
   SET grace_period_days = lp.grace_period_days
  FROM loan_applications a
  JOIN loan_products lp ON lp.id = a.product_id
 WHERE a.id = l.application_id;

COMMIT;
