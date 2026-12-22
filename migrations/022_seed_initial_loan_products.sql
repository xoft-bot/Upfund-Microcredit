-- Beta starter products use the figures approved for testing. Administrators can
-- adjust terms through the authenticated loan-product settings API. Do not overwrite
-- later admin changes if this migration is intentionally re-applied.
INSERT INTO loan_products (code, name, currency, active, annual_rate_percent, installments, repayment_cycle)
VALUES
  ('PERSONAL', 'Personal Loan', 'UGX', true, 24.00, 6, 'monthly'),
  ('BUSINESS_GROWTH', 'Business Growth Loan', 'UGX', true, 20.00, 12, 'monthly'),
  ('EMERGENCY', 'Emergency Loan', 'UGX', true, 30.00, 3, 'biweekly')
ON CONFLICT (code) DO NOTHING;
