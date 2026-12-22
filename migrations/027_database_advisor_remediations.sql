BEGIN;

-- Keep the reporting indexes; the original indexes have the same key and order.
DROP INDEX IF EXISTS public.payments_branch_status_idx;
DROP INDEX IF EXISTS public.reconciliations_branch_status_idx;

-- These trigger functions use public tables and run with a fixed, trusted path.
ALTER FUNCTION public.reject_ledger_history_mutation()
  SET search_path TO pg_catalog, public, pg_temp;
ALTER FUNCTION public.validate_ledger_transaction_balance()
  SET search_path TO pg_catalog, public, pg_temp;

COMMIT;
